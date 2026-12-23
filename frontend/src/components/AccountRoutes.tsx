import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { BookingReceipt } from '../types';
import { BookingConfirmationPage } from '../pages/BookingConfirmationPage';

export function RequireAccount({ children }: { children: ReactNode }) {
  const { user, loading, unavailable, refreshUser } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <p className="cinema-state" role="status">Checking your session…</p>;
  if (unavailable) return (
    <div className="cinema-state" role="alert">
      <p>We couldn’t check your session. Please try again.</p>
      <button className="btn btn-outline" onClick={refreshUser}>Retry</button>
    </div>
  );
  if (!user) return <Navigate to="/auth" replace state={{ from: pathname }} />;
  return <div key={user.id}>{children}</div>;
}

export function TicketRoute() {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [ticket, setTicket] = useState<BookingReceipt | 'loading' | 'missing' | 'error'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void apiRequest<{ bookings: BookingReceipt[] }>('/bookings/my', { signal }).then(result => {
      if (signal.aborted) return;
      if (!result.success || !Array.isArray(result.data?.bookings)) return setTicket('error');
      setTicket(result.data.bookings.find(b => b.id === bookingId && b.status === 'CONFIRMED') ?? 'missing');
    });
    return () => controller.abort();
  }, [bookingId, attempt]);

  const history = () => navigate('/my-bookings');
  if (ticket === 'loading') return <p role="status" className="cinema-state">Checking your ticket…</p>;
  if (ticket === 'error' || ticket === 'missing') return (
    <section className="cinema-state" role="alert">
      <h1>{ticket === 'missing' ? 'Ticket unavailable' : 'Couldn’t load your ticket'}</h1>
      {ticket === 'error' && <button className="btn btn-primary" onClick={() => {
        setTicket('loading');
        setAttempt(value => value + 1);
      }}>Retry</button>}
      <button className="btn btn-outline" onClick={history}>View my bookings</button>
    </section>
  );
  return <BookingConfirmationPage receipt={ticket} onNavigateToBookings={history} onNavigateToMovies={() => navigate('/')} />;
}
