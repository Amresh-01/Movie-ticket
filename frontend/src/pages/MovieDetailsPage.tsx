import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { Movie } from '../types';
import { motion, useReducedMotion } from 'motion/react';
import { timing } from '../components/Motion';

interface MovieDetailsPageProps {
  city: string;
  changeCity: (city: string) => void;
  movie?: Movie | null;
  onBack?: () => void;
  onSelectShow?: (id: string) => void;
}

export function MovieDetailsPage({ city, changeCity, movie: initial, onBack, onSelectShow }: MovieDetailsPageProps) {
  const { movieId } = useParams();
  const navigate = useNavigate();
  const [movie, setMovie] = useState<Movie | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initial);
  const [date, setDate] = useState('');
  const [retry, setRetry] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (initial && initial.id === movieId && retry === 0) { setMovie(initial); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    void apiRequest<{ movie: Movie }>('/movies/' + movieId, { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data) setMovie(result.data.movie);
      else setError(result.status === 404 ? 'Movie not found.' : result.error?.message ?? 'Could not load movie.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [initial, movieId, retry]);

  const back = () => onBack ? onBack() : navigate('/');
  const groups = new Map<string, NonNullable<Movie['shows']>>();
  for (const show of movie?.shows ?? []) {
    if (city && show.screen?.theatre?.city !== city) continue;
    const key = new Date(show.startTime).toLocaleDateString([], { timeZone: show.screen?.timeZone, year: 'numeric', month: 'short', day: 'numeric' });
    groups.set(key, [...(groups.get(key) ?? []), show]);
  }
  const dates = [...groups.keys()];
  const selected = groups.has(date) ? date : dates[0];

  return (
    <div className="cinema-page movie-detail">
      <button className="cinema-back" onClick={back}><ArrowLeft size={16} /> Movies</button>
      {loading ? <p role="status" className="cinema-state">Loading movie…</p> : error ? (
        <div role="alert" className="cinema-state"><p>{error}</p><button className="btn btn-outline" onClick={() => setRetry(value => value + 1)}>Retry</button></div>
      ) : movie && (
        <>
          <section className="detail-intro">
            <div className="detail-art">
              {movie.posterUrl && <img src={movie.posterUrl} alt={movie.title + ' artwork'} onError={event => { event.currentTarget.hidden = true; }} />}
            </div>
            <div className="detail-copy">
              <p className="cinema-eyebrow">{movie.language} · {movie.durationMin} min{movie.rating ? ' · ' + movie.rating : ''}</p>
              <h1>{movie.title}</h1>
              <p>{movie.description}</p>
              {movie.director && <p className="detail-credit">Directed by {movie.director}</p>}
              {movie.cast?.length ? <p className="detail-credit">{movie.cast.join(', ')}</p> : null}
            </div>
          </section>
          <section className="detail-schedule" aria-labelledby="showtimes-title">
            <div className="schedule-heading">
              <h2 id="showtimes-title">Showtimes</h2>
              <button className="btn btn-outline" onClick={() => setRetry(value => value + 1)}>Refresh availability</button>
            </div>
            {city && <button className="btn btn-outline" onClick={() => changeCity('')}>{city} · Show all cities</button>}
            {dates.length ? (
              <>
                <div className="detail-dates" aria-label="Show dates">
                  {dates.map(day => <button key={day} aria-pressed={selected === day} onClick={() => setDate(day)}>{day}</button>)}
                </div>
                <motion.div key={selected} className="detail-shows" initial={reduced ? false : { opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} transition={timing}>
                  {(groups.get(selected) ?? []).map(show => (
                    <button key={show.id} className="detail-show" disabled={show.availableSeatsCount === 0} onClick={() => onSelectShow ? onSelectShow(show.id) : navigate('/shows/' + show.id + '/seats')}>
                      <span className="detail-show-time">{new Date(show.startTime).toLocaleTimeString([], { timeZone: show.screen?.timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</span>
                      {show.screen?.theatre && <span>{show.screen.theatre.name} · {show.screen.theatre.city}</span>}
                      {show.screen && <span>{show.screen.name}</span>}
                      <span>₹{show.price} per seat</span>
                      {show.availableSeatsCount !== undefined && <span className="detail-credit">{show.availableSeatsCount} seats available</span>}
                      <span className="detail-show-action">{show.availableSeatsCount === 0 ? 'Currently unavailable' : <>Choose seats <ArrowRight size={17} /></>}</span>
                    </button>
                  ))}
                </motion.div>
              </>
            ) : <p className="cinema-state">No upcoming showtimes. Check back soon.</p>}
          </section>
        </>
      )}
    </div>
  );
}
