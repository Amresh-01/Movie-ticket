import { SeatSuggestion } from '../components/SeatSuggestion';
import { seatSubtotal } from '../utils/money';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { timing } from '../components/Motion';
import React, { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { apiRequest } from '../api/client';
import type { SeatInfo, ShowDetail, BookingReceipt, Movie } from '../types';
const CinemaAuditorium3D = lazy(() => import('../components/CinemaAuditorium3D').then(module => ({ default: module.CinemaAuditorium3D })));
import { Component, type ReactNode } from 'react';
import { SeatMap } from '../components/SeatMap';
import { PaymentModal } from '../components/PaymentModal';
import { AuthModal } from '../components/AuthModal';
import { useAuth } from '../context/AuthContext';
import {
  ChevronLeft,
  Clock,
  Sparkles,
  ShieldAlert,
  Box,
  Grid,
  RefreshCw,
} from 'lucide-react';

import { useParams, useNavigate } from 'react-router-dom';

class ViewerFallback extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

interface ShowBookingPageProps {
  showId?: string;
  movie?: Movie | null;
  onBack?: () => void;
  onBookingSuccess?: (receipt?: BookingReceipt) => void;
}

export const ShowBookingPage: React.FC<ShowBookingPageProps> = ({
  showId: propShowId,
  movie,
  onBack,
  onBookingSuccess,
}) => {
  const { showId: paramShowId } = useParams<{ showId: string }>();
  const navigate = useNavigate();
  const showId = propShowId || paramShowId || '';
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const [show, setShow] = useState<ShowDetail | null>(null);
  const [seats, setSeats] = useState<SeatInfo[]>([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [missingShow, setMissingShow] = useState(false);
  const [seatLoadError, setSeatLoadError] = useState<string | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [holding, setHolding] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Active Hold & Payment Modal state
  const [activeBookingId, setActiveBookingId] = useState<string | null>(null);
  const [holdExpiresAt, setHoldExpiresAt] = useState('');
  const [totalAmount, setTotalAmount] = useState('0.00');
  const [showPaymentModal, setShowPaymentModal] = useState<boolean>(false);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);

  // View Mode: '3D' (Cinema Auditorium) or '2D' (Grid Map)
  const [viewMode, setViewMode] = useState<'3D' | '2D'>('2D');
  const [previewSeatId, setPreviewSeatId] = useState<string | null>(null);
  const availabilityRequest = useRef(0);
  const fetchingAvailability = useRef(false);
  const screenMetadata = useRef<{ showId: string; name: string; timeZone: string } | null>(null);

  useEffect(() => {
    fetchSeatData(true);

    // Live seat updates: Auto-refresh seat availability every 3 seconds
    // to catch real-time holds and bookings without manual page reload
    const interval = setInterval(() => {
      if (!document.hidden) fetchSeatData(false, true);
    }, 3000);
    const visible = () => { if (!document.hidden) fetchSeatData(false, true); };
    document.addEventListener('visibilitychange', visible);

    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', visible); availabilityRequest.current++; fetchingAvailability.current = false; };
  }, [showId]);

  const fetchSeatData = async (isInitial = false, isPolling = false) => {
    if (isPolling && fetchingAvailability.current) return;
    fetchingAvailability.current = true;
    const request = ++availabilityRequest.current;
    if (isInitial) setLoading(true);

    const res = await apiRequest<{ show: ShowDetail; seats: SeatInfo[] }>(`/shows/${showId}/seats`);
    if (request !== availabilityRequest.current) return;
    fetchingAvailability.current = false;

    if (res.success && res.data) {
      setSeatLoadError(null);
      setMissingShow(false);
      let nextShow = res.data.show;
      // Older deployments expose screen metadata on the show detail endpoint.
      if (!nextShow.screenName) {
        if (screenMetadata.current?.showId !== showId) {
          const details = await apiRequest<{ show: { screen: { name: string; timeZone: string } } }>(`/shows/${showId}`);
          if (request !== availabilityRequest.current) return;
          if (details.success && details.data?.show.screen) {
            screenMetadata.current = { showId, ...details.data.show.screen };
          }
        }
        if (screenMetadata.current?.showId === showId) {
          nextShow = { ...nextShow, screenName: screenMetadata.current.name, timeZone: screenMetadata.current.timeZone };
        }
      }
      setShow(nextShow);
      setSeats(res.data.seats);

      // If any currently selected seat was held or booked by another user, deselect it
      setSelectedSeatIds((prevSelected) => {
        const availableIds = new Set(
          res.data!.seats
            .filter((s) => s.status === 'AVAILABLE' || s.status === 'HELD_BY_YOU')
            .map((s) => s.seatId)
        );
        const filtered = prevSelected.filter((id) => availableIds.has(id));
        return filtered.length === prevSelected.length ? prevSelected : filtered;
      });
    } else {
      setMissingShow(res.status === 404);
      if (res.status === 404) setShow(null);
      setSeatLoadError(res.error?.message || 'Could not load seating data.');
    }

    if (isInitial) setLoading(false);
  };

  const handleToggleSeat = (seatId: string) => {
    setErrorMessage(null);
    const seat = seats.find(item => item.seatId === seatId);
    if (!seat || seat.status === 'HELD' || seat.status === 'BOOKED') return;
    setPreviewSeatId(null);
    if (selectedSeatIds.includes(seatId)) {
      setSelectedSeatIds(selectedSeatIds.filter((id) => id !== seatId));
    } else {
      if (selectedSeatIds.length >= 6) {
        setErrorMessage('You can select a maximum of 6 seats per transaction.');
        return;
      }
      setSelectedSeatIds([...selectedSeatIds, seatId]);
    }
  };

  const handleInitiateHold = async () => {
    setErrorMessage(null);
    if (holding) return;

    if (!user) {
      setShowAuthModal(true);
      return;
    }

    if (selectedSeatIds.length === 0) {
      setErrorMessage('Please select at least 1 seat to hold.');
      return;
    }

    setHolding(true);
    const res = await apiRequest<{
      bookingId: string;
      totalAmount: string;
      holdExpiresAt: string;
    }>(`/shows/${showId}/hold`, {
      method: 'POST',
      body: JSON.stringify({ seatIds: selectedSeatIds }),
    });

    setHolding(false);

    if (res.success && res.data) {
      setReleaseError(null);
      setActiveBookingId(res.data.bookingId);
      setTotalAmount(res.data.totalAmount);
      setHoldExpiresAt(res.data.holdExpiresAt);
      setShowPaymentModal(true);
      fetchSeatData(false);
    } else {
      setErrorMessage(res.error?.message || 'Could not hold selected seats. They may have just been taken.');
      fetchSeatData(false);
    }
  };

  const handleSimulatePaymentSuccess = async () => {
    if (!activeBookingId) return;

    const res = await apiRequest<{ bookingId: string; status: 'CONFIRMED'; totalAmount: string; movieTitle: string; startTime: string; seats: string[]; confirmedAt: string }>(`/bookings/${activeBookingId}/simulate-payment`, {
      method: 'POST',
      headers: { 'Idempotency-Key': activeBookingId + '-SUCCESS' },
      body: JSON.stringify({ status: 'SUCCESS' }),
    });

    if (res.success && res.data && res.data.status === 'CONFIRMED') {
      setShowPaymentModal(false);
      setActiveBookingId(null);
      void fetchSeatData(false);
      if (onBookingSuccess) {
        onBookingSuccess({
          id: res.data.bookingId, movieTitle: res.data.movieTitle, screenName: show?.screenName ?? '',
          startTime: res.data.startTime, totalAmount: res.data.totalAmount, status: 'CONFIRMED',
          holdExpiresAt, seats: res.data.seats, paymentStatus: 'SUCCESS', createdAt: res.data.confirmedAt,
        });
      } else {
        navigate('/my-bookings');
      }
    } else {
      setReleaseError(res.error?.message || 'Payment failed. Try again.');
      void fetchSeatData(false);
    }
  };

  const handleSimulatePaymentFailure = async () => {
    if (!activeBookingId) return;

    const res = await apiRequest(`/bookings/${activeBookingId}/simulate-payment`, {
      method: 'POST',
      headers: { 'Idempotency-Key': activeBookingId + '-FAILED' },
      body: JSON.stringify({ status: 'FAILED' }),
    });

    if (!res.success) {
      setReleaseError(res.error?.message || 'Could not process payment. Try again.');
    }
    void fetchSeatData(false);
    return res.success;
  };

  const handleCancelHold = async () => {
    if (activeBookingId) {
      const res = await apiRequest(`/bookings/${activeBookingId}/release`, { method: 'POST' });
      if (!res.success) {
        setReleaseError(res.error?.message ?? 'Could not release the hold. Try again.');
        return;
      }
    }
    setShowPaymentModal(false);
    setActiveBookingId(null);
    setSelectedSeatIds([]);
    void fetchSeatData(false);
  };

  const handleHoldExpire = () => {
    setErrorMessage('Your hold expired. Choose your seats again.');
    setShowPaymentModal(false);
    setActiveBookingId(null);
    setSelectedSeatIds([]);
    fetchSeatData(false);
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 16px', color: '#bdb2a4' }}>
        Loading seats…
      </div>
    );
  }

  if (!show) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 16px', color: '#f87171' }}>
        <h2>{missingShow ? 'Show session not found' : 'Could not load show'}</h2>
        {!missingShow && <><p role="alert">{seatLoadError}</p><button onClick={() => fetchSeatData(true)}>Retry</button></>}
        <button onClick={onBack} className="btn btn-outline" style={{ marginTop: '16px' }}>
          Back to Movies
        </button>
      </div>
    );
  }

  // Calculate selected seat names (e.g. A1, A2)
  const selectedSeatLabels = selectedSeatIds
    .map((id) => {
      const s = seats.find((seat) => seat.seatId === id);
      return s ? `${s.row}${s.number}` : id;
    })
    .join(', ');

  return (
    <div className="animate-fade-in" style={{ maxWidth: '1240px', margin: '0 auto', padding: '0 16px 40px' }}>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <button
          onClick={() => {
            if (onBack) onBack();
            else navigate('/');
          }}
          className="btn btn-outline"
          style={{ padding: '8px 16px', fontSize: '0.85rem' }}
        >
          <ChevronLeft size={16} /> Back to Movies
        </button>
        <button
          onClick={() => fetchSeatData(false)}
          className="btn btn-outline"
          title="Refresh Availability"
          style={{ padding: '8px 14px', fontSize: '0.85rem' }}
        >
          <RefreshCw size={14} /> Refresh Seats
        </button>
      </div>

      {/* Show Info & Action Bar */}
      <div
        className="glass-panel booking-summary"
        style={{
          padding: '24px 28px',
          marginBottom: '24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '20px',
        }}
      >
        <div>
          <p className="booking-heading-label">{show.screenName} · {seats.length} seats</p>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, marginTop: '4px' }}>{show.movieTitle}</h1>
          <div style={{ display: 'flex', gap: '20px', marginTop: '6px', color: '#bdb2a4', fontSize: '0.88rem' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              <Clock size={14} />{' '}
              {new Date(show.startTime).toLocaleString([], { timeZone: show.timeZone, weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              ₹{show.price} / seat
            </span>
          </div>
        </div>

        {/* Selection checkout summary */}
        <div className="booking-selection" style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'right' }} aria-live="polite"><p className="summary-context">{show.movieTitle} · {show.screenName}</p>
            <div style={{ fontSize: '0.85rem', color: '#cbbfb1', fontWeight: 600 }}>
              Selected seats: <motion.span key={selectedSeatLabels} initial={reduced ? false : { opacity: .5 }} animate={{ opacity: 1 }} transition={timing} style={{ color: '#f0c088', fontWeight: 600 }}>{selectedSeatLabels || 'None'}</motion.span>
            </div>
            <div style={{ fontSize: '1.6rem', fontWeight: 700, color: '#38C98B' }}>
              ₹{activeBookingId ? totalAmount : seatSubtotal(show.price, selectedSeatIds.length)}
            </div>
          </div>
          <button
            onClick={handleInitiateHold}
            disabled={selectedSeatIds.length === 0 || holding}
            className="btn btn-primary"
            style={{ padding: '12px 28px', fontSize: '1rem', fontWeight: 700 }}
          >
            <Sparkles size={16} />
            {holding ? 'Holding seats…' : 'Continue'}
          </button>
        </div>
      </div>

      {seatLoadError && <p role="alert">{seatLoadError} <button onClick={() => fetchSeatData(false)}>Retry</button></p>}
      {errorMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 18px',
            borderRadius: '12px',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#FF626E',
            marginBottom: '20px',
            fontSize: '0.9rem',
          }}
        >
          <ShieldAlert size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main Seat Map Area */}
      <div className="glass-panel" style={{ padding: '24px 24px', marginBottom: '40px' }}>
        {/* View Mode Switcher & Legend Bar */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '14px',
            marginBottom: '20px',
            paddingBottom: '16px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.85rem', color: '#bdb2a4', fontWeight: 600 }}>View:</span>
            <button
              onClick={() => {
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('webgl2');
                if (!context) {
                  setErrorMessage('3D view is unavailable. Continue with the seat map.'); return;
                }
                context.getExtension('WEBGL_lose_context')?.loseContext();
                setViewMode('3D');
              }}
              className={`btn ${viewMode === '3D' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '6px 14px', fontSize: '0.85rem', borderRadius: '8px' }}
            >
              <Box size={14} /> 3D view
            </button>
            <button
              onClick={() => setViewMode('2D')}
              className={`btn ${viewMode === '2D' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '6px 14px', fontSize: '0.85rem', borderRadius: '8px' }}
            >
              <Grid size={14} /> Seat map
            </button>
          </div>
          {!selectedSeatIds.length && !activeBookingId && !holding && !seatLoadError && (
            <SeatSuggestion seats={seats} onChoose={ids => {
              setSelectedSeatIds(ids);
              setPreviewSeatId(ids[0]);
            }} />
          )}
        </div>

        {viewMode === '3D' ? (
          <ViewerFallback onFailure={() => { setViewMode('2D'); setErrorMessage('3D view is unavailable. Continue with the seat map.'); }}>
          <Suspense fallback={<p role="status" className="cinema-state">Loading 3D view…</p>}><CinemaAuditorium3D
            seats={seats}
            selectedSeatIds={selectedSeatIds}
            onToggleSeat={handleToggleSeat}
            maxSelectable={6}
            movieTitle={show.movieTitle}
            moviePosterUrl={show.posterUrl || movie?.posterUrl || null}
            seatPrice={show.price}
            externalPreviewSeatId={previewSeatId && selectedSeatIds.includes(previewSeatId) ? previewSeatId : null}
            onResetExternalPreview={() => setPreviewSeatId(null)}
            onFallback={() => { setViewMode('2D'); setErrorMessage('3D view is unavailable. Continue with the seat map.'); }}
          /></Suspense></ViewerFallback>
        ) : (
          <SeatMap
            seats={seats}
            selectedSeatIds={selectedSeatIds}
            onToggleSeat={handleToggleSeat}
            maxSelectable={6}
            inspectedSeatId={previewSeatId}
            onPreviewSeatIn3D={(seat) => {
              setPreviewSeatId(seat.seatId);
            }}
          />
        )}
      </div>

      {/* Review booking Modal */}
      <AnimatePresence>{showPaymentModal && activeBookingId && (
        <PaymentModal
          bookingId={activeBookingId}
          totalAmount={totalAmount}
          expiresAt={holdExpiresAt}
          movieTitle={show.movieTitle}
          selectedSeatCount={selectedSeatIds.length}
          onSuccess={handleSimulatePaymentSuccess}
          onFail={handleSimulatePaymentFailure}
          releaseError={releaseError}
          onCancel={handleCancelHold}
          onExpire={handleHoldExpire}
        />
      )}</AnimatePresence>

      {/* Auth Modal if user attempts checkout while unauthenticated */}
      <AnimatePresence>{showAuthModal && (
        <AuthModal
          onSuccess={() => {
            setShowAuthModal(false);
            handleInitiateHold();
          }}
          onCancel={() => setShowAuthModal(false)}
        />
      )}</AnimatePresence>
    </div>
  );
};
