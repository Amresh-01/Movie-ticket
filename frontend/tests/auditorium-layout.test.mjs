import assert from 'node:assert/strict';
import test from 'node:test';
import { auditoriumLayout } from '../src/components/auditoriumLayout.ts';

test('positions only API seats, preserving IDs, row ordering and the central aisle', () => {
  const seats = [
    { seatId: 'rear-right', row: 'B', number: 8 },
    { seatId: 'front-left', row: 'A', number: 2 },
    { seatId: 'front-right', row: 'A', number: 8 },
  ];
  const layout = auditoriumLayout(seats);
  assert.equal(layout.length, seats.length);
  assert.deepEqual(layout.map(seat => seat.seatId), seats.map(seat => seat.seatId));
  assert.equal(layout[0].x, layout[2].x);
  assert.ok(layout[0].z > layout[2].z);
  assert.ok(layout[0].y > layout[2].y);
  assert.ok(layout[1].x < 0);
  assert.ok(layout[2].x > 0);
  assert.equal(new Set(layout.map(seat => [seat.x, seat.y, seat.z].join(','))).size, seats.length);
});
