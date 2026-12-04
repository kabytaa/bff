import {
  SUBSCRIPTION_METHOD_HANDOFF_PATH,
  normalizeHttpsOrigin,
  subscriptionMethodHandoffSchema,
  type BillingHandoff,
  type SubscriptionMethodHandoff,
} from '@bff/contracts';
import { useCallback, useEffect, useState } from 'react';

import { isSandboxClientToken, openSandboxCheckout } from './paddleSandbox';

const descriptions: Record<SubscriptionMethodHandoff['state'], string> = {
  available: 'Continue to Paddle to enter your replacement card.',
  ready: 'Your payment form is ready.',
  processing:
    'Paddle is preparing your secure form. Check its status in a moment.',
  review: 'A new form cannot be opened for this subscription right now.',
  completed: 'Paddle confirmed the replacement payment method.',
  cancelled:
    'Paddle cancelled this form. Return to your account to request a new one.',
};

export function BillingMethodReplacement({
  bffSiteUrl,
  handoff,
  clientToken,
}: {
  bffSiteUrl: string;
  handoff: BillingHandoff | null;
  clientToken: string;
}) {
  const [view, setView] = useState<SubscriptionMethodHandoff | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enabled = isSandboxClientToken(clientToken);
  const read = useCallback(
    async (method: 'GET' | 'POST', signal?: AbortSignal) => {
      if (!handoff) throw new Error('Payment-method link unavailable');
      const url = new URL(
        SUBSCRIPTION_METHOD_HANDOFF_PATH,
        normalizeHttpsOrigin(bffSiteUrl),
      );
      url.searchParams.set('account', handoff.orderId);
      const timeout = AbortSignal.timeout(60_000);
      const response = await fetch(url, {
        method,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: {
          authorization: `Bearer ${handoff.proof}`,
          'x-tofler-environment': handoff.environmentKey,
        },
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      if (!response.ok) throw new Error('Payment-method link unavailable');
      return subscriptionMethodHandoffSchema.parse(await response.json());
    },
    [handoff, bffSiteUrl],
  );

  useEffect(() => {
    if (!handoff) return;
    const controller = new AbortController();
    void read('GET', controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setView(result);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Open a current payment link from your account.');
      });
    return () => controller.abort();
  }, [handoff, read]);

  async function checkStatus() {
    setError('');
    try {
      setView(await read('GET'));
    } catch {
      setError(
        'Your replacement status is unavailable. Return to your account to check again.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function openForm() {
    setBusy(true);
    setError('');
    try {
      const confirmed = await read(view?.state === 'ready' ? 'GET' : 'POST');
      setView(confirmed);
      if (confirmed.state !== 'ready') {
        setBusy(false);
        return;
      }
      await openSandboxCheckout(
        clientToken,
        confirmed.providerTransactionId,
        (outcome) => {
          if (outcome === 'completed') {
            void checkStatus();
            return;
          }
          setBusy(false);
          if (outcome === 'error') setError('Paddle could not open the form.');
        },
      );
    } catch {
      setBusy(false);
      setError(
        'We could not verify the form. Check your replacement status before continuing.',
      );
    }
  }

  const canOpen = view?.state === 'available' || view?.state === 'ready';
  const notice =
    error ||
    (view
      ? descriptions[view.state]
      : handoff
        ? 'Checking your subscription…'
        : 'Open a current payment link from your account.');

  return (
    <main className="auth-shell" data-theme="system">
      <section
        className="auth-card"
        aria-labelledby="billing-payment-method-title"
        aria-busy={busy}
      >
        <h1 id="billing-payment-method-title">Replace your payment method</h1>
        <p>
          No charge today. Your new card will be used for future subscription
          payments.
        </p>
        {canOpen && enabled ? (
          <p className="description">Test mode. Use a Paddle test card.</p>
        ) : null}
        <p role="status">{notice}</p>
        {canOpen && (
          <button
            type="button"
            disabled={busy || !enabled}
            onClick={() => void openForm()}
          >
            Continue to Paddle
          </button>
        )}
        {handoff &&
          (error ||
            view?.state === 'ready' ||
            view?.state === 'processing' ||
            view?.state === 'review') && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void checkStatus();
              }}
            >
              Check replacement status
            </button>
          )}
        <button type="button" onClick={() => window.history.back()}>
          Return to your account
        </button>
      </section>
    </main>
  );
}
