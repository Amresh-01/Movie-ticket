import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { Role } from '@prisma/client';
import { createApp } from '../src/app';
import prisma from '../src/utils/db';
import { signToken } from '../src/utils/jwt';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('API security defaults', () => {
  it('rejects incomplete enabled password reset configuration at boot', async () => {
    vi.stubEnv('PASSWORD_RESET_ENABLED', 'true');
    vi.stubEnv('GOOGLE_REFRESH_TOKEN', '');
    vi.resetModules();
    await expect(import('../src/config/env')).rejects.toThrow('Password reset requires Gmail OAuth credentials');
  });
  it.each(['JWT_SECRET', 'DATABASE_URL', 'CORS_ALLOWED_ORIGINS'])(
    'fails to load configuration when %s is missing',
    async (name) => {
      vi.stubEnv(name, '');
      vi.resetModules();
      await expect(import('../src/config/env')).rejects.toThrow(
        `Missing required environment variable: ${name}`,
      );
    },
  );

  it('sends security headers and permits only configured origins', async () => {
    const app = createApp();
    const path = '/api/health';
    await request(app).get(path).set('Origin', 'http://localhost:5173')
      .expect(200)
      .expect('Access-Control-Allow-Origin', 'http://localhost:5173')
      .expect('X-Content-Type-Options', 'nosniff');

    const blocked = await request(app).get(path).set('Origin', 'https://unlisted.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('rate limits auth requests by IP', async () => {
    const app = createApp();
    for (let index = 0; index < 30; index++) {
      await request(app).post('/api/auth/login').send({}).expect(400);
    }
    await request(app).post('/api/auth/login').send({}).expect(429);
  });

  it('rate limits hold requests by authenticated account', async () => {
    const app = createApp();
    const database = await prisma.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    expect(database[0].name).toBe('cinespot_test');
    const first = await prisma.user.create({ data: { email: `rate-first-${Date.now()}@example.test`, name: 'Rate fixture', passwordHash: 'unused' } });
    const second = await prisma.user.create({ data: { email: `rate-second-${Date.now()}@example.test`, name: 'Rate fixture', passwordHash: 'unused' } });
    const token = (userId: string) => signToken({ userId, email: 'test@example.com', role: Role.CUSTOMER });
    const hold = (userId: string) => request(app).post('/api/shows/test/hold')
      .set('Authorization', `Bearer ${token(userId)}`).send({ seatIds: [] });

    for (let index = 0; index < 12; index++) {
      await hold(first.id).expect(400);
    }
    await hold(first.id).expect(429);
    await hold(second.id).expect(400);
  });

  it('logs unexpected errors and returns a generic response', async () => {
    const failure = new Error('internal database details');
    vi.spyOn(prisma.movie, 'findMany').mockRejectedValueOnce(failure);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await request(createApp()).get('/api/movies').expect(500);
    expect(response.body.error.message).toBe('Internal Server Error');
    expect(response.text).not.toContain(failure.message);
    expect(log).toHaveBeenCalledWith('Unhandled Server Error:', failure);
  });
});

it('returns the same error envelope for missing routes and malformed JSON', async () => {
  const app = createApp();
  const missing = await request(app).get('/api/unknown').expect(404);
  expect(missing.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  const malformed = await request(app).post('/api/auth/login')
    .set('Content-Type', 'application/json').send('{').expect(400);
  expect(malformed.body).toMatchObject({ success: false, error: { code: 'INVALID_JSON' } });
});
