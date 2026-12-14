import {
  BILLING_LINK_PATH,
  BILLING_LINK_RESUME_PATH,
  BILLING_LINK_WINDOW_MS,
  billingLinkRequestSchema,
  billingLinkResponseSchema,
  billingLinkResumeRequestSchema,
} from '@bff/contracts';
import { MINUTE, RateLimiter } from '@convex-dev/rate-limiter';
import type { HttpRouter } from 'convex/server';
import { components, internal } from '../_generated/api';
import { httpAction } from '../_generated/server';
import {
  randomOpaqueSecret,
  readCustomerSigningConfiguration,
} from './customerCrypto';
import {
  authOriginHeaders,
  jsonResponse,
  mapError,
  parseInput,
  readBoundedJson,
} from './customerHttp';
import { fail } from './errors';
import { paddleClientFromEnvironment } from './paddle';
import {
  activePaymentConnection,
  paymentConnection,
  paymentEnvironmentKey,
} from './paymentConfiguration';
import { payableInitialTransaction } from './paymentEvidence';
import {
  makeBillingHandoff,
  readUnverifiedBillingHandoffScope,
  verifyBillingHandoff,
} from './paymentHandoff';
import {
  confirmAccount,
  protectedSubscriptionAction,
  qualifier,
  verifiedRecovery,
} from './paymentSubscriptionHttp';

const limiter = new RateLimiter(components.rateLimiter, {
  billingLinkEntry: { kind: 'fixed window', rate: 60, period: MINUTE },
  billingLinkAccount: { kind: 'fixed window', rate: 10, period: MINUTE },
  billingLinkExchange: {
    kind: 'token bucket',
    rate: 1,
    capacity: 1,
    period: 2 * BILLING_LINK_WINDOW_MS,
  },
});

function unavailable() {
  return fail('FORBIDDEN', 'Open a current payment link for this account');
}

function linkPurpose(connectionKey: string, transactionId: string) {
  return `email-link:${connectionKey}:${transactionId}`;
}

// Before sign-in, return only a salted MAC. This endpoint neither resolves a
// transaction nor discloses whether one exists. A reference is never a payment
// credential and cannot be used with an order or renewal handoff endpoint.
const begin = httpAction(async (ctx, request) => {
  let headers: HeadersInit = {};
  try {
    headers = authOriginHeaders(request);
    const { transactionId } = parseInput(
      billingLinkRequestSchema,
      await readBoundedJson(request),
    );
    const { mode, connectionKey } = activePaymentConnection();
    const environmentKey = paymentEnvironmentKey(mode);
    if (!(await limiter.limit(ctx, 'billingLinkEntry')).ok)
      return unavailable();
    const origins = await ctx.runQuery(
      internal.businessEnvironments.customerWebOrigins,
      { key: environmentKey },
    );
    const accountOrigin = origins.find((origin) =>
      origin.startsWith('https://'),
    );
    const reference = await makeBillingHandoff(
      environmentKey,
      linkPurpose(connectionKey, transactionId),
      randomOpaqueSecret(24),
      Date.now(),
    );
    return jsonResponse(
      billingLinkResponseSchema.parse({ accountOrigin, reference }),
      200,
      headers,
    );
  } catch (error) {
    return mapError(error, headers);
  }
});

const resume = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const { reference, expectedAccountId } = parseInput(
      billingLinkResumeRequestSchema,
      await readBoundedJson(request),
    );
    confirmAccount(account, expectedAccountId);
    const { environmentKey, accountId, sessionId } = account;
    const { mode, connectionKey } = paymentConnection(environmentKey);
    const { issuedAt, session: nonce } = readUnverifiedBillingHandoffScope(
      reference,
      Date.now(),
    );
    const expiresAt = issuedAt + BILLING_LINK_WINDOW_MS;
    if (
      account.role !== 'owner' ||
      expiresAt <= Date.now() ||
      !(await limiter.limit(ctx, 'billingLinkAccount', { key: accountId })).ok
    )
      return unavailable();

    async function matches(transactionId: string) {
      try {
        await verifyBillingHandoff(
          environmentKey,
          linkPurpose(connectionKey, transactionId),
          reference,
          Date.now(),
        );
        return true;
      } catch {
        return false;
      }
    }

    // The account and session are verified before either provider read. Never
    // forward a transaction ID from the browser or look up a different account.
    const current = () =>
      ctx.runQuery(
        internal.paymentOrders.pendingPaymentLinkOrder,
        qualifier(account),
      );
    const recovery = () =>
      ctx.runQuery(
        internal.paymentSubscriptionChanges.recoveryTarget,
        qualifier(account),
      );
    const pending = await current();
    const order =
      pending && (await matches(pending.transactionId)) ? pending : null;
    const subscription = order ? null : await recovery();
    const due = subscription?.renewalFailure;
    if (!order && (!due || !(await matches(due.transactionId))))
      return unavailable();

    // Reserve only authenticated, matching nonces. Parallel redeliveries cannot
    // mint a second handoff. Discard each marker after the reference expires.
    if (!(await limiter.limit(ctx, 'billingLinkExchange', { key: nonce })).ok)
      return unavailable();
    await ctx.scheduler.runAfter(
      BILLING_LINK_WINDOW_MS + MINUTE,
      components.rateLimiter.lib.resetRateLimit,
      { name: 'billingLinkExchange', key: nonce },
    );

    let purpose: string;
    if (order) {
      const remote = await paddleClientFromEnvironment(
        mode,
        process.env,
      ).getTransaction(order.transactionId, order.dispatchKey);
      if (
        !remote.ok ||
        !remote.data.dispatchKeyMatches ||
        !payableInitialTransaction(order, remote.data) ||
        (await current())?.transactionId !== order.transactionId
      )
        return unavailable();
      purpose = order.orderId;
    } else {
      if (
        !due ||
        (await verifiedRecovery(subscription))?.providerTransactionId !==
          due.transactionId ||
        (await recovery())?.renewalFailure?.transactionId !== due.transactionId
      )
        return unavailable();
      purpose = `renewal:${accountId}:${due.transactionId}`;
    }
    if (expiresAt <= Date.now()) return unavailable();
    const proof = await makeBillingHandoff(
      environmentKey,
      purpose,
      sessionId,
      Date.now(),
    );
    const url = new URL(
      order ? '/billing' : '/billing/recovery',
      readCustomerSigningConfiguration().issuer,
    );
    url.hash = new URLSearchParams({
      environment: environmentKey,
      order: order?.orderId ?? accountId,
      // Authenticate the account and session before reading its current renewal.
      // Keep the transaction binding inside the signed envelope.
      proof: order
        ? proof
        : `email.${proof}.${await makeBillingHandoff(environmentKey, `renewal-link:${accountId}:${proof}`, sessionId, Date.now())}`,
    }).toString();
    return jsonResponse({ checkoutUrl: url.href }, 200, headers);
  },
);

export function registerPaymentLinkRoutes(http: HttpRouter) {
  http.route({ path: BILLING_LINK_PATH, method: 'POST', handler: begin });
  http.route({
    path: BILLING_LINK_RESUME_PATH,
    method: 'POST',
    handler: resume,
  });
}
