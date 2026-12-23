import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import './TheatreSetup.css';

interface Screen { id:string; name:string; timeZone:string }

export function TheatreSetup() {
  const { user, loading } = useAuth();
  if (loading) return <p className="cinema-state">Checking access…</p>;
  if (user?.role !== 'ADMIN') return <p role="alert">Administrator access required.</p>;
  return <ScreenForm />;
}

function ScreenForm() {
  const [screens,setScreens] = useState<Screen[]>([]);
  const [revision,reload] = useState(0);
  const [error,setError] = useState('');
  const [message,setMessage] = useState('');
  const [saving,setSaving] = useState(false);
  const [rows,setRows] = useState('8');
  const [columns,setColumns] = useState('10');
  useEffect(()=>{
    const controller = new AbortController();
    setError('');
    void apiRequest<{screens:Screen[]}>('/shows/screens',{signal:controller.signal}).then(result=>{
      if (controller.signal.aborted) return;
      if (result.success && result.data) setScreens(result.data.screens);
      else setError('Could not load screens.');
    });
    return ()=>controller.abort();
  },[revision]);

  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const screen = String(fields.get('screen')).trim();
    setSaving(true);
    setMessage('');
    const result = await apiRequest('/shows/screens', { method:'POST', body:JSON.stringify({
      city:fields.get('city'), name:fields.get('name'), timeZone:fields.get('timeZone'),
      screen, rows:Number(rows), columns:Number(columns),
    }) });
    setSaving(false);
    if (!result.success) {
      setMessage(result.status===400 ? 'Check the venue details and enter a valid time zone such as Asia/Kolkata.' :
        result.error?.message || 'Could not save this screen.');
      return;
    }
    setMessage(screen+' created with '+Number(rows)*Number(columns)+' seats.');
    const input = form.elements.namedItem('screen');
    if (input instanceof HTMLInputElement) input.value = '';
    reload(n=>n+1);
  }
  return <div className="theatres">
    <aside>
      <Link to="/admin">← Box office</Link>
      <h1>Theatres</h1>
      <p>Use the same city and theatre name to add another screen at an existing venue.</p>
      <h2>Scheduling screens</h2>
      {error && <p role="alert">{error} <button className="btn btn-outline" onClick={()=>reload(n=>n+1)}>Retry</button></p>}
      <ul>{screens.map(s=><li key={s.id}>{s.name}<p>{s.timeZone}</p></li>)}</ul>
    </aside>
    <form onSubmit={save}>
      <h2>Add a screen</h2>
      <fieldset disabled={saving}>
        <label>City<input required name="city" maxLength={80}/></label>
        <label>Theatre name<input required name="name" maxLength={80}/></label>
        <label>Time zone<input required name="timeZone" defaultValue="Asia/Kolkata"/></label>
        <label>Screen name<input required name="screen" maxLength={80}/></label>
        <label>Rows<input type="number" min="1" max="12" required value={rows} onChange={e=>setRows(e.target.value)}/></label>
        <label>Seats per row<input type="number" min="2" max="16" required value={columns} onChange={e=>setColumns(e.target.value)}/></label>
      </fieldset>
      <p>Centre aisle · {Number(rows)*Number(columns)} seats</p>
      <button disabled={saving} className="btn btn-primary">{saving?'Saving…':'Create screen'}</button>
      <p role="status">{message}</p>
    </form>
  </div>;
}
