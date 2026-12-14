import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { AuthShell } from '../components/AuthShell';
import { Spinner } from '../components/Loaders';
import { passwordScore } from '../lib/format';

export function ResetPasswordPage() {
  useDocumentTitle('Set a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  const strength = passwordScore(password);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError('Include at least one letter and one number.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await api.auth.resetPassword(token, password);
      setDone(true);
      toast.success('Password updated. Sign in with your new password.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <AuthShell
        eyebrow="Invalid link"
        title="This reset link is incomplete."
        subtitle="Reset links include a unique token. Request a new one to continue."
        backTo="/forgot-password"
        footer={
          <p>
            <Link to="/forgot-password">Request another reset link</Link>
          </p>
        }
      >
        <div className="form-error">
          <AlertCircle size={16} /> No reset token was found in this URL.
        </div>
        <Link to="/login" className="btn btn-primary btn-block btn-lg">
          Back to sign in <ArrowRight size={17} />
        </Link>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell
        eyebrow="All set"
        title="Your password has been updated."
        subtitle="For your security, every other session was signed out. Use your new password to get back in."
        backTo="/login"
      >
        <div className="reset-success">
          <span>
            <CheckCircle2 size={26} />
          </span>
          <p>The reset link has been used and can no longer be replayed.</p>
          <Link to="/login" className="btn btn-primary btn-block btn-lg">
            Sign in <ArrowRight size={17} />
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Almost there"
      title="Set a new password."
      subtitle="Choose something strong that you have not used elsewhere."
      backTo="/login"
      footer={
        <p>
          <Link to="/login">Back to sign in</Link>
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
          <label htmlFor="new-password">New password</label>
          <div className="input-with-icon">
            <LockKeyhole size={17} />
            <input
              id="new-password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 8 characters"
            />
            <button
              type="button"
              className="input-action"
              onClick={() => setShow((value) => !value)}
              aria-label={show ? 'Hide password' : 'Show password'}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {password && (
            <div className="strength-meter">
              <div className="strength-bars">
                {[1, 2, 3, 4, 5].map((level) => (
                  <span key={level} className={level <= strength.score ? `on score-${strength.score}` : ''} />
                ))}
              </div>
              <small>{strength.label}</small>
            </div>
          )}
        </div>

        <div className="field">
          <label htmlFor="confirm-password">Confirm new password</label>
          <div className="input-with-icon">
            <LockKeyhole size={17} />
            <input
              id="confirm-password"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              placeholder="Type it again"
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
          {submitting ? (
            <>
              <Spinner size={17} /> Updating password…
            </>
          ) : (
            <>
              Update password <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>
    </AuthShell>
  );
}
