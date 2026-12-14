import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsChoice, setAnalyticsChoice, track } from './analytics';

export function AnalyticsChoice({ settings = false }: { settings?: boolean }) {
  const [choice, setChoice] = useState(analyticsChoice);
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
    setAnalyticsChoice(value);
    setChoice(analyticsChoice());
  };
  return (
    <aside className="analytics-choice" aria-label="Optional analytics">
      {settings ? (
        <span role="status">
          Analytics are {choice === 'allowed' ? 'on' : 'off'} in this browser.
        </span>
      ) : (
        <span>
          May we use PostHog to see which steps work well? Your guest list stays
          private. <Link to="/privacy">Privacy options</Link>
        </span>
      )}
      <div className="inline-actions wrap">
        {choice !== 'allowed' && (
          <button
            type="button"
            className="secondary-button button-small"
            onClick={() => choose('allowed')}
          >
            Allow analytics
          </button>
        )}
        {choice !== 'declined' && (
          <button
            type="button"
            className="secondary-button button-small"
            onClick={() => choose('declined')}
          >
            {choice === 'allowed' ? 'Turn off analytics' : 'Decline analytics'}
          </button>
        )}
      </div>
    </aside>
  );
}
