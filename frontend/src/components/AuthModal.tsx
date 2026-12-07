import { useDialog } from './useDialog';
import { motion } from 'motion/react';
import { dialogMotion } from './Motion';
import { PasswordResetForm } from './PasswordResetForm';
import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import { User, LogIn, Lock, Mail } from 'lucide-react';

interface AuthModalProps {
  onSuccess: () => void;
  onCancel: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onSuccess, onCancel }) => {
  const { login } = useAuth();
  const [isRegister, setIsRegister] = useState<boolean>(false);
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [resetting, setResetting] = useState(false);

  const dialogRef = useDialog(onCancel, loading);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = isRegister ? '/auth/register' : '/auth/login';
      const payload = isRegister ? { name, email, password } : { email, password };

      const res = await apiRequest<{ user: any; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success && res.data) {
        login(res.data.token, res.data.user);
        onSuccess();
      } else {
        setError(res.error?.message || 'Authentication failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div {...dialogMotion} className="modal-overlay">
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Sign in to book" className="glass-panel modal-content" style={{ padding: '32px' }}>
        {resetting ? <PasswordResetForm onBusyChange={setLoading} onBack={() => setResetting(false)} /> : <>
        <h3 style={{ fontSize: '1.4rem', fontWeight: 600, marginBottom: '6px' }}>
          {isRegister ? 'Create an Account' : 'Sign in'}
        </h3>
        <p style={{ color: '#bdb2a4', fontSize: '0.85rem', marginBottom: '24px' }}>
          {isRegister
            ? 'Sign up to select and book your movie tickets.'
            : 'Sign in to confirm and manage your movie bookings.'}
        </p>

        {error && (
          <div
            style={{
              padding: '10px 14px',
              borderRadius: '8px',
              background: 'rgba(239, 68, 68, 0.2)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              color: '#f87171',
              fontSize: '0.85rem',
              marginBottom: '16px',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {isRegister && (
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '6px' }}>
                Full Name
              </label>
              <div style={{ position: 'relative' }}>
                <User size={16} color="#bdb2a4" style={{ position: 'absolute', left: '12px', top: '12px' }} />
                <input
                  type="text"
                  required
                  placeholder="e.g. John Doe"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px 10px 38px',
                    borderRadius: '8px',
                    background: 'rgba(23, 19, 16, 0.8)',
                    border: '1px solid var(--border-glass)',
                    color: '#fff',
                  }}
                />
              </div>
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '6px' }}>
              Email Address
            </label>
            <div style={{ position: 'relative' }}>
              <Mail size={16} color="#bdb2a4" style={{ position: 'absolute', left: '12px', top: '12px' }} />
              <input
                type="email"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 38px',
                  borderRadius: '8px',
                  background: 'rgba(23, 19, 16, 0.8)',
                  border: '1px solid var(--border-glass)',
                  color: '#fff',
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '6px' }}>
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <Lock size={16} color="#bdb2a4" style={{ position: 'absolute', left: '12px', top: '12px' }} />
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px 10px 38px',
                  borderRadius: '8px',
                  background: 'rgba(23, 19, 16, 0.8)',
                  border: '1px solid var(--border-glass)',
                  color: '#fff',
                }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: '100%', marginTop: '8px', padding: '12px' }}
          >
            <LogIn size={18} />
            {isRegister ? 'Register' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: '20px', textAlign: 'center', fontSize: '0.85rem', color: '#bdb2a4' }}>
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button
            onClick={() => {
              setIsRegister(!isRegister);
              setError(null);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#818cf8',
              fontWeight: 600,
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            {isRegister ? 'Sign In' : 'Register Now'}
          </button>
        </div>

        <button
          onClick={onCancel}
          className="btn btn-outline"
          style={{ width: '100%', marginTop: '16px', padding: '8px' }}
        >
          Cancel
        </button>
        {!isRegister && <button className="btn btn-outline" type="button" disabled={loading} onClick={() => { setResetting(true); setPassword(''); }}>Forgot password?</button>}
        </>}
      </div>
    </motion.div>
  );
};
