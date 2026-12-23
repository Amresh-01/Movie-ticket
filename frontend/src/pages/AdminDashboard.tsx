import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import type { Movie } from '../types';
import { Reports } from './admin/Reports';
import { Schedule } from './admin/Schedule';
import { Catalogue } from './admin/Catalogue';
import './admin/desk.css';

export type Film = Omit<Movie, 'shows'> & {
  shows: { id: string; startTime: string; screen: {name: string; timeZone: string} }[];
};
export interface DeskProps { movies: Film[]; refresh: () => void }
const views = ['Reports', 'Schedule', 'Catalogue'] as const;

export function AdminDashboard() {
  const { user, loading } = useAuth();
  if (loading) return <p className="cinema-state">Checking access…</p>;
  if (user?.role !== 'ADMIN') return <p className="cinema-state">Administrator access required. <a href="/">Return to movies</a></p>;
  return <Desk />;
}

function Desk() {
  const [view, setView] = useState<typeof views[number]>('Reports');
  const [movies, setMovies] = useState<Film[]>();
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setError('');
    const res = await apiRequest<{movies: Film[]}>('/movies/admin', {signal:controller.signal});
    if (controller.signal.aborted) return;
    if (res.success && res.data?.movies) setMovies(res.data.movies);
    else setError(res.error?.message || 'Could not load the catalogue.');
  }, []);
  useEffect(() => { void refresh(); return () => request.current?.abort(); }, [refresh]);
  return <div className="desk">
    <header><div><small>Cinema administration</small><h1>Box office</h1></div>
      <button onClick={refresh}><RefreshCw size={16}/> Refresh</button>
    </header>
    <nav aria-label="Administration">{views.map(name =>
      <button key={name} aria-pressed={name === view} onClick={() => setView(name)}>{name}</button>
    )}</nav>
    {error && <p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
    {movies ? <>
      {view === 'Reports' && <Reports movies={movies} refresh={refresh}/>}
      <div hidden={view !== 'Schedule'}><Schedule movies={movies} refresh={refresh}/></div>
      <div hidden={view !== 'Catalogue'}><Catalogue movies={movies} refresh={refresh}/></div>
    </> : !error && <p role="status">Loading films and screens…</p>}
  </div>;
}
