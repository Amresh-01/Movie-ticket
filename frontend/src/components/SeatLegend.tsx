import type { SeatInfo } from '../types';

export type SeatState = 'AVAILABLE' | 'SELECTED' | 'HELD' | 'HELD_BY_YOU' | 'BOOKED';
export const seatStates: { state: SeatState; label: string; color: string; symbol: string }[] = [
  { state: 'AVAILABLE', label: 'Available', color: '#785a45', symbol: '○' },
  { state: 'SELECTED', label: 'Selected', color: '#f0c088', symbol: '✓' },
  { state: 'HELD', label: 'Held', color: '#c89242', symbol: '◷' },
  { state: 'HELD_BY_YOU', label: 'Your hold', color: '#60a681', symbol: '✓' },
  { state: 'BOOKED', label: 'Booked', color: '#49433e', symbol: '×' },
];
export function seatState(seat: SeatInfo, selected: string[]): SeatState {
  return seat.status === 'AVAILABLE' && selected.includes(seat.seatId) ? 'SELECTED' : seat.status;
}
export function SeatLegend() {
  return <ul className="seat-legend" aria-label="Seat states">{seatStates.map(item =>
    <li key={item.state}><span style={{ background: item.color, color: item.state === 'AVAILABLE' || item.state === 'BOOKED' ? '#fff4e6' : '#141210' }} aria-hidden="true">{item.symbol}</span>{item.label}</li>)}</ul>;
}
