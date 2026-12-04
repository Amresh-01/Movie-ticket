import { Prisma } from '@prisma/client';
import db from '../utils/db';

export function availability(seat: { bookingId: string | null; heldUntil: Date | null }, now: Date) {
  if (seat.bookingId) return 'BOOKED';
  return seat.heldUntil && seat.heldUntil > now ? 'HELD' : 'AVAILABLE';
}

export async function lockBooking(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id=${id} FOR UPDATE`;
}

export async function expire(tx: Prisma.TransactionClient, id: string) {
  const changed = await tx.booking.updateMany({ where: { id, status: 'HELD' }, data: { status: 'EXPIRED' } });
  if (changed.count) await tx.showSeat.updateMany({
    where: { heldBookingId: id }, data: { heldBookingId: null, heldByUserId: null, heldUntil: null },
  });
}

export async function expireHolds(showId?: string) {
  const rows = await db.booking.findMany({
    where: { status: 'HELD', holdExpiresAt: { lte: new Date() }, showId },
    select: { id: true }, orderBy: { holdExpiresAt: 'asc' }, take: 100,
  });
  for (const row of rows) await db.$transaction(async tx => {
    await lockBooking(tx, row.id);
    await expire(tx, row.id);
  });
}
