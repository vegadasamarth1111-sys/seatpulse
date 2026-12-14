import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Clock3, ShieldCheck, Sparkles } from 'lucide-react';
import { Logo } from './Logo';
import { Poster } from './Poster';

export function AuthShell({
  title,
  subtitle,
  eyebrow,
  children,
  footer,
  backTo = '/events',
}: {
  title: string;
  subtitle: string;
  eyebrow: string;
  children: ReactNode;
  footer?: ReactNode;
  backTo?: string;
}) {
  return (
    <div className="auth-page">
      <section className="auth-showcase">
        <div className="auth-brand">
          <Logo />
          <Link to={backTo} className="auth-back">
            <ArrowLeft size={15} /> Back to the box office
          </Link>
        </div>

        <div className="auth-posters" aria-hidden="true">
          <div className="auth-poster a">
            <Poster src="/posters/aurora-nights.svg" title="Aurora Nights" artist="Aurora Vale" />
          </div>
          <div className="auth-poster b">
            <Poster src="/posters/echoes-unplugged.svg" title="Echoes Unplugged" artist="Aria Sen" />
          </div>
          <div className="auth-poster c">
            <Poster src="/posters/monolith.svg" title="Monolith" artist="KAIJU" />
          </div>
        </div>

        <div className="auth-quote">
          <span className="eyebrow">
            <Sparkles size={13} /> The best seat in the house
          </span>
          <blockquote>
            “You pick the seats. We keep them yours while you pay — no duplicates, no guessing, no refresh war.”
          </blockquote>
          <div className="auth-features">
            <span>
              <Clock3 size={15} /> 5-minute holds
            </span>
            <span>
              <ShieldCheck size={15} /> Single-owner seats
            </span>
          </div>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="auth-form-head">
            <p className="eyebrow">{eyebrow}</p>
            <h1>{title}</h1>
            <p>{subtitle}</p>
          </div>
          {children}
          {footer && <div className="auth-form-footer">{footer}</div>}
        </div>
      </section>
    </div>
  );
}
