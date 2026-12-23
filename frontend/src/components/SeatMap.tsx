import type { SeatInfo } from '../types';
import { SeatLegend, seatState, seatStates } from './SeatLegend';
interface Props {
  seats: SeatInfo[]; selectedSeatIds: string[]; onToggleSeat: (id: string) => void;
  readOnly?: boolean; maxSelectable?: number; onPreviewSeatIn3D?: (seat: SeatInfo) => void; inspectedSeatId?: string | null;
}
export function SeatMap({ seats, selectedSeatIds, onToggleSeat, readOnly, maxSelectable = 6 }: Props) {
  const rows = [...new Set(seats.map(seat => seat.row))].sort((a,b) => a.localeCompare(b, undefined, {numeric:true}));
  const numbers = [...new Set(seats.map(seat => seat.number))].sort((a,b) => a-b);
  const split = Math.ceil(numbers.length / 2);
  return <section aria-label="Seat map">
    {!readOnly && <p className="cinema-state">Choose up to {maxSelectable} seats. Swipe the map to see the full row.</p>}
    <div className="cinema-screen-container"><div className="cinema-screen-arc" /><span className="cinema-screen-label">Screen</span></div>
    <div className="seat-grid">{rows.map(row => <div className="seat-row" key={row}>
      <span className="seat-row-label">{row}</span>
      {numbers.map((number, index) => {
        const seat = seats.find(item => item.row === row && item.number === number);
        if (!seat) return <span className="seat-gap" key={number} aria-hidden="true" style={{ marginLeft: index === split ? 22 : 0 }} />;
        const state = seatState(seat, selectedSeatIds);
        const unavailable = seat.status === 'BOOKED' || seat.status === 'HELD';
        const limit = selectedSeatIds.length >= maxSelectable && !selectedSeatIds.includes(seat.seatId);
        return <button key={number} className={'seat-btn ' + state.toLowerCase()}
          style={{ marginLeft: index === split ? 22 : 0, background: seatStates.find(item => item.state === state)!.color, color: state === 'BOOKED' || state === 'AVAILABLE' ? '#f5eee3' : '#141210' }}
          disabled={readOnly || unavailable || limit} aria-pressed={state === 'SELECTED'}
          aria-label={'Seat ' + row + number + ', ' + seatStates.find(item => item.state === state)!.label}
          onClick={() => onToggleSeat(seat.seatId)}>{number}<small aria-hidden="true">{seatStates.find(item => item.state === state)!.symbol}</small></button>;
      })}
      <span className="seat-row-label">{row}</span>
    </div>)}</div>
    <SeatLegend />
  </section>;
}
