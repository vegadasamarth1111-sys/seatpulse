import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  KeyRound,
  Loader2,
  LockKeyhole,
  LogOut,
  Mail,
  ShieldCheck,
  Sparkles,
  Ticket,
  UserRound,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Booking } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDocumentTitle } from '../hooks/useCountdown';
import { formatDate, money } from '../lib/format';
import { Avatar } from '../components/Avatar';
import { RoleBadge } from '../components/Badges';
import { Spinner } from '../components/Loaders';

export function AccountPage() {
  useDocumentTitle('Your profile');
  const { user, setUser, logout } = useAuth();
  const toast = useToast();

  const [name, setName] = useState(user?.name || '');
  const [hue, setHue] = useState(user?.avatarHue ?? 265);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');

  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(true);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setHue(user.avatarHue);
    }
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    api.bookings
      .mine()
      .then((response) => {
        if (active) setBookings(response.bookings);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setBookingsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const confirmed = bookings.filter((booking) => booking.status === 'confirmed');
  const upcoming = confirmed.filter((booking) => new Date(booking.event.startsAt).getTime() >= Date.now());
  const spend = confirmed.reduce((sum, booking) => sum + booking.totalCents, 0);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileError('');
    if (name.trim().length < 2) {
      setProfileError('Please enter your full name.');
      return;
    }
    setSavingProfile(true);
    try {
      const response = await api.auth.updateProfile({ name: name.trim(), avatarHue: hue });
      setUser(response.user);
      toast.success('Profile updated.');
    } catch (err) {
      setProfileError((err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError('');
    if (!passwords.current) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (passwords.next.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (!/[A-Za-z]/.test(passwords.next) || !/\d/.test(passwords.next)) {
      setPasswordError('New password needs at least one letter and one number.');
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const response = await api.auth.changePassword({
        currentPassword: passwords.current,
        newPassword: passwords.next,
      });
      setUser(response.user);
      setPasswords({ current: '', next: '', confirm: '' });
      toast.success('Password changed. Other sessions were signed out.');
    } catch (err) {
      setPasswordError((err as Error).message);
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="container account-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">
            <UserRound size={13} /> Your account
          </p>
          <h1>Good to see you, {user.name.split(' ')[0]}.</h1>
          <p>Manage your details, security, and the nights you have lined up.</p>
        </div>
        <Link to="/account/bookings" className="btn btn-primary">
          <Ticket size={16} /> My tickets <ArrowRight size={16} />
        </Link>
      </header>

      <div className="profile-hero">
        <div className="profile-avatar-wrap">
          <Avatar name={name || user.name} hue={hue} size="xl" />
          <span className="profile-status-dot" />
        </div>
        <div className="profile-hero-info">
          <div className="profile-name-row">
            <h2>{user.name}</h2>
            <RoleBadge role={user.role} />
          </div>
          <p>
            <Mail size={14} /> {user.email}
          </p>
          <p>
            <CalendarDaysIcon /> Member since {formatDate(user.createdAt)}
          </p>
        </div>
        <div className="profile-mini-stats">
          <div>
            <strong>{upcoming.length}</strong>
            <span>upcoming</span>
          </div>
          <div>
            <strong>{confirmed.length}</strong>
            <span>tickets</span>
          </div>
          <div>
            <strong>{money(spend)}</strong>
            <span>spent</span>
          </div>
        </div>
      </div>

      <div className="account-grid">
        <div className="account-col">
          <form className="panel" onSubmit={saveProfile}>
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Personal details</p>
                <h3>Make it yours</h3>
              </div>
              <UserRound size={18} />
            </div>

            {profileError && (
              <div className="form-error">
                <AlertCircle size={15} /> {profileError}
              </div>
            )}

            <div className="field">
              <label htmlFor="profile-name">Full name</label>
              <input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
            </div>
            <div className="field">
              <label htmlFor="profile-email">Email</label>
              <input id="profile-email" value={user.email} readOnly className="readonly" />
              <span className="field-hint">Email changes are disabled in this demo.</span>
            </div>
            <div className="field">
              <label htmlFor="profile-hue">Avatar colour</label>
              <div className="hue-picker">
                <input
                  id="profile-hue"
                  type="range"
                  min={0}
                  max={360}
                  value={hue}
                  onChange={(event) => setHue(Number(event.target.value))}
                  style={{ background: `linear-gradient(90deg, hsl(0 70% 55%), hsl(60 70% 55%), hsl(120 70% 55%), hsl(180 70% 55%), hsl(240 70% 55%), hsl(300 70% 55%), hsl(360 70% 55%))` }}
                />
                <Avatar name={name || user.name} hue={hue} size="sm" />
              </div>
            </div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={savingProfile}>
              {savingProfile ? (
                <>
                  <Spinner size={15} /> Saving…
                </>
              ) : (
                <>
                  <CheckCircle2 size={15} /> Save changes
                </>
              )}
            </button>
          </form>

          <div className="panel security-panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Security</p>
                <h3>Your account, protected</h3>
              </div>
              <ShieldCheck size={18} />
            </div>
            <ul className="security-list">
              <li>
                <LockKeyhole size={15} />
                <div>
                  <strong>bcrypt password hashing</strong>
                  <span>Passwords are salted and hashed; we never store the original.</span>
                </div>
              </li>
              <li>
                <KeyRound size={15} />
                <div>
                  <strong>Session revocation</strong>
                  <span>Changing your password invalidates every other session immediately.</span>
                </div>
              </li>
              <li>
                <ShieldCheck size={15} />
                <div>
                  <strong>{user.role === 'user' ? 'Guest access' : user.role === 'organizer' ? 'Organizer access' : 'Admin access'}</strong>
                  <span>Permissions are checked on the server for every request.</span>
                </div>
              </li>
            </ul>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void logout()}>
              <LogOut size={15} /> Sign out of this device
            </button>
          </div>
        </div>

        <div className="account-col">
          <form className="panel" onSubmit={changePassword}>
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Password</p>
                <h3>Change your password</h3>
              </div>
              <KeyRound size={18} />
            </div>
            {passwordError && (
              <div className="form-error">
                <AlertCircle size={15} /> {passwordError}
              </div>
            )}
            <div className="field">
              <label htmlFor="current-password">Current password</label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={passwords.current}
                onChange={(event) => setPasswords((current) => ({ ...current, current: event.target.value }))}
              />
            </div>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="new-password">New password</label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwords.next}
                  onChange={(event) => setPasswords((current) => ({ ...current, next: event.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="confirm-new-password">Confirm</label>
                <input
                  id="confirm-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwords.confirm}
                  onChange={(event) => setPasswords((current) => ({ ...current, confirm: event.target.value }))}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-ghost btn-sm" disabled={savingPassword}>
              {savingPassword ? (
                <>
                  <Spinner size={15} /> Updating…
                </>
              ) : (
                <>
                  <KeyRound size={15} /> Update password
                </>
              )}
            </button>
          </form>

          <div className="panel wallet-panel">
            <div className="panel-head compact">
              <div>
                <p className="eyebrow">Wallet</p>
                <h3>Your show history</h3>
              </div>
              <Wallet size={18} />
            </div>
            {bookingsLoading ? (
              <div className="inline-loading">
                <Loader2 size={17} className="spin" /> Loading your tickets…
              </div>
            ) : (
              <>
                <div className="wallet-stats">
                  <div>
                    <span>Upcoming nights</span>
                    <strong>{upcoming.length}</strong>
                  </div>
                  <div>
                    <span>Tickets held</span>
                    <strong>{confirmed.length}</strong>
                  </div>
                  <div>
                    <span>Lifetime spend</span>
                    <strong>{money(spend)}</strong>
                  </div>
                </div>
                {upcoming.length > 0 ? (
                  <div className="upcoming-list">
                    {upcoming.slice(0, 3).map((booking) => (
                      <Link key={booking.id} to={`/booking/${booking.reference}`}>
                        <span className="upcoming-date">
                          <strong>{new Date(booking.event.startsAt).getDate()}</strong>
                          <small>
                            {new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(booking.event.startsAt))}
                          </small>
                        </span>
                        <span className="upcoming-copy">
                          <strong>{booking.event.title}</strong>
                          <small>
                            {booking.seatLabels.join(' · ')} · {booking.event.venue}
                          </small>
                        </span>
                        <ArrowRight size={15} />
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="wallet-empty">
                    <CalendarCheck size={22} />
                    <p>No upcoming shows. The calendar is wide open.</p>
                    <Link to="/events" className="btn btn-ghost btn-sm">
                      Find something <ArrowRight size={15} />
                    </Link>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="panel demo-note-panel">
            <Sparkles size={18} />
            <div>
              <strong>Signed in as {user.role}</strong>
              <span>
                {user.role === 'user'
                  ? 'You can browse, hold, pay and cancel tickets. Studio tools are hidden.'
                  : user.role === 'organizer'
                    ? 'You can create and manage your own events and see their bookings.'
                    : 'You can manage every event, customer and booking across SeatPulse.'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CalendarDaysIcon() {
  return <CalendarDays size={14} />;
}
