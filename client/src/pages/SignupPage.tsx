import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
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
import { passwordScore } from '../lib/format';

function safeNext(value: string | null): string {
  if (!value) return '';
  if (!value.startsWith('/') || value.startsWith('//')) return '';
  return value;
}

export function SignupPage() {
  useDocumentTitle('Create an account');
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', terms: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={next || '/account/bookings'} replace />;

  const strength = passwordScore(form.password);

  const update = (field: keyof typeof form, value: string | boolean) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
    setServerError('');
  };

  const validate = () => {
    const nextErrors: Record<string, string> = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Please enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (form.password.length < 8) nextErrors.password = 'Use at least 8 characters.';
    else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
      nextErrors.password = 'Include at least one letter and one number.';
    }
    if (form.confirm !== form.password) nextErrors.confirm = 'Passwords do not match.';
    if (!form.terms) nextErrors.terms = 'Please accept the demo terms to continue.';
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setServerError('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      const created = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        acceptTerms: true,
      });
      toast.success(`Welcome to SeatPulse, ${created.name.split(' ')[0]}.`);
      navigate(next || '/events', { replace: true });
    } catch (error) {
      const apiError = error as ApiError;
      setServerError(apiError.message);
      const fieldErrors = (apiError.details as { fieldErrors?: Record<string, string[]> } | undefined)?.fieldErrors;
      if (fieldErrors) {
        const mapped: Record<string, string> = {};
        for (const [field, messages] of Object.entries(fieldErrors)) {
          if (messages?.[0]) mapped[field] = messages[0];
        }
        setErrors((current) => ({ ...current, ...mapped }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Create your account"
      title="Your seat is one step away."
      subtitle="One account for every show, every hold and every ticket. It takes less than a minute."
      footer={
        <p>
          Already have an account? <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <div className="form-error">
            <AlertCircle size={16} /> {serverError}
          </div>
        )}

        <div className="field">
          <label htmlFor="signup-name">Full name</label>
          <div className={`input-with-icon ${errors.name ? 'invalid' : ''}`}>
            <UserRound size={17} />
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              placeholder="Sam Kapoor"
            />
          </div>
          {errors.name && <span className="field-error">{errors.name}</span>}
        </div>

        <div className="field">
          <label htmlFor="signup-email">Email address</label>
          <div className={`input-with-icon ${errors.email ? 'invalid' : ''}`}>
            <Mail size={17} />
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(event) => update('email', event.target.value)}
              placeholder="you@example.com"
            />
          </div>
          {errors.email && <span className="field-error">{errors.email}</span>}
        </div>

        <div className="field">
          <label htmlFor="signup-password">Password</label>
          <div className={`input-with-icon ${errors.password ? 'invalid' : ''}`}>
            <LockKeyhole size={17} />
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => update('password', event.target.value)}
              placeholder="At least 8 characters"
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
          {form.password && (
            <div className="strength-meter">
              <div className="strength-bars">
                {[1, 2, 3, 4, 5].map((level) => (
                  <span key={level} className={level <= strength.score ? `on score-${strength.score}` : ''} />
                ))}
              </div>
              <small>
                {strength.label} · use letters, numbers and a symbol
              </small>
            </div>
          )}
          {errors.password && <span className="field-error">{errors.password}</span>}
        </div>

        <div className="field">
          <label htmlFor="signup-confirm">Confirm password</label>
          <div className={`input-with-icon ${errors.confirm ? 'invalid' : ''}`}>
            <ShieldCheck size={17} />
            <input
              id="signup-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={form.confirm}
              onChange={(event) => update('confirm', event.target.value)}
              placeholder="Type it again"
            />
            {form.confirm && form.confirm === form.password && <Check size={17} className="input-check" />}
          </div>
          {errors.confirm && <span className="field-error">{errors.confirm}</span>}
        </div>

        <label className="checkbox-row terms-check">
          <input type="checkbox" checked={form.terms} onChange={(event) => update('terms', event.target.checked)} />
          <span className="checkbox-box" aria-hidden="true" />
          <span>
            I agree to the demo terms. Payments are sandboxed and no real card is ever charged.
          </span>
        </label>
        {errors.terms && <span className="field-error">{errors.terms}</span>}

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
          {submitting ? (
            <>
              <Spinner size={17} /> Creating your account…
            </>
          ) : (
            <>
              Create account <ArrowRight size={17} />
            </>
          )}
        </button>

        <div className="auth-assurance">
          <span>
            <ShieldCheck size={14} /> Passwords hashed with bcrypt
          </span>
          <span>
            <Sparkles size={14} /> Instant access
          </span>
        </div>
      </form>
    </AuthShell>
  );
}
