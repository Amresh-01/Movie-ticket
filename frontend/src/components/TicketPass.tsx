import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { apiRequest } from '../api/client';

interface Pass { png: string; pdf: string }
interface Validation { movie: string; when: string; screen: string; seats: string[] }

export function TicketPass({ id }: { id: string }) {
  const [pass, setPass] = useState<Pass>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setPass(undefined);
    setError('');
    void apiRequest<Pass>('/bookings/' + encodeURIComponent(id) + '/ticket', { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        if (result.success && result.data?.png && result.data.pdf) setPass(result.data);
        else setError(result.status === 409 ? 'This pass is no longer valid.' : 'Could not load your pass.');
      });
    return () => controller.abort();
  }, [id, attempt]);
  return <section aria-label="Admission pass" style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
    {pass ? <>
      <img width={210} height={210} style={{ maxWidth: '100%', height: 'auto' }}
        alt="Ticket QR code for staff verification" src={'data:image/png;base64,' + pass.png} />
      <a className="btn btn-outline" download={'CineSpot-' + id + '.pdf'}
        href={'data:application/pdf;base64,' + pass.pdf}>Download ticket PDF</a>
    </> : error ? <>
      <p role="alert">{error}</p>
      <button className="btn btn-outline" onClick={() => setAttempt(n => n + 1)}>Retry</button>
    </> : <p role="status">Loading your pass…</p>}
  </section>;
}

export function VerifyTicket() {
  const { hash } = useLocation();
  const [attempt, setAttempt] = useState(0);
  const [details, setDetails] = useState<Validation>();
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setDetails(undefined);
    setError('');
    void apiRequest<Validation>('/tickets/verify', {
      signal: controller.signal, method: 'POST', body: JSON.stringify({ code: hash.slice(1) }),
    }).then(result => {
      if (controller.signal.aborted) return;
      if (result.success && result.data) setDetails(result.data);
      else if (result.status === 401 || result.status === 403) setError('Sign in as an administrator and scan again.');
      else setError(result.error?.message ?? 'Verification failed. Try again.');
    });
    return () => controller.abort();
  }, [hash, attempt]);
  return <section className="cinema-page" aria-live="polite">
    <h1>Ticket verification</h1>
    {details ? <>
      <h2>Confirmed · Simulated payment</h2>
      <p>{details.movie} · {details.screen}</p>
      <p>{details.when}</p>
      <p>Seats: {details.seats.join(', ')}</p>
    </> : error ? <p role="alert">{error}</p> : <p>Checking booking…</p>}
    {(details || error) && <button className="btn btn-outline" onClick={() => setAttempt(n => n + 1)}>Check again</button>}
  </section>;
}
