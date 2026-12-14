import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Ticket,
  UserRound,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Logo } from './Logo';
import { Avatar } from './Avatar';
import { RoleBadge } from './Badges';

export function Navbar() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const userRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setUserOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!userOpen) return;
    const onClick = (event: MouseEvent) => {
      if (userRef.current && !userRef.current.contains(event.target as Node)) setUserOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setUserOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [userOpen]);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setUserOpen(false);
    setMenuOpen(false);
    await logout();
    toast.success('You have been signed out.');
    navigate('/');
  };

  const next = encodeURIComponent(`${location.pathname}${location.search}`);
  const dashboardLabel = user?.role === 'admin' ? 'Admin console' : 'Organizer studio';

  return (
    <header className={`navbar ${scrolled ? 'navbar-scrolled' : ''}`}>
      <div className="nav-inner">
        <Logo />

        <nav className="nav-links" aria-label="Main navigation">
          <NavLink to="/events" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            Shows
          </NavLink>
          {user && (
            <NavLink to="/account/bookings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              My tickets
            </NavLink>
          )}
          {(user?.role === 'organizer' || user?.role === 'admin') && (
            <NavLink to="/admin" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              {dashboardLabel}
            </NavLink>
          )}
        </nav>

        <div className="nav-actions">
          {!user ? (
            <>
              <Link to={`/login?next=${next}`} className="btn btn-ghost btn-sm nav-signin">
                Sign in
              </Link>
              <Link to={`/signup?next=${next}`} className="btn btn-primary btn-sm">
                <Sparkles size={15} />
                Create account
              </Link>
            </>
          ) : (
            <div className="user-menu-wrap" ref={userRef}>
              <button
                type="button"
                className="user-trigger"
                onClick={() => setUserOpen((open) => !open)}
                aria-expanded={userOpen}
                aria-haspopup="menu"
              >
                <Avatar name={user.name} hue={user.avatarHue} size="sm" />
                <span className="user-trigger-name">{user.name.split(' ')[0]}</span>
                <ChevronDown size={15} className={userOpen ? 'rotated' : ''} />
              </button>
              {userOpen && (
                <div className="user-menu" role="menu">
                  <div className="user-menu-head">
                    <Avatar name={user.name} hue={user.avatarHue} size="md" />
                    <div>
                      <strong>{user.name}</strong>
                      <span>{user.email}</span>
                      <RoleBadge role={user.role} />
                    </div>
                  </div>
                  <div className="user-menu-links">
                    <Link to="/account" role="menuitem">
                      <UserRound size={16} /> Profile
                    </Link>
                    <Link to="/account/bookings" role="menuitem">
                      <Ticket size={16} /> My tickets
                    </Link>
                    {(user.role === 'organizer' || user.role === 'admin') && (
                      <Link to="/admin" role="menuitem">
                        <LayoutDashboard size={16} /> {dashboardLabel}
                      </Link>
                    )}
                  </div>
                  <button type="button" className="user-menu-signout" onClick={handleLogout} role="menuitem">
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            className="mobile-toggle"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="mobile-menu">
          <div className="mobile-menu-links">
            <Link to="/events" onClick={() => setMenuOpen(false)}>
              <CalendarDays size={18} /> Shows
            </Link>
            {user && (
              <Link to="/account/bookings" onClick={() => setMenuOpen(false)}>
                <Ticket size={18} /> My tickets
              </Link>
            )}
            {user && (
              <Link to="/account" onClick={() => setMenuOpen(false)}>
                <UserRound size={18} /> Profile
              </Link>
            )}
            {(user?.role === 'organizer' || user?.role === 'admin') && (
              <Link to="/admin" onClick={() => setMenuOpen(false)}>
                <LayoutDashboard size={18} /> {dashboardLabel}
              </Link>
            )}
          </div>
          <div className="mobile-menu-actions">
            {user ? (
              <>
                <div className="mobile-user">
                  <Avatar name={user.name} hue={user.avatarHue} size="sm" />
                  <div>
                    <strong>{user.name}</strong>
                    <span>{user.email}</span>
                  </div>
                </div>
                <button type="button" className="btn btn-ghost" onClick={handleLogout}>
                  <LogOut size={16} /> Sign out
                </button>
              </>
            ) : (
              <>
                <Link to={`/login?next=${next}`} className="btn btn-ghost" onClick={() => setMenuOpen(false)}>
                  Sign in
                </Link>
                <Link to={`/signup?next=${next}`} className="btn btn-primary" onClick={() => setMenuOpen(false)}>
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
