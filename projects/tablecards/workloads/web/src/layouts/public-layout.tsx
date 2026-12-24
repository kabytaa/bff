import type { ReactNode } from 'react';
import { FilmCredit } from '../pages/place-card-film';
import { Link, Outlet, useLocation, useMatch } from 'react-router-dom';
import { track } from '../analytics';
import { RouteFocus } from '../route-focus';
import { PublicSessionAction } from '../public-session-action';

export function PublicLayout({
  children,
  help,
}: {
  children?: ReactNode;
  help?: ReactNode;
}) {
  const prerender = children !== undefined;
  const location = useLocation();
  const invitation = useMatch('/invite/:invitationToken');
  return (
    <div className="public-shell">
      {!prerender && <RouteFocus />}
      <a className="skip-link" href="#public-content">
        Skip to content
      </a>
      <header className="site-header">
        <Link className="brand" to="/" aria-label="TableCards home">
          <span className="brand-mark" aria-hidden="true">
            TC
          </span>
          <span>TableCards</span>
        </Link>
        {invitation ? null : (
          <nav aria-label="Public navigation">
            <a href="/#how-it-works">How it works</a>
            <a href="/#pricing">Pricing</a>
            <a href="/#faq">FAQ</a>
          </nav>
        )}
        <div className="header-actions">
          {help}
          {invitation ? null : (
            <>
              {!prerender && (
                <PublicSessionAction
                  className="text-button"
                  returnPath={
                    location.pathname === '/'
                      ? '/projects'
                      : `${location.pathname}${location.search}${location.hash}`
                  }
                />
              )}
              <Link
                className="button button-small"
                to="/create"
                onClick={() => track('create_clicked', { entry: 'header' })}
              >
                Create cards
              </Link>
            </>
          )}
        </div>
      </header>
      {children ?? <Outlet />}
      <footer>
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            TC
          </span>
          <span>TableCards</span>
        </Link>
        <p>
          TableCards by <a href="https://tofler.app/">Tofler Studio</a>. Digital
          PDF only.
        </p>
        <nav aria-label="Policy and contact">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <a href="https://tofler.app/refunds#tablecards">Refunds</a>
          <Link to="/contact">Contact</Link>
        </nav>
      </footer>
      {location.pathname === '/' && <FilmCredit />}
    </div>
  );
}
