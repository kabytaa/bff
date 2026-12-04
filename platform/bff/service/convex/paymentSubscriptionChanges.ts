import { queryMemberships } from './lib/membershipStorage';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import {
  accountContextArgs,
  resolveAccountContext,
  type ResolvedAccountContext,
} from './productAccess';
import {
  currentOffer,
  requireSandboxOwner,
  verifySession,
} from './paymentOrders';
import { fail } from './lib/errors';
import {
  cancellationPending,
  failedCurrentRenewal,
  verifiedGraceDeadline,
} from './lib/paymentGrace';
import { grantSubscriptionChangeBenefits } from './lib/paymentBenefits';
import {
  accountBilling,
  paymentConnection,
  samePaymentProvider,
} from './lib/paymentConfiguration';
import { matchesQuotedMoney } from './lib/paymentEvidence';
import {
  acceptedOfferItem,
  paymentMoney,
  paymentTables,
  subscriptionChangeTerms,
} from './lib/paymentSchema';
import {
  changeQuoteLifetimeMs,
  classifySubscriptionChange,
  maximumDeferredChanges,
  providerRenewalEditLockMs,
  scheduledChangeLeadMs,
  scheduledChangeRetryMs,
  subscriptionCapabilities,
} from './lib/subscriptionChanges';

type Subscription = Doc<'accountSubscriptions'>;
type Order = Doc<'accountOrders'>;
type Item = Order['items'][number];
type Ctx = QueryCtx | MutationCtx;

const subscriptionDoc = v.object({
  ...paymentTables.accountSubscriptions.validator.fields,
  _id: v.id('accountSubscriptions'),
  _creationTime: v.number(),
});
const orderDoc = v.object({
  ...paymentTables.accountOrders.validator.fields,
  _id: v.id('accountOrders'),
  _creationTime: v.number(),
});
const schedule = makeFunctionReference<
  'action',
  { orderId: Id<'accountOrders'> },
  null
>('paymentSubscriptionCommands:dispatchScheduled');
const contextArgs = {
  ...accountContextArgs,
  sessionPublicId: v.string(),
  now: v.number(),
};
const requestArgs = {
  ...contextArgs,
  offerKey: v.string(),
  quantities: v.array(v.object({ itemKey: v.string(), quantity: v.number() })),
  activeProjectCount: v.number(),
};
const quoteResult = v.union(
  v.object({ kind: v.literal('unchanged') }),
  v.object({
    kind: v.literal('change'),
    direction: v.union(v.literal('downgrade'), v.literal('upgrade')),
    subscription: subscriptionDoc,
    items: v.array(acceptedOfferItem),
    offerConfigId: v.id('offerConfigs'),
    currency: v.string(),
    termsVersion: v.string(),
    termsDigest: v.string(),
  }),
);

function connectionMatches(
  subscription: Subscription,
  context: ResolvedAccountContext,
) {
  const billing = accountBilling(context.account);
  const binding = billing?.providerBinding;
  return (
    !!binding &&
    billing.contextKey === subscription.contextKey &&
    samePaymentProvider(binding.provider, subscription.binding.provider) &&
    binding.customerId === subscription.binding.customerId &&
    binding.addressId === subscription.binding.addressId
  );
}

async function owner(
  ctx: Ctx,
  args: {
    environmentKey: string;
    userPublicId: string;
    accountPublicId: string;
    membershipPublicId: string;
    sessionPublicId: string;
    now: number;
  },
  requireIntake = true,
) {
  const context = await resolveAccountContext(ctx, args);
  await requireSandboxOwner(ctx, context, requireIntake);
  await verifySession(ctx, context, args.sessionPublicId, args.now);
  return context;
}

function stillEditable(subscription: Subscription, now: number) {
  return (
    subscription.state === 'active' &&
    !subscription.activeChangeOrderId &&
    !cancellationPending(subscription) &&
    !subscription.renewalFailure &&
    subscription.cancellationAt === undefined &&
    subscription.nextBillingAt === subscription.paidThroughAt &&
    subscription.paidThroughAt > now + providerRenewalEditLockMs
  );
}

async function currentSubscription(
  ctx: Ctx,
  context: ResolvedAccountContext,
  now: number,
) {
  const subscription = await ctx.db
    .query('accountSubscriptions')
    .withIndex('by_environment_account_context_state', (q) =>
      q
        .eq('environmentId', context.environment._id)
        .eq('accountId', context.account._id)
        .eq('contextKey', paymentConnection(context.environment.key).mode)
        .eq('state', 'active'),
    )
    .unique();
  if (
    !subscription ||
    !connectionMatches(subscription, context) ||
    !stillEditable(subscription, now)
  )
    return fail(
      'CONFLICT',
      'The subscription cannot be changed in its current state',
    );
  return subscription;
}

function canStopRenewal(subscription: Subscription, now: number) {
  const replacement = subscription.paymentMethodReplacement?.state;
  return (
    stillEditable(subscription, now) &&
    replacement !== 'dispatching' &&
    replacement !== 'bound' &&
    replacement !== 'unknown'
  );
}

export const options = internalQuery({
  args: {
    ...contextArgs,
    includeCancellation: v.optional(v.boolean()),
    includeCancellationControls: v.optional(v.boolean()),
  },
  returns: v.object({
    current: v.union(
      v.null(),
      v.object({
        offerKey: v.string(),
        paidThroughAt: v.number(),
        cancellationAt: v.optional(v.number()),
        cancellation: v.optional(
          v.object({
            subscriptionId: v.string(),
            state: v.union(v.literal('available'), v.literal('pending')),
          }),
        ),
        failure: v.boolean(),
        recoveryUntil: v.optional(v.number()),
        scheduled: v.boolean(),
        processing: v.boolean(),
        quantities: v.array(
          v.object({ itemKey: v.string(), quantity: v.number() }),
        ),
      }),
    ),
    offers: v.array(
      v.object({
        offerKey: v.string(),
        label: v.string(),
        items: v.array(
          v.object({
            itemKey: v.string(),
            label: v.string(),
            min: v.number(),
            max: v.number(),
          }),
        ),
      }),
    ),
  }),
  handler: async (ctx, args) => {
    const context = await owner(ctx, args, false);
    const subscription = await ctx.db
      .query('accountSubscriptions')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', context.environment._id)
          .eq('accountId', context.account._id)
          .eq('contextKey', paymentConnection(context.environment.key).mode)
          .eq('state', 'active'),
      )
      .unique();
    if (!subscription || !connectionMatches(subscription, context))
      return { current: null, offers: [] };
    const effectiveOffer = await ctx.db.get(
      subscription.effectiveOfferConfigId,
    );
    if (
      !effectiveOffer ||
      effectiveOffer.environmentId !== subscription.environmentId
    )
      return fail('CONFLICT', 'Subscription configuration is unavailable');
    const activeBilling =
      accountBilling(context.account)?.lane === 'active' &&
      (subscription.binding.provider.mode === 'sandbox'
        ? context.user.isTestUser === true
        : context.user.isTestUser !== true);
    const available = activeBilling && stillEditable(subscription, args.now);
    const stopRenewal = cancellationPending(subscription)
      ? ('pending' as const)
      : canStopRenewal(subscription, args.now)
        ? ('available' as const)
        : null;
    const candidates = available
      ? await ctx.db
          .query('offerConfigs')
          .withIndex('by_environment_enabled', (q) =>
            q.eq('environmentId', context.environment._id).eq('enabled', true),
          )
          .take(33)
      : [];
    if (candidates.length > 32)
      return fail('CONFIGURATION_ERROR', 'Subscription options need review');
    return {
      current: {
        offerKey: effectiveOffer.offerKey,
        paidThroughAt: subscription.paidThroughAt,
        // Older SDKs strictly validate the response without this field.
        ...(args.includeCancellation &&
        subscription.cancellationAt !== undefined
          ? { cancellationAt: subscription.cancellationAt }
          : {}),
        ...(args.includeCancellationControls && activeBilling && stopRenewal
          ? {
              cancellation: {
                subscriptionId: subscription.publicId,
                state: stopRenewal,
              },
            }
          : {}),
        failure: failedCurrentRenewal(subscription) !== undefined,
        recoveryUntil: verifiedGraceDeadline(subscription),
        scheduled: subscription.scheduledChangeOrderId !== undefined,
        processing: subscription.activeChangeOrderId !== undefined,
        quantities: subscription.effectiveItems.map((item) => ({
          itemKey: item.itemKey,
          quantity: item.quantity,
        })),
      },
      offers: candidates
        .filter(
          (offer) =>
            offer.cadence === 'monthly' &&
            offer.currency === effectiveOffer.currency &&
            samePaymentProvider(offer.provider, subscription.binding.provider),
        )
        .slice(0, 16)
        .map((offer) => ({
          offerKey: offer.offerKey,
          label: offer.label,
          items: offer.items.map((item) => ({
            itemKey: item.key,
            label: item.label,
            min: item.minQuantity,
            max: item.maxQuantity,
          })),
        })),
    };
  },
});

export const claimStopRenewal = internalMutation({
  args: {
    ...contextArgs,
    subscriptionPublicId: v.string(),
    expectedPaidThroughAt: v.number(),
    requestKey: v.string(),
  },
  returns: v.union(
    v.object({ kind: v.literal('confirmed'), cancellationAt: v.number() }),
    v.object({ kind: v.literal('rejected') }),
    v.object({
      kind: v.union(v.literal('dispatch'), v.literal('lookup')),
      subscription: subscriptionDoc,
      requestKey: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const context = await owner(ctx, args);
    const subscription = await ctx.db
      .query('accountSubscriptions')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', context.environment._id)
          .eq('accountId', context.account._id)
          .eq('contextKey', paymentConnection(context.environment.key).mode)
          .eq('state', 'active'),
      )
      .unique();
    if (
      !subscription ||
      !connectionMatches(subscription, context) ||
      subscription.publicId !== args.subscriptionPublicId ||
      subscription.paidThroughAt !== args.expectedPaidThroughAt
    )
      return fail('CONFLICT', 'The subscription or paid period changed');
    if (subscription.cancellationAt === args.expectedPaidThroughAt)
      return {
        kind: 'confirmed' as const,
        cancellationAt: subscription.cancellationAt,
      };
    const prior = subscription.cancellationClaim;
    if (prior && cancellationPending(subscription)) {
      if (prior.expectedPaidThroughAt !== args.expectedPaidThroughAt)
        return fail('CONFLICT', 'Another cancellation needs verification');
      return {
        kind: 'lookup' as const,
        subscription,
        requestKey: prior.requestKey,
      };
    }
    if (prior?.requestKey === args.requestKey)
      return { kind: 'rejected' as const };
    if (!canStopRenewal(subscription, args.now))
      return fail(
        'CONFLICT',
        'The subscription cannot be canceled in its current state',
      );
    await ctx.db.patch(subscription._id, {
      cancellationClaim: {
        requestKey: args.requestKey,
        requesterUserId: context.user._id,
        expectedPaidThroughAt: args.expectedPaidThroughAt,
        requestedAt: args.now,
        state: 'dispatching',
      },
      updatedAt: args.now,
    });
    return {
      kind: 'dispatch' as const,
      subscription,
      requestKey: args.requestKey,
    };
  },
});

export const resolveStopRenewal = internalMutation({
  args: {
    subscriptionId: v.id('accountSubscriptions'),
    requestKey: v.string(),
    now: v.number(),
    result: v.union(
      v.object({ state: v.literal('pending') }),
      v.object({ state: v.literal('rejected') }),
      v.object({
        state: v.literal('confirmed'),
        cancellationAt: v.number(),
        providerUpdatedAt: v.number(),
      }),
    ),
  },
  returns: v.union(
    v.object({ state: v.literal('pending') }),
    v.object({ state: v.literal('rejected') }),
    v.object({ state: v.literal('confirmed'), cancellationAt: v.number() }),
  ),
  handler: async (ctx, { subscriptionId, requestKey, now, result }) => {
    const subscription = await ctx.db.get(subscriptionId);
    const claim = subscription?.cancellationClaim;
    if (!subscription || !claim || claim.requestKey !== requestKey)
      return { state: 'pending' as const };
    if (
      claim.state === 'confirmed' &&
      subscription.cancellationAt === claim.expectedPaidThroughAt
    )
      return {
        state: 'confirmed' as const,
        cancellationAt: subscription.cancellationAt,
      };
    if (claim.state === 'rejected') return { state: 'rejected' as const };
    if (
      result.state === 'confirmed' &&
      result.cancellationAt === claim.expectedPaidThroughAt &&
      subscription.paidThroughAt === result.cancellationAt &&
      result.providerUpdatedAt >=
        (subscription.lifecycleObservedAt ?? subscription.providerOccurredAt)
    ) {
      await ctx.db.patch(subscriptionId, {
        cancellationAt: result.cancellationAt,
        cancellationClaim: { ...claim, state: 'confirmed' },
        lifecycleObservedAt: result.providerUpdatedAt,
        nextBillingAt: undefined,
        updatedAt: now,
      });
      return {
        state: 'confirmed' as const,
        cancellationAt: result.cancellationAt,
      };
    }
    if (result.state === 'rejected') {
      await ctx.db.patch(subscriptionId, {
        cancellationClaim: { ...claim, state: 'rejected' },
        updatedAt: now,
      });
      return { state: 'rejected' as const };
    }
    await ctx.db.patch(subscriptionId, {
      cancellationClaim: { ...claim, state: 'unknown' },
      updatedAt: now,
    });
    return { state: 'pending' as const };
  },
});

export const recoveryTarget = internalQuery({
  args: contextArgs,
  returns: v.union(v.null(), subscriptionDoc),
  handler: async (ctx, args) => {
    const context = await owner(ctx, args, false);
    const subscription = await ctx.db
      .query('accountSubscriptions')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', context.environment._id)
          .eq('accountId', context.account._id)
          .eq('contextKey', paymentConnection(context.environment.key).mode)
          .eq('state', 'active'),
      )
      .unique();
    return subscription &&
      failedCurrentRenewal(subscription) &&
      connectionMatches(subscription, context)
      ? subscription
      : null;
  },
});

export const authorizedRecoveryTarget = internalQuery({
  args: {
    environmentKey: v.string(),
    accountPublicId: v.string(),
    sessionPublicId: v.string(),
    now: v.number(),
  },
  returns: v.union(v.null(), subscriptionDoc),
  handler: async (ctx, args) => {
    const environment = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) => q.eq('key', args.environmentKey))
      .unique();
    if (!environment?.customerAuth) return null;
    const [account, session] = await Promise.all([
      ctx.db
        .query('accounts')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', environment._id)
            .eq('publicId', args.accountPublicId),
        )
        .unique(),
      ctx.db
        .query('businessSessions')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', environment._id)
            .eq('publicId', args.sessionPublicId),
        )
        .unique(),
    ]);
    if (
      !account ||
      !session ||
      session.userId !== account.ownerUserId ||
      session.revokedAt !== undefined ||
      session.idleExpiresAt <= args.now ||
      session.absoluteExpiresAt <= args.now
    )
      return null;
    const [user, membership] = await Promise.all([
      ctx.db.get(account.ownerUserId),
      (await queryMemberships(ctx, environment._id))
        .withIndex('by_environment_account_user', (q) =>
          q
            .eq('environmentId', environment._id)
            .eq('accountId', account._id)
            .eq('userId', account.ownerUserId),
        )
        .unique(),
    ]);
    if (
      !user ||
      membership?.role !== 'owner' ||
      user.environmentId !== environment._id
    )
      return null;
    const context = { account, environment, user, membership };
    const binding = await requireSandboxOwner(ctx, context, false);
    const subscription = await ctx.db
      .query('accountSubscriptions')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('accountId', account._id)
          .eq('contextKey', binding.provider.mode)
          .eq('state', 'active'),
      )
      .unique();
    return subscription &&
      failedCurrentRenewal(subscription) &&
      connectionMatches(subscription, context)
      ? subscription
      : null;
  },
});

async function usageFits(
  ctx: Ctx,
  account: Doc<'accounts'>,
  items: readonly Item[],
  activeProjectCount: number,
  now: number,
) {
  const target = subscriptionCapabilities(items);
  const maximumProjects = target.get('maximum_active_projects')?.quantity;
  const seatLimit = target.get('collaboration_seats')?.quantity ?? 1;
  if (
    !Number.isSafeInteger(activeProjectCount) ||
    activeProjectCount < 0 ||
    !maximumProjects ||
    !Number.isSafeInteger(seatLimit) ||
    seatLimit < 1 ||
    seatLimit > 1000
  )
    fail(
      'VALIDATION_ERROR',
      'The target subscription or workspace usage is unavailable',
    );
  const invitations = await ctx.db
    .query('accountInvitations')
    .withIndex('by_environment_account_state_expires_at', (q) =>
      q
        .eq('environmentId', account.environmentId)
        .eq('accountId', account._id)
        .eq('state', 'pending')
        .gt('expiresAt', now),
    )
    .take(seatLimit + 1);
  return (
    account.activeMembershipCount + invitations.length <= seatLimit &&
    activeProjectCount <= maximumProjects
  );
}

async function assertUsageFits(...args: Parameters<typeof usageFits>) {
  if (!(await usageFits(...args)))
    fail(
      'CONFLICT',
      'Archive projects or reduce seats and invitations before changing this plan',
    );
}

async function scheduledOrder(ctx: Ctx, subscription: Subscription) {
  if (!subscription.scheduledChangeOrderId) return null;
  const order = await ctx.db.get(subscription.scheduledChangeOrderId);
  if (
    !order ||
    order.subscriptionId !== subscription._id ||
    order.kind !== 'subscription_change' ||
    order.subscriptionChange?.mode !== 'at_renewal' ||
    order.funding.state !== 'scheduled'
  )
    return fail('CONFLICT', 'The scheduled subscription change needs review');
  if (
    order.subscriptionChange.claim &&
    !['ready', 'terminal'].includes(order.subscriptionChange.claim.state)
  )
    return fail('CONFLICT', 'The scheduled change is already being applied');
  return order;
}

async function prepare(
  ctx: Ctx,
  args: {
    environmentKey: string;
    userPublicId: string;
    accountPublicId: string;
    membershipPublicId: string;
    sessionPublicId: string;
    now: number;
    offerKey: string;
    quantities: { itemKey: string; quantity: number }[];
    activeProjectCount: number;
  },
) {
  const context = await owner(ctx, args);
  const subscription = await currentSubscription(ctx, context, args.now);
  const [offer, existingScheduled, current] = await Promise.all([
    currentOffer(ctx, context.environment._id, args.offerKey),
    scheduledOrder(ctx, subscription),
    ctx.db.get(subscription.effectiveOfferConfigId),
  ]);
  if (
    !current ||
    offer.cadence !== 'monthly' ||
    current.cadence !== offer.cadence ||
    current.currency !== offer.currency ||
    !samePaymentProvider(offer.provider, subscription.binding.provider) ||
    offer.items.length === 0 ||
    offer.items.length > 8 ||
    args.quantities.length !== offer.items.length
  )
    return fail(
      'VALIDATION_ERROR',
      'Choose the complete configuration of a compatible monthly plan',
    );
  const quantities = new Map(
    args.quantities.map((item) => [item.itemKey, item.quantity]),
  );
  if (quantities.size !== args.quantities.length)
    return fail('VALIDATION_ERROR', 'Choose each subscription item once');
  const items = offer.items.flatMap((item) => {
    const quantity = quantities.get(item.key);
    if (
      quantity === undefined ||
      !Number.isSafeInteger(quantity) ||
      quantity < item.minQuantity ||
      quantity > item.maxQuantity
    )
      return fail(
        'VALIDATION_ERROR',
        'An item quantity is outside the configured range',
      );
    return quantity === 0
      ? []
      : [
          {
            itemKey: item.key,
            providerPriceId: item.providerPriceId,
            quantity,
            unitAmountMinor: item.unitAmountMinor,
            scope: { kind: 'account' as const },
            benefits: item.benefits,
          },
        ];
  });
  if (
    items.length === 0 ||
    new Set(items.map((item) => item.providerPriceId)).size !== items.length
  )
    return fail(
      'VALIDATION_ERROR',
      'A monthly plan with distinct prices is required',
    );
  const direction = classifySubscriptionChange(
    subscription.effectiveItems,
    items,
  );
  if (direction === 'unchanged') return { kind: 'unchanged' as const };
  await assertUsageFits(
    ctx,
    context.account,
    items,
    args.activeProjectCount,
    args.now,
  );
  if (
    direction === 'downgrade' &&
    (existingScheduled ||
      subscription.paidThroughAt <= args.now + scheduledChangeLeadMs)
  )
    return fail(
      'CONFLICT',
      'The subscription already has a scheduled change or is too close to renewal',
    );
  return {
    kind: 'change' as const,
    direction,
    subscription,
    items,
    offerConfigId: offer._id,
    currency: offer.currency,
    termsVersion: offer.termsVersion,
    termsDigest: offer.termsDigest,
  };
}

export const prepareQuote = internalQuery({
  args: requestArgs,
  returns: quoteResult,
  handler: prepare,
});

export const saveQuote = internalMutation({
  args: {
    ...requestArgs,
    orderPublicId: v.string(),
    offerConfigId: v.id('offerConfigs'),
    terms: subscriptionChangeTerms,
    money: paymentMoney,
  },
  returns: v.object({ orderId: v.string(), expiresAt: v.number() }),
  handler: async (ctx, args) => {
    const prepared = await prepare(ctx, args);
    if (
      prepared.kind !== 'change' ||
      prepared.offerConfigId !== args.offerConfigId ||
      prepared.subscription.revision !== args.terms.sourceRevision ||
      prepared.subscription.paidThroughAt !== args.terms.renewalAt ||
      prepared.subscription.periodStartAt !== args.terms.periodStartAt ||
      prepared.subscription.scheduledChangeOrderId !==
        args.terms.priorScheduledOrderId ||
      prepared.currency !== args.money.currency ||
      (prepared.direction === 'downgrade') !==
        (args.terms.mode === 'at_renewal')
    )
      return fail(
        'CONFLICT',
        'The subscription changed before the quote was saved',
      );
    const context = await owner(ctx, args);
    const offer = await ctx.db.get(prepared.offerConfigId);
    if (!offer) return fail('NOT_FOUND', 'The selected offer is unavailable');
    const expiresAt = Math.min(
      args.now + changeQuoteLifetimeMs,
      prepared.subscription.paidThroughAt - providerRenewalEditLockMs,
    );
    await ctx.db.insert('accountOrders', {
      environmentId: context.environment._id,
      accountId: context.account._id,
      contextKey: prepared.subscription.contextKey,
      publicId: args.orderPublicId,
      ownerUserId: context.user._id,
      kind: 'subscription_change',
      subscriptionId: prepared.subscription._id,
      subscriptionChange: args.terms,
      revision: 1,
      state: 'quoted',
      offerConfigId: prepared.offerConfigId,
      offerRevision: offer.revision,
      items: prepared.items,
      money: args.money,
      termsVersion: prepared.termsVersion,
      termsDigest: prepared.termsDigest,
      expiresAt,
      funding: { state: 'awaiting' },
      createdAt: args.now,
      updatedAt: args.now,
    });
    return { orderId: args.orderPublicId, expiresAt };
  },
});

async function orderForOwner(
  ctx: Ctx,
  args: {
    environmentKey: string;
    userPublicId: string;
    accountPublicId: string;
    membershipPublicId: string;
    sessionPublicId: string;
    now: number;
    orderPublicId: string;
  },
) {
  const context = await owner(ctx, args);
  const order = await ctx.db
    .query('accountOrders')
    .withIndex('by_environment_public_id', (q) =>
      q
        .eq('environmentId', context.environment._id)
        .eq('publicId', args.orderPublicId),
    )
    .unique();
  if (
    !order ||
    order.kind !== 'subscription_change' ||
    !order.subscriptionId ||
    !order.subscriptionChange ||
    order.accountId !== context.account._id ||
    order.ownerUserId !== context.user._id ||
    order.contextKey !== accountBilling(context.account)?.contextKey
  )
    return fail('NOT_FOUND', 'The subscription change was not found');
  const subscription = await ctx.db.get(order.subscriptionId);
  if (
    !subscription ||
    subscription.accountId !== order.accountId ||
    subscription.environmentId !== order.environmentId ||
    subscription.contextKey !== order.contextKey ||
    !connectionMatches(subscription, context)
  )
    return fail('NOT_FOUND', 'The subscription change was not found');
  return {
    context,
    order: { ...order, subscriptionChange: order.subscriptionChange },
    subscription,
  };
}

export const loadQuote = internalQuery({
  args: { ...contextArgs, orderPublicId: v.string() },
  returns: v.object({
    order: orderDoc,
    subscription: subscriptionDoc,
    offerKey: v.string(),
  }),
  handler: async (ctx, args) => {
    const { order, subscription } = await orderForOwner(ctx, args);
    const offer = await ctx.db.get(order.offerConfigId);
    if (!offer || offer.environmentId !== order.environmentId)
      return fail('NOT_FOUND', 'The subscription offer is unavailable');
    return { order, subscription, offerKey: offer.offerKey };
  },
});

export const claimAcceptance = internalMutation({
  args: {
    ...contextArgs,
    orderPublicId: v.string(),
    activeProjectCount: v.number(),
    acceptanceKey: v.string(),
    revision: v.number(),
    termsVersion: v.string(),
    termsDigest: v.string(),
    pricingFingerprint: v.string(),
    commandKey: v.string(),
  },
  returns: v.union(v.null(), v.id('accountOrders')),
  handler: async (ctx, args) => {
    const { context, order, subscription } = await orderForOwner(ctx, args);
    const change = order.subscriptionChange;
    if (
      order.revision !== args.revision ||
      order.termsVersion !== args.termsVersion ||
      order.termsDigest !== args.termsDigest ||
      change.pricingFingerprint !== args.pricingFingerprint
    )
      return fail('CONFLICT', 'Confirm the updated subscription quote');
    if (order.acceptanceKey === args.acceptanceKey) return null;
    if (
      order.state !== 'quoted' ||
      order.expiresAt <= args.now ||
      !stillEditable(subscription, args.now) ||
      subscription.revision !== change.sourceRevision ||
      subscription.scheduledChangeOrderId !== change.priorScheduledOrderId
    )
      return fail(
        'CONFLICT',
        'Quote is stale or a subscription change is already in progress',
      );
    const offer = await ctx.db.get(order.offerConfigId);
    if (
      !offer?.enabled ||
      order.offerRevision !== offer.revision ||
      order.termsDigest !== offer.termsDigest
    )
      return fail('CONFLICT', 'Confirm the updated subscription offer');
    await assertUsageFits(
      ctx,
      context.account,
      order.items,
      args.activeProjectCount,
      args.now,
    );
    await scheduledOrder(ctx, subscription);
    if (
      change.mode === 'deferred' &&
      (subscription.deferredChangeOrderIds?.length ?? 0) >=
        maximumDeferredChanges
    )
      return fail('CONFLICT', 'Wait for pending next-bill charges to settle');
    if (change.mode === 'at_renewal') {
      const dispatchAt = change.renewalAt - scheduledChangeLeadMs;
      if (dispatchAt <= args.now)
        return fail('CONFLICT', 'The subscription is too close to renewal');
      await ctx.db.patch(order._id, {
        state: 'accepted',
        funding: { state: 'scheduled' },
        acceptanceKey: args.acceptanceKey,
        acceptedAt: args.now,
        updatedAt: args.now,
      });
      await ctx.db.patch(subscription._id, {
        scheduledChangeOrderId: order._id,
        revision: subscription.revision + 1,
        updatedAt: args.now,
      });
      await ctx.scheduler.runAt(dispatchAt, schedule, { orderId: order._id });
      return null;
    }
    await ctx.db.patch(order._id, {
      state: 'reconciling',
      acceptanceKey: args.acceptanceKey,
      acceptedAt: args.now,
      updatedAt: args.now,
      subscriptionChange: {
        ...change,
        claim: {
          key: args.commandKey,
          fingerprint: change.pricingFingerprint,
          state: 'dispatching',
          attemptCount: 1,
          claimedAt: args.now,
        },
      },
    });
    await ctx.db.patch(subscription._id, {
      activeChangeOrderId: order._id,
      updatedAt: args.now,
    });
    return order._id;
  },
});

export const loadDispatch = internalQuery({
  args: { orderId: v.id('accountOrders') },
  returns: v.union(
    v.null(),
    v.object({ order: orderDoc, subscription: subscriptionDoc }),
  ),
  handler: async (ctx, { orderId }) => {
    const order = await ctx.db.get(orderId);
    if (
      !order?.subscriptionId ||
      !order.subscriptionChange ||
      order.kind !== 'subscription_change'
    )
      return null;
    const subscription = await ctx.db.get(order.subscriptionId);
    if (
      !subscription ||
      subscription.accountId !== order.accountId ||
      subscription.environmentId !== order.environmentId ||
      subscription.contextKey !== order.contextKey
    )
      return null;
    return { order, subscription };
  },
});

export const scheduledUsageTarget = internalQuery({
  args: { orderId: v.id('accountOrders'), now: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      accountPublicId: v.string(),
      serviceOrigin: v.string(),
      environmentKey: v.string(),
      renewalAt: v.number(),
    }),
  ),
  handler: async (ctx, { orderId, now }) => {
    const order = await ctx.db.get(orderId);
    const change = order?.subscriptionChange;
    if (
      !order?.subscriptionId ||
      change?.mode !== 'at_renewal' ||
      (change.claim &&
        (change.claim.state !== 'ready' ||
          (change.claim.nextAttemptAt ?? 0) > now)) ||
      order.state !== 'accepted'
    )
      return null;
    const [account, environment, subscription] = await Promise.all([
      ctx.db.get(order.accountId),
      ctx.db.get(order.environmentId),
      ctx.db.get(order.subscriptionId),
    ]);
    const serviceOrigin =
      environment?.customerAuth?.transport.sessionAdapterBaseUrl;
    if (
      !account ||
      !environment ||
      !serviceOrigin ||
      subscription?.scheduledChangeOrderId !== order._id
    )
      return null;
    return {
      accountPublicId: account.publicId,
      serviceOrigin,
      environmentKey: environment.key,
      renewalAt: change.renewalAt,
    };
  },
});

export const scheduledNeedsReview = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    code: v.string(),
    reviewKey: v.string(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    if (
      !order?.subscriptionId ||
      order.subscriptionChange?.mode !== 'at_renewal' ||
      (order.subscriptionChange.claim &&
        (order.subscriptionChange.claim.state !== 'ready' ||
          (order.subscriptionChange.claim.nextAttemptAt ?? 0) > args.now)) ||
      order.state !== 'accepted'
    )
      return null;
    const subscription = await ctx.db.get(order.subscriptionId);
    if (subscription?.scheduledChangeOrderId !== order._id) return null;
    await ctx.db.patch(order._id, {
      state: 'reconciling',
      subscriptionChange: {
        ...order.subscriptionChange,
        claim: {
          key: args.reviewKey,
          fingerprint: order.subscriptionChange.pricingFingerprint,
          state: 'terminal',
          attemptCount: order.subscriptionChange.claim?.attemptCount ?? 0,
          errorCode: args.code,
        },
      },
      updatedAt: args.now,
    });
    return null;
  },
});

export const claimScheduled = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    commandKey: v.string(),
    activeProjectCount: v.number(),
    now: v.number(),
  },
  returns: v.union(
    v.literal('claimed'),
    v.literal('blocked'),
    v.literal('obsolete'),
    v.literal('usage_exceeds_target'),
  ),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    const change = order?.subscriptionChange;
    if (
      !order ||
      !change ||
      change.mode !== 'at_renewal' ||
      (change.claim &&
        (change.claim.state !== 'ready' ||
          (change.claim.nextAttemptAt ?? 0) > args.now)) ||
      order.state !== 'accepted' ||
      order.funding.state !== 'scheduled' ||
      !order.subscriptionId
    )
      return 'obsolete';
    const [subscription, account, user] = await Promise.all([
      ctx.db.get(order.subscriptionId),
      ctx.db.get(order.accountId),
      ctx.db.get(order.ownerUserId),
    ]);
    const billing = account && accountBilling(account);
    if (
      !subscription ||
      !account ||
      !user ||
      (order.contextKey === 'sandbox'
        ? user.isTestUser !== true
        : user.isTestUser === true) ||
      account.ownerUserId !== user._id ||
      billing?.lane !== 'active' ||
      billing.contextKey !== order.contextKey ||
      subscription.contextKey !== order.contextKey ||
      subscription.scheduledChangeOrderId !== order._id ||
      subscription.paidThroughAt !== change.renewalAt
    )
      return 'obsolete';
    if (
      !stillEditable(subscription, args.now) ||
      change.renewalAt - scheduledChangeLeadMs > args.now
    )
      return 'blocked';
    if (
      !(await usageFits(
        ctx,
        account,
        order.items,
        args.activeProjectCount,
        args.now,
      ))
    ) {
      await ctx.db.patch(order._id, {
        state: 'cancelled',
        funding: {
          state: 'declined',
          reasonCode: 'workspace_usage_exceeds_target',
        },
        updatedAt: args.now,
      });
      await ctx.db.patch(subscription._id, {
        scheduledChangeOrderId: undefined,
        revision: subscription.revision + 1,
        updatedAt: args.now,
      });
      return 'usage_exceeds_target';
    }
    await ctx.db.patch(order._id, {
      subscriptionChange: {
        ...change,
        claim: {
          key: args.commandKey,
          fingerprint: change.pricingFingerprint,
          state: 'dispatching',
          attemptCount: (change.claim?.attemptCount ?? 0) + 1,
          claimedAt: args.now,
        },
      },
      updatedAt: args.now,
    });
    await ctx.db.patch(subscription._id, {
      activeChangeOrderId: order._id,
      updatedAt: args.now,
    });
    return 'claimed';
  },
});

type ScheduledDispatchFence = {
  orderId: Id<'accountOrders'>;
  commandKey: string;
  subscriptionRevision: number;
  now: number;
};

const scheduledDispatchFence = {
  orderId: v.id('accountOrders'),
  commandKey: v.string(),
  subscriptionRevision: v.number(),
  now: v.number(),
};

async function claimedScheduledOrder(ctx: Ctx, args: ScheduledDispatchFence) {
  const order = await ctx.db.get(args.orderId);
  const change = order?.subscriptionChange;
  const claim = change?.claim;
  if (
    !order?.subscriptionId ||
    order.state !== 'accepted' ||
    order.funding.state !== 'scheduled' ||
    change?.mode !== 'at_renewal' ||
    claim?.key !== args.commandKey ||
    claim.state !== 'dispatching'
  )
    return null;
  const subscription = await ctx.db.get(order.subscriptionId);
  if (
    !subscription ||
    subscription.environmentId !== order.environmentId ||
    subscription.accountId !== order.accountId ||
    subscription.contextKey !== order.contextKey ||
    subscription.activeChangeOrderId !== order._id ||
    subscription.scheduledChangeOrderId !== order._id ||
    subscription.revision !== args.subscriptionRevision ||
    subscription.paidThroughAt !== change.renewalAt
  )
    return null;
  return { order, subscription, change, claim };
}

export const canDispatchScheduled = internalQuery({
  args: scheduledDispatchFence,
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const found = await claimedScheduledOrder(ctx, args);
    return (
      !!found &&
      stillEditable(
        { ...found.subscription, activeChangeOrderId: undefined },
        args.now,
      )
    );
  },
});

// The caller only uses this transition when a temporary read failed before
// dispatch. Unknown results of the actual provider update are never rearmed.
export const retryScheduledPreflight = internalMutation({
  args: scheduledDispatchFence,
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const found = await claimedScheduledOrder(ctx, args);
    if (!found) return false;
    const { order, subscription, change, claim } = found;
    const nextAttemptAt = args.now + scheduledChangeRetryMs;
    const retry = stillEditable(
      { ...subscription, activeChangeOrderId: undefined },
      nextAttemptAt,
    );
    await ctx.db.patch(order._id, {
      state: retry ? 'accepted' : 'reconciling',
      subscriptionChange: {
        ...change,
        claim: {
          ...claim,
          state: retry ? 'ready' : 'terminal',
          nextAttemptAt: retry ? nextAttemptAt : undefined,
          errorCode: retry
            ? 'provider_preflight_unavailable'
            : 'provider_preflight_retry_window_closed',
        },
      },
      updatedAt: args.now,
    });
    await ctx.db.patch(subscription._id, {
      activeChangeOrderId: undefined,
      updatedAt: args.now,
    });
    if (retry)
      await ctx.scheduler.runAt(nextAttemptAt, schedule, {
        orderId: order._id,
      });
    return true;
  },
});

export const noteDispatch = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    commandKey: v.string(),
    result: v.union(v.literal('unknown'), v.literal('rejected')),
    code: v.string(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    const change = order?.subscriptionChange;
    if (
      !order ||
      !order.subscriptionId ||
      change?.claim?.key !== args.commandKey ||
      change.claim.state !== 'dispatching'
    )
      return null;
    const subscription = await ctx.db.get(order.subscriptionId);
    if (subscription?.activeChangeOrderId !== order._id) return null;
    const rejected = args.result === 'rejected';
    const scheduled = change.mode === 'at_renewal';
    await ctx.db.patch(order._id, {
      state: rejected && !scheduled ? 'cancelled' : 'reconciling',
      funding: scheduled
        ? { state: 'scheduled' }
        : {
            state: rejected ? 'declined' : 'unknown',
            reasonCode: args.code,
          },
      updatedAt: args.now,
      subscriptionChange: {
        ...change,
        claim: {
          ...change.claim,
          state: rejected ? 'terminal' : 'unknown',
          errorCode: args.code,
        },
      },
    });
    if (rejected)
      await ctx.db.patch(subscription._id, {
        activeChangeOrderId: undefined,
        updatedAt: args.now,
      });
    return null;
  },
});

export const applyVerified = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    providerObservedAt: v.number(),
    effectiveAt: v.number(),
    now: v.number(),
    verifiedEventId: v.optional(v.id('paymentProviderEvents')),
    collected: v.optional(
      v.object({
        providerTransactionId: v.string(),
        capturedAt: v.number(),
        capturedMinor: v.number(),
        paymentPublicId: v.string(),
        money: paymentMoney,
        eventId: v.optional(v.id('paymentProviderEvents')),
      }),
    ),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId);
    const change = order?.subscriptionChange;
    if (!order || !order.subscriptionId || !change?.claim) return false;
    if (change.claim.state === 'resolved') return true;
    const subscription = await ctx.db.get(order.subscriptionId);
    if (
      !subscription ||
      subscription.activeChangeOrderId !== order._id ||
      subscription.state !== 'active' ||
      subscription.paidThroughAt !== change.renewalAt ||
      args.effectiveAt < change.periodStartAt ||
      args.effectiveAt >= change.renewalAt ||
      args.providerObservedAt < change.providerVersionAt ||
      args.providerObservedAt > args.now + 60_000 ||
      change.dueNowMinor > 0 !== Boolean(args.collected) ||
      (args.collected &&
        (change.mode !== 'immediate' ||
          args.collected.capturedMinor !== change.dueNowMinor ||
          args.collected.capturedAt !== args.effectiveAt ||
          !matchesQuotedMoney(order.money, args.collected.money)))
    )
      return false;
    if (!['dispatching', 'unknown'].includes(change.claim.state)) return false;
    const resolved = {
      ...change,
      providerObservedAt: args.providerObservedAt,
      claim: {
        ...change.claim,
        state: 'resolved' as const,
        errorCode: undefined,
      },
    };
    const scope = {
      environmentId: subscription.environmentId,
      accountId: subscription.accountId,
      contextKey: subscription.contextKey,
    };
    if (change.mode === 'at_renewal') {
      await ctx.db.patch(order._id, {
        subscriptionChange: resolved,
        updatedAt: args.now,
      });
      await ctx.db.patch(subscription._id, {
        activeChangeOrderId: undefined,
        updatedAt: args.now,
      });
      return true;
    }
    let funding: Order['funding'] =
      change.mode === 'deferred'
        ? {
            state: 'deferred',
            dueAt: change.renewalAt,
            amountMinor: change.deferredMinor,
          }
        : { state: 'no_charge' };
    if (args.collected) {
      const payment = args.collected;
      if (payment.eventId) {
        const event = await ctx.db.get(payment.eventId);
        if (
          !event ||
          event.traffic !== 'platform' ||
          event.kind !== 'transaction.completed' ||
          event.environmentId !== subscription.environmentId ||
          event.providerObjectId !== payment.providerTransactionId ||
          !samePaymentProvider(event.provider, subscription.binding.provider)
        )
          return false;
      }
      const existing = await ctx.db
        .query('accountPayments')
        .withIndex('by_provider_connection_mode_transaction', (q) =>
          q
            .eq(
              'binding.provider.connectionKey',
              subscription.binding.provider.connectionKey,
            )
            .eq('binding.provider.mode', subscription.binding.provider.mode)
            .eq('providerTransactionId', payment.providerTransactionId),
        )
        .unique();
      if (existing) return false;
      const paymentId = await ctx.db.insert('accountPayments', {
        ...scope,
        binding: subscription.binding,
        publicId: payment.paymentPublicId,
        providerTransactionId: payment.providerTransactionId,
        state: 'collected',
        money: payment.money,
        providerOccurredAt: payment.capturedAt,
        allocations: [
          { orderId: order._id, allocatedMinor: payment.capturedMinor },
        ],
        verification: payment.eventId
          ? 'platform_webhook_and_lookup'
          : 'verified_lookup',
        ...(payment.eventId ? { providerEventId: payment.eventId } : {}),
        createdAt: args.now,
        updatedAt: args.now,
      });
      funding = {
        state: 'collected',
        paymentId,
        providerOccurredAt: payment.capturedAt,
      };
      if (payment.eventId)
        await ctx.db.patch(payment.eventId, {
          state: 'processed',
          paymentId,
          orderId: order._id,
          updatedAt: args.now,
          nextAttemptAt: undefined,
        });
    }
    if (
      change.priorScheduledOrderId &&
      subscription.scheduledChangeOrderId === change.priorScheduledOrderId
    ) {
      const prior = await scheduledOrder(ctx, subscription);
      if (prior)
        await ctx.db.patch(prior._id, {
          state: 'cancelled',
          funding: {
            state: 'declined',
            reasonCode: 'superseded_by_verified_change',
          },
          updatedAt: args.now,
        });
    }
    const updated = {
      ...order,
      state: 'fulfilled' as const,
      funding,
      subscriptionChange: resolved,
      fulfillmentKey: args.collected?.providerTransactionId ?? change.claim.key,
      fulfilledAt: args.now,
      updatedAt: args.now,
    };
    await ctx.db.patch(order._id, {
      state: updated.state,
      funding,
      subscriptionChange: resolved,
      fulfillmentKey: updated.fulfillmentKey,
      fulfilledAt: args.now,
      updatedAt: args.now,
    });
    if (args.verifiedEventId && !args.collected)
      await ctx.db.patch(args.verifiedEventId, {
        state: 'processed',
        orderId: order._id,
        updatedAt: args.now,
        nextAttemptAt: undefined,
      });
    await grantSubscriptionChangeBenefits(
      ctx,
      subscription,
      updated,
      args.effectiveAt,
      args.now,
    );
    await ctx.db.patch(subscription._id, {
      activeChangeOrderId: undefined,
      scheduledChangeOrderId: undefined,
      ...(change.mode === 'deferred'
        ? {
            deferredChangeOrderIds: [
              ...(subscription.deferredChangeOrderIds ?? []),
              order._id,
            ],
          }
        : {}),
      effectiveOfferConfigId: order.offerConfigId,
      effectiveItems: order.items,
      revision: subscription.revision + 1,
      updatedAt: args.now,
    });
    return true;
  },
});
