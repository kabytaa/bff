import {
  SUBSCRIPTION_CHANGE_ACCEPT_PATH,
  SUBSCRIPTION_CHANGE_OPTIONS_PATH,
  SUBSCRIPTION_CHANGE_PREVIEW_PATH,
  SUBSCRIPTION_CHANGE_STATUS_PATH,
  SUBSCRIPTION_RENEWAL_RECOVERY_PATH,
  SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
  SUBSCRIPTION_STOP_RENEWAL_PATH,
  billingHandoffSchema,
  subscriptionChangeAcceptRequestSchema,
  subscriptionChangePreviewRequestSchema,
  subscriptionChangeStatusRequestSchema,
  subscriptionStopRenewalRequestSchema,
  type AccountContextClaims,
  type SubscriptionChangeQuote,
} from '@bff/contracts';
import type { HttpRouter } from 'convex/server';

import { internal } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import { httpAction, type ActionCtx } from '../_generated/server';
import { verifyCheckoutServiceAuthorization } from '../checkoutServiceAuth';
import {
  freshSubscriptionQuote,
  stopSubscriptionRenewal,
  verifyFreshSubscriptionQuote,
} from '../paymentSubscriptionCommands';
import {
  randomPublicIdentifier,
  readCustomerSigningConfiguration,
} from './customerCrypto';
import {
  accountContext,
  authOriginHeaders,
  jsonResponse,
  mapError,
  parseInput,
  readBoundedJson,
  withAuthenticatedCustomerRequest,
} from './customerHttp';
import { fail } from './errors';
import { paymentConnection } from './paymentConfiguration';
import { paddleSubscriptionChangesFromEnvironment } from './paddleSubscriptionChanges';
import { paddleClientFromEnvironment } from './paddle';
import { makeBillingHandoff, verifyBillingHandoff } from './paymentHandoff';

export function qualifier(account: AccountContextClaims) {
  return {
    environmentKey: account.environmentKey,
    accountPublicId: account.accountId,
    userPublicId: account.sub,
    membershipPublicId: account.membershipId,
    sessionPublicId: account.sessionId,
    now: Date.now(),
  };
}

function view(
  order: Doc<'accountOrders'>,
  offerKey: string,
): SubscriptionChangeQuote {
  const change = order.subscriptionChange;
  if (!change)
    return fail('NOT_FOUND', 'Subscription change details are unavailable');
  return {
    orderId: order.publicId,
    offerKey,
    revision: order.revision,
    termsVersion: order.termsVersion,
    termsDigest: order.termsDigest,
    mode: change.mode,
    dueNowMinor: change.dueNowMinor,
    providerCreditMinor: change.providerCreditMinor,
    deferredMinor: change.deferredMinor,
    nextTotalMinor: change.nextTotalMinor,
    recurringTotalMinor: change.recurringTotalMinor,
    currency: order.money.currency,
    renewalAt: change.renewalAt,
    effectiveAt: change.effectiveAt,
    expiresAt: order.expiresAt,
    replacesScheduledChange: change.priorScheduledOrderId !== undefined,
    items: order.items.map((item) => ({
      itemKey: item.itemKey,
      quantity: item.quantity,
    })),
    state:
      order.state === 'quoted'
        ? 'quoted'
        : order.state === 'fulfilled'
          ? 'applied'
          : order.state === 'cancelled'
            ? 'declined'
            : change.claim?.state === 'terminal' ||
                (order.funding.state === 'unknown' &&
                  order.funding.reasonCode === 'not_applied_before_renewal')
              ? 'review'
              : order.funding.state === 'scheduled'
                ? 'scheduled'
                : 'processing',
  };
}

export function protectedSubscriptionAction(
  handler: (
    ctx: ActionCtx,
    request: Request,
    account: AccountContextClaims,
    headers: HeadersInit,
  ) => Promise<Response>,
) {
  return httpAction(async (ctx, request) =>
    withAuthenticatedCustomerRequest(ctx, request, async (claims, headers) => {
      const account = accountContext(claims);
      paymentConnection(account.environmentKey);
      if (
        !(await verifyCheckoutServiceAuthorization(
          account.environmentKey,
          request.headers.get('x-tofler-service-authorization'),
        ))
      )
        return fail('UNAUTHENTICATED', 'Trusted Business service is required');
      return handler(ctx, request, account, headers);
    }),
  );
}

export function confirmAccount(
  account: AccountContextClaims,
  expected: string | null,
) {
  if (account.accountId !== expected)
    fail('FORBIDDEN', 'The Business account does not match');
}

const options = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const params = new URL(request.url).searchParams;
    confirmAccount(account, params.get('expectedAccountId'));
    return jsonResponse(
      await ctx.runQuery(internal.paymentSubscriptionChanges.options, {
        ...qualifier(account),
        includeCancellation: params.get('includeCancellation') === '1',
        includeCancellationControls:
          params.get('includeCancellationControls') === '1',
      }),
      200,
      headers,
    );
  },
);

const stopRenewal = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const payload = parseInput(
      subscriptionStopRenewalRequestSchema,
      await readBoundedJson(request),
    );
    confirmAccount(account, payload.expectedAccountId);
    const result = await stopSubscriptionRenewal(ctx, {
      ...qualifier(account),
      subscriptionPublicId: payload.subscriptionId,
      expectedPaidThroughAt: payload.expectedPaidThroughAt,
      requestKey: payload.requestKey,
    });
    return jsonResponse(result, 200, headers);
  },
);

const preview = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const payload = parseInput(
      subscriptionChangePreviewRequestSchema,
      await readBoundedJson(request),
    );
    confirmAccount(account, payload.expectedAccountId);
    const { offerKey, quantities, activeProjectCount } = payload;
    const args = {
      ...qualifier(account),
      offerKey,
      quantities,
      activeProjectCount,
    };
    const prepared = await ctx.runQuery(
      internal.paymentSubscriptionChanges.prepareQuote,
      args,
    );
    if (prepared.kind === 'unchanged')
      return jsonResponse({ kind: 'unchanged' }, 200, headers);
    const quote = await freshSubscriptionQuote(
      prepared.subscription,
      prepared.items,
      prepared.direction,
      Date.now(),
    );
    const orderPublicId = randomPublicIdentifier('order');
    await ctx.runMutation(internal.paymentSubscriptionChanges.saveQuote, {
      ...args,
      now: Date.now(),
      orderPublicId,
      offerConfigId: prepared.offerConfigId,
      ...quote,
    });
    const saved = await ctx.runQuery(
      internal.paymentSubscriptionChanges.loadQuote,
      { ...qualifier(account), orderPublicId },
    );
    return jsonResponse(
      { kind: 'quote', quote: view(saved.order, saved.offerKey) },
      201,
      headers,
    );
  },
);

const accept = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const payload = parseInput(
      subscriptionChangeAcceptRequestSchema,
      await readBoundedJson(request),
    );
    confirmAccount(account, payload.expectedAccountId);
    const args = { ...qualifier(account), orderPublicId: payload.orderId };
    const saved = await ctx.runQuery(
      internal.paymentSubscriptionChanges.loadQuote,
      args,
    );
    const change = saved.order.subscriptionChange;
    if (!change)
      return fail('NOT_FOUND', 'Subscription change details are unavailable');
    if (saved.order.acceptanceKey !== payload.acceptanceKey) {
      if (saved.order.state !== 'quoted' || saved.order.expiresAt <= Date.now())
        return fail('CONFLICT', 'Confirm a new subscription quote');
      await verifyFreshSubscriptionQuote(
        saved.order,
        saved.subscription,
        Date.now(),
      );
      const orderId = await ctx.runMutation(
        internal.paymentSubscriptionChanges.claimAcceptance,
        {
          ...args,
          now: Date.now(),
          activeProjectCount: payload.activeProjectCount,
          acceptanceKey: payload.acceptanceKey,
          revision: payload.revision,
          termsVersion: payload.termsVersion,
          termsDigest: payload.termsDigest,
          pricingFingerprint: change.pricingFingerprint,
          commandKey: randomPublicIdentifier('change'),
        },
      );
      if (orderId)
        await ctx.runAction(internal.paymentSubscriptionCommands.dispatchNow, {
          orderId,
        });
    }
    const updated = await ctx.runQuery(
      internal.paymentSubscriptionChanges.loadQuote,
      { ...args, now: Date.now() },
    );
    return jsonResponse(view(updated.order, updated.offerKey), 200, headers);
  },
);

const status = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    const params = new URL(request.url).searchParams;
    const payload = parseInput(
      subscriptionChangeStatusRequestSchema,
      Object.fromEntries(params),
    );
    confirmAccount(account, payload.expectedAccountId);
    const saved = await ctx.runQuery(
      internal.paymentSubscriptionChanges.loadQuote,
      { ...qualifier(account), orderPublicId: payload.orderId },
    );
    return jsonResponse(view(saved.order, saved.offerKey), 200, headers);
  },
);

export async function verifiedRecovery(
  local: Doc<'accountSubscriptions'> | null,
) {
  if (!local?.renewalFailure) return null;
  const mode = local.binding.provider.mode;
  const remote = await paddleClientFromEnvironment(
    mode,
    process.env,
  ).getSubscription(local.providerSubscriptionId);
  const due = await paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    mode,
  ).lookupTransaction(local.renewalFailure.transactionId);
  if (
    !remote.ok ||
    !due.ok ||
    remote.data.status !== 'past_due' ||
    remote.data.collectionMode !== 'automatic' ||
    remote.data.customerId !== local.binding.customerId ||
    remote.data.addressId !== local.binding.addressId ||
    due.data.status !== 'past_due' ||
    due.data.origin !== 'subscription_recurring' ||
    due.data.subscriptionId !== local.providerSubscriptionId ||
    due.data.customerId !== local.binding.customerId ||
    due.data.addressId !== local.binding.addressId ||
    due.data.period?.startsAt !== local.paidThroughAt ||
    due.data.capturedAt !== null ||
    due.data.money.balanceMinor <= 0
  )
    return null;
  return {
    mode,
    providerTransactionId: due.data.transactionId,
    paidThroughAt: local.paidThroughAt,
    currency: due.data.money.currency,
    dueMinor: due.data.money.balanceMinor,
  };
}

const recovery = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    confirmAccount(
      account,
      new URL(request.url).searchParams.get('expectedAccountId'),
    );
    const local = await ctx.runQuery(
      internal.paymentSubscriptionChanges.recoveryTarget,
      qualifier(account),
    );
    const verified = await verifiedRecovery(local);
    if (!verified) return jsonResponse({ available: false }, 200, headers);
    const url = new URL(
      '/billing/recovery',
      readCustomerSigningConfiguration().issuer,
    );
    const proof = await makeBillingHandoff(
      account.environmentKey,
      `renewal:${account.accountId}`,
      account.sessionId,
      Date.now(),
    );
    url.hash = new URLSearchParams({
      environment: account.environmentKey,
      order: account.accountId,
      proof,
    }).toString();
    const { paidThroughAt, currency, dueMinor } = verified;
    return jsonResponse(
      {
        available: true,
        checkoutUrl: url.href,
        paidThroughAt,
        currency,
        dueMinor,
      },
      200,
      headers,
    );
  },
);

const checkoutRecovery = httpAction(async (ctx, request) => {
  let headers: HeadersInit = {};
  try {
    headers = authOriginHeaders(request);
    const { environmentKey, orderId, proof } = parseInput(
      billingHandoffSchema,
      {
        environmentKey: request.headers.get('x-tofler-environment'),
        orderId: new URL(request.url).searchParams.get('account'),
        proof: request.headers.get('authorization')?.replace(/^Bearer /u, ''),
      },
    );
    paymentConnection(environmentKey);
    const now = Date.now();
    const email = proof.startsWith('email.');
    const parts = proof.split('.');
    const inner = parts.slice(1, 4).join('.');
    const sessionPublicId = await verifyBillingHandoff(
      environmentKey,
      email ? `renewal-link:${orderId}:${inner}` : `renewal:${orderId}`,
      email ? parts.slice(4).join('.') : proof,
      now,
    );
    const local = await ctx.runQuery(
      internal.paymentSubscriptionChanges.authorizedRecoveryTarget,
      {
        environmentKey,
        accountPublicId: orderId,
        sessionPublicId,
        now,
      },
    );
    if (email) {
      if (!local?.renewalFailure)
        return fail(
          'NOT_FOUND',
          'No payable renewal is available for this account',
        );
      await verifyBillingHandoff(
        environmentKey,
        `renewal:${orderId}:${local.renewalFailure.transactionId}`,
        inner,
        Date.now(),
      );
    }
    const verified = await verifiedRecovery(local);
    if (!verified)
      return fail(
        'NOT_FOUND',
        'No payable renewal is available for this account',
      );
    return jsonResponse(verified, 200, headers);
  } catch (error) {
    return mapError(error, headers);
  }
});

export function registerPaymentSubscriptionRoutes(http: HttpRouter) {
  http.route({
    path: SUBSCRIPTION_CHANGE_OPTIONS_PATH,
    method: 'GET',
    handler: options,
  });
  http.route({
    path: SUBSCRIPTION_CHANGE_PREVIEW_PATH,
    method: 'POST',
    handler: preview,
  });
  http.route({
    path: SUBSCRIPTION_CHANGE_ACCEPT_PATH,
    method: 'POST',
    handler: accept,
  });
  http.route({
    path: SUBSCRIPTION_CHANGE_STATUS_PATH,
    method: 'GET',
    handler: status,
  });
  http.route({
    path: SUBSCRIPTION_RENEWAL_RECOVERY_PATH,
    method: 'GET',
    handler: recovery,
  });
  http.route({
    path: SUBSCRIPTION_STOP_RENEWAL_PATH,
    method: 'POST',
    handler: stopRenewal,
  });
  http.route({
    path: SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
    method: 'GET',
    handler: checkoutRecovery,
  });
  http.route({
    path: SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
    method: 'OPTIONS',
    handler: httpAction(async (_ctx, request) => {
      try {
        return new Response(null, {
          status: 204,
          headers: {
            ...authOriginHeaders(request),
            'access-control-allow-headers':
              'authorization,x-tofler-environment',
            'access-control-allow-methods': 'GET,OPTIONS',
            'cache-control': 'no-store',
          },
        });
      } catch (error) {
        return mapError(error);
      }
    }),
  });
}
