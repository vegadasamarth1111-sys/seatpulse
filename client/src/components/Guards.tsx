import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PageLoader } from './Loaders';
import type { Role } from '../types';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader label="Checking your session" />;
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace state={{ from: location }} />;
  }
  return <>{children}</>;
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader label="Checking your access" />;
  if (!user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  if (!roles.includes(user.role)) {
    return (
      <div className="access-denied container">
        <span className="access-icon">
          <ShieldX size={30} />
        </span>
        <p className="eyebrow">Restricted area</p>
        <h1>This page is for the show team.</h1>
        <p>
          Your account is signed in as a guest. Organizer and admin tools are limited to the people running the
          shows.
        </p>
        <div className="button-row">
          <Link className="btn btn-primary" to="/events">
            Browse shows
          </Link>
          <Link className="btn btn-ghost" to="/account/bookings">
            My tickets
          </Link>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
