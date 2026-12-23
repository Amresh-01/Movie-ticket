import { useEffect, useState } from 'react';
import { ArrowRight, Film, Search } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { Movie, ShowBrief } from '../types';
import './MovieListPage.css';
import { Reveal } from '../components/Motion';

interface MovieListPageProps {
  city: string;
  changeCity: (value: string) => void;
  onSelectMovie: (movie: Movie) => void;
  onSelectShow: (showId: string) => void;
}

const showtime = (timeZone?: string) => new Intl.DateTimeFormat(undefined, {
  timeZone,
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

function genresOf(movie: Movie) {
  return movie.genres?.length ? movie.genres : movie.genre ? [movie.genre] : [];
}

function nextShows(movie: Movie) {
  return (movie.shows ?? []).filter(show => show.availableSeatsCount !== 0)
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}

function Screening({ show }: { show: ShowBrief }) {
  return <>
    <time dateTime={show.startTime}>
      {show.screen?.theatre && <span className="catalog-venue">{show.screen.theatre.name} · {show.screen.theatre.city}</span>}
      {show.screen?.name.startsWith('Demo screen') ? 'Demo · ' : ''}
      {showtime(show.screen?.timeZone).format(new Date(show.startTime))}
    </time>
    <strong>₹{show.price}</strong>
  </>;
}

function Artwork({ url, eager = false }: { url?: string | null; eager?: boolean }) {
  return (
    <div className="catalog-art" aria-hidden="true">
      <Film size={32} />
      {url && <img src={url} alt="" loading={eager ? 'eager' : 'lazy'}
        onError={event => { event.currentTarget.hidden = true; }} />}
    </div>
  );
}

export function MovieListPage({ city, changeCity, onSelectMovie, onSelectShow }: MovieListPageProps) {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [language, setLanguage] = useState('');

  async function fetchMovies(signal?: AbortSignal) {
    setLoadError(null);
    setLoading(true);
    const response = await apiRequest<{ movies: Movie[] }>('/movies', { signal });
    if (signal?.aborted) return;
    if (response.success && response.data) setMovies(response.data.movies);
    else setLoadError(response.error?.message ?? 'Could not load movies.');
    setLoading(false);
  }

  useEffect(() => {
    const controller = new AbortController();
    void fetchMovies(controller.signal);
    return () => controller.abort();
  }, []);

  const search = query.trim().toLowerCase();
  const languages = [...new Set(movies.flatMap(movie => movie.language ? [movie.language] : []))].sort();
  const genres = [...new Set(movies.flatMap(genresOf))].sort();
  const cities = [...new Set(movies.flatMap(m => m.shows?.flatMap(s =>
    s.screen?.theatre ? [s.screen.theatre.city] : []) ?? []))].sort();
  const local = city ? movies.map(movie => ({
    ...movie, shows: movie.shows?.filter(s => s.screen?.theatre?.city === city),
  })).filter(movie => movie.shows?.length) : movies;
  const results = local.filter(movie => (!genre || genresOf(movie).includes(genre)) && (!language || movie.language === language)
    && movie.title.toLowerCase().includes(search));
  const featured = !loading && !loadError && !search && !language && !genre
    ? local.find(movie => nextShows(movie).length && movie.posterUrl)
      ?? local.find(movie => nextShows(movie).length)
    : undefined;

  const next = featured && nextShows(featured)[0];

  return (
    <Reveal className="catalog">
      {featured && (
        <section className="catalog-feature" aria-labelledby="featured-title">
          <div className="catalog-feature-copy">
            <p className="catalog-kicker">Now showing</p>
            <h1 id="featured-title">{featured.title}</h1>
            <p className="catalog-meta">{[featured.language, featured.durationMin + ' min', featured.rating].filter(Boolean).join(' · ')}</p>
            <p className="catalog-description">{featured.description}</p>
            {next && (
              <div className="catalog-next">
                <span>Next show</span>
                <Screening show={next} />
              </div>
            )}
            <button className="catalog-primary" onClick={() => onSelectMovie(movies.find(item => item.id === featured.id) ?? featured)}>
              View showtimes <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
          <Artwork url={featured.backdropUrl || featured.posterUrl} eager />
        </section>
      )}

      <section aria-labelledby="catalog-title">
        <div className="catalog-toolbar">
          <div>
            {featured ? <h2 id="catalog-title">Movies</h2> : <h1 id="catalog-title">Movies</h1>}
          </div>
          <div className="catalog-filters">
            {(cities.length > 0 || city) && <select aria-label="City" value={city} onChange={e => changeCity(e.target.value)}>
              <option value="">All cities</option>
              {[...new Set([...cities, city])].filter(Boolean).map(name => <option key={name}>{name}</option>)}
            </select>}
            <label className="catalog-search">
              <Search size={18} aria-hidden="true" />
              <input type="search" aria-label="Search movie titles" placeholder="Search movie titles"
                value={query} onChange={event => setQuery(event.target.value)} />
            </label>
            {genres.length > 0 && (
              <select aria-label="Genre" value={genre} onChange={event => setGenre(event.target.value)}>
                <option value="">All genres</option>
                {genres.map(value => <option key={value}>{value}</option>)}
              </select>
            )}
            {languages.length > 1 && (
              <select aria-label="Language" value={language} onChange={event => setLanguage(event.target.value)}>
                <option value="">All languages</option>
                {languages.map(value => <option key={value}>{value}</option>)}
              </select>
            )}
          </div>
        </div>

        {loadError ? (
          <div className="catalog-state" role="alert">
            <p>{loadError}</p>
            <button className="btn btn-outline" onClick={() => void fetchMovies()}>Retry</button>
          </div>
        ) : loading ? (
          <p className="catalog-state" role="status">Loading movies…</p>
        ) : results.length === 0 ? (
          <p className="catalog-state" role="status">{movies.length ? 'No movies match your search.' : 'No movies listed yet.'}</p>
        ) : (
          <div className="catalog-grid">
            {results.map(movie => (
              <article className="catalog-film" key={movie.id}>
                <button className="catalog-film-link" onClick={() => onSelectMovie(movies.find(item => item.id === movie.id) ?? movie)}>
                  <Artwork url={movie.posterUrl} />
                  <span className="catalog-film-heading">
                    <span>{movie.title}</span><ArrowRight size={17} aria-hidden="true" />
                  </span>
                </button>
                <p className="catalog-meta">{[movie.language, movie.durationMin + ' min', movie.rating].filter(Boolean).join(' · ')}</p>
                <div className="catalog-times" aria-label={movie.title + ' showtimes'}>
                  {nextShows(movie).length ? nextShows(movie).slice(0, 2).map(show => (
                    <button key={show.id} onClick={() => onSelectShow(show.id)}>
                      <Screening show={show} />
                    </button>
                  )) : <span>{movie.shows?.length ? 'No seats available right now' : 'No showtimes scheduled'}</span>}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </Reveal>
  );
}
