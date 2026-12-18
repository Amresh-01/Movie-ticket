import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';

export function PasswordResetForm({ onBack, onBusyChange }: { onBack: () => void; onBusyChange?: (busy: boolean) => void }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  useLayoutEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));

  async function send() {
    if (busy || remaining) return;
    setBusy(true); setError('');
    try {
      const result = await apiRequest<{ retryAfterSeconds: number }>('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) });
      if (!result.success) { setError(result.error?.message ?? 'Could not request a code. Try again.'); return; }
      setSent(true); setCode('');
      const receivedAt = Date.now();
      setNow(receivedAt);
      setDeadline(receivedAt + (result.data?.retryAfterSeconds ?? 60) * 1000);
      setMessage('If an account exists and sending is permitted, a code will arrive. Check spam too. Codes expire after 10 minutes.');
    } finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!sent) { await send(); return; }
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    if (new TextEncoder().encode(password).length > 72) { setError('Use at most 72 UTF-8 bytes for your password.'); return; }
    setBusy(true); setError('');
    try {
      const result = await apiRequest('/auth/reset-password', { method: 'POST', body: JSON.stringify({ email, code, password }) });
      if (!result.success) { setError(result.error?.message ?? 'Could not reset password. Try again.'); return; }
      setDone(true); setPassword(''); setConfirm(''); setCode('');
      setMessage('Password changed. All previous sessions have ended. Sign in with your new password.');
    } finally { setBusy(false); }
  }
  return <section aria-label="Reset password">
    <h2>{done ? 'Password changed' : 'Reset your password'}</h2>
    {message && <p role="status" className="auth-intro">{message}</p>}
    {!done && <form className="auth-form" onSubmit={submit} aria-busy={busy}>
      <label>Email address<input type="email" autoComplete="email" required value={email} readOnly={sent} onChange={event => setEmail(event.target.value)} /></label>
      {sent && <>
        <label>Email code<input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} aria-describedby="reset-code-help" /></label>
        <p id="reset-code-help" className="auth-hint">Enter the latest six-digit code. You can paste it here.</p>
        <label>New password<input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} /></label>
        <label>Confirm new password<input type="password" autoComplete="new-password" required value={confirm} onChange={event => setConfirm(event.target.value)} /></label>
      </>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      <button className="auth-submit" disabled={busy} type="submit">{busy ? 'Please wait…' : sent ? 'Reset password' : 'Send reset code'}</button>
      {sent && <>
        <button className="btn btn-outline" type="button" disabled={busy || remaining > 0} onClick={() => void send()}>{remaining ? `Resend in ${remaining}s` : 'Resend code'}</button>
        <button className="btn btn-outline" type="button" disabled={busy} onClick={() => { setSent(false); setCode(''); setMessage(''); setError(''); }}>Use a different email</button>
      </>}
    </form>}
    <button className="btn btn-outline" style={{ marginTop: 16 }} type="button" disabled={busy} onClick={onBack}>Back to sign in</button>
  </section>;
}
