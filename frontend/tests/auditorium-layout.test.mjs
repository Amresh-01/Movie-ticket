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

test('suggests adjacent available seats near the centre without crossing aisles or gaps', async () => {
  const { suggestSeats } = await import('../src/components/auditoriumLayout.ts');
  const seats = Array.from({length:80}, (_,i) => ({
    row:'ABCDEFGH'[Math.floor(i/10)], number:i%10+1, status:'AVAILABLE', seatId:String(i)
  }));
  assert.deepEqual(suggestSeats([...seats].reverse(),2).map(s=>s.seatId), ['53','54']);
  assert.deepEqual(suggestSeats(seats,6), []);
  for (const status of ['HELD','BOOKED','HELD_BY_YOU']) {
    const blocked = seats.map(s => s.number===4 || s.number===7 ? {...s,status} : s);
    assert.deepEqual(suggestSeats(blocked,4), []);
  }
  assert.deepEqual(suggestSeats([1,3,4,6].map(number=>({...seats[0],number})),2), []);
  assert.deepEqual(suggestSeats(seats,7), []);
  assert.deepEqual(suggestSeats([],1), []);
});
