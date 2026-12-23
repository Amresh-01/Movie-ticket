import type { SeatInfo } from '../types';
export interface AuditoriumSeat extends SeatInfo { x: number; y: number; z: number }
export function auditoriumLayout(seats: SeatInfo[]): AuditoriumSeat[] {
  const rows = [...new Set(seats.map(seat => seat.row))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const numbers = [...new Set(seats.map(seat => seat.number))].sort((a, b) => a - b);
  const split = Math.ceil(numbers.length / 2);
  return seats.map(seat => {
    const row = rows.indexOf(seat.row);
    const column = numbers.indexOf(seat.number);
    const x = column < split ? -.8 - (split - 1 - column) * .8 : .8 + (column - split) * .8;
    return { ...seat, x, y: row * .35 + .05, z: -4.5 + row * 1.35 };
  });
}

// Prefer the centre line, two thirds of the way back. Rank in seat and row units.
export function suggestSeats(seats: SeatInfo[], count: number): AuditoriumSeat[] {
  if (!Number.isInteger(count) || count < 1 || count > 6 || !seats.length) return [];
  const layout = auditoriumLayout(seats).sort((a, b) => a.z - b.z || a.x - b.x);
  const front = layout[0].z;
  const target = front + (layout[layout.length - 1].z - front) * 2 / 3;
  let best: AuditoriumSeat[] = [];
  let score = Infinity;
  for (let i = 0; i <= layout.length - count; i++) {
    const first = layout[i];
    const group = layout.slice(i, i + count);
    if (!group.every((seat, offset) => seat.status === 'AVAILABLE'
      && seat.row === first.row && seat.number === first.number + offset
      && Math.sign(seat.x) === Math.sign(first.x))) continue;
    const centre = (first.x + group[count - 1].x) / 2;
    const distance = Math.hypot(centre / .8, (first.z - target) / 1.35);
    if (distance < score) {
      score = distance;
      best = group;
    }
  }
  return best;
}
