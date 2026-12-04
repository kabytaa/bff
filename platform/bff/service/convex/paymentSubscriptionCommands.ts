import type { SubscriptionStopRenewalResponse } from '@bff/contracts';
import type { FunctionArgs } from 'convex/server';
import { v } from 'convex/values';
import { z } from 'zod';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalAction, type ActionCtx } from './_generated/server';
import { randomPublicIdentifier } from './lib/customerCrypto';
import { fail } from './lib/errors';
import {
  paymentConnection,
  paymentEnvironmentKey,
  samePaymentProvider,
} from './lib/paymentConfiguration';
import { matchesQuotedMoney } from './lib/paymentEvidence';
import {
  paddleClientFromEnvironment,
  type PaddleSubscriptionObservation,
} from './lib/paddle';
import {
  paddleSubscriptionChangesFromEnvironment,
  type PaddleSubscriptionChangeTransaction,
  type PaddleSubscriptionInvoiceObservation,
} from './lib/paddleSubscriptionChanges';
import type { PaddleResult } from './lib/paddleTransport';
import {
  invoiceFingerprint,
  lineFingerprint,
  matchesSubscriptionState,
  nativeBillingMode,
  priceChangeTerms,
  providerItems,
  providerRenewalEditLockMs,
  quoteDeferredLines,
  scheduledChangeRetryMs,
} from './lib/subscriptionChanges';

type Subscription = Doc<'accountSubscriptions'>;
type Order = Doc<'accountOrders'>;
type Item = Order['items'][number];

const acceptedPricing = z.tuple([
  z
    .object({
      currency: z.string(),
      totalMinor: z.number(),
      creditMinor: z.number(),
    })
    .nullable(),
  z.string(),
  z.string(),
]);

class TemporaryScheduledReadError extends Error {}

function checkScheduledRead(result: PaddleResult<unknown>, retry: boolean) {
  if (!retry || result.ok || result.code !== 'provider_unavailable') return;
  const { status } = result;
  if (status === undefined || status === 408 || status === 429 || status >= 500)
    throw new TemporaryScheduledReadError(
      'Paddle preflight could not be reached',
    );
}

function exactCancellationTarget(
  local: Subscription,
  observed: PaddleSubscriptionObservation,
) {
  return (
    observed.subscriptionId === local.providerSubscriptionId &&
    observed.customerId === local.binding.customerId &&
    observed.addressId === local.binding.addressId &&
    observed.status === 'active' &&
    observed.collectionMode === 'automatic' &&
    observed.currentBillingPeriod?.startsAt === local.periodStartAt &&
    observed.currentBillingPeriod.endsAt === local.paidThroughAt
  );
}

export async function stopSubscriptionRenewal(
  ctx: ActionCtx,
  args: {
    environmentKey: string;
    accountPublicId: string;
    userPublicId: string;
    membershipPublicId: string;
    sessionPublicId: string;
    subscriptionPublicId: string;
    expectedPaidThroughAt: number;
    requestKey: string;
    now: number;
  },
): Promise<SubscriptionStopRenewalResponse> {
  const { mode } = paymentConnection(args.environmentKey);
  // Validate the credential before claiming consent so missing configuration
  // does not strand a request that never reached Paddle.
  const paddle = paddleClientFromEnvironment(mode, process.env);
  const commands = paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    mode,
  );
  const claim = await ctx.runMutation(
    internal.paymentSubscriptionChanges.claimStopRenewal,
    args,
  );
  if (claim.kind === 'confirmed')
    return { state: 'confirmed', cancellationAt: claim.cancellationAt };
  if (claim.kind === 'rejected') return { state: 'rejected' };
  const { subscription, requestKey } = claim;
  const settle = (
    result: FunctionArgs<
      typeof internal.paymentSubscriptionChanges.resolveStopRenewal
    >['result'],
  ) =>
    ctx.runMutation(internal.paymentSubscriptionChanges.resolveStopRenewal, {
      subscriptionId: subscription._id,
      requestKey,
      now: Date.now(),
      result,
    });
  const lookup = () =>
    paddle.getSubscription(subscription.providerSubscriptionId);
  function verifiedSchedule(observed: PaddleSubscriptionObservation) {
    if (
      exactCancellationTarget(subscription, observed) &&
      observed.scheduledChange?.action === 'cancel' &&
      observed.scheduledChange.effective_at === args.expectedPaidThroughAt
    )
      return {
        state: 'confirmed' as const,
        cancellationAt: observed.scheduledChange.effective_at,
        providerUpdatedAt: observed.updatedAt,
      };
    return null;
  }
  const before = await lookup();
  const existing = before.ok && verifiedSchedule(before.data);
  if (existing) return await settle(existing);
  if (claim.kind === 'lookup') return await settle({ state: 'pending' });
  if (
    !before.ok ||
    !exactCancellationTarget(subscription, before.data) ||
    before.data.scheduledChange !== null ||
    before.data.nextBilledAt !== args.expectedPaidThroughAt ||
    Date.now() >= args.expectedPaidThroughAt - providerRenewalEditLockMs
  )
    return await settle({ state: 'rejected' });
  const result = await commands.cancelAtRenewal(
    subscription.providerSubscriptionId,
  );
  const after = await lookup();
  const confirmed = after.ok && verifiedSchedule(after.data);
  if (confirmed) return await settle(confirmed);
  return await settle({
    state:
      !result.ok &&
      (result.code === 'invalid_input' || result.code === 'provider_rejected')
        ? 'rejected'
        : 'pending',
  });
}

export async function freshSubscriptionQuote(
  subscription: Subscription,
  items: Item[],
  direction: 'upgrade' | 'downgrade',
  now: number,
  retryScheduledReads = false,
) {
  if (
    !samePaymentProvider(
      subscription.binding.provider,
      paymentConnection(
        paymentEnvironmentKey(subscription.binding.provider.mode),
      ),
    )
  )
    return fail('FORBIDDEN', 'The subscription connection is unavailable');
  const provider = paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    subscription.binding.provider.mode,
  );
  const current = await provider.lookupNextInvoice(
    subscription.providerSubscriptionId,
  );
  checkScheduledRead(current, retryScheduledReads);
  if (
    !current.ok ||
    !matchesSubscriptionState(
      subscription,
      subscription.effectiveItems,
      current.data,
    )
  )
    return fail(
      'CONFLICT',
      'Paddle and the last confirmed subscription differ',
    );
  const baselineDeferredLines = quoteDeferredLines(
    current.data.next.lines,
    subscription.paidThroughAt,
  );
  const mode = direction === 'downgrade' ? 'at_renewal' : 'immediate';
  const request = {
    subscriptionId: subscription.providerSubscriptionId,
    items: providerItems(items),
  };
  const preview = await provider.preview({
    ...request,
    billingMode: nativeBillingMode(mode),
  });
  checkScheduledRead(preview, retryScheduledReads);
  if (!preview.ok)
    return fail(
      'CONFIGURATION_ERROR',
      'A verifiable Paddle change quote is unavailable',
    );
  const priced = priceChangeTerms({
    local: subscription,
    desired: items,
    mode,
    observedBefore: current.data,
    quote: preview.data,
    baselineDeferredLines,
    now,
  });
  if (!priced)
    return fail(
      'CONFIGURATION_ERROR',
      'Paddle cannot verify exact charges for this change',
    );
  if (
    mode === 'at_renewal' ||
    priced.terms.dueNowMinor === 0 ||
    priced.terms.dueNowMinor >= 70 ||
    priced.money.currency !== 'USD'
  )
    return priced;

  const later = await provider.preview({
    ...request,
    billingMode: 'prorated_next_billing_period',
  });
  const deferred = later.ok
    ? priceChangeTerms({
        local: subscription,
        desired: items,
        mode: 'deferred',
        observedBefore: current.data,
        quote: later.data,
        baselineDeferredLines,
        now,
      })
    : null;
  if (
    !deferred ||
    deferred.terms.deferredMinor !== priced.terms.dueNowMinor ||
    priced.terms.providerCreditMinor !== 0 ||
    priced.money.totalMinor !== deferred.terms.deferredMinor
  )
    return fail(
      'CONFIGURATION_ERROR',
      'Paddle cannot verify the same tiny charge on the next bill',
    );
  // The change order records the deferred delta. The full next invoice is a
  // separate consent field and is never attributed to this order.
  return { ...deferred, money: priced.money };
}

function exactFreshQuote(
  order: Order,
  candidate: Awaited<ReturnType<typeof freshSubscriptionQuote>>,
  scheduled: boolean,
) {
  const stored = order.subscriptionChange;
  return (
    !!stored &&
    stored.mode === candidate.terms.mode &&
    stored.renewalAt === candidate.terms.renewalAt &&
    (scheduled || stored.sourceRevision === candidate.terms.sourceRevision) &&
    stored.providerVersionAt === candidate.terms.providerVersionAt &&
    stored.pricingFingerprint === candidate.terms.pricingFingerprint &&
    matchesQuotedMoney(order.money, candidate.money)
  );
}

export async function verifyFreshSubscriptionQuote(
  order: Order,
  subscription: Subscription,
  now: number,
  scheduled = false,
) {
  const mode = order.subscriptionChange?.mode;
  if (!mode)
    return fail('NOT_FOUND', 'The subscription change quote is unavailable');
  const current = await freshSubscriptionQuote(
    subscription,
    order.items,
    mode === 'at_renewal' ? 'downgrade' : 'upgrade',
    now,
    scheduled,
  );
  if (!exactFreshQuote(order, current, scheduled))
    return fail(
      'CONFLICT',
      'Confirm the updated Paddle quote before changing the subscription',
    );
}

async function dispatch(
  ctx: ActionCtx,
  orderId: Id<'accountOrders'>,
  scheduledCommandKey?: string,
) {
  const loaded = await ctx.runQuery(
    internal.paymentSubscriptionChanges.loadDispatch,
    { orderId },
  );
  const change = loaded?.order.subscriptionChange;
  const claim = change?.claim;
  if (!loaded || !change || claim?.state !== 'dispatching') return;
  const scheduled = change.mode === 'at_renewal';
  if (scheduled && claim.key !== scheduledCommandKey) return;
  const { subscription, order } = loaded;
  const fence = {
    orderId,
    commandKey: claim.key,
    subscriptionRevision: subscription.revision,
  };
  const note = (result: 'unknown' | 'rejected', code: string) =>
    ctx.runMutation(internal.paymentSubscriptionChanges.noteDispatch, {
      orderId,
      commandKey: claim.key,
      result,
      code,
      now: Date.now(),
    });
  if (
    !samePaymentProvider(
      subscription.binding.provider,
      paymentConnection(
        paymentEnvironmentKey(subscription.binding.provider.mode),
      ),
    )
  ) {
    await note('rejected', 'connection_unavailable');
    return;
  }
  // This read-only quote also runs after the claim wins. A quote/claim race
  // cannot move the provider before the stored customer consent is rechecked.
  try {
    await verifyFreshSubscriptionQuote(
      order,
      subscription,
      Date.now(),
      scheduled,
    );
  } catch (error) {
    if (scheduled && error instanceof TemporaryScheduledReadError) {
      const handled = await ctx.runMutation(
        internal.paymentSubscriptionChanges.retryScheduledPreflight,
        {
          ...fence,
          now: Date.now(),
        },
      );
      if (!handled) await note('rejected', 'scheduled_preflight_claim_changed');
    } else {
      await note('rejected', 'quote_changed_before_dispatch');
    }
    return;
  }
  if (
    scheduled &&
    !(await ctx.runQuery(
      internal.paymentSubscriptionChanges.canDispatchScheduled,
      {
        ...fence,
        now: Date.now(),
      },
    ))
  ) {
    await note('rejected', 'scheduled_dispatch_no_longer_valid');
    return;
  }
  const provider = paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    subscription.binding.provider.mode,
  );
  const applied = await provider.apply({
    subscriptionId: subscription.providerSubscriptionId,
    billingMode: nativeBillingMode(change.mode),
    items: providerItems(order.items),
    correlationKey: claim.key,
  });
  if (!applied.ok) {
    await note(
      applied.code === 'provider_rejected' || applied.code === 'invalid_input'
        ? 'rejected'
        : 'unknown',
      applied.code,
    );
    return;
  }
  const current = await provider.lookupNextInvoice(
    subscription.providerSubscriptionId,
  );
  if (!current.ok || !verifiedTarget(subscription, order, current.data)) {
    await note('unknown', 'updated_terms_not_verified');
    return;
  }
  if (
    change.mode === 'immediate' &&
    (change.dueNowMinor !== 0 || change.providerCreditMinor !== 0)
  ) {
    // Signed event plus server transaction lookup is the proof for this cash
    // or credit operation. Keeping a single active claim guards replay.
    await note('unknown', 'awaiting_transaction_evidence');
    return;
  }
  const effectiveAt = current.data.updatedAt;
  const verified = await ctx.runMutation(
    internal.paymentSubscriptionChanges.applyVerified,
    {
      orderId,
      providerObservedAt: effectiveAt,
      effectiveAt,
      now: Date.now(),
    },
  );
  if (!verified) await note('unknown', 'stale_verified_update');
}

function verifiedTarget(
  subscription: Subscription,
  order: Order,
  remote: PaddleSubscriptionInvoiceObservation,
) {
  const change = order.subscriptionChange;
  if (!change?.claim) return false;
  const pricing = acceptedPricing.safeParse(
    JSON.parse(change.pricingFingerprint),
  );
  return (
    pricing.success &&
    remote.correlationKey === change.claim.key &&
    remote.discountId === null &&
    remote.updatedAt > change.providerVersionAt &&
    matchesSubscriptionState(subscription, order.items, remote) &&
    invoiceFingerprint(remote.next, remote.recurring) === pricing.data[2]
  );
}

export async function reconcileSubscriptionChangeState(
  ctx: ActionCtx,
  subscription: Subscription,
) {
  if (!subscription.activeChangeOrderId) return 'unrelated' as const;
  const loaded = await ctx.runQuery(
    internal.paymentSubscriptionChanges.loadDispatch,
    { orderId: subscription.activeChangeOrderId },
  );
  const order = loaded?.order;
  const change = order?.subscriptionChange;
  if (!order || !change) return 'pending' as const;
  if (
    change.mode === 'immediate' &&
    (change.dueNowMinor > 0 || change.providerCreditMinor > 0)
  )
    return 'unrelated' as const;
  const remote = await paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    subscription.binding.provider.mode,
  ).lookupNextInvoice(subscription.providerSubscriptionId);
  if (!remote.ok || !verifiedTarget(subscription, order, remote.data))
    return 'pending' as const;
  const resolved = await ctx.runMutation(
    internal.paymentSubscriptionChanges.applyVerified,
    {
      orderId: order._id,
      providerObservedAt: remote.data.updatedAt,
      effectiveAt: remote.data.updatedAt,
      now: Date.now(),
    },
  );
  return resolved ? ('verified' as const) : ('pending' as const);
}

export const dispatchNow = internalAction({
  args: { orderId: v.id('accountOrders') },
  returns: v.null(),
  handler: async (ctx, { orderId }) => {
    await dispatch(ctx, orderId);
    return null;
  },
});

const usageResponse = z
  .object({
    accountId: z.string(),
    activeProjects: z.number().int().min(0).max(101),
  })
  .strict();

async function trustedProjectUsage(target: {
  accountPublicId: string;
  serviceOrigin: string;
  environmentKey: string;
}) {
  try {
    paymentConnection(target.environmentKey);
    const raw: unknown = JSON.parse(
      process.env.BFF_CHECKOUT_SERVICE_SECRETS_JSON ?? '{}',
    );
    const secret = z
      .record(z.string(), z.string().regex(/^[\x21-\x7e]{32,256}$/u))
      .parse(raw)[target.environmentKey];
    if (!secret) return null;
    const origin = new URL(target.serviceOrigin);
    if (
      origin.protocol !== 'https:' ||
      origin.origin !== target.serviceOrigin ||
      origin.username ||
      origin.password
    )
      return null;
    const response = await fetch(
      new URL('/v1/billing/internal/project-usage', origin),
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ accountId: target.accountPublicId }),
      },
    );
    if (!response.ok) return null;
    const payload = usageResponse.safeParse(await response.json());
    return payload.success && payload.data.accountId === target.accountPublicId
      ? payload.data.activeProjects
      : null;
  } catch {
    return null;
  }
}

export const dispatchScheduled = internalAction({
  args: { orderId: v.id('accountOrders') },
  returns: v.null(),
  handler: async (ctx, { orderId }) => {
    const target = await ctx.runQuery(
      internal.paymentSubscriptionChanges.scheduledUsageTarget,
      { orderId, now: Date.now() },
    );
    if (!target) return null;
    const count = await trustedProjectUsage(target);
    const commandKey = randomPublicIdentifier('change');
    let status: 'claimed' | 'blocked' | 'obsolete' | 'usage_exceeds_target' =
      'blocked';
    if (count !== null) {
      try {
        status = await ctx.runMutation(
          internal.paymentSubscriptionChanges.claimScheduled,
          {
            orderId,
            activeProjectCount: count,
            commandKey,
            now: Date.now(),
          },
        );
      } catch {
        /* The same product constraints are checked again at dispatch. */
      }
    }
    if (status === 'claimed') await dispatch(ctx, orderId, commandKey);
    else if (status === 'blocked') {
      const now = Date.now();
      if (
        now + scheduledChangeRetryMs <
        target.renewalAt - providerRenewalEditLockMs
      ) {
        await ctx.scheduler.runAfter(
          scheduledChangeRetryMs,
          internal.paymentSubscriptionCommands.dispatchScheduled,
          { orderId },
        );
        return null;
      }
      await ctx.runMutation(
        internal.paymentSubscriptionChanges.scheduledNeedsReview,
        {
          orderId,
          reviewKey: randomPublicIdentifier('change'),
          code:
            count === null
              ? 'workspace_usage_unverified'
              : 'workspace_usage_or_plan_changed',
          now: Date.now(),
        },
      );
    }
    return null;
  },
});

function exactImmediateTransaction(
  order: Order,
  subscription: Subscription,
  tx: PaddleSubscriptionChangeTransaction,
) {
  const change = order.subscriptionChange;
  if (
    !change?.claim ||
    change.mode !== 'immediate' ||
    change.claim.claimedAt === undefined
  )
    return false;
  const pricing = acceptedPricing.safeParse(
    JSON.parse(change.pricingFingerprint),
  );
  return (
    pricing.success &&
    pricing.data[0] !== null &&
    tx.status === 'completed' &&
    tx.origin === 'subscription_update' &&
    tx.subscriptionId === subscription.providerSubscriptionId &&
    tx.correlationKey === change.claim.key &&
    tx.customerId === subscription.binding.customerId &&
    tx.addressId === subscription.binding.addressId &&
    tx.discountId === null &&
    tx.createdAt >= change.claim.claimedAt - 1000 &&
    tx.createdAt < change.renewalAt &&
    tx.period?.endsAt === change.renewalAt &&
    tx.money.currency === order.money.currency &&
    tx.money.balanceMinor === 0 &&
    tx.money.creditMinor === change.providerCreditMinor &&
    tx.money.creditToBalanceMinor === 0 &&
    matchesQuotedMoney(order.money, {
      ...tx.money,
      taxBasis: order.money.taxBasis,
    }) &&
    tx.capturedMinor === change.dueNowMinor &&
    lineFingerprint(tx.lines) === pricing.data[1] &&
    (change.dueNowMinor === 0 || tx.capturedAt !== null)
  );
}

export async function reconcileSubscriptionChangeTransaction(
  ctx: ActionCtx,
  event: Doc<'paymentProviderEvents'>,
  transaction: PaddleSubscriptionChangeTransaction,
) {
  const subscription = await ctx.runQuery(
    internal.paymentSubscriptions.byProviderId,
    {
      provider: event.provider,
      subscriptionId: transaction.subscriptionId,
    },
  );
  if (
    !subscription?.activeChangeOrderId ||
    subscription.environmentId !== event.environmentId
  )
    return false;
  const loaded = await ctx.runQuery(
    internal.paymentSubscriptionChanges.loadDispatch,
    { orderId: subscription.activeChangeOrderId },
  );
  const order = loaded?.order;
  if (!order || !exactImmediateTransaction(order, subscription, transaction))
    return false;
  const current = await paddleSubscriptionChangesFromEnvironment(
    process.env,
    undefined,
    subscription.binding.provider.mode,
  ).lookupNextInvoice(subscription.providerSubscriptionId);
  if (!current.ok || !verifiedTarget(subscription, order, current.data))
    return false;
  const effectiveAt = transaction.capturedAt ?? current.data.updatedAt;
  return await ctx.runMutation(
    internal.paymentSubscriptionChanges.applyVerified,
    {
      orderId: order._id,
      providerObservedAt: current.data.updatedAt,
      effectiveAt,
      now: Date.now(),
      verifiedEventId: event._id,
      ...(transaction.capturedAt !== null
        ? {
            collected: {
              eventId: event._id,
              providerTransactionId: transaction.transactionId,
              capturedAt: transaction.capturedAt,
              capturedMinor: transaction.capturedMinor,
              paymentPublicId: randomPublicIdentifier('payment'),
              money: { ...order.money },
            },
          }
        : {}),
    },
  );
}
