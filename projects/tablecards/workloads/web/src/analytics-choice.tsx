import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsChoice, setAnalyticsChoice, track } from './analytics';

export function AnalyticsChoice({ settings = false }: { settings?: boolean }) {
  const [choice, setChoice] = useState(analyticsChoice);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const refresh = () => setChoice(analyticsChoice());
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);
  useEffect(() => {
    if (!settings && choice === 'allowed') track('landing_viewed');
  }, [choice, settings]);
  if (!settings && choice !== 'pending') return null;
  if (choice === 'blocked' || choice === 'unavailable')
    return <p>Optional analytics are off in this browser.</p>;
  const choose = (value: 'allowed' | 'declined') => {
    if (dialog.current?.open) dialog.current.close();
    setAnalyticsChoice(value);
    setChoice(analyticsChoice());
  };
  if (settings) {
    return (
      <aside className="analytics-choice" aria-label="Optional analytics">
        <span role="status">
          Optional analytics are {choice === 'allowed' ? 'on' : 'off'} in this
          browser.
        </span>
        {choice !== 'allowed' && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => choose('allowed')}
          >
            Allow analytics
          </button>
        )}
        {choice !== 'declined' && (
          <button
            type="button"
            className="secondary-button"
            onClick={() => choose('declined')}
          >
            {choice === 'allowed' ? 'Turn off analytics' : 'Keep analytics off'}
          </button>
        )}
      </aside>
    );
  }
  return (
    <aside className="analytics-banner" aria-label="Optional analytics">
      <div className="analytics-heading">
        <h2>Help improve TableCards</h2>
        <button
          type="button"
          className="text-button"
          aria-haspopup="dialog"
          onClick={() => {
            dialog.current?.querySelector('form')?.reset();
            dialog.current?.showModal();
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 6h3m5 0h8M2 14h8m5 0h3" />
            <circle cx="7.5" cy="6" r="2.5" />
            <circle cx="12.5" cy="14" r="2.5" />
          </svg>
          Settings
        </button>
      </div>
      <p>
        Can we use analytics to see which steps to simplify, from adding names
        to getting your PDF?
      </p>
      <p className="analytics-exclusion">
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <rect x="4" y="9" width="12" height="9" rx="2" />
          <path d="M6.5 9V6a3.5 3.5 0 1 1 7 0v3M10 13v1" />
        </svg>
        We leave out names, emails and guest lists.
      </p>
      <div className="analytics-actions">
        <button
          type="button"
          className="secondary-button analytics-allow"
          onClick={() => choose('allowed')}
        >
          Allow analytics
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => choose('declined')}
        >
          No thanks
        </button>
      </div>
      <dialog
        className="analytics-settings"
        aria-labelledby="analytics-title"
        ref={dialog}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            choose(
              new FormData(event.currentTarget).has('analytics')
                ? 'allowed'
                : 'declined',
            );
          }}
        >
          <div className="analytics-heading">
            <h2 id="analytics-title">Privacy settings</h2>
            <button
              type="button"
              className="text-button"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
          </div>
          <div className="analytics-row">
            <strong>Essential features</strong>
            <span>Always on</span>
          </div>
          <p>Sign-in, saved preferences and error checks.</p>
          <label className="analytics-row">
            <strong>Optional analytics</strong>
            <input
              type="checkbox"
              name="analytics"
              aria-describedby="analytics-detail"
            />
          </label>
          <p id="analytics-detail">
            Shows which steps you use and when a guest list fails to load.
          </p>
          <p>
            Change this anytime in <Link to="/privacy">Privacy</Link>.
          </p>
          <button type="submit" className="button full-width">
            Save preferences
          </button>
        </form>
      </dialog>
    </aside>
  );
}
