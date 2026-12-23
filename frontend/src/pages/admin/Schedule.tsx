import { useState, useEffect, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import type { DeskProps } from '../AdminDashboard';
import { apiRequest } from '../../api/client';

interface Screen { id: string; name: string; timeZone: string }

export function Schedule({ movies, refresh }: DeskProps) {
  const [screens, setScreens] = useState<Screen[]>([]);
  const [retry, setRetry] = useState(0);
  const [screenError, setScreenError] = useState('');
  const [movieId, setMovie] = useState('');
  const [screenId, setScreen] = useState('');
  const [price, setPrice] = useState('');
  const [times, setTimes] = useState(['']);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);
  const active = movies.filter(m => m.isActive);
  const film = active.find(m => m.id === movieId) ?? (!movieId ? active[0] : undefined);
  const screen = screens.find(s => s.id === screenId) ?? screens[0];

  useEffect(() => {
    const controller = new AbortController();
    setScreenError('');
    void apiRequest<{ screens: Screen[] }>('/shows/screens', {signal:controller.signal}).then(res => {
      if (controller.signal.aborted) return;
      if (res.success && res.data) {
        const options = res.data.screens.filter(s => !s.name.startsWith('Demo screen · '));
        setScreens(options);
        if (!options.length) setScreenError('No screens available.');
      } else setScreenError('Could not load screens.');
    });
    return () => controller.abort();
  }, [retry]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !screen || !film) return;
    if (new Set(times).size !== times.length) return setMessages(['Remove duplicate showtimes.']);
    setBusy(true);
    setMessages([]);
    const failed: string[] = [];
    const errors: string[] = [];
    for (const wallTime of times) {
      const result = await apiRequest('/shows', {method:'POST', body: JSON.stringify({
        movieId: film.id, screenId: screen.id, wallTime, timeZone: screen.timeZone, price,
      })});
      if (!result.success) {
        failed.push(wallTime);
        errors.push(wallTime.replace('T',' ') + ' — ' + (result.error?.message || 'Check the schedule before retrying.'));
      }
    }
    const saved = times.length - failed.length;
    setMessages([saved + (saved === 1 ? ' show scheduled' : ' shows scheduled'), ...errors]);
    setTimes(failed.length ? failed : ['']);
    setBusy(false);
    if (saved) refresh();
  }
  return <div className="desk-columns">
    <aside><h2>Schedule shows</h2><p>Enter local times for the selected screen. Each show saves separately. Only unsuccessful times stay in the form.</p></aside>
    <section>
      {screenError && <p role="alert">{screenError} <button onClick={() => setRetry(retry+1)}>Retry</button></p>}
      {!film && <p>Select an active movie or add one in Catalogue.</p>}
      <form onSubmit={submit}><fieldset disabled={busy}>
        <label>Movie<select required value={film?.id ?? ''} onChange={e => setMovie(e.target.value)}>
          {!film && <option value="">Select movie</option>}
          {active.map(m => <option key={m.id} value={m.id}>{m.title} · {m.durationMin} min</option>)}
        </select></label>
        <label>Screen<select required value={screen?.id ?? ''} onChange={e => setScreen(e.target.value)}>
          {screens.map(s => <option key={s.id} value={s.id}>{s.name} · {s.timeZone}</option>)}
        </select></label>
        <label>Price per seat (₹)<input required type="number" min="0.01" max="99999999.99" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label>
        {times.map((time,i) => <div className="desk-line" key={i}>
          <label>Showtime {i+1}<input required type="datetime-local" value={time}
            onChange={e => setTimes(times.map((t,j)=>j===i ? e.target.value : t))}/></label>
          {times.length>1 && <button type="button" aria-label={'Remove time '+(i+1)} onClick={()=>setTimes(times.filter((_,j)=>j!==i))}><X size={16}/></button>}
        </div>)}
        <div className="desk-actions">
          <button type="button" disabled={times.length>=10} onClick={()=>setTimes([...times,''])}><Plus size={16}/>Add showtime</button>
          <button className="accent" disabled={!screen || !film}>{busy?'Saving…':'Schedule '+times.length+(times.length===1?' show':' shows')}</button>
        </div>
      </fieldset></form>
      <div role="status">{messages.map(message=><p key={message}>{message}</p>)}</div>
    </section>
  </div>;
}
