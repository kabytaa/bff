import {
  SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
  normalizeHttpsOrigin,
  subscriptionRenewalHandoffSchema,
  type BillingHandoff,
} from '@bff/contracts';
import { useEffect, useState } from 'react';
import type { z } from 'zod';

import { isSandboxClientToken, openSandboxCheckout } from './paddleSandbox';

export function BillingRecovery({
  bffSiteUrl,
  handoff,
  clientToken,
}: {
  bffSiteUrl: string;
  handoff: BillingHandoff | null;
  clientToken: string;
}) {
  const [renewal, setRenewal] = useState<z.infer<
    typeof subscriptionRenewalHandoffSchema
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    handoff
      ? 'Checking your renewal…'
      : 'Open a current renewal link from your account.',
  );
  const enabled = isSandboxClientToken(clientToken);

  useEffect(() => {
    if (!handoff) return;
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
        if (!controller.signal.aborted) {
          setRenewal(data);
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
  }, [handoff, bffSiteUrl]);

  const format =
    renewal &&
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: renewal.currency,
    });
  return (
    <main className="auth-shell" data-theme="system">
      <section
        className="auth-card"
        aria-labelledby="billing-recovery-title"
        aria-busy={busy}
      >
        <h1 id="billing-recovery-title">Retry your renewal payment</h1>
        {renewal && format ? (
          <p>
            Amount due{' '}
            {format.format(
              renewal.dueMinor /
                10 ** (format.resolvedOptions().maximumFractionDigits ?? 2),
            )}
            .
          </p>
        ) : null}
        {renewal && enabled ? (
          <p className="description">
            Test mode. Use a Paddle test card. No real money is charged.
          </p>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
        {renewal ? (
          <button
            type="button"
            disabled={busy || !enabled}
            onClick={() => {
              setBusy(true);
              void openSandboxCheckout(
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
        <button type="button" onClick={() => window.history.back()}>
          Return to your account
        </button>
      </section>
    </main>
  );
}
