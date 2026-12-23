import { useEffect, useState } from 'react';
import type { DeskProps } from '../AdminDashboard';
import { apiRequest } from '../../api/client';
import type { SeatInfo } from '../../types';
import { SeatMap } from '../../components/SeatMap';

interface Report {
  totalSeats:number; bookedCount:number; heldCount:number; availableCount:number;
  totalRevenue:string; simulatedRevenue:string;
  bookings:{id:string; customerName:string; customerEmail:string; seats:string[]; totalAmount:string; bookedAt:string}[];
}

export function Reports({movies, refresh}: DeskProps) {
  const [film, setFilm] = useState('');
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [removing,setRemoving] = useState(false);
  const shows = movies.filter(m => !film || m.id === film)
    .flatMap(m => m.shows.map(s => ({...s, title:m.title})))
    .sort((a,b)=>Date.parse(a.startTime)-Date.parse(b.startTime));
  const show = shows.find(s => s.id === selected) ?? shows[0];
  async function remove() {
    if (!show || !window.confirm('Delete this screening of '+show.title+'?')) return;
    setRemoving(true);
    const res = await apiRequest('/shows/'+show.id,{method:'DELETE'});
    if (res.success) refresh();
    else setError(res.error?.message || 'Could not delete show.');
    setRemoving(false);
  }
  return <div className="desk-columns">
    <aside>
      <h2>Upcoming shows</h2>
      <label>Filter by movie<select value={film} onChange={e=>{setFilm(e.target.value);setSelected('');setError('');}}>
        <option value="">All movies</option>
        {movies.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}
      </select></label>
      <div className="desk-list">{shows.map(s=>
        <button key={s.id} aria-pressed={s.id===show.id} onClick={()=>{setSelected(s.id);setError('');}}>
          <strong>{s.title}</strong>
          <span>{new Date(s.startTime).toLocaleString('en-IN',{timeZone:s.screen.timeZone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})}</span>
          <span>{s.screen.name}</span>
        </button>)}</div>
    </aside>
    {show ? <section>
      <small>{show.screen.name}</small>
      <h2>{show.title}</h2>
      <p>{new Date(show.startTime).toLocaleString('en-IN',{ timeZone:show.screen.timeZone,dateStyle:'full',timeStyle:'short' })} · {show.screen.timeZone}</p>
      <Snapshot key={show.id} id={show.id} zone={show.screen.timeZone} movies={movies}/>
      {error && <p role="alert">{error}</p>}
      {!show.screen.name.startsWith('Demo screen · ') && <button className="danger" disabled={removing} onClick={remove}>Delete show</button>}
    </section> : <section>No upcoming shows for this selection.</section>}
  </div>;
}

function Snapshot({id,zone,movies}: {id:string;zone:string;movies:DeskProps['movies']}) {
  const [report,setReport] = useState<Report>();
  const [seats,setSeats] = useState<SeatInfo[]>();
  const [error,setError] = useState('');
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    setReport(undefined);
    setSeats(undefined);
    void apiRequest<Report>('/shows/'+id+'/occupancy',{signal}).then(res=>{
      if (signal.aborted) return;
      if (res.success && res.data) setReport(res.data);
      else setError(res.error?.message || 'Could not load report.');
    });
    void apiRequest<{seats:SeatInfo[]}>('/shows/'+id+'/seats',{signal}).then(res=>{
      if (!signal.aborted) setSeats(res.data?.seats ?? []);
    });
    return ()=>controller.abort();
  },[id,retry,movies]);
  const again = <button onClick={()=>setRetry(retry+1)}>Retry</button>;
  if (error) return <p role="alert">{error} {again}</p>;
  if (!report) return <p role="status">Loading report…</p>;
  const {totalSeats, bookedCount, heldCount, availableCount} = report;
  const counts = [['Booked',bookedCount],['Held',heldCount],['Available',availableCount]] as const;
  return <>
    <dl className="desk-metrics">
      <div><dt>Net revenue</dt><dd>₹{report.totalRevenue}</dd></div>
      <div><dt>Simulated net</dt><dd>₹{report.simulatedRevenue}</dd></div>
      <div><dt>Occupancy</dt><dd>{totalSeats ? Number((100*bookedCount/totalSeats).toFixed(1))+'%' : '—'}</dd></div>
    </dl>
    <h3>Seat allocation · {totalSeats} seats</h3>
    <div className="desk-bar" aria-hidden="true">{counts.map(([name,n])=><span key={name} style={{flex:n}}/>)}</div>
    <div className="desk-key">{counts.map(([name,n])=><span key={name}>{name} {n}</span>)}</div>
    <details><summary>Seat map</summary>
      {seats?.length ? <SeatMap readOnly seats={seats} selectedSeatIds={[]} onToggleSeat={()=>{}}/> :
        seats ? <p>Seat map unavailable. {again}</p> : <p>Loading…</p>}
    </details>
    <details><summary>Confirmed bookings ({report.bookings.length})</summary>
      {report.bookings.map(b=><div className="desk-record" key={b.id}>
        <strong>{b.customerName} · ₹{b.totalAmount}</strong>
        <p>{b.customerEmail} · {b.seats.join(', ')}</p>
        <p>{new Date(b.bookedAt).toLocaleString('en-IN',{timeZone:zone})} · {b.id}</p>
      </div>)}
    </details>
  </>;
}
