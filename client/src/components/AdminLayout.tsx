import { NavLink, Outlet } from 'react-router-dom';
import { CalendarRange, LayoutDashboard, Ticket, Users, ArrowUpRight, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';
import { RoleBadge } from './Badges';

export function AdminLayout() {
  const { user } = useAuth();
  const links = [
    { to: '/admin', end: true, label: 'Overview', icon: LayoutDashboard },
    { to: '/admin/events', label: 'Events', icon: CalendarRange },
    { to: '/admin/bookings', label: 'Bookings', icon: Ticket },
    ...(user?.role === 'admin' ? [{ to: '/admin/users', label: 'Users', icon: Users }] : []),
  ];

  return (
    <div className="studio container">
      <aside className="studio-sidebar">
        <div className="studio-head">
          <span className="studio-kicker">
            <Sparkles size={13} /> SeatPulse Studio
          </span>
          <h2>{user?.role === 'admin' ? 'Admin console' : 'Organizer studio'}</h2>
          <p>Run shows, watch sales and keep every seat accounted for.</p>
        </div>

        <nav className="studio-nav" aria-label="Studio navigation">
          {links.map((link) => {
            const Icon = link.icon;
            return (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.end}
                className={({ isActive }) => `studio-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={17} />
                {link.label}
              </NavLink>
            );
          })}
          <NavLink to="/events" className="studio-link studio-link-out">
            <ArrowUpRight size={17} />
            View live site
          </NavLink>
        </nav>

        {user && (
          <div className="studio-user">
            <Avatar name={user.name} hue={user.avatarHue} size="sm" />
            <div>
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
            <RoleBadge role={user.role} />
          </div>
        )}
      </aside>

      <section className="studio-main">
        <Outlet />
      </section>
    </div>
  );
}
