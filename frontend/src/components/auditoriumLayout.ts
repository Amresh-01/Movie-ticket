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
