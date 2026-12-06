import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import db from '../src/utils/db';
import { createApp } from '../src/app';
import { config } from '../src/config/env';
import { signToken } from '../src/utils/jwt';
import { sendResetEmail } from '../src/services/resetEmail';
import { resetDigest } from '../src/controllers/passwordReset.controller';

vi.mock('../src/services/resetEmail', () => ({ sendResetEmail: vi.fn().mockResolvedValue(undefined) }));
const sender = vi.mocked(sendResetEmail);
beforeEach(() => { config.passwordResetEnabled = true; config.resetOtpSecret = 'fixture-reset-key-only-32-characters'; sender.mockReset(); sender.mockResolvedValue(undefined); });
afterAll(() => db.$disconnect());
async function fixture() {
  const database = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  expect(database[0].name).toBe('cinespot_test');
  const app = createApp();
  const user = await db.user.create({ data: { name: 'Reset fixture', email: randomUUID() + '@example.test', passwordHash: await bcrypt.hash('old-password', 4) } });
  const ask = (email = user.email) => request(app).post('/api/auth/forgot-password').send({ email });
  const finish = (code: string, email = user.email, password = 'new-password') => request(app).post('/api/auth/reset-password').send({ email, code, password });
  const getCode = () => [...sender.mock.calls].reverse().find(call => call[0] === user.email)![1];
  return { app, user, ask, finish, getCode };
}

describe('password reset on PostgreSQL', () => {
  it('preserves leading zeroes and binds the digest to the reset purpose and generation', async () => {
    const f = await fixture(); await f.ask();
    const row = await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } });
    await db.passwordReset.update({ where: { userId: f.user.id }, data: { codeDigest: resetDigest(f.user.id, row.generation, '001234') } });
    await f.finish('1234').expect(400);
    await f.finish('001234').expect(200);
    expect(resetDigest(f.user.id, row.generation, '001234')).not.toBe(resetDigest(f.user.id, randomUUID(), '001234'));
  });
  it('uses one generic response, normalizes email, stores only a digest, and limits concurrent sends', async () => {
    const f = await fixture();
    const [known, unknown] = await Promise.all([f.ask(' ' + f.user.email.toUpperCase() + ' '), f.ask(randomUUID() + '@example.test')]);
    expect(known.status).toBe(202); expect(unknown.body).toEqual(known.body);
    const code = f.getCode(); expect(code).toMatch(/^\d{6}$/);
    expect(known.text).not.toContain(code);
    const stored = await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } });
    expect(stored.codeDigest).not.toContain(code); expect(stored.codeDigest).toHaveLength(64);
    await Promise.all(Array.from({ length: 3 }, () => f.ask()));
    expect(sender.mock.calls.filter(call => call[0] === f.user.email)).toHaveLength(1);
    await db.passwordReset.update({ where: { userId: f.user.id }, data: { lastSentAt: new Date(Date.now() - 61000) } });
    await Promise.all(Array.from({ length: 3 }, () => f.ask()));
    expect(sender.mock.calls.filter(call => call[0] === f.user.email)).toHaveLength(2);
    expect((await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } })).sentCount).toBe(2);
  });
  it('changes password once, revokes pre-reset JWTs, and allows login only with the new password', async () => {
    const f = await fixture();
    const token = signToken({ userId: f.user.id, email: f.user.email, role: f.user.role });
    await request(f.app).get('/api/auth/me').set('Authorization', 'Bearer ' + token).expect(200);
    await f.ask().expect(202);
    const code = f.getCode();
    const responses = await Promise.all([f.finish(code), f.finish(code)]);
    expect(responses.map(r => r.status).sort()).toEqual([200, 400]);
    await request(f.app).get('/api/auth/me').set('Authorization', 'Bearer ' + token).expect(401);
    await request(f.app).post('/api/auth/login').send({ email: f.user.email, password: 'old-password' }).expect(401);
    const login = await request(f.app).post('/api/auth/login').send({ email: f.user.email, password: 'new-password' }).expect(200);
    await request(f.app).get('/api/auth/me').set('Authorization', 'Bearer ' + login.body.data.token).expect(200);
  }, 20000);
  it('commits incorrect attempts and blocks the correct code after five errors', async () => {
    const f = await fixture(); await f.ask(); const code = f.getCode();
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) await f.finish(wrong).expect(400);
    expect((await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } })).failedAttempts).toBe(5);
    await f.finish(code).expect(400);
    expect(await bcrypt.compare('old-password', (await db.user.findUniqueOrThrow({ where: { id: f.user.id } })).passwordHash)).toBe(true);
  }, 20000);
  it('rejects expired codes, another account, malformed codes and overlong bcrypt input', async () => {
    const f = await fixture(); await f.ask(); const code = f.getCode();
    await f.finish(code, randomUUID() + '@example.test').expect(400);
    await f.finish('12345').expect(400);
    await f.finish(code, f.user.email, '😀'.repeat(20)).expect(400);
    await db.passwordReset.update({ where: { userId: f.user.id }, data: { expiresAt: new Date(0) } });
    await f.finish(code).expect(400);
  }, 15000);
  it('invalidates the old generation on resend, enforces the hourly cap and keeps it after reset', async () => {
    const f = await fixture(); await f.ask();
    const original = await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } });
    const originalCode = f.getCode();
    for (let i = 0; i < 2; i++) {
      await db.passwordReset.update({ where: { userId: f.user.id }, data: { lastSentAt: new Date(Date.now() - 61000) } });
      await f.ask().expect(202);
      if (i === 0) await f.finish(originalCode).expect(400);
    }
    const latest = await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } });
    expect(latest.generation).not.toBe(original.generation); expect(latest.sentCount).toBe(3);
    await f.finish(f.getCode()).expect(200);
    await db.passwordReset.update({ where: { userId: f.user.id }, data: { lastSentAt: new Date(Date.now() - 61000) } });
    await f.ask().expect(202);
    expect(sender.mock.calls.filter(call => call[0] === f.user.email)).toHaveLength(3);
  });
  it('invalidates failed deliveries without exposing provider details or account existence', async () => {
    const f = await fixture(); const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    sender.mockRejectedValueOnce(new Error('private-provider-diagnostics'));
    const response = await f.ask().expect(202);
    expect(response.text).not.toContain('private-provider');
    expect(log).toHaveBeenCalledWith('Password reset delivery failed'); log.mockRestore();
    expect((await db.passwordReset.findUniqueOrThrow({ where: { userId: f.user.id } })).codeDigest).toBe('');
  });
  it('fails closed when the provider is not configured', async () => {
    config.passwordResetEnabled = false;
    await request(createApp()).post('/api/auth/forgot-password').send({ email: 'fixture@example.test' }).expect(503);
    expect(sender).not.toHaveBeenCalled();
  });
});
