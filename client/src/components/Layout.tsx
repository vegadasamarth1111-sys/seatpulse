import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

export function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function Layout() {
  const location = useLocation();
  const hideFooter = /^\/(admin|checkout|login|signup|forgot-password|reset-password)/.test(location.pathname);

  return (
    <div className="app-shell">
      <div className="app-backdrop" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
      </div>
      <Navbar />
      <main className="app-main">
        <Outlet />
      </main>
      {!hideFooter && <Footer />}
    </div>
  );
}
