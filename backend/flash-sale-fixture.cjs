const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const db = require('./dist/utils/db').default;
const { signToken } = require('./dist/utils/jwt');

async function main() {
  const [action, path] = process.argv.slice(2);
  const [{ name }] = await db.$queryRaw`SELECT current_database() AS name`;
  if (name !== 'cinespot_flash_test') throw Error('Use a disposable cinespot_flash_test database');
  if (action === 'prepare') {
    const fixture = await db.$transaction(async tx => {
      const movie = await tx.movie.create({ data: { title: 'Flash sale fixture', description: 'Test', durationMin: 90 } });
      const screen = await tx.screen.create({ data: { seats: { create: Array.from({ length: 80 }, (_, i) => ({
        row: String.fromCharCode(65 + Math.floor(i / 10)), number: i % 10 + 1,
      })) } }, include: { seats: true } });
      const seats = screen.seats.map(s => s.id);
      const show = await tx.show.create({ data: {
        movieId: movie.id, screenId: screen.id, price: '100.00',
        startTime: new Date(Date.now() + 3600000), endTime: new Date(Date.now() + 10800000),
        showSeats: { create: seats.map(seatId => ({ seatId })) },
      } });
      const users = Array.from({ length: 500 }, () => ({ id: randomUUID(), email: randomUUID() + '@example.test' }));
      await tx.user.createMany({ data: users.map(user => ({ ...user, name: 'Load fixture', passwordHash: 'unused' })) });
      return { showId: show.id, seats, tokens: users.map(user =>
        signToken({ userId: user.id, email: user.email, role: 'CUSTOMER' })) };
    });
    fs.writeFileSync(path, JSON.stringify(fixture), { mode: 0o600 });
    return;
  }
  if (action !== 'verify') throw Error('Specify prepare or verify');
  const { showId, seats } = JSON.parse(fs.readFileSync(path, 'utf8'));
  const bookings = await db.booking.findMany({ where: { showId }, include: { snapshots: true, seats: true, payment: true } });
  const confirmed = bookings.filter(b => b.status === 'CONFIRMED');
  const sold = confirmed.flatMap(b => b.snapshots.map(s => s.seatId));
  const duplicates = sold.length - new Set(sold).size;
  const invalid = confirmed.filter(b => b.snapshots.length !== 1 || b.seats.length !== 1 ||
    b.seats[0].seatId !== b.snapshots[0].seatId || b.payment?.status !== 'SUCCESS').length;
  console.log(JSON.stringify({ confirmed: confirmed.length, duplicateConfirmedSeatSales: duplicates, invalidConfirmedBookings: invalid }));
  if (confirmed.length !== seats.length || bookings.length !== seats.length || duplicates || invalid) {
    throw Error('Flash-sale database invariant failed');
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => db.$disconnect());
