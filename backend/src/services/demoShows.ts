import { Temporal } from '@js-temporal/polyfill';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import db from '../utils/db';

export const demoPrefix = 'Demo screen · ';
const zone = 'Asia/Kolkata';

// The opt-in command creates dedicated screens keyed by movie ID. Server
// refreshes only enrolled movies, never a regular auditorium.
export async function refreshDemoShows(now = new Date(), enroll: string[] = []) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(73841062)`;
    const existing = await tx.screen.findMany({
      where: { name: { startsWith: demoPrefix }, timeZone: zone }, select: { id: true },
    });
    if (!existing.length && !enroll.length) return 0;
    const movies = await tx.movie.findMany({
      where: { isActive: true, id: { in: [...existing.map(s => s.id), ...enroll] } },
      select: { id: true, title: true, durationMin: true },
    });
    const screens = movies.filter(m => enroll.includes(m.id) && !existing.some(s => s.id === m.id));
    if (screens.length) {
      await tx.screen.createMany({ data: screens.map(m => ({
        id: m.id, name: demoPrefix + m.title, timeZone: zone,
      })) });
      await tx.seat.createMany({ data: screens.flatMap(m => Array.from({ length: 80 }, (_, i) => ({
        screenId: m.id, row: String.fromCharCode(65 + Math.floor(i / 10)), number: i % 10 + 1,
      }))) });
    }
    if (!movies.length) return 0;
    const ids = movies.map(m => m.id);
    const upcoming = await tx.show.findMany({
      where: { screenId: { in: ids }, startTime: { gt: now } },
      select: { screenId: true, startTime: true },
    });
    const occupied = new Set(upcoming.map(s => s.screenId + ':' + s.startTime.getTime()));
    const today = Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(zone).toPlainDate();
    const shows: Prisma.ShowCreateManyInput[] = [];
    for (const movie of movies) {
      if (movie.durationMin <= 0 || movie.durationMin + 15 > 300) continue;
      for (let day = 0; day < 7; day++) {
        for (const hour of [14, 19]) {
          const start = today.add({ days: day }).toZonedDateTime({ timeZone: zone, plainTime: { hour } });
          if (start.epochMilliseconds <= now.getTime() || occupied.has(movie.id + ':' + start.epochMilliseconds)) continue;
          shows.push({ id: randomUUID(), screenId: movie.id, movieId: movie.id, price: '150.00',
            startTime: new Date(start.epochMilliseconds),
            endTime: new Date(start.add({ minutes: movie.durationMin + 15 }).epochMilliseconds) });
        }
      }
    }
    if (!shows.length) return 0;
    // PostgreSQL's screen exclusion constraint also protects concurrent inserts.
    const inserted = await tx.show.createManyAndReturn({ data: shows, skipDuplicates: true, select: { id: true } });
    if (inserted.length) {
      const count = await tx.$executeRaw`
        INSERT INTO "ShowSeat" ("id","showId","seatId","updatedAt")
        SELECT gen_random_uuid()::text, s.id, seat.id, NOW()
        FROM "Show" s JOIN "Seat" seat ON seat."screenId" = s."screenId"
        WHERE s.id IN (${Prisma.join(inserted.map(s => s.id))})`;
      if (count !== inserted.length * 80) throw new Error('Incomplete demo layout');
    }
    return inserted.length;
  }, { timeout: 30000 });
}
