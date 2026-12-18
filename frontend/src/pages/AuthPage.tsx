import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Film } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { User } from '../types';
import './AuthPage.css';
import { Reveal } from '../components/Motion';
import { PasswordResetForm } from '../components/PasswordResetForm';

export function AuthPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { login, user } = useAuth();
  const from: unknown = state?.from;
  const destination = typeof from === 'string' && /^\/(?![\/\\])/.test(from) ? from : '/';

  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const result = await apiRequest<{ user: User; token: string }>(isRegister ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: JSON.stringify(isRegister ? { name: name.trim(), email: email.trim(), password } : { email: email.trim(), password }),
      });
      if (!result.success || !result.data) {
        const detail = result.error?.details;
        const message = Array.isArray(detail) ? detail[0]?.message : undefined;
        setError(message || result.error?.message || 'Could not complete your request. Please try again.');
        return;
      }
      login(result.data.token, result.data.user);
      navigate(result.data.user.role === 'ADMIN' ? '/admin' : destination, { replace: true });
    } finally {
      setLoading(false);
    }
  }

  const title = user ? 'You’re signed in' : isRegister ? 'Create an account' : 'Sign in';

  return (
    <div className="auth-shell">
      <div className="auth-art" aria-hidden="true" />
      <section className="auth-panel" aria-labelledby="auth-title">
        <Link className="auth-brand" to="/"><Film size={23} aria-hidden="true" /> CineSpot</Link>
        <Reveal className="auth-content">
          <h1 id="auth-title">{resetting ? 'Account recovery' : title}</h1>
          {resetting ? <PasswordResetForm onBack={() => setResetting(false)} /> : user ? (
            <>
              <p className="auth-intro">{user.email}</p>
              <Link className="auth-submit" to={user.role === 'ADMIN' ? '/admin' : destination}>
                {user.role === 'ADMIN' ? 'Open admin dashboard' : 'Continue'} <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </>
          ) : (
            <>
              <p className="auth-intro">{isRegister ? 'Create an account to book seats and manage your tickets.' : 'Sign in to book seats and view your tickets.'}</p>
              <form className="auth-form" onSubmit={handleSubmit} aria-busy={loading}>
                {isRegister && (
                  <label htmlFor="auth-name">Full name
                    <input id="auth-name" name="name" autoComplete="name" required minLength={2}
                      value={name} onChange={event => setName(event.target.value)} />
                  </label>
                )}
                <label htmlFor="auth-email">Email address
                  <input id="auth-email" name="email" type="email" autoComplete="email" required
                    value={email} onChange={event => setEmail(event.target.value)} />
                </label>
                <div className="auth-password-field">
                  <label htmlFor="auth-password">Password</label>
                  <div className="auth-password">
                    <input id="auth-password" name="password" type={showPassword ? 'text' : 'password'}
                      autoComplete={isRegister ? 'new-password' : 'current-password'} required
                      minLength={isRegister ? 8 : undefined} aria-describedby={isRegister ? 'auth-password-hint' : undefined}
                      value={password} onChange={event => setPassword(event.target.value)} />
                    <button className="auth-reveal" type="button" onClick={() => setShowPassword(value => !value)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}>
                      {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                    </button>
                  </div>
                  {isRegister && <span id="auth-password-hint" className="auth-hint">At least 8 characters</span>}
                </div>
                {error && <p className="auth-error" role="alert">{error}</p>}
                <button className="auth-submit" type="submit" disabled={loading}>
                  {loading ? (isRegister ? 'Creating account…' : 'Signing in…') : title}
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </form>
              {!isRegister && <button className="auth-back" type="button" disabled={loading} onClick={() => { setResetting(true); setError(null); setPassword(''); }}>Forgot password?</button>}
              <p className="auth-switch">
                {isRegister ? 'Already have an account?' : 'New to CineSpot?'}{' '}
                <button type="button" disabled={loading} onClick={() => {
                  setIsRegister(value => !value);
                  setError(null);
                  setPassword('');
                  setShowPassword(false);
                }}>{isRegister ? 'Sign in' : 'Create an account'}</button>
              </p>
            </>
          )}
        </Reveal>
        <Link className="auth-back" to="/"><ArrowLeft size={16} aria-hidden="true" /> Browse movies</Link>
      </section>
    </div>
  );
}
