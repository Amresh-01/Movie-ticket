import './SeatSuggestion.css';
import { useState } from 'react';
import type { SeatInfo } from '../types';
import { suggestSeats } from './auditoriumLayout';

export function SeatSuggestion({ seats, onChoose }: {
  seats: SeatInfo[];
  onChoose: (ids: string[]) => void;
}) {
  const [count, setCount] = useState(2);
  const group = suggestSeats(seats, count);
  return <div className="seat-suggestion">
    <label>Party size
      <select value={count} onChange={event => setCount(Number(event.target.value))}>
        {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
    <div role="status">
      {group.length ? <button className="btn btn-outline" onClick={() => onChoose(group.map(s => s.seatId))}>
        Select {group.map(s => s.row + s.number).join(', ')}
      </button> : count === 1 ? 'No seats available.' : 'No seats together. Choose separately on the map.'}
    </div>
  </div>;
}
