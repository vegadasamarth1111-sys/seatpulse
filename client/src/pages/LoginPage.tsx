import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
  UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { AuthShell } from '../components/AuthShell';
import { Spinner } from '../components/Loaders';
import { ApiError } from '../lib/api';

const demoAccounts = [
  { role: 'Guest', email: 'sam@seatpulse.dev', password: 'Demo@12345', tone: 'guest' },
  { role: 'Organizer', email: 'organizer@seatpulse.dev', password: 'Organizer@12345', tone: 'organizer' },
  { role: 'Admin', email: 'admin@seatpulse.dev', password: 'Admin@12345', tone: 'admin' },
];

function safeNext(value: string | null): string {
  if (!value) return '';
  if (!value.startsWith('/') || value.startsWith('//')) return '';
  return value;
}

export function LoginPage() {
  useDocumentTitle('Sign in');
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      const target = next || (user.role === 'user' ? '/account/bookings' : '/admin');
      navigate(target, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  if (user && !submitting) return <Navigate to={next || (user.role === 'user' ? '/account/bookings' : '/admin')} replace />;

  const fillDemo = (account: (typeof demoAccounts)[number]) => {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
    toast.info(`${account.role} credentials filled. Hit sign in to continue.`);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const signedIn = await login({ email: email.trim(), password, remember });
      toast.success(`Welcome back, ${signedIn.name.split(' ')[0]}.`);
      navigate(next || (signedIn.role === 'user' ? '/account/bookings' : '/admin'), { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Pick up where you left off."
      subtitle="Sign in to hold seats, finish a checkout, or find the tickets already in your pocket."
      footer={
        <p>
          New to SeatPulse?{' '}
          <Link to={`/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Create an account</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {error && (
          <div className="form-error">
            <AlertCircle size={16} /> {error}
          </div>
        )}

        <div className="field">
          <label htmlFor="login-email">Email address</label>
          <div className="input-with-icon">
            <Mail size={17} />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>
        </div>

        <div className="field">
          <div className="label-row">
            <label htmlFor="login-password">Password</label>
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
          <div className="input-with-icon">
            <LockKeyhole size={17} />
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Your password"
              required
            />
            <button
              type="button"
              className="input-action"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <label className="checkbox-row">
          <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
          <span className="checkbox-box" aria-hidden="true" />
          Keep me signed in for 30 days
        </label>

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
          {submitting ? (
            <>
              <Spinner size={17} /> Signing in…
            </>
          ) : (
            <>
              Sign in <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>

      <div className="demo-box">
        <div className="demo-box-head">
          <span>
            <Sparkles size={14} /> Demo access
          </span>
          <small>Tap a role to fill the form</small>
        </div>
        <div className="demo-accounts">
          {demoAccounts.map((account) => (
            <button key={account.role} type="button" className={`demo-account ${account.tone}`} onClick={() => fillDemo(account)}>
              <span className="demo-avatar">
                {account.role === 'Admin' ? <ShieldCheck size={15} /> : <UserRound size={15} />}
              </span>
              <span>
                <strong>{account.role}</strong>
                <small>{account.email}</small>
              </span>
              <em>{account.password}</em>
            </button>
          ))}
        </div>
        <p className="demo-note">A guest can book. Organizer and admin accounts unlock the studio.</p>
      </div>
    </AuthShell>
  );
}
