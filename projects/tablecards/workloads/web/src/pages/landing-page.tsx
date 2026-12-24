import {
  DESIGN_CATALOG,
  OFFER_CATALOG,
  PUBLIC_OFFER_AVAILABILITY,
  type OfferId,
} from '@tablecards/core/catalog';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PlaceCardFilm } from './place-card-film';
import { AnalyticsChoice } from '../analytics-choice';
import { track } from '../analytics';
import { PublicSessionAction } from '../public-session-action';

const eventExamples = [
  {
    occasion: 'Company dinner',
    design: DESIGN_CATALOG['minimal-ivory'],
    alt: 'Jordan Lee, Table 7, with fine engraved corners on ivory.',
  },
  {
    occasion: 'Garden wedding',
    design: DESIGN_CATALOG['garden-sage'],
    alt: 'Sofía Elena Martínez on two lines above Table 4, framed by green leaves.',
  },
  {
    occasion: 'Birthday party',
    design: DESIGN_CATALOG['midnight-gold'],
    alt: 'Maya Brooks, Table 2, with Art Deco fans in each corner.',
  },
];

const offerFeatures: Record<OfferId, readonly string[]> = {
  free: ['25 cards', '1 active project', '3 designs', '1 AI batch'],
  event_pass: ['500 cards', 'All designs', 'Artwork upload', '2 AI batches'],
  planner_pro: [
    '25 active projects',
    'Reusable presets',
    'Uploads',
    '10 AI batches monthly',
  ],
  studio: [
    '100 active projects',
    'Up to 5 members',
    'Shared presets',
    '30 AI batches monthly',
  ],
};

const offerActions: Record<OfferId, string> = {
  free: 'Create free PDF',
  event_pass: 'Finish one event',
  planner_pro: 'Start Planner Pro',
  studio: 'Start Studio',
};

export function Component({ prerender = false }: { prerender?: boolean }) {
  const location = useLocation();
  useEffect(() => {
    const section =
      location.hash.slice(1) ||
      new URLSearchParams(location.search).get('section');
    if (section && ['pricing', 'how-it-works', 'faq'].includes(section))
      document.getElementById(section)?.scrollIntoView({ block: 'start' });
  }, [location.hash, location.search]);
  return (
    <main className="landing-page" id="public-content" tabIndex={-1}>
      <section className="hero" aria-labelledby="landing-title">
        <div className="hero-copy">
          <p className="eyebrow">Weddings · Company dinners · Birthdays</p>
          <h1 id="landing-title">
            Printable place cards <em>for any event</em>
          </h1>
          <p className="hero-lead">
            Paste your guest list once. TableCards fits longer names across two
            lines and flags anything that won’t fit. Preview every folded card
            before you sign in.
          </p>
          <div className="hero-actions">
            <Link
              className="button"
              to="/create"
              onClick={() => track('create_clicked', { entry: 'hero' })}
            >
              Create free — up to 25 cards
            </Link>
            {!prerender && (
              <PublicSessionAction
                className="secondary-button"
                signedInLabel="Open Projects"
              />
            )}
          </div>
          <p className="muted">
            Sign in with Google for a watermark-free PDF. You print it.
          </p>
        </div>
        <PlaceCardFilm prerender={prerender} />
      </section>

      {/* The bottom notice can follow the examples without covering the film or sample. */}
      <div className="landing-examples">
        <section
          className="event-examples"
          aria-label="Free place card designs by occasion"
        >
          {eventExamples.map(({ occasion, design, alt }) => (
            <figure key={design.id}>
              <img
                src={`/examples/${design.id}.webp`}
                width="720"
                height="405"
                loading="lazy"
                fetchPriority="low"
                alt={alt}
              />
              <figcaption>
                {occasion}
                <span>{design.name}</span>
              </figcaption>
            </figure>
          ))}
        </section>

        {!prerender && <AnalyticsChoice />}
      </div>

      <section className="how-section" id="how-it-works">
        <div className="section-intro centered">
          <p className="eyebrow">No layout wrestling</p>
          <h2>From spreadsheet to scissors in three steps</h2>
        </div>
        <div className="how-grid">
          {[
            [
              '01',
              'Bring the list',
              'Paste names or upload an Excel (.xlsx) or CSV file. Include table numbers if you have them.',
            ],
            [
              '02',
              'Make it yours',
              'Choose a design or save your project and describe your theme to get four AI backgrounds. One free set per account.',
            ],
            [
              '03',
              'Download the PDF',
              'Sign in to download. Print at Actual Size, then trim and fold along the guides.',
            ],
          ].map(([number, title, copy]) => (
            <article key={number}>
              <span>{number}</span>
              <h3>{title}</h3>
              <p>{copy}</p>
              {number === '01' && (
                <table aria-label="Example spreadsheet row">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Table</th>
                      <th>Meal</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Ada Lovelace</td>
                      <td>12</td>
                      <td>Vegan</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="pricing-section" id="pricing">
        <div className="section-intro centered">
          <p className="eyebrow">Pricing</p>
          <h2>Compare plans for your events</h2>
          <p>
            {Object.entries(PUBLIC_OFFER_AVAILABILITY).every(
              ([id, enabled]) => id === 'free' || !enabled,
            ) && <strong>Only Free is available today. </strong>}
            Create up to 25 cards in one active project, with no watermark.
          </p>
        </div>
        <div className="pricing-grid">
          {(Object.keys(OFFER_CATALOG) as OfferId[]).map((offerId) => {
            const offer = OFFER_CATALOG[offerId];
            const available = PUBLIC_OFFER_AVAILABILITY[offerId];
            const action = available
              ? offerActions[offerId]
              : `Check ${offer.name} access`;
            return (
              <article className="price-card" key={offerId}>
                <h3>{offer.name}</h3>
                <p className="price">
                  <strong>${offer.priceUsd}</strong>
                  <span>
                    {offer.billing === 'monthly'
                      ? '/ month'
                      : offer.billing === 'one_time'
                        ? 'one time'
                        : 'forever'}
                  </span>
                </p>
                <ul>
                  {offerFeatures[offerId].map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                {!available && <p>Currently unavailable</p>}
                {offerId === 'free' ? (
                  <Link
                    className="secondary-button"
                    to="/create"
                    onClick={() =>
                      track('create_clicked', { entry: 'pricing' })
                    }
                  >
                    {offerActions[offerId]}
                  </Link>
                ) : prerender ? null : (
                  <PublicSessionAction
                    className="secondary-button"
                    intent="continue"
                    analyticsOffer={offerId}
                    returnPath={`/settings?offer=${offerId}`}
                    destination={`/settings?offer=${offerId}`}
                    signedInLabel={action}
                    signedOutLabel={action}
                  />
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section className="faq-section" id="faq">
        <div className="section-intro">
          <p className="eyebrow">Good to know</p>
          <h2>Before you print</h2>
        </div>
        <div className="faq-list">
          <details open>
            <summary>Do you mail printed cards?</summary>
            <p>
              No. TableCards creates a downloadable PDF for independent
              printing.
            </p>
          </details>
          <details>
            <summary>Can I try it without an account?</summary>
            <p>
              Import, design and preview without an account. Sign in with Google
              to save, generate AI backgrounds or download your own PDF.
            </p>
          </details>
          <details>
            <summary>Does AI see my guest list?</summary>
            <p>
              No. AI receives your visual style description and, if you choose
              one, a resized company/style reference image—not your guest list.
            </p>
          </details>
        </div>
      </section>
    </main>
  );
}
