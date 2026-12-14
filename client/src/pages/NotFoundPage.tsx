import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Home, Ticket } from 'lucide-react';
import { useDocumentTitle } from '../hooks/useCountdown';
import { useAuth } from '../context/AuthContext';
import { Poster } from '../components/Poster';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  const { user } = useAuth();

  return (
    <div className="container not-found">
      <div className="not-found-copy">
        <p className="eyebrow">
          <Compass size={13} /> Wrong turn
        </p>
        <span className="not-found-code">404</span>
        <h1>This seat does not exist.</h1>
        <p>
          The page you are looking for may have been moved, cancelled, or never made it to the lineup. The good news:
          the box office is still open.
        </p>
        <div className="button-row">
          <Link to="/events" className="btn btn-primary btn-lg">
            Browse shows <ArrowRight size={18} />
          </Link>
          <Link to="/" className="btn btn-ghost btn-lg">
            <Home size={17} /> Back home
          </Link>
        </div>
        {user && (
          <Link to="/account/bookings" className="text-link not-found-link">
            <Ticket size={15} /> Looking for your tickets?
          </Link>
        )}
      </div>

      <div className="not-found-art" aria-hidden="true">
        <div className="not-found-poster a">
          <Poster src="/posters/afterhours.svg" title="Afterhours" artist="Nova Lane" />
        </div>
        <div className="not-found-poster b">
          <Poster src="/posters/neon-harbor.svg" title="Neon Harbor" artist="The Satellites" />
        </div>
        <div className="not-found-poster c">
          <Poster src="/posters/crimson-reverie.svg" title="Crimson Reverie" artist="Ira Das" />
        </div>
        <span className="not-found-orbit" />
      </div>
    </div>
  );
}
