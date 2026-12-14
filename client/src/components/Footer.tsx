import { Link } from 'react-router-dom';
import { Github, LockKeyhole, Sparkles } from 'lucide-react';
import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <Logo />
          <p>
            Live shows, reserved. Pick your seats, hold them for five minutes, and check out without ever worrying
            about a double sale.
          </p>
          <div className="footer-badges">
            <span>
              <LockKeyhole size={13} /> Sandbox payments
            </span>
            <span>
              <Sparkles size={13} /> Built end to end
            </span>
          </div>
        </div>

        <div className="footer-col">
          <h4>Explore</h4>
          <Link to="/events">All shows</Link>
          <Link to="/account/bookings">My tickets</Link>
          <Link to="/account">Your profile</Link>
          <Link to="/events?category=Festival">Festivals</Link>
        </div>

        <div className="footer-col">
          <h4>The build</h4>
          <a href="/#how-it-works">How holds work</a>
          <a href="/#guarantees">Seat guarantees</a>
          <Link to="/login">Demo accounts</Link>
          <Link to="/admin">Organizer studio</Link>
        </div>

        <div className="footer-col footer-stack">
          <h4>Under the hood</h4>
          <div className="tech-chips">
            <span>React</span>
            <span>Express</span>
            <span>SQLite</span>
            <span>SSE</span>
          </div>
          <p className="footer-small">
            Atomic seat claims, auto-expiring holds and role-based access. Tickets are issued instantly.
          </p>
        </div>
      </div>

      <div className="container footer-bottom">
        <span>© {new Date().getFullYear()} SeatPulse. A full-stack engineering demo.</span>
        <span className="footer-note">
          <Github size={14} /> No real payments are processed. No seats were harmed.
        </span>
      </div>
    </footer>
  );
}
