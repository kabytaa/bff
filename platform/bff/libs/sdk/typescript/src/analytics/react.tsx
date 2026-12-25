import {
  useEffect,
  useId,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { AnalyticsChoice } from './index';

export interface AnalyticsConsentClient {
  choice(): AnalyticsChoice;
  setChoice(value: 'allowed' | 'declined'): void;
  subscribe(listener: () => void): () => void;
}

export interface BusinessAnalyticsChoiceProps {
  client: AnalyticsConsentClient;
  productName: string;
  settings?: boolean;
  purpose?: string;
  exclusions?: string;
  detail?: string;
  privacyLink?: ReactNode;
  aggregateTraffic?: boolean;
  onAllowed?: () => void;
}

export function BusinessAnalyticsChoice({
  client,
  productName,
  settings = false,
  purpose,
  exclusions = 'We never record your screen.',
  detail = 'Shows which steps people use and where they encounter errors.',
  privacyLink = <a href="/privacy">Privacy</a>,
  aggregateTraffic = true,
  onAllowed,
}: BusinessAnalyticsChoiceProps) {
  const choice = useSyncExternalStore(
    client.subscribe,
    client.choice,
    () => 'unavailable',
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detailId = useId();
  useEffect(() => {
    if (!settings && choice === 'allowed') onAllowed?.();
  }, [choice, settings, onAllowed]);
  if (!settings && choice !== 'pending') return null;
  if (choice === 'blocked' || choice === 'unavailable')
    return <p>Optional analytics are off in this browser.</p>;
  const choose = (value: 'allowed' | 'declined') => {
    if (dialog.current?.open) dialog.current.close();
    client.setChoice(value);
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
        <h2>Help improve {productName}</h2>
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
        Can we use optional analytics to see which steps to simplify
        {purpose ? `, ${purpose}` : ''}?
        {aggregateTraffic &&
          ' Basic traffic counts do not depend on your choice.'}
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
        {exclusions}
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
        aria-labelledby={titleId}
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
            <h2 id={titleId}>Privacy settings</h2>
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
          <p>
            Sign-in, saved preferences and error checks. All features work with
            analytics on or off.
          </p>
          <label className="analytics-row">
            <strong>Optional analytics</strong>
            <input
              type="checkbox"
              name="analytics"
              aria-describedby={detailId}
            />
          </label>
          <p id={detailId}>{detail}</p>
          <p>Change this anytime in {privacyLink}.</p>
          <button type="submit" className="button full-width">
            Save preferences
          </button>
        </form>
      </dialog>
    </aside>
  );
}

export interface BusinessPolicyPageProps {
  productName: string;
  title: string;
  updated: string;
  operator: string;
  studio: string;
  studioPolicy: ReactNode;
  homeLink: ReactNode;
  children: ReactNode;
}

/** Shared policy-page shell; the Business supplies its actual product disclosures. */
export function BusinessPolicyPage({
  productName,
  title,
  updated,
  operator,
  studio,
  studioPolicy,
  homeLink,
  children,
}: BusinessPolicyPageProps) {
  const titleId = useId();
  return (
    <main
      id="public-content"
      tabIndex={-1}
      className="app-page policy-page"
      aria-labelledby={titleId}
    >
      <p className="eyebrow">{productName}</p>
      <h1 id={titleId}>{title}</h1>
      <p>Updated {updated}.</p>
      <p>
        {operator} operates {productName} under its {studio} brand. Read the{' '}
        {studioPolicy}.
      </p>
      {children}
      <p>{homeLink}</p>
    </main>
  );
}

export interface BusinessAnalyticsDisclosureProps extends BusinessAnalyticsChoiceProps {
  categories?: string;
  observedSteps?: string;
}

/** Standard analytics section, with reviewed product-specific categories and exclusions. */
export function BusinessAnalyticsDisclosure({
  categories,
  observedSteps,
  ...props
}: BusinessAnalyticsDisclosureProps) {
  return (
    <>
      <h2>Optional analytics</h2>
      <p>
        Help us see where people get stuck using {props.productName}. All
        features work with analytics on or off.
      </p>
      <BusinessAnalyticsChoice {...props} settings />
      <details className="analytics-details">
        <summary>What analytics collects</summary>
        <p>
          If you allow analytics, we use PostHog in the EU to see which steps
          you take{observedSteps ? `, ${observedSteps}` : ' in the product'}.
        </p>
        <p>
          {categories ??
            'We include general traffic source, screen size category and allowlisted product events.'}{' '}
          PostHog receives connection information such as your IP address when
          your browser sends an event.
        </p>
        <p>
          {props.exclusions ?? 'We only send allowlisted event properties.'} We
          never record your screen.
        </p>
        <p>
          Your browser remembers your choice. A random visit ID links steps in
          this tab for up to 30 minutes. Turning analytics off clears that ID
          and stops future analytics events.
        </p>
      </details>
    </>
  );
}
