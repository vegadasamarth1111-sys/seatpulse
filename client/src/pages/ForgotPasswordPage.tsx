import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Copy, Mail, Sparkles } from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { AuthShell } from '../components/AuthShell';
import { Spinner } from '../components/Loaders';

export function ForgotPasswordPage() {
  useDocumentTitle('Reset your password');
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    setDemoUrl('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.auth.forgotPassword(email.trim());
      setMessage(response.message);
      if (response.demoResetUrl) setDemoUrl(response.demoResetUrl);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const copyResetLink = async () => {
    if (!demoUrl) return;
    try {
      await navigator.clipboard.writeText(demoUrl);
      toast.success('Reset link copied.');
    } catch {
      toast.error('Could not copy the link. Open it directly instead.');
    }
  };

  return (
    <AuthShell
      eyebrow="Account recovery"
      title="Lost your password?"
      subtitle="Enter the email on your account and we will create a secure reset link."
      backTo="/login"
      footer={
        <p>
          Remembered it? <Link to="/login">Back to sign in</Link>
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
          <label htmlFor="forgot-email">Email address</label>
          <div className="input-with-icon">
            <Mail size={17} />
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={submitting}>
          {submitting ? (
            <>
              <Spinner size={17} /> Creating reset link…
            </>
          ) : (
            <>
              Send reset link <ArrowRight size={17} />
            </>
          )}
        </button>
      </form>

      {message && (
        <div className="reset-result">
          <div className="reset-result-head">
            <CheckCircle2 size={20} />
            <strong>Check your inbox</strong>
          </div>
          <p>{message}</p>
          {demoUrl ? (
            <>
              <div className="demo-reset-note">
                <Sparkles size={14} />
                <span>
                  Sandbox mode: there is no mail server, so use the reset link directly. In production this would be
                  emailed.
                </span>
              </div>
              <div className="reset-link-box">
                <a href={demoUrl}>Open reset link</a>
                <button type="button" className="icon-button small" onClick={copyResetLink} aria-label="Copy reset link">
                  <Copy size={14} />
                </button>
              </div>
            </>
          ) : (
            <p className="muted-text">If an account exists for that email, a link will arrive shortly.</p>
          )}
        </div>
      )}
    </AuthShell>
  );
}
