import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../api/client';
import type { Movie, SeatInfo } from '../types';
import { ShieldCheck, Plus, Calendar, Film, BarChart3, Trash2, Edit2, X, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SeatMap } from '../components/SeatMap';

interface ScreenOption { id: string; name: string; timeZone: string }

interface BookingRecord {
  id: string;
  customerName: string;
  customerEmail: string;
  seats: string[];
  totalAmount: string;
  bookedAt: string;
}

interface OccupancyData {
  showId: string;
  movieTitle: string;
  startTime: string;
  totalSeats: number;
  bookedCount: number;
  heldCount: number;
  availableCount: number;
  occupancyRate: string;
  simulatedRevenue: string;
  totalRevenue: string;
  bookings?: BookingRecord[];
}

export const AdminDashboard: React.FC = () => {
  const { user, loading: authLoading } = useAuth();
  const [movies, setMovies] = useState<Movie[]>([]);
  const [selectedShowId, setSelectedShowId] = useState<string | null>(null);
  const [occupancy, setOccupancy] = useState<OccupancyData | null>(null);

  const [screens, setScreens] = useState<ScreenOption[]>([]);
  const [screenId, setScreenId] = useState('');
  const screen = screens.find(item => item.id === screenId);
  const [movieState, setMovieState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [screenState, setScreenState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [scheduling, setScheduling] = useState(false);
  const fetchScreens = useCallback(async () => {
    setScreenState('loading');
    const res = await apiRequest<{ screens: ScreenOption[] }>('/shows/screens');
    if (!res.success || !res.data) return setScreenState('error');
    const list = res.data.screens;
    setScreens(list);
    setScreenId(id => list.some(item => item.id === id) ? id : list[0]?.id ?? '');
    setScreenState('ready');
  }, []);

  // New Show Form State
  const [showMovieId, setShowMovieId] = useState<string>('');
  const [showStartTime, setShowStartTime] = useState<string>('');
  const [showPrice, setShowPrice] = useState('12.50');
  const [formFeedback, setFormFeedback] = useState<{ message: string; isError: boolean } | null>(null);

  // New Movie Form State
  const [newTitle, setNewTitle] = useState<string>('');
  const [newDesc, setNewDesc] = useState<string>('');
  const [newDuration, setNewDuration] = useState<number>(120);
  const [newPoster, setNewPoster] = useState<string>('');
  const [newAvatarFile, setNewAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [movieFeedback, setMovieFeedback] = useState<{ message: string; isError: boolean } | null>(null);
  const [isCreatingMovie, setIsCreatingMovie] = useState<boolean>(false);

  // Preset cinematic movie poster avatars
  const AVATAR_PRESETS = [
    { label: 'Sci-Fi / Space', url: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=800' },
    { label: 'Deep Cosmos', url: 'https://images.unsplash.com/photo-1506703719100-a0f3a48c0f86?w=800' },
    { label: 'Gotham Dark', url: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=800' },
    { label: 'Action Neon', url: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800' },
    { label: 'Cinema Reel', url: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=800' },
  ];

  const fetchMovies = useCallback(async () => {
    setMovieState('loading');
    const res = await apiRequest<{ movies: Movie[] }>('/movies');
    if (!res.success || !res.data) return setMovieState('error');
    const list = res.data.movies;
    setMovies(list);
    setShowMovieId(id => list.some(item => item.id === id) ? id : list[0]?.id ?? '');
    setMovieState('ready');
  }, []);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    void fetchMovies();
    void fetchScreens();
  }, [user?.role, fetchMovies, fetchScreens]);

  const canSchedule = movieState === 'ready' && screenState === 'ready' && !!screen && !!showMovieId && !scheduling;
  const handleCreateShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!screen || !canSchedule) return;
    setScheduling(true);
    setFormFeedback(null);

    const res = await apiRequest('/shows', {
      method: 'POST',
      body: JSON.stringify({
        movieId: showMovieId,
        screenId,
        wallTime: showStartTime,
        timeZone: screen.timeZone,
        price: showPrice,
      }),
    });

    setScheduling(false);
    if (res.success) {
      setFormFeedback({ message: 'Show created successfully', isError: false });
      setShowStartTime('');
      fetchMovies();
    } else {
      setFormFeedback({
        message: res.error?.message || (res as { message?: string }).message || 'Failed to create show.',
        isError: true,
      });
    }
  };

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleCreateMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    setMovieFeedback(null);
    setIsCreatingMovie(true);

    try {
      let res;
      if (newAvatarFile) {
        const formData = new FormData();
        formData.append('title', newTitle);
        formData.append('description', newDesc);
        formData.append('durationMin', String(newDuration));
        formData.append('poster', newAvatarFile);

        res = await apiRequest('/movies', {
          method: 'POST',
          body: formData,
        });
      } else {
        res = await apiRequest('/movies', {
          method: 'POST',
          body: JSON.stringify({
            title: newTitle,
            description: newDesc,
            durationMin: Number(newDuration),
            posterUrl: newPoster || avatarPreview || undefined,
            avatarUrl: newPoster || avatarPreview || undefined,
          }),
        });
      }

      if (res.success) {
        setMovieFeedback({ message: 'Movie and avatar added successfully!', isError: false });
        setNewTitle('');
        setNewDesc('');
        setNewPoster('');
        setNewAvatarFile(null);
        setAvatarPreview(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        await fetchMovies();
      } else {
        const errMsg = res.error?.message || (res as any).message || 'Failed to add movie';
        setMovieFeedback({ message: errMsg, isError: true });
      }
    } catch (err: any) {
      setMovieFeedback({ message: err?.message || 'Error occurred while saving movie', isError: true });
    } finally {
      setIsCreatingMovie(false);
    }
  };

  // Edit Movie Modal state
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editDesc, setEditDesc] = useState<string>('');
  const [editDuration, setEditDuration] = useState<number>(120);
  const [editPoster, setEditPoster] = useState<string>('');
  const [editActive, setEditActive] = useState<boolean>(true);
  const [actionFeedback, setActionFeedback] = useState<{ message: string; isError: boolean } | null>(null);

  const [inspectSeats, setInspectSeats] = useState<SeatInfo[]>([]);

  const handleInspectOccupancy = async (showId: string) => {
    setSelectedShowId(showId);
    // Fetch occupancy summary
    const res = await apiRequest<OccupancyData>(`/shows/${showId}/occupancy`);
    if (res.success && res.data) {
      setOccupancy(res.data);
    }
    // Fetch identical seat map layout with booked/available statuses marked
    const seatsRes = await apiRequest<{ seats: SeatInfo[] }>(`/shows/${showId}/seats`);
    if (seatsRes.success && seatsRes.data) {
      setInspectSeats(seatsRes.data.seats);
    }
  };

  const handleDeleteShow = async (showId: string) => {
    if (!window.confirm('Are you sure you want to delete this show? Shows with confirmed bookings cannot be deleted.')) {
      return;
    }

    setActionFeedback(null);
    const res = await apiRequest(`/shows/${showId}`, {
      method: 'DELETE',
    });

    if (res.success) {
      setActionFeedback({ message: 'Show deleted successfully from cinema schedule.', isError: false });
      if (selectedShowId === showId) {
        setSelectedShowId(null);
        setOccupancy(null);
      }
      fetchMovies();
    } else {
      setActionFeedback({
        message: res.error?.message || 'Failed to delete show. It may already contain confirmed reservations.',
        isError: true,
      });
    }
  };

  const handleOpenEditMovie = (movie: Movie) => {
    setEditingMovie(movie);
    setEditTitle(movie.title);
    setEditDesc(movie.description);
    setEditDuration(movie.durationMin);
    setEditPoster(movie.posterUrl || '');
    setEditActive(movie.isActive ?? true);
  };

  const handleUpdateMovie = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMovie) return;

    setActionFeedback(null);
    const res = await apiRequest(`/movies/${editingMovie.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: editTitle,
        description: editDesc,
        durationMin: Number(editDuration),
        posterUrl: editPoster || undefined,
        isActive: editActive,
      }),
    });

    if (res.success) {
      setActionFeedback({ message: `Movie "${editTitle}" updated successfully!`, isError: false });
      setEditingMovie(null);
      fetchMovies();
    } else {
      setActionFeedback({ message: res.error?.message || 'Failed to update movie.', isError: true });
    }
  };

  const handleDeleteMovie = async (movieId: string, movieTitle: string) => {
    if (!window.confirm(`Are you sure you want to delete or deactivate "${movieTitle}"? Movies with confirmed bookings will be safely deactivated.`)) {
      return;
    }

    setActionFeedback(null);
    const res = await apiRequest(`/movies/${movieId}`, {
      method: 'DELETE',
    });

    if (res.success) {
      setActionFeedback({ message: `Movie "${movieTitle}" removed or deactivated successfully.`, isError: false });
      fetchMovies();
    } else {
      setActionFeedback({
        message: res.error?.message || 'Failed to delete movie. Active confirmed bookings exist.',
        isError: true,
      });
    }
  };

  if (authLoading) {
    return (
      <div style={{ maxWidth: '1100px', margin: '40px auto', padding: '16px', textAlign: 'center', color: '#bdb2a4' }}>
        Verifying administrative authorization...
      </div>
    );
  }

  if (!user || user.role !== 'ADMIN') {
    return (
      <div style={{ maxWidth: '520px', margin: '80px auto', padding: '32px', textAlign: 'center' }} className="glass-panel">
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '16px',
          }}
        >
          <Lock size={32} color="#F87171" />
        </div>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 600, marginBottom: '8px', color: '#F87171' }}>Access Denied</h2>
        <p style={{ color: '#bdb2a4', fontSize: '0.9rem', lineHeight: 1.5, marginBottom: '20px' }}>
          This portal is strictly restricted to cinema administrators. Customers cannot access administrative management pages or trigger administrative operations.
        </p>
        <a href="/" className="btn btn-primary" style={{ padding: '10px 24px', display: 'inline-block' }}>
          Return to Cinema Home
        </a>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '28px' }}>
        <div style={{ background: 'rgba(245, 158, 11, 0.2)', padding: '10px', borderRadius: '12px' }}>
          <ShieldCheck size={24} color="#f59e0b" />
        </div>
        <div>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Admin dashboard</h2>
          <p style={{ color: '#bdb2a4', fontSize: '0.9rem' }}>
            Schedule shows with automatic overlap protection and monitor cinema occupancy.
          </p>
        </div>
      </div>

      {actionFeedback && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            background: actionFeedback.isError ? 'rgba(239, 68, 68, 0.15)' : 'rgba(56, 201, 139, 0.15)',
            border: `1px solid ${actionFeedback.isError ? 'rgba(239, 68, 68, 0.3)' : 'rgba(56, 201, 139, 0.3)'}`,
            color: actionFeedback.isError ? '#F87171' : '#38C98B',
            fontSize: '0.88rem',
            marginBottom: '24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span>{actionFeedback.message}</span>
          <button
            onClick={() => setActionFeedback(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: '4px' }}
          >
            ✕
          </button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '24px', marginBottom: '32px' }}>
        {/* Schedule Show Panel */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Calendar size={18} color="#818cf8" /> Schedule New Show
          </h3>

          {formFeedback && (
            <div
              style={{
                padding: '10px',
                borderRadius: '8px',
                background: formFeedback.isError ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                color: formFeedback.isError ? '#f87171' : '#34d399',
                fontSize: '0.85rem',
                marginBottom: '16px',
              }}
            >
              {formFeedback.message}
            </div>
          )}

          {(movieState === 'loading' || screenState === 'loading') && <p role="status">Loading schedule options…</p>}
          {movieState === 'error' && <p role="alert">Couldn’t load movies. <button className="btn btn-outline" onClick={fetchMovies}>Retry movies</button></p>}
          {screenState === 'error' && <p role="alert">Couldn’t load screens. <button className="btn btn-outline" onClick={fetchScreens}>Retry screens</button></p>}
          {movieState === 'ready' && !movies.length && <p role="status">Add a movie before scheduling a show.</p>}
          {screenState === 'ready' && !screens.length && <p role="status">No screens are configured.</p>}
          <form onSubmit={handleCreateShow} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label htmlFor="schedule-movie" style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>
                Select Movie
              </label>
              <select
                id="schedule-movie" required disabled={!movies.length} value={showMovieId}
                onChange={(e) => setShowMovieId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  background: 'rgba(23, 19, 16, 0.8)',
                  border: '1px solid var(--border-glass)',
                  color: '#fff',
                }}
              >
                {movies.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.durationMin} mins)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>
                Screen
                <select required disabled={!screens.length} style={{ display: 'block', width: '100%', padding: '10px', margin: '4px 0 12px', borderRadius: '8px', color: '#f5eee3', background: '#171310', border: '1px solid var(--border-glass)' }} value={screenId} onChange={e => setScreenId(e.target.value)}>
                  {screens.map(s => <option key={s.id} value={s.id}>{s.name} ({s.timeZone})</option>)}
                </select>
              </label>
              <label htmlFor="venue-start">
                Start date and time ({screen?.timeZone ?? 'venue time'})
              </label>
              <input
                id="venue-start" type="datetime-local"
                required
                value={showStartTime}
                onChange={(e) => setShowStartTime(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  background: 'rgba(23, 19, 16, 0.8)',
                  border: '1px solid var(--border-glass)',
                  color: '#fff',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>
                Ticket Price (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={showPrice}
                onChange={(e) => setShowPrice(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px',
                  borderRadius: '8px',
                  background: 'rgba(23, 19, 16, 0.8)',
                  border: '1px solid var(--border-glass)',
                  color: '#fff',
                }}
              />
            </div>

            <button type="submit" disabled={!canSchedule} className="btn btn-primary" style={{ marginTop: '8px' }}>
              <Plus size={16} /> {scheduling ? 'Scheduling…' : 'Schedule show'}
            </button>
          </form>
        </div>

        {/* Add Movie Panel */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Film size={18} color="#ec4899" /> Add New Movie
          </h3>

          {movieFeedback && (
            <div
              style={{
                padding: '10px',
                borderRadius: '8px',
                background: movieFeedback.isError ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                color: movieFeedback.isError ? '#f87171' : '#34d399',
                fontSize: '0.85rem',
                marginBottom: '16px',
              }}
            >
              {movieFeedback.message}
            </div>
          )}

          <form onSubmit={handleCreateMovie} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Title</label>
              <input
                type="text"
                required
                placeholder="e.g. Dune: Part Two"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Description</label>
              <textarea
                required
                rows={2}
                placeholder="Plot synopsis..."
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Duration (min)</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={newDuration}
                  onChange={(e) => setNewDuration(parseInt(e.target.value, 10))}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Poster / Avatar URL</label>
                <input
                  type="url"
                  placeholder="https://..."
                  value={newPoster}
                  onChange={(e) => {
                    setNewPoster(e.target.value);
                    setAvatarPreview(e.target.value);
                  }}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                />
              </div>
            </div>

            {/* Movie Avatar Image Upload & Presets */}
            <div style={{ background: 'rgba(23, 19, 16, 0.6)', padding: '14px', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#E2E8F0', marginBottom: '8px' }}>
                Movie Avatar & Poster Image
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px', flexWrap: 'wrap' }}>
                {/* Live Avatar Preview Thumbnail */}
                <div
                  style={{
                    width: '54px',
                    height: '72px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.05)',
                    border: '1px dashed rgba(255, 255, 255, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {avatarPreview || newPoster ? (
                    <img
                      src={avatarPreview || newPoster}
                      alt="Avatar Preview"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <Film size={20} color="#64748B" />
                  )}
                </div>

                {/* File Upload Input */}
                <div style={{ flex: 1, minWidth: '180px' }}>
                  <label
                    style={{
                      display: 'inline-block',
                      fontSize: '0.75rem',
                      color: '#bdb2a4',
                      marginBottom: '4px',
                    }}
                  >
                    Upload Avatar Image File:
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    name="avatar"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setNewAvatarFile(file);
                        const previewUrl = URL.createObjectURL(file);
                        setAvatarPreview(previewUrl);
                      }
                    }}
                    style={{
                      fontSize: '0.8rem',
                      color: '#bdb2a4',
                      width: '100%',
                    }}
                  />
                </div>
              </div>

              {/* Quick Preset Avatars */}
              <div>
                <span style={{ fontSize: '0.75rem', color: '#bdb2a4', display: 'block', marginBottom: '6px' }}>
                  Or Pick a Preset Avatar:
                </span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {AVATAR_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setNewPoster(preset.url);
                        setAvatarPreview(preset.url);
                        setNewAvatarFile(null);
                      }}
                      style={{
                        padding: '4px 8px',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        border: '1px solid rgba(255, 255, 255, 0.12)',
                        background: (newPoster === preset.url || avatarPreview === preset.url) ? 'rgba(255, 56, 92, 0.2)' : 'rgba(255, 255, 255, 0.04)',
                        color: (newPoster === preset.url || avatarPreview === preset.url) ? '#f0c088' : '#cbbfb1',
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-outline"
              disabled={isCreatingMovie}
              style={{
                marginTop: '8px',
                opacity: isCreatingMovie ? 0.7 : 1,
                cursor: isCreatingMovie ? 'not-allowed' : 'pointer',
              }}
            >
              <Plus size={16} /> {isCreatingMovie ? 'Saving Movie...' : 'Save Movie'}
            </button>
          </form>
        </div>
      </div>

      {/* Show Occupancy & Performance Inspector */}
      <div className="glass-panel" style={{ padding: '24px' }}>
        <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BarChart3 size={18} color="#10b981" /> Occupancy and revenue
        </h3>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
          {movies.flatMap((m) => (m.shows || []).map((s) => ({ ...s, movieTitle: m.title }))).map((s) => (
            <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', background: 'rgba(23, 19, 16, 0.6)', borderRadius: '10px', padding: '2px', border: '1px solid rgba(255, 255, 255, 0.08)' }}>
              <button
                onClick={() => handleInspectOccupancy(s.id)}
                className={`btn ${selectedShowId === s.id ? 'btn-primary' : 'btn-outline'}`}
                style={{ fontSize: '0.8rem', padding: '6px 12px', border: 'none' }}
              >
                {s.movieTitle.slice(0, 15)} • {new Date(s.startTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </button>
              <button
                onClick={() => handleDeleteShow(s.id)}
                title="Delete Show"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#f87171',
                  padding: '6px 8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        {occupancy && (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '16px', marginBottom: '24px' }}>
              <div style={{ background: 'rgba(23, 19, 16, 0.6)', padding: '16px', borderRadius: '12px' }}>
                <span style={{ fontSize: '0.8rem', color: '#bdb2a4' }}>Total Screen Seats</span>
                <div style={{ fontSize: '1.6rem', fontWeight: 600 }}>{occupancy.totalSeats}</div>
              </div>
              <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '16px', borderRadius: '12px' }}>
                <span style={{ fontSize: '0.8rem', color: '#34d399' }}>Confirmed Bookings</span>
                <div style={{ fontSize: '1.6rem', fontWeight: 600, color: '#34d399' }}>{occupancy.bookedCount} / 80</div>
              </div>
              <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '16px', borderRadius: '12px' }}>
                <span style={{ fontSize: '0.8rem', color: '#fbbf24' }}>Active Holds</span>
                <div style={{ fontSize: '1.6rem', fontWeight: 600, color: '#fbbf24' }}>{occupancy.heldCount}</div>
              </div>
              <div style={{ background: 'rgba(99, 102, 241, 0.1)', border: '1px solid rgba(99, 102, 241, 0.3)', padding: '16px', borderRadius: '12px' }}>
                <span style={{ fontSize: '0.8rem', color: '#818cf8' }}>Occupancy Rate</span>
                <div style={{ fontSize: '1.6rem', fontWeight: 600, color: '#818cf8' }}>{occupancy.occupancyRate}</div>
              </div>
              <div style={{ background: 'rgba(23, 19, 16, 0.6)', padding: '16px', borderRadius: '12px' }}>
                <span style={{ fontSize: '0.8rem', color: '#bdb2a4' }}>Net revenue</span>
                <div style={{ fontSize: '1.6rem', fontWeight: 600, color: '#10b981' }}>₹{occupancy.totalRevenue}</div>
                <small>Simulated net ₹{occupancy.simulatedRevenue}</small>
              </div>
            </div>

            {/* Show Bookings List (Customer Name, Booking ID, Seats, Time) */}
            <div style={{ marginTop: '20px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '20px' }}>
              <h4 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '14px', color: '#F1F5F9' }}>
                Customer Bookings Roster for {occupancy.movieTitle} ({occupancy.bookedCount} Booked)
              </h4>

              {occupancy.bookings && occupancy.bookings.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', color: '#bdb2a4' }}>
                        <th style={{ padding: '10px 12px' }}>Booking ID</th>
                        <th style={{ padding: '10px 12px' }}>Customer</th>
                        <th style={{ padding: '10px 12px' }}>Email</th>
                        <th style={{ padding: '10px 12px' }}>Seats</th>
                        <th style={{ padding: '10px 12px' }}>Amount</th>
                        <th style={{ padding: '10px 12px' }}>Time Booked</th>
                      </tr>
                    </thead>
                    <tbody>
                      {occupancy.bookings.map((b) => (
                        <tr key={b.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '10px 12px', fontFamily: 'monospace', color: '#cbbfb1' }}>
                            #{b.id.slice(0, 8).toUpperCase()}
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 600 }}>{b.customerName}</td>
                          <td style={{ padding: '10px 12px', color: '#bdb2a4' }}>{b.customerEmail}</td>
                          <td style={{ padding: '10px 12px' }}>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {b.seats.map((seat) => (
                                <span
                                  key={seat}
                                  style={{
                                    background: 'rgba(56, 201, 139, 0.15)',
                                    color: '#34D399',
                                    border: '1px solid rgba(56, 201, 139, 0.3)',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    fontWeight: 700,
                                    fontSize: '0.78rem',
                                  }}
                                >
                                  {seat}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td style={{ padding: '10px 12px', fontWeight: 700, color: '#10B981' }}>
                            ₹{b.totalAmount}
                          </td>
                          <td style={{ padding: '10px 12px', color: '#bdb2a4' }}>
                            {new Date(b.bookedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ padding: '16px', textAlign: 'center', color: '#bdb2a4', fontSize: '0.85rem' }}>
                  No confirmed bookings for this show yet.
                </div>
              )}

              {/* Exact Seat Map as Seen by Customers with Booked Seats Marked */}
              <div style={{ marginTop: '24px', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '20px' }}>
                <h4 style={{ fontSize: '1.05rem', fontWeight: 700, marginBottom: '6px', color: '#F1F5F9', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>💺</span> Live Auditorium Seat Map (80 Seats)
                </h4>
                <p style={{ fontSize: '0.82rem', color: '#bdb2a4', marginBottom: '16px' }}>
                  Staff view matches customer perspective. Booked seats are marked in dark grey with lock status; available seats are highlighted in emerald.
                </p>
                {inspectSeats.length > 0 ? (
                  <div style={{ background: 'rgba(10, 14, 23, 0.6)', padding: '20px', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <SeatMap
                      seats={inspectSeats}
                      selectedSeatIds={[]}
                      onToggleSeat={() => {}}
                    />
                  </div>
                ) : (
                  <div style={{ padding: '12px', textAlign: 'center', color: '#bdb2a4', fontSize: '0.85rem' }}>
                    Loading seat layout...
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Movies Catalog Management Table (Update / Delete Movies) */}
      <div className="glass-panel" style={{ padding: '24px', marginTop: '28px' }}>
        <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Film size={18} color="#ec4899" /> Manage movies
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {movies.map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderRadius: '10px',
                background: 'rgba(23, 19, 16, 0.6)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                {m.posterUrl && (
                  <img
                    src={m.posterUrl}
                    alt={m.title}
                    style={{ width: '40px', height: '56px', objectFit: 'cover', borderRadius: '6px' }}
                  />
                )}
                <div>
                  <div style={{ fontWeight: 600, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {m.title}
                    <span
                      style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        background: m.isActive ? 'rgba(56, 201, 139, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        color: m.isActive ? '#38C98B' : '#F87171',
                      }}
                    >
                      {m.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                  <div style={{ color: '#bdb2a4', fontSize: '0.82rem', marginTop: '2px' }}>
                    {m.durationMin} mins • {m.language || 'English'} • {m.rating || 'UA'} • {(m.shows || []).length} Scheduled Shows
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px' }}>
                <button
                  onClick={() => handleOpenEditMovie(m)}
                  className="btn btn-outline"
                  style={{ padding: '6px 12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Edit2 size={13} /> Edit (PUT)
                </button>
                <button
                  onClick={() => handleDeleteMovie(m.id, m.title)}
                  className="btn"
                  style={{
                    padding: '6px 12px',
                    fontSize: '0.82rem',
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    color: '#f87171',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Trash2 size={13} /> Delete / Deactivate (DELETE)
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Edit Movie Modal */}
      {editingMovie && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '24px',
              borderRadius: '16px',
              border: '1px solid rgba(255, 255, 255, 0.15)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Edit Movie: {editingMovie.title}</h3>
              <button
                onClick={() => setEditingMovie(null)}
                style={{ background: 'none', border: 'none', color: '#bdb2a4', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleUpdateMovie} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Title</label>
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Description</label>
                <textarea
                  required
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Duration (min)</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={editDuration}
                    onChange={(e) => setEditDuration(parseInt(e.target.value, 10))}
                    style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '4px' }}>Poster URL</label>
                  <input
                    type="url"
                    value={editPoster}
                    onChange={(e) => setEditPoster(e.target.value)}
                    style={{ width: '100%', padding: '10px', borderRadius: '8px', background: 'rgba(23, 19, 16, 0.8)', border: '1px solid var(--border-glass)', color: '#fff' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
                <input
                  type="checkbox"
                  id="movie-active-toggle"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                />
                <label htmlFor="movie-active-toggle" style={{ fontSize: '0.85rem', color: '#e2e8f0', cursor: 'pointer' }}>
                  Movie is actively showing in theaters
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '14px' }}>
                <button
                  type="button"
                  onClick={() => setEditingMovie(null)}
                  className="btn btn-outline"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '8px 16px', fontSize: '0.85rem' }}
                >
                  Save Changes (PUT)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
