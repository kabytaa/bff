import {
  BILLING_LINK_PATH,
  billingLinkRequestSchema,
  billingLinkResponseSchema,
  normalizeHttpsOrigin,
} from '@bff/contracts';
import { useState } from 'react';
import { CheckoutFrame } from './checkoutFrame';

export function paymentLinkTransaction(search: string, hash: string) {
  if (hash || search.length > 1024) return null;
  const values = new URLSearchParams(search).getAll('_ptxn');
  if (values.length !== 1) return null;
  const parsed = billingLinkRequestSchema.safeParse({
    transactionId: values[0],
  });
  return parsed.success ? parsed.data.transactionId : null;
}

export async function beginPaymentLink(
  bffSiteUrl: string,
  transactionId: string,
) {
  const response = await fetch(
    new URL(BILLING_LINK_PATH, normalizeHttpsOrigin(bffSiteUrl)),
    {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(billingLinkRequestSchema.parse({ transactionId })),
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!response.ok) throw new Error('Payment link unavailable');
  const { accountOrigin, reference } = billingLinkResponseSchema.parse(
    await response.json(),
  );
  const destination = new URL('/settings', accountOrigin);
  destination.hash = new URLSearchParams({ billing: reference }).toString();
  return destination.href;
}

export function BillingLink({
  bffSiteUrl,
  transactionId,
}: {
  bffSiteUrl: string;
  transactionId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <CheckoutFrame title="Review your payment" busy={busy}>
      <div className="checkout-payment">
        <p>
          Continue to the account that made this purchase. You’ll see the amount
          before you pay.
        </p>
        {error ? (
          <p role="alert" className="checkout-note">
            We couldn’t open this link. Check your account for the latest
            payment status.
          </p>
        ) : null}
        <button
          type="button"
          className="checkout-primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(false);
            void beginPaymentLink(bffSiteUrl, transactionId)
              .then((url) => window.location.replace(url))
              .catch(() => {
                setBusy(false);
                setError(true);
              });
          }}
        >
          {busy ? 'Opening account…' : 'Continue to your account'}
        </button>
      </div>
    </CheckoutFrame>
  );
}
