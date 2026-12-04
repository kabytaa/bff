import {
  SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
  normalizeHttpsOrigin,
  subscriptionRenewalHandoffSchema,
  type BillingHandoff,
} from '@bff/contracts';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { CheckoutFrame } from './checkoutFrame';

import {
  isPaddleClientToken,
  openPaddleCheckout,
  type PaddleMode,
} from './paddleCheckout';

export function BillingRecovery({
  bffSiteUrl,
  handoff,
  clientToken,
  paddleMode,
}: {
  bffSiteUrl: string;
  handoff: BillingHandoff | null;
  clientToken: string;
  paddleMode: PaddleMode;
}) {
  const [renewal, setRenewal] = useState<z.infer<
    typeof subscriptionRenewalHandoffSchema
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [verifiedEnvironmentKey, setVerifiedEnvironmentKey] =
    useState<string>();
  const [message, setMessage] = useState(
    handoff
      ? 'Checking your renewal…'
      : 'Open a current renewal link from your account.',
  );
  const enabled = isPaddleClientToken(paddleMode, clientToken);

  useEffect(() => {
    if (!handoff || !enabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const url = new URL(
          SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
          normalizeHttpsOrigin(bffSiteUrl),
        );
        url.searchParams.set('account', handoff.orderId);
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          headers: {
            authorization: `Bearer ${handoff.proof}`,
            'x-tofler-environment': handoff.environmentKey,
          },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(15_000),
          ]),
        });
        if (!response.ok) throw new Error('Renewal unavailable');
        const data = subscriptionRenewalHandoffSchema.parse(
          await response.json(),
        );
        if (data.mode !== paddleMode)
          throw new Error('Unexpected checkout mode.');
        if (!controller.signal.aborted) {
          setRenewal(data);
          setVerifiedEnvironmentKey(handoff.environmentKey);
          setMessage('');
        }
      } catch {
        if (!controller.signal.aborted)
          setMessage(
            'We couldn’t verify the renewal payment. Return to your account to check its status.',
          );
      }
    })();
    return () => controller.abort();
  }, [handoff, bffSiteUrl, enabled, paddleMode]);

  const format =
    renewal &&
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: renewal.currency,
    });
  return (
    <CheckoutFrame
      title="Retry your renewal payment"
      verifiedEnvironmentKey={verifiedEnvironmentKey}
      busy={busy}
    >
      {renewal && format ? (
        <dl className="checkout-totals">
          <div className="checkout-total">
            <dt>Amount due</dt>
            <dd>
              {format.format(
                renewal.dueMinor /
                  10 ** (format.resolvedOptions().maximumFractionDigits ?? 2),
              )}
            </dd>
          </div>
        </dl>
      ) : null}
      <div className="checkout-payment">
        {renewal && enabled && paddleMode === 'sandbox' ? (
          <p className="checkout-note">
            Test mode. Use a Paddle test card. No real money is charged.
          </p>
        ) : null}
        {message ? (
          <p role="status" className="checkout-note">
            {message}
          </p>
        ) : null}
        {renewal ? (
          <button
            className="checkout-primary"
            type="button"
            disabled={busy || !enabled}
            onClick={() => {
              setBusy(true);
              void openPaddleCheckout(
                renewal.mode,
                clientToken,
                renewal.providerTransactionId,
                (outcome) => {
                  setBusy(false);
                  if (outcome === 'completed') {
                    setRenewal(null);
                    setMessage(
                      'Return to your account to check your subscription status.',
                    );
                  } else if (outcome === 'error')
                    setMessage('Paddle could not open the renewal checkout.');
                },
              ).catch(() => {
                setBusy(false);
                setMessage('Paddle checkout is unavailable.');
              });
            }}
          >
            Continue to Paddle
          </button>
        ) : null}
        <button
          className="checkout-secondary"
          type="button"
          onClick={() => window.history.back()}
        >
          Return to your account
        </button>
      </div>
    </CheckoutFrame>
  );
}
