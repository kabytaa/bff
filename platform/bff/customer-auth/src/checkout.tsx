import {
  checkoutChallengeSchema,
  transitionCheckoutResponseSchema,
  type CheckoutChallenge,
} from '@bff/contracts';
import { useEffect, useState } from 'react';
import { CheckoutFrame } from './checkoutFrame';

type CheckoutState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly challenge: CheckoutChallenge }
  | { readonly kind: 'submitting'; readonly challenge: CheckoutChallenge }
  | { readonly kind: 'error'; readonly message: string };

function locationFromSearch(search: string) {
  const params = new URLSearchParams(search);
  const environmentKey = params.get('environment');
  const reference = params.get('checkout');
  if (!environmentKey || !reference)
    throw new Error('Checkout link is invalid');
  return { environmentKey, reference };
}

async function responseJson(response: Response) {
  const body: unknown = await response.json();
  if (!response.ok) throw new Error('Checkout could not be completed');
  return body;
}

export function CheckoutApp({
  bffSiteUrl,
  search = window.location.search,
  navigate = (url) => window.location.assign(url),
  fetchImplementation = window.fetch,
}: {
  readonly bffSiteUrl: string;
  readonly search?: string;
  readonly navigate?: (url: string) => void;
  readonly fetchImplementation?: typeof fetch;
}) {
  const [state, setState] = useState<CheckoutState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ kind: 'loading' });
    void (async () => {
      try {
        const location = locationFromSearch(search);
        const params = new URLSearchParams({
          environment: location.environmentKey,
          checkout: location.reference,
        });
        const response = await fetchImplementation(
          `${bffSiteUrl}/v1/checkouts?${params.toString()}`,
          { cache: 'no-store' },
        );
        const challenge = checkoutChallengeSchema.parse(
          await responseJson(response),
        );
        if (active) setState({ kind: 'ready', challenge });
      } catch {
        if (active) {
          setState({
            kind: 'error',
            message: 'This checkout link is invalid or has expired.',
          });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [bffSiteUrl, fetchImplementation, search]);

  const transition = async (kind: 'complete' | 'cancel') => {
    if (state.kind !== 'ready') return;
    const challenge = state.challenge;
    setState({ kind: 'submitting', challenge });
    try {
      const response = await fetchImplementation(
        `${bffSiteUrl}/v1/checkouts/${kind}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            environmentKey: challenge.environmentKey,
            reference: challenge.reference,
          }),
        },
      );
      const result = transitionCheckoutResponseSchema.parse(
        await responseJson(response),
      );
      navigate(result.redirectUrl);
    } catch {
      setState({
        kind: 'error',
        message:
          'Checkout could not be completed. Return to the app and try again.',
      });
    }
  };

  const challenge =
    state.kind === 'ready' || state.kind === 'submitting'
      ? state.challenge
      : undefined;
  const price = challenge
    ? new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency: 'USD',
      }).format(challenge.offer.priceUsdCents / 100)
    : '';

  return (
    <CheckoutFrame
      title={challenge?.offer.displayName ?? 'Checkout'}
      presentation={challenge?.presentation}
      busy={state.kind === 'submitting'}
    >
      {state.kind === 'loading' ? (
        <p role="status">Loading your checkout…</p>
      ) : null}
      {state.kind === 'ready' && state.challenge.state === 'pending' ? (
        <>
          <dl className="checkout-totals">
            <div className="checkout-total">
              <dt>
                {state.challenge.offer.billing === 'monthly'
                  ? 'Monthly price'
                  : 'One-time price'}
              </dt>
              <dd>{price}</dd>
            </div>
          </dl>
          <div className="checkout-payment">
            <p className="checkout-note">
              <strong>Test payment simulation.</strong> No payment method is
              requested and no money is charged.
            </p>
            <button
              type="button"
              className="checkout-primary"
              onClick={() => void transition('complete')}
            >
              Complete test payment
            </button>
            <button
              type="button"
              className="checkout-secondary"
              onClick={() => void transition('cancel')}
            >
              Cancel and return
            </button>
          </div>
        </>
      ) : null}
      {state.kind === 'ready' && state.challenge.state !== 'pending' ? (
        <p className="checkout-note" role="status">
          This checkout has already been {state.challenge.state}.
        </p>
      ) : null}
      {state.kind === 'submitting' ? (
        <p className="checkout-note" role="status">
          Applying access and returning…
        </p>
      ) : null}
      {state.kind === 'error' ? (
        <p className="checkout-note" data-kind="error" role="alert">
          {state.message}
        </p>
      ) : null}
    </CheckoutFrame>
  );
}
