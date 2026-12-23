import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { expireHolds } from '../src/services/availability';
import { randomUUID } from 'node:crypto';
import { Role } from '@prisma/client';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import db from '../src/utils/db';
import { signToken } from '../src/utils/jwt';

const app = createApp();
const hour = 3600000;
async function account(role: Role = Role.CUSTOMER) {
  const user = await db.user.create({ data: {
    name: 'Test', email: randomUUID() + '@example.test', passwordHash: 'unused', role,
  } });
  return 'Bearer ' + signToken({ userId: user.id, email: user.email, role });
}

async function fixture() {
  const movie = await db.movie.create({ data: { title: 'Test', description: 'Fixture', durationMin: 90 } });
  const screen = await db.screen.create({ data: { seats: { create: { row: 'A', number: 1 } } }, include: { seats: true } });
  const seatId = screen.seats[0].id;
  const show = await db.show.create({ data: {
    movieId: movie.id, screenId: screen.id, startTime: new Date(Date.now() + 4 * hour),
    endTime: new Date(Date.now() + 6 * hour), price: 100, showSeats: { create: { seatId } },
  } });
  const token = await account();
  const hold = (auth = token) => request(app).post('/api/shows/' + show.id + '/hold')
    .set('Authorization', auth).send({ seatIds: [seatId] });
  const action = (id: string, verb: string) => request(app).post('/api/bookings/' + id + '/' + verb)
    .set('Authorization', token).send(verb === 'pay' ? { status: 'SUCCESS' } : {});
  const reserve = async (): Promise<string> => (await hold().expect(201)).body.data.bookingId;
  return { show, hold, action, reserve, token };
}

// A separate PostgreSQL transaction blocks both writers after their initial reads.
// Release only when PostgreSQL reports both writes waiting, or fail on timeout.
async function contend<T>(lock: string, writePattern: string, work: () => Promise<T>) {
  let result!: Promise<T>;
  await db.$transaction(async tx => {
    await tx.$executeRawUnsafe(lock);
    result = work();
    result.catch(() => {});
    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
      const rows = await tx.$queryRaw<Array<{ n: bigint }>>`SELECT count(*) AS n FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE ${writePattern}`;
      if (Number(rows[0].n) >= 2) return;
      await new Promise(resolve => setTimeout(resolve, 20));
      await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
    }
    throw Error('Both concurrent requests did not reach the database barrier');
  }, { timeout: 9500 });
  return result;
}

// Assert the precise observed defect. Unexpected success also requires review.
// Transport, fixture and database failures remain ordinary test failures.
describe('PostgreSQL booking invariants', () => {
  beforeAll(async () => {
    const rows = await db.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    expect(rows[0].name).toBe('cinespot_test');
  });
  afterAll(() => db.$disconnect());

  it('50 authenticated customers contend for one seat', async () => {
    const f = await fixture();
    const tokens = await Promise.all(Array.from({ length: 50 }, () => account()));
    const responses = await Promise.all(tokens.map(t => f.hold(t)));
    expect(responses.filter(r => r.status === 201)).toHaveLength(1);
    expect(responses.filter(r => r.status === 409)).toHaveLength(49);
    const winner = responses.find(r => r.status === 201)!.body.data.bookingId;
    expect(await db.booking.count({ where: { showId: f.show.id } })).toBe(1);
    expect(await db.showSeat.count({ where: { showId: f.show.id, heldBookingId: winner } })).toBe(1);
  }, 30000);

  it('expired payment commits cleanup and permits rebooking', async () => {
    const f = await fixture();
    const id = await f.reserve();
    const past = new Date(Date.now() - hour);
    await db.booking.update({ where: { id }, data: { holdExpiresAt: past } });
    await db.showSeat.updateMany({ where: { heldBookingId: id }, data: { heldUntil: past } });
    await f.action(id, 'pay').expect(410);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe('EXPIRED');
    await f.hold(await account()).expect(201);
  });

  it('seat maps include the configured screen and venue zone', async () => {
    const f = await fixture();
    const screen = await db.screen.findUniqueOrThrow({ where: { id: f.show.screenId } });
    const response = await request(app).get('/api/shows/' + f.show.id + '/seats').expect(200);
    expect(response.body.data.show.screenName).toBe(screen.name);
    expect(response.body.data.show.timeZone).toBe(screen.timeZone);
    expect(response.body.data.seats).toHaveLength(1);
  });

  it('released booking cannot be paid', async () => {
    const f = await fixture();
    const id = await f.reserve();
    await f.action(id, 'release').expect(200);
    await f.action(id, 'pay').expect(409);
    expect(await db.showSeat.count({ where: { bookingId: id } })).toBe(0);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe('RELEASED');
  });

  it('payment after showtime expires the hold', async () => {
    const f = await fixture();
    const id = await f.reserve();
    await db.show.update({ where: { id: f.show.id }, data: { startTime: new Date(Date.now() - hour) } });
    await f.action(id, 'pay').expect(410);
  });

  it('concurrent pay and release have one winner', async () => {
    const f = await fixture();
    const id = await f.reserve();
    const responses = await contend('LOCK TABLE "Booking" IN EXCLUSIVE MODE', 'SELECT id FROM "Booking"%', () =>
      Promise.all([f.action(id, 'pay'), f.action(id, 'release')]));
    expect(responses.map(r => r.status).sort()).toEqual([200, 409]);
    const paid = responses[0].status === 200;
    expect(await db.showSeat.count({ where: { bookingId: id } })).toBe(paid ? 1 : 0);
    expect(await db.payment.count({ where: { bookingId: id } })).toBe(paid ? 1 : 0);
  }, 15000);

  it('reports exact simulated net and records one refund on cancellation', async () => {
    const f = await fixture();
    const admin = await account(Role.ADMIN);
    const report = async () => (await request(app).get('/api/shows/' + f.show.id + '/occupancy')
      .set('Authorization', admin).expect(200)).body.data;
    await db.show.update({ where: { id: f.show.id }, data: { price: '0.10' } });
    const first = await db.showSeat.findFirstOrThrow({ where: { showId: f.show.id } });
    const seatIds = [first.seatId];
    for (const number of [2, 3]) {
      const seat = await db.seat.create({ data: { screenId: f.show.screenId, row: 'A', number } });
      await db.showSeat.create({ data: { showId: f.show.id, seatId: seat.id } });
      seatIds.push(seat.id);
    }
    const held = await request(app).post('/api/shows/' + f.show.id + '/hold')
      .set('Authorization', f.token).send({ seatIds }).expect(201);
    expect(held.body.data.totalAmount).toBe('0.30');
    const id = held.body.data.bookingId;
    await request(app).post('/api/bookings/' + id + '/pay').set('Authorization', f.token)
      .send({ status: 'FAILED' }).expect(200);
    expect((await report()).simulatedRevenue).toBe('0.00');
    await f.action(id, 'pay').expect(200);
    await db.show.update({ where: { id: f.show.id }, data: { price: 80 } });
    expect(await report()).toMatchObject({ totalRevenue: '0.00', simulatedRevenue: '0.30' });
    await f.action(id, 'cancel').expect(200);
    await f.action(id, 'cancel').expect(400);
    expect((await report()).simulatedRevenue).toBe('0.00');
    const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: id }, include: { refund: true } });
    expect(payment.refund?.amount.toFixed(2)).toBe('0.30');
  });

  it('counts only recorded provider payments and subtracts recorded refunds', async () => {
    const f = await fixture();
    const admin = await account(Role.ADMIN);
    const id = await f.reserve();
    await db.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
    const net = async () => (await request(app).get('/api/shows/' + f.show.id + '/occupancy')
      .set('Authorization', admin).expect(200)).body.data.totalRevenue;
    expect(await net()).toBe('0.00');
    const payment = await db.payment.create({ data: { bookingId: id, source: 'PROVIDER', status: 'SUCCESS', amount: '12.30' } });
    expect(await net()).toBe('12.30');
    await db.refund.create({ data: { paymentId: payment.id, amount: '1.25' } });
    expect(await net()).toBe('11.05');
  });

  it('sweepers reclaim abandoned holds concurrently', async () => {
    const f = await fixture();
    const id = await f.reserve();
    await db.booking.update({ where: { id }, data: { holdExpiresAt: new Date(0) } });
    await Promise.all([expireHolds(f.show.id), expireHolds(f.show.id)]);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe('EXPIRED');
    await f.hold().expect(201);
  });

  it('replays simultaneous payment retries and rejects conflicting key reuse', async () => {
    const f = await fixture();
    const id = await f.reserve();
    const pay = (status: string) => request(app).post('/api/bookings/' + id + '/pay')
      .set('Authorization', f.token).set('Idempotency-Key', 'attempt-one').send({ status });
    const results = await Promise.all([pay('SUCCESS').expect(200), pay('SUCCESS').expect(200)]);
    expect(results[0].body).toEqual(results[1].body);
    await pay('FAILED').expect(409);
    expect(await db.payment.count({ where: { bookingId: id } })).toBe(1);
  });

  it('simultaneous overlapping shows have exactly one winner', async () => {
    const f = await fixture();
    const admin = await account(Role.ADMIN);
    const schedule = () => request(app).post('/api/shows').set('Authorization', admin).send({
      movieId: f.show.movieId, screenId: f.show.screenId, startTime: new Date(f.show.endTime.getTime() + hour).toISOString(), price: 100,
    });
    const responses = await contend('LOCK TABLE "Show" IN SHARE MODE', '%INSERT INTO "Show"%', () =>
      Promise.all([schedule(), schedule()]));
    expect(responses.map(r => r.status).sort()).toEqual([201, 409]);
    expect(responses.find(r => r.status === 409)!.body.error.code).toBe('SHOW_SCHEDULE_CONFLICT');
    expect(await db.show.count({ where: { screenId: f.show.screenId } })).toBe(2);
  }, 15000);

  it('schedules at the cleaning boundary and allows simultaneous shows on different screens', async () => {
    const f = await fixture();
    const admin = await account(Role.ADMIN);
    const other = await db.screen.create({ data: {} });
    const startTime = f.show.endTime.toISOString();
    for (const screenId of [f.show.screenId, other.id]) {
      await request(app).post('/api/shows').set('Authorization', admin)
        .send({ screenId, movieId: f.show.movieId, startTime, price: 100 }).expect(201);
    }
  });

  it('interprets wall time in the configured venue zone and rejects DST gaps and folds', async () => {
    const f = await fixture();
    const admin = await account(Role.ADMIN);
    const screen = await db.screen.create({ data: { timeZone: 'America/New_York' } });
    const schedule = (wallTime: string, timeZone = screen.timeZone) =>
      request(app).post('/api/shows').set('Authorization', admin)
        .send({ movieId: f.show.movieId, screenId: screen.id, wallTime, timeZone, price: 100 });
    const year = new Date().getUTCFullYear() + 1;
    const firstSunday = (month: number) => 1 + (7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7;
    const spring = String(firstSunday(2) + 7).padStart(2, '0');
    const autumn = String(firstSunday(10)).padStart(2, '0');
    expect((await schedule(year + '-03-' + spring + 'T02:30').expect(400)).body.error.code).toBe('INVALID_VENUE_TIME');
    expect((await schedule(year + '-11-' + autumn + 'T01:30').expect(400)).body.error.code).toBe('INVALID_VENUE_TIME');
    await schedule(year + '-01-15T19:30', 'Asia/Kolkata').expect(400);
    const result = await schedule(year + '-01-15T19:30').expect(201);
    expect(result.body.data.show.startTime).toBe(year + '-01-16T00:30:00.000Z');
  });

  it('cancellation preserves historical seat labels', async () => {
    const f = await fixture();
    const id = await f.reserve();
    await f.action(id, 'pay').expect(200);
    await f.action(id, 'cancel').expect(200);
    const history = await request(app).get('/api/bookings/my').set('Authorization', f.token).expect(200);
    expect(history.body.data.bookings.find((b: { id: string }) => b.id === id).seats).toEqual(['A1']);
  });

  it.each([
    { offset: 0, status: 200 },
    { offset: -1, status: 400 },
  ])('cancellation two hours before showtime, offset $offset ms', async ({ offset, status }) => {
    const f = await fixture();
    const id = await f.reserve();
    await f.action(id, 'pay').expect(200);
    const now = Date.now();
    await db.show.update({ where: { id: f.show.id }, data: { startTime: new Date(now + 2 * hour + offset) } });
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(now);
      await f.action(id, 'cancel').expect(status);
    } finally {
      vi.useRealTimers();
    }
  });
  it('enforces customer ownership, admin role and the cancellation window', async () => {
    const f = await fixture();
    const id = await f.reserve();
    await request(app).post('/api/bookings/' + id + '/release').set('Authorization', await account()).expect(403);
    const occupancy = '/api/shows/' + f.show.id + '/occupancy';
    await request(app).get(occupancy).set('Authorization', f.token).expect(403);
    await request(app).get(occupancy).set('Authorization', await account(Role.ADMIN)).expect(200);
    await f.action(id, 'pay').expect(200);
    await db.show.update({ where: { id: f.show.id }, data: { startTime: new Date(Date.now() + hour) } });
    expect((await f.action(id, 'cancel').expect(400)).body.error.code).toBe('CANCELLATION_DEADLINE_PASSED');
  });
});

it('ticket pass is owner-only, admin verified and revoked on cancellation', async () => {
  const f = await fixture();
  const id = await f.reserve();
  const issue = (token: string) => request(app).get('/api/bookings/' + id + '/ticket').set('Authorization', token);
  await issue(f.token).expect(409);
  await f.action(id, 'pay').expect(200);
  await issue(await account()).expect(404);
  const { body: { data } } = await issue(f.token).expect(200);
  expect(Buffer.from(data.pdf, 'base64').subarray(0, 5).toString()).toBe('%PDF-');
  const image = PNG.sync.read(Buffer.from(data.png, 'base64'));
  const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height);
  expect(decoded?.data).toBe('http://localhost:5173/verify-ticket#' + data.code);
  const staff = await account(Role.ADMIN);
  const verify = (token: string, code: string) => request(app).post('/api/tickets/verify')
    .set('Authorization', token).send({ code });
  await verify(f.token, data.code).expect(403);
  await verify(staff, data.code + 'x').expect(400);
  expect((await verify(staff, data.code).expect(200)).body.data.seats).toEqual(['A1']);
  await f.action(id, 'cancel').expect(200);
  await verify(staff, data.code).expect(409);
  await issue(f.token).expect(409);
});

it('ticket email attaches a PDF once across a payment replay', async () => {
  const { config } = await import('../src/config/env');
  const saved = { ...config };
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: 'fixture', expires_in: 3600 })))
    .mockResolvedValueOnce(new Response('{}'));
  vi.stubGlobal('fetch', fetcher);
  Object.assign(config, { ticketEmailEnabled: true, emailFromAddress: 'sender@example.test',
    googleClientId: 'test', googleClientSecret: 'test', googleRefreshToken: 'test' });
  try {
    const f = await fixture();
    const id = await f.reserve();
    const pay = () => f.action(id, 'pay').set('Idempotency-Key', 'mail-once').expect(200);
    await pay();
    await pay();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2), { timeout: 3000 });
    const mime = Buffer.from(JSON.parse(fetcher.mock.calls[1][1].body).raw, 'base64url').toString();
    expect(mime).toContain('Content-Type: application/pdf');
    expect(mime).toContain('JVBERi');
    expect(mime).toMatch(/To: [a-f0-9-]+@example.test/);
  } finally {
    Object.assign(config, saved);
    vi.unstubAllGlobals();
  }
});
