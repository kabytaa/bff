import {
  BILLING_ORDER_ACCEPT_PATH,
  BILLING_ORDER_STATUS_PATH,
  billingOrderStatusSchema,
  normalizeHttpsOrigin,
  type BillingAcceptRequest,
  type BillingHandoff,
  type BillingMoney,
  type BillingOrderStatus,
} from '@bff/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  isSandboxClientToken,
  openSandboxCheckout,
  type OpenSandboxCheckout,
} from './paddleSandbox';

const MAX_POLL_ATTEMPTS = 8;
const POLL_DELAY_MS = 2500;

function formatPrice(money: BillingMoney, amount = money.totalMinor): string {
  const currencyFormat = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: money.currency,
  });
  const minorDigits = currencyFormat.resolvedOptions().maximumFractionDigits;
  return currencyFormat.format(amount / 10 ** (minorDigits ?? 2));
}

function statusMessage(order: BillingOrderStatus) {
  if (order.status === 'fulfilled')
    return 'Payment verified. Your access is ready.';
  if (order.status === 'cancelled') return 'This checkout was canceled.';
  if (order.fundingState === 'mismatch')
    return 'Your payment needs review. Return to your account for help.';
  if (order.fundingState === 'declined')
    return 'Paddle could not collect the payment.';
  if (order.status === 'accepted' || order.status === 'reconciling') {
    return 'We’re waiting for verified payment information.';
  }
  if (order.status === 'checkout_pending') {
    return 'Paddle will collect payment details in its secure checkout.';
  }
  return null;
}

function isTerminal(order: BillingOrderStatus) {
  return (
    order.status === 'fulfilled' ||
    order.status === 'cancelled' ||
    order.fundingState === 'mismatch'
  );
}

async function requestOrder(
  bffSiteUrl: string,
  handoff: BillingHandoff,
  fetchImplementation: typeof fetch,
  options?: {
    readonly signal?: AbortSignal;
    readonly acceptance?: BillingAcceptRequest;
  },
) {
  const request = new URL(
    options?.acceptance ? BILLING_ORDER_ACCEPT_PATH : BILLING_ORDER_STATUS_PATH,
    normalizeHttpsOrigin(bffSiteUrl),
  );
  if (!options?.acceptance) request.searchParams.set('order', handoff.orderId);
  const timeout = AbortSignal.timeout(10_000);
  const result = await fetchImplementation(request, {
    method: options?.acceptance ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: {
      accept: 'application/json',
      authorization: `Bearer ${handoff.proof}`,
      'x-tofler-environment': handoff.environmentKey,
      ...(options?.acceptance ? { 'content-type': 'application/json' } : {}),
    },
    ...(options?.acceptance
      ? { body: JSON.stringify(options.acceptance) }
      : {}),
    signal: options?.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout,
  });
  if (!result.ok) throw new Error('The checkout order is unavailable.');
  const order = billingOrderStatusSchema.parse(await result.json());
  if (order.orderId !== handoff.orderId)
    throw new Error('The checkout order does not match.');
  return order;
}

export function BillingApp({
  bffSiteUrl,
  handoff,
  clientToken,
  fetchImplementation = window.fetch,
  openCheckout = openSandboxCheckout,
}: {
  readonly bffSiteUrl: string;
  readonly handoff: BillingHandoff | null;
  readonly clientToken: string;
  readonly fetchImplementation?: typeof fetch;
  readonly openCheckout?: OpenSandboxCheckout;
}) {
  const [order, setOrder] = useState<BillingOrderStatus>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const submitting = useRef(false);
  const acceptance = useRef<{ revision: number; key: string } | undefined>(
    undefined,
  );

  const enabled = isSandboxClientToken(clientToken);
  const readStatus = useCallback(
    async (signal?: AbortSignal) => {
      if (!handoff || !enabled) return;
      const current = await requestOrder(
        bffSiteUrl,
        handoff,
        fetchImplementation,
        { signal },
      );
      if (!signal?.aborted) setOrder(current);
      return current;
    },
    [bffSiteUrl, enabled, fetchImplementation, handoff],
  );

  useEffect(() => {
    const abort = new AbortController();
    void readStatus(abort.signal).catch(() => {
      if (!abort.signal.aborted)
        setError(
          'This checkout link is invalid, expired or temporarily unavailable.',
        );
    });
    return () => abort.abort();
  }, [readStatus]);

  useEffect(() => {
    if (!checkingPayment) return;
    const abort = new AbortController();
    let timer: number | undefined;
    let remaining = MAX_POLL_ATTEMPTS;
    const tick = async () => {
      try {
        const current = await readStatus(abort.signal);
        if (abort.signal.aborted) return;
        if (current && isTerminal(current)) {
          setCheckingPayment(false);
          return;
        }
      } catch {
        if (abort.signal.aborted) return;
      }
      remaining--;
      if (remaining > 0)
        timer = window.setTimeout(() => void tick(), POLL_DELAY_MS);
      else setCheckingPayment(false);
    };
    void tick();
    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [checkingPayment, readStatus]);

  async function checkStatus() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await readStatus();
    } catch {
      setError(
        'We couldn’t verify the order right now. You can check again or return to your account.',
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function startCheckout() {
    if (!order || !handoff || !enabled || opened || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(undefined);
    try {
      let acceptedOrder = order;
      if (order.status === 'quoted') {
        if (order.expiresAt <= Date.now()) {
          setError(
            'This quote has expired. Return to your account for a new quote.',
          );
          return;
        }
        if (acceptance.current?.revision !== order.revision) {
          acceptance.current = {
            revision: order.revision,
            key: crypto.randomUUID(),
          };
        }
        acceptedOrder = await requestOrder(
          bffSiteUrl,
          handoff,
          fetchImplementation,
          {
            acceptance: {
              orderId: order.orderId,
              revision: order.revision,
              termsVersion: order.termsVersion,
              termsDigest: order.termsDigest,
              acceptanceKey: acceptance.current.key,
            },
          },
        );
        setOrder(acceptedOrder);
      } else {
        const current = await readStatus();
        if (!current) return;
        acceptedOrder = current;
      }
      const checkout = acceptedOrder.checkout;
      if (!checkout) return;
      setOpened(true);
      await openCheckout(clientToken, checkout.transactionId, (update) => {
        // A provider browser event only triggers verification. Even the completed
        // event has no authority to activate access or signal paid status.
        if (update === 'completed') {
          setCheckingPayment(true);
        } else {
          setOpened(false);
          if (update === 'error')
            setError(
              'Paddle couldn’t open this checkout. Check its status before trying again.',
            );
          else void checkStatus();
        }
      });
    } catch {
      setOpened(false);
      // Re-read the same order before another explicit attempt. Consent might
      // already have been received even if the request failed locally.
      try {
        await readStatus();
      } catch {
        /* The same order remains recoverable. */
      }
      setError(
        'Checkout is temporarily unavailable. Check this order’s status or return to your account.',
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const canPay =
    order &&
    !opened &&
    (order.status === 'quoted' || order.checkout !== undefined);
  const unavailable = !handoff || !enabled;
  const message = order ? statusMessage(order) : null;

  return (
    <main className="auth-shell" data-theme="system">
      <section
        className="auth-card"
        aria-labelledby="billing-title"
        aria-busy={busy || checkingPayment}
      >
        <p className="eyebrow">Tofler · Paddle Sandbox</p>
        <h1 id="billing-title">{order?.offerName ?? 'Test checkout'}</h1>
        {unavailable ? (
          <p role="alert">Open an enabled test checkout from your account.</p>
        ) : null}
        {!unavailable && !order && !error ? (
          <p role="status">Loading your checkout…</p>
        ) : null}
        {order ? (
          <>
            <p className="checkout-price">
              {formatPrice(order.money)}
              {order.promotion?.appliesTo === 'first_bill'
                ? ' first bill'
                : order.cadence === 'monthly'
                  ? ' / month'
                  : ''}
            </p>
            <ul aria-label="Selected items">
              {order.items.map((item, index) => (
                <li key={`${index}:${item.label}`}>
                  {item.label} × {item.quantity}
                </li>
              ))}
            </ul>
            {order.promotion ? (
              <p className="description">{order.promotion.label}</p>
            ) : null}
            {order.money.discountMinor > 0 || order.money.taxMinor > 0 ? (
              <p className="description">
                Subtotal {formatPrice(order.money, order.money.subtotalMinor)}.
                {order.money.discountMinor > 0
                  ? ` Savings ${formatPrice(order.money, order.money.discountMinor)}.`
                  : ''}
                {order.money.taxMinor > 0
                  ? ` Tax ${formatPrice(order.money, order.money.taxMinor)}${order.money.taxBasis === 'inclusive' ? ' included' : ''}.`
                  : ''}
              </p>
            ) : null}
            {order.cadence === 'monthly' ? (
              <p className="description">
                {order.promotion?.appliesTo === 'first_bill'
                  ? 'Regular pricing resumes at your next monthly renewal.'
                  : 'Renews monthly until canceled.'}
              </p>
            ) : null}
            <p className="description">
              Test mode. Use a Paddle test card. No real money is charged.
            </p>
            <p>
              <a href={order.termsUrl} target="_blank" rel="noreferrer">
                Read the terms
              </a>{' '}
              (version {order.termsVersion}).
            </p>
            {message ? <p role="status">{message}</p> : null}
            {checkingPayment ? (
              <p role="status">Checking payment and access…</p>
            ) : null}
            {canPay ? (
              <button
                type="button"
                disabled={busy || Boolean(error)}
                onClick={() => void startCheckout()}
              >
                {order.status === 'quoted'
                  ? 'Accept terms and open Paddle checkout'
                  : 'Open Paddle checkout'}
              </button>
            ) : null}
            <p>
              <a href={order.returnUrl}>Return to your account</a>
            </p>
          </>
        ) : null}
        {!unavailable &&
        (error ||
          (order &&
            order.status !== 'fulfilled' &&
            order.status !== 'cancelled')) ? (
          <button
            type="button"
            className="text-button"
            disabled={busy || checkingPayment}
            onClick={() => void checkStatus()}
          >
            Check order status
          </button>
        ) : null}
        {error ? <p role="alert">{error}</p> : null}
      </section>
    </main>
  );
}
