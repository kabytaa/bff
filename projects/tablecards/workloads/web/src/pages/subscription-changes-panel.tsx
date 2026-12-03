import type {
  SubscriptionChangeOptions,
  SubscriptionChangeQuote,
} from '@bff/contracts';
import { useEffect, useRef, useState } from 'react';

import type { TableCardsBackend } from '../backend';
import { safeProductMessage } from '../product-error';

function amount(currency: string, value: number) {
  const format = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  });
  return format.format(
    value / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2),
  );
}

function renewalDate(value: number) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    value,
  );
}

function recoveryDate(value: number) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'long',
  }).format(value);
}

export function SubscriptionChangesPanel({
  service,
  onApplied,
}: {
  service: NonNullable<TableCardsBackend['subscriptionChanges']>;
  onApplied: () => void;
}) {
  const [options, setOptions] = useState<SubscriptionChangeOptions | null>(
    null,
  );
  const [offerKey, setOfferKey] = useState('');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [quote, setQuote] = useState<SubscriptionChangeQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const consentKey = useRef('');
  const selected = options?.offers.find((offer) => offer.offerKey === offerKey);

  function chooseOffer(next: SubscriptionChangeOptions, key: string) {
    setOfferKey(key);
    const option = next.offers.find((offer) => offer.offerKey === key);
    setQuantities(
      Object.fromEntries(
        (option?.items ?? []).map((item) => [
          item.itemKey,
          next.current?.offerKey === key
            ? (next.current.quantities.find(
                (quantity) => quantity.itemKey === item.itemKey,
              )?.quantity ?? item.min)
            : item.min,
        ]),
      ),
    );
    setQuote(null);
    consentKey.current = '';
    setMessage('');
  }

  useEffect(() => {
    let active = true;
    void service
      .options()
      .then((next) => {
        if (!active) return;
        setOptions(next);
        chooseOffer(
          next,
          next.current?.offerKey ?? next.offers[0]?.offerKey ?? '',
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [service]);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch (error) {
      setMessage(
        safeProductMessage(
          error,
          'The subscription change could not be verified.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  function setResult(next: SubscriptionChangeQuote) {
    setQuote(next);
    if (next.state === 'applied') onApplied();
  }

  if (!options?.current) return null;
  const current = options.current;
  const locked = busy || quote?.state === 'processing';
  return (
    <section
      className="usage-section"
      aria-labelledby="sandbox-subscription-heading"
    >
      <h2 id="sandbox-subscription-heading">Sandbox subscription</h2>
      <p>Current paid period ends {renewalDate(current.paidThroughAt)}.</p>
      {current.failure ? (
        <>
          <p role="status">
            The renewal payment failed.{' '}
            {current.recoveryUntil !== undefined
              ? `Plan access is limited after ${recoveryDate(current.recoveryUntil)} unless Paddle confirms payment. New AI credits require a successful payment.`
              : 'Retry payment to restore your subscription.'}
          </p>
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                const result = await service.recovery();
                if (result.available)
                  window.location.assign(result.checkoutUrl);
                else
                  setMessage(
                    'Paddle has no payable renewal for this workspace. Reload to check your subscription.',
                  );
              })
            }
          >
            Retry renewal payment
          </button>
        </>
      ) : null}
      {current.scheduled && !quote ? (
        <p role="status">A change is scheduled for your next renewal.</p>
      ) : null}
      {current.processing && !quote ? (
        <p role="status">
          A subscription change is waiting for Paddle confirmation.
        </p>
      ) : null}
      {options.offers.length > 0 ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!selected) return;
            void act(async () => {
              const result = await service.preview({
                offerKey,
                quantities: selected.items.map((item) => ({
                  itemKey: item.itemKey,
                  quantity: quantities[item.itemKey] ?? item.min,
                })),
              });
              consentKey.current = '';
              if (result.kind === 'unchanged') {
                setQuote(null);
                setMessage('You already have this configuration.');
              } else setQuote(result.quote);
            });
          }}
        >
          <label>
            Plan{' '}
            <select
              value={offerKey}
              disabled={locked}
              onChange={(event) => chooseOffer(options, event.target.value)}
            >
              {options.offers.map((offer) => (
                <option key={offer.offerKey} value={offer.offerKey}>
                  {offer.label}
                </option>
              ))}
            </select>
          </label>
          {selected?.items
            .filter((item) => item.min < item.max)
            .map((item) => (
              <label key={item.itemKey}>
                {item.label}{' '}
                <input
                  type="number"
                  min={item.min}
                  max={item.max}
                  step={1}
                  required
                  disabled={locked}
                  value={quantities[item.itemKey] ?? ''}
                  onChange={(event) => {
                    setQuantities({
                      ...quantities,
                      [item.itemKey]: event.target.valueAsNumber,
                    });
                    setQuote(null);
                  }}
                />
              </label>
            ))}
          <button
            type="submit"
            className="secondary-button"
            disabled={locked || !selected}
          >
            Review change
          </button>
        </form>
      ) : null}
      {quote ? (
        <article className="usage-panel" aria-live="polite">
          <dl>
            <dt>Due now</dt>
            <dd>{amount(quote.currency, quote.dueNowMinor)}</dd>
            {quote.providerCreditMinor > 0 ? (
              <>
                <dt>Paddle balance applied</dt>
                <dd>{amount(quote.currency, quote.providerCreditMinor)}</dd>
              </>
            ) : null}
            <dt>Next bill on {renewalDate(quote.renewalAt)}</dt>
            <dd>{amount(quote.currency, quote.nextTotalMinor)}</dd>
            <dt>Regular monthly price</dt>
            <dd>{amount(quote.currency, quote.recurringTotalMinor)}</dd>
          </dl>
          {quote.mode === 'at_renewal' ? (
            <p>The change takes effect at your next paid renewal.</p>
          ) : null}
          {quote.mode === 'deferred' ? (
            <p>
              The upgrade takes effect once verified.{' '}
              {amount(quote.currency, quote.deferredMinor)} is due on your next
              bill.
            </p>
          ) : null}
          {quote.replacesScheduledChange ? (
            <p>Applying this change replaces your scheduled downgrade.</p>
          ) : null}
          {quote.state === 'quoted' ? (
            <button
              type="button"
              className="primary-button"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  consentKey.current ||= crypto.randomUUID();
                  const { orderId, revision, termsVersion, termsDigest } =
                    quote;
                  const result = await service.accept({
                    orderId,
                    revision,
                    termsVersion,
                    termsDigest,
                    acceptanceKey: consentKey.current,
                  });
                  setResult(result);
                })
              }
            >
              Confirm subscription change
            </button>
          ) : null}
          {quote.state === 'scheduled' || quote.state === 'processing' ? (
            <>
              <p>
                {quote.state === 'scheduled'
                  ? 'Scheduled for renewal.'
                  : 'Waiting for verified Paddle information.'}
              </p>
              <button
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={() =>
                  void act(async () =>
                    setResult(await service.status(quote.orderId)),
                  )
                }
              >
                Refresh status
              </button>
            </>
          ) : null}
          {quote.state === 'applied' ? (
            <p>Subscription change verified.</p>
          ) : null}
          {quote.state === 'declined' ? (
            <p>
              The change could not be applied. Your effective plan is shown
              above.
            </p>
          ) : null}
          {quote.state === 'review' ? (
            <p>
              This subscription change needs review. Refresh your workspace to
              see the current plan.
            </p>
          ) : null}
        </article>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
    </section>
  );
}
