import { queryMemberships } from './lib/membershipStorage';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { fail } from './lib/errors';
import {
  exactPromotionAmount,
  issueReturningPromotion,
  matchesReservedPromotion,
  optOutOfPromotionReminder,
  reserveOrderPromotion,
  resolveOrderPromotion,
  updateOrderPromotion,
  visibleAccountPromotion,
} from './lib/paymentPromotions';
import {
  samePaymentProvider,
  accountBilling,
  activePaymentConnection,
  paymentConnection,
  paymentEnvironmentKey,
} from './lib/paymentConfiguration';
import { paymentMoney } from './lib/paymentSchema';
import {
  accountContextArgs,
  resolveAccountContext,
  type ResolvedAccountContext,
} from './productAccess';

const quoteLifetime = 15 * 60 * 1000;
const ownerRequired = 'Only the workspace owner can purchase';
const orderContext = {
  environmentKey: v.string(),
  orderPublicId: v.string(),
  sessionPublicId: v.string(),
  now: v.number(),
};

export async function verifySession(
  ctx: MutationCtx | QueryCtx,
  owner: ResolvedAccountContext,
  sessionPublicId: string,
  now: number,
) {
  const session = await ctx.db
    .query('businessSessions')
    .withIndex('by_environment_public_id', (q) =>
      q
        .eq('environmentId', owner.environment._id)
        .eq('publicId', sessionPublicId),
    )
    .unique();
  if (
    !session ||
    session.userId !== owner.user._id ||
    session.revokedAt !== undefined ||
    session.idleExpiresAt <= now ||
    session.absoluteExpiresAt <= now
  ) {
    return fail('UNAUTHENTICATED', 'A current session is required');
  }
}

export function canSetUpLiveBilling(context: ResolvedAccountContext) {
  const { account, environment, membership, user } = context;
  return (
    environment.key === paymentEnvironmentKey('live') &&
    membership.role === 'owner' &&
    account.ownerUserId === user._id &&
    user.isTestUser !== true &&
    !accountBilling(account)
  );
}

export async function requireSandboxOwner(
  ctx: MutationCtx | QueryCtx,
  context: ResolvedAccountContext,
  requireIntake: boolean,
) {
  return await requireSandboxBillingActor(ctx, context, requireIntake, false);
}

export async function requireSandboxBillingActor(
  ctx: MutationCtx | QueryCtx,
  context: ResolvedAccountContext,
  requireIntake: boolean,
  allowAdmin: boolean,
) {
  const provider = paymentConnection(context.environment.key);
  const { account, membership, user } = context;
  const lane = accountBilling(account);
  const allowedRole =
    (membership.role === 'owner' && account.ownerUserId === user._id) ||
    (allowAdmin && membership.role === 'admin');
  const denial = allowAdmin
    ? 'Only an eligible workspace owner or administrator can replace the payment method'
    : ownerRequired;
  if (
    !lane?.providerBinding ||
    !allowedRole ||
    !samePaymentProvider(provider, lane.providerBinding.provider)
  ) {
    return fail('FORBIDDEN', denial);
  }
  if (requireIntake) {
    if (
      lane.lane !== 'active' ||
      (provider.mode === 'sandbox'
        ? user.isTestUser !== true
        : user.isTestUser === true)
    ) {
      return fail('FORBIDDEN', denial);
    }
    if (provider.mode === 'live') return lane.providerBinding;
    const members = await (
      await queryMemberships(ctx, account.environmentId)
    )
      .withIndex('by_environment_account_role', (q) =>
        q
          .eq('environmentId', account.environmentId)
          .eq('accountId', account._id),
      )
      .take(101);
    if (
      members.length > 100 ||
      members.length !== account.activeMembershipCount
    ) {
      return fail('FORBIDDEN', denial);
    }
    const users = await Promise.all(
      members.map((member) => ctx.db.get(member.userId)),
    );
    if (
      users.some(
        (member) =>
          member?.environmentId !== context.environment._id ||
          member.isTestUser !== true,
      )
    ) {
      return fail('FORBIDDEN', denial);
    }
  }
  return lane.providerBinding;
}

export async function currentOffer(
  ctx: QueryCtx | MutationCtx,
  environmentId: Doc<'businessEnvironments'>['_id'],
  offerKey: string,
) {
  const offer = await ctx.db
    .query('offerConfigs')
    .withIndex('by_environment_offer_enabled', (q) =>
      q
        .eq('environmentId', environmentId)
        .eq('offerKey', offerKey)
        .eq('enabled', true),
    )
    .unique();
  if (!offer) return fail('NOT_FOUND', 'Offer is unavailable');
  return offer;
}

const quoteContext = {
  ...accountContextArgs,
  sessionPublicId: v.string(),
  now: v.number(),
  offerKey: v.string(),
  returnUrl: v.string(),
  projectPublicId: v.optional(v.string()),
  promotionSelection: v.optional(
    v.union(
      v.object({ kind: v.literal('code'), value: v.string() }),
      v.object({ kind: v.literal('link'), value: v.string() }),
      v.object({ kind: v.literal('personal'), value: v.string() }),
    ),
  ),
};

const availableOfferView = v.object({
  offers: v.array(v.string()),
  billingLocationRequired: v.optional(v.boolean()),
  personalOffer: v.optional(
    v.object({
      key: v.string(),
      label: v.string(),
      validBefore: v.number(),
      offers: v.array(v.string()),
      reminder: v.optional(
        v.union(v.literal('scheduled'), v.literal('opted_out')),
      ),
    }),
  ),
});

async function availableSandboxOffers(
  ctx: QueryCtx | MutationCtx,
  owner: ResolvedAccountContext,
) {
  const provider = paymentConnection(owner.environment.key);
  const offers = await ctx.db
    .query('offerConfigs')
    .withIndex('by_environment_enabled', (q) =>
      q.eq('environmentId', owner.environment._id).eq('enabled', true),
    )
    .take(16);
  return offers.filter((offer) =>
    samePaymentProvider(offer.provider, provider),
  );
}

async function readAvailability(
  ctx: QueryCtx | MutationCtx,
  owner: ResolvedAccountContext,
  offers: Doc<'offerConfigs'>[],
  now: number,
  includePersonalOffer: boolean,
) {
  const personalOffer = includePersonalOffer
    ? await visibleAccountPromotion(
        ctx,
        owner.account,
        owner.user._id,
        offers,
        now,
      )
    : undefined;
  return {
    offers: offers.map((offer) => offer.offerKey),
    ...(offers.length > 0 && canSetUpLiveBilling(owner)
      ? { billingLocationRequired: true }
      : {}),
    ...(personalOffer ? { personalOffer } : {}),
  };
}

export const available = internalQuery({
  args: {
    ...accountContextArgs,
    sessionPublicId: v.string(),
    now: v.number(),
    includePersonalOffer: v.optional(v.boolean()),
  },
  returns: availableOfferView,
  handler: async (ctx, args) => {
    try {
      const owner = await resolveAccountContext(ctx, args);
      await verifySession(ctx, owner, args.sessionPublicId, args.now);
      if (!canSetUpLiveBilling(owner))
        await requireSandboxOwner(ctx, owner, true);
      const offers = await availableSandboxOffers(ctx, owner);
      return await readAvailability(
        ctx,
        owner,
        offers,
        args.now,
        args.includePersonalOffer === true,
      );
    } catch {
      return { offers: [] };
    }
  },
});

export const recordAuthenticatedReturn = internalMutation({
  args: {
    ...accountContextArgs,
    sessionPublicId: v.string(),
    now: v.number(),
    optOutPromotionKey: v.optional(v.string()),
  },
  returns: availableOfferView,
  handler: async (ctx, args) => {
    const owner = await resolveAccountContext(ctx, args);
    await verifySession(ctx, owner, args.sessionPublicId, args.now);
    if (!canSetUpLiveBilling(owner))
      await requireSandboxOwner(ctx, owner, true);
    const offers = await availableSandboxOffers(ctx, owner);
    if (args.optOutPromotionKey) {
      await optOutOfPromotionReminder(
        ctx,
        owner.account,
        owner.user._id,
        args.optOutPromotionKey,
        args.now,
      );
    } else {
      const issued = await issueReturningPromotion(ctx, {
        account: owner.account,
        userId: owner.user._id,
        offers,
        now: args.now,
      });
      if (issued?.reminderDueAt !== undefined) {
        await ctx.scheduler.runAt(
          issued.reminderDueAt,
          internal.paymentSetup.captureScheduledPromotionReminder,
          { authorizationId: issued.authorizationId },
        );
      }
    }
    return await readAvailability(ctx, owner, offers, args.now, true);
  },
});

async function quoteInputs(
  ctx: QueryCtx | MutationCtx,
  args: {
    environmentKey: string;
    userPublicId: string;
    accountPublicId: string;
    membershipPublicId: string;
    sessionPublicId: string;
    now: number;
    offerKey: string;
    returnUrl: string;
    projectPublicId?: string;
  },
  allowLiveSetup = false,
) {
  const context = await resolveAccountContext(ctx, args);
  const binding =
    allowLiveSetup && canSetUpLiveBilling(context)
      ? undefined
      : await requireSandboxOwner(ctx, context, true);
  await verifySession(ctx, context, args.sessionPublicId, args.now);
  const returnUrl = new URL(args.returnUrl);
  if (
    !context.environment.customerAuth?.transport.webOrigins.includes(
      returnUrl.origin,
    )
  ) {
    return fail('VALIDATION_ERROR', 'The return origin is unregistered');
  }
  const offer = await currentOffer(ctx, context.environment._id, args.offerKey);
  if (
    !samePaymentProvider(
      offer.provider,
      paymentConnection(context.environment.key),
    )
  ) {
    return fail('CONFIGURATION_ERROR', 'The offer is unavailable');
  }
  const initialItems = offer.items.filter((item) => item.minQuantity > 0);
  const needsResource = initialItems.some((item) =>
    item.benefits.some((benefit) => benefit.scope === 'selected_resource'),
  );
  if (needsResource !== Boolean(args.projectPublicId)) {
    return fail('VALIDATION_ERROR', 'Select the project for this offer');
  }
  const items = initialItems.map((item) => ({
    itemKey: item.key,
    providerPriceId: item.providerPriceId,
    quantity: item.minQuantity,
    unitAmountMinor: item.unitAmountMinor,
    scope: args.projectPublicId
      ? {
          kind: 'resource' as const,
          resourceKind: 'project',
          resourceKey: args.projectPublicId,
        }
      : { kind: 'account' as const },
    benefits: item.benefits,
  }));
  return { context, binding, offer, items };
}

export const prepareQuote = internalQuery({
  args: quoteContext,
  handler: async (ctx, args) => {
    const { context, binding, offer, items } = await quoteInputs(
      ctx,
      args,
      true,
    );
    const active = binding
      ? await pendingAccountOrder(ctx, context.account)
      : null;
    if (active) {
      if (
        active.offerConfigId !== offer._id ||
        active.ownerUserId !== context.user._id ||
        (args.promotionSelection &&
          !(await matchesReservedPromotion(
            ctx,
            active,
            args.promotionSelection,
          ))) ||
        active.items.some((item) =>
          item.scope.kind === 'resource'
            ? item.scope.resourceKey !== args.projectPublicId
            : Boolean(args.projectPublicId),
        )
      ) {
        return fail('CONFLICT', 'An existing order still needs to finish');
      }
      return {
        kind: 'resume' as const,
        orderPublicId: active.publicId,
        expiresAt: args.now + quoteLifetime,
      };
    }
    const promotion = args.promotionSelection
      ? await resolveOrderPromotion(ctx, {
          selection: args.promotionSelection,
          account: context.account,
          userId: context.user._id,
          offer,
          now: args.now,
        })
      : undefined;
    return {
      kind: 'preview' as const,
      ...(binding ? { binding } : {}),
      offer,
      items,
      ...(promotion ? { promotion } : {}),
    };
  },
});

async function pendingAccountOrder(
  ctx: QueryCtx | MutationCtx,
  account: Doc<'accounts'>,
) {
  for (const state of [
    'accepted',
    'checkout_pending',
    'reconciling',
  ] as const) {
    const active = await ctx.db
      .query('accountOrders')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', account.environmentId)
          .eq('accountId', account._id)
          .eq('contextKey', accountBilling(account)!.contextKey)
          .eq('state', state),
      )
      .first();
    if (active) return active;
  }
  return null;
}

export const saveQuote = internalMutation({
  args: {
    ...quoteContext,
    orderPublicId: v.string(),
    offerConfigId: v.id('offerConfigs'),
    bindingCustomerId: v.string(),
    bindingAddressId: v.string(),
    discountConfigId: v.optional(v.id('discountConfigs')),
    money: paymentMoney,
  },
  handler: async (ctx, args) => {
    const { context, offer, items, binding } = await quoteInputs(ctx, args);
    const promotion = args.promotionSelection
      ? await resolveOrderPromotion(ctx, {
          selection: args.promotionSelection,
          account: context.account,
          userId: context.user._id,
          offer,
          now: args.now,
        })
      : undefined;
    if (
      !binding ||
      offer._id !== args.offerConfigId ||
      args.discountConfigId !== promotion?.discountConfigId ||
      binding.customerId !== args.bindingCustomerId ||
      binding.addressId !== args.bindingAddressId
    ) {
      return fail(
        'CONFLICT',
        'Offer or customer changed. Request a new quote.',
      );
    }
    if (
      args.money.currency !== offer.currency ||
      args.money.totalMinor <= 0 ||
      !exactPromotionAmount({ promotion, money: args.money }) ||
      Object.values(args.money).some(
        (amount) =>
          typeof amount === 'number' &&
          (!Number.isSafeInteger(amount) || amount < 0),
      )
    ) {
      return fail('VALIDATION_ERROR', 'The preview amount is invalid');
    }
    const expiresAt = Math.min(
      args.now + quoteLifetime,
      promotion?.claimBefore ?? Infinity,
    );
    await ctx.db.insert('accountOrders', {
      environmentId: context.environment._id,
      accountId: context.account._id,
      contextKey: binding.provider.mode,
      publicId: args.orderPublicId,
      ownerUserId: context.user._id,
      kind: 'initial',
      revision: 1,
      state: 'quoted',
      offerConfigId: offer._id,
      offerRevision: offer.revision,
      items,
      money: args.money,
      ...(promotion ? { promotion } : {}),
      termsVersion: offer.termsVersion,
      termsDigest: offer.termsDigest,
      expiresAt,
      checkout: {
        binding,
        returnPath: args.returnUrl,
        claim: {
          key: args.orderPublicId,
          fingerprint: '',
          state: 'ready',
          attemptCount: 0,
        },
      },
      funding: { state: 'awaiting' },
      createdAt: args.now,
      updatedAt: args.now,
    });
    return { expiresAt };
  },
});

async function authorizedOrder(
  ctx: QueryCtx | MutationCtx,
  args: {
    environmentKey: string;
    orderPublicId: string;
    sessionPublicId: string;
    now: number;
  },
  requireIntake: boolean,
) {
  paymentConnection(args.environmentKey);
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) => q.eq('key', args.environmentKey))
    .unique();
  if (!environment) return fail('NOT_FOUND', 'Order was not found');
  const order = await ctx.db
    .query('accountOrders')
    .withIndex('by_environment_public_id', (q) =>
      q.eq('environmentId', environment._id).eq('publicId', args.orderPublicId),
    )
    .unique();
  if (!order?.checkout) return fail('NOT_FOUND', 'Order was not found');
  const [account, user, offer, membership] = await Promise.all([
    ctx.db.get(order.accountId),
    ctx.db.get(order.ownerUserId),
    ctx.db.get(order.offerConfigId),
    (await queryMemberships(ctx, environment._id))
      .withIndex('by_environment_account_user', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('accountId', order.accountId)
          .eq('userId', order.ownerUserId),
      )
      .unique(),
  ]);
  if (
    !account ||
    !user ||
    !offer ||
    !membership ||
    account.environmentId !== environment._id ||
    user.environmentId !== environment._id ||
    offer.environmentId !== environment._id
  ) {
    return fail('FORBIDDEN', 'Order access is unavailable');
  }
  const context = { environment, account, user, membership };
  await verifySession(ctx, context, args.sessionPublicId, args.now);
  const binding = await requireSandboxOwner(ctx, context, requireIntake);
  if (
    binding.customerId !== order.checkout.binding.customerId ||
    binding.addressId !== order.checkout.binding.addressId ||
    !samePaymentProvider(binding.provider, order.checkout.binding.provider)
  ) {
    return fail('FORBIDDEN', 'Order access is unavailable');
  }
  return { order, checkout: order.checkout, offer, context };
}

// Resolve an email reference only against the authenticated owner's current
// order. Never look up a caller-supplied transaction across accounts.
export const pendingPaymentLinkOrder = internalQuery({
  args: { ...accountContextArgs, sessionPublicId: v.string(), now: v.number() },
  handler: async (ctx, args) => {
    const actor = await resolveAccountContext(ctx, args);
    await verifySession(ctx, actor, args.sessionPublicId, args.now);
    await requireSandboxOwner(ctx, actor, false);
    const pending = await pendingAccountOrder(ctx, actor.account);
    if (
      pending?.kind !== 'initial' ||
      pending.ownerUserId !== actor.user._id ||
      pending.state !== 'checkout_pending' ||
      (pending.funding.state !== 'awaiting' &&
        pending.funding.state !== 'declined') ||
      pending.checkout?.claim.state !== 'resolved' ||
      !pending.checkout.providerTransactionId
    )
      return null;
    const { order, checkout, offer } = await authorizedOrder(
      ctx,
      { ...args, orderPublicId: pending.publicId },
      true,
    );
    return {
      transactionId: pending.checkout.providerTransactionId,
      orderId: order.publicId,
      dispatchKey: checkout.claim.key,
      binding: checkout.binding,
      cadence: offer.cadence,
      items: order.items,
      money: order.money,
      ...(order.promotion ? { promotion: order.promotion } : {}),
    };
  },
});

export const readOrder = internalQuery({
  args: orderContext,
  handler: async (ctx, args) => {
    const { order, checkout, offer } = await authorizedOrder(ctx, args, false);
    const status =
      order.state === 'quoted' && order.expiresAt <= args.now
        ? 'cancelled'
        : order.state;
    return {
      orderId: order.publicId,
      revision: order.revision,
      offerName: offer.label,
      cadence: offer.cadence,
      items: order.items.map((item) => ({
        label:
          offer.items.find((entry) => entry.key === item.itemKey)?.label ??
          item.itemKey,
        quantity: item.quantity,
      })),
      money: order.money,
      ...(order.promotion
        ? {
            promotion: {
              label: order.promotion.label,
              appliesTo: order.promotion.appliesTo,
            },
          }
        : {}),
      termsVersion: order.termsVersion,
      termsDigest: order.termsDigest,
      termsUrl: new URL('/terms', checkout.returnPath).href,
      expiresAt: order.expiresAt,
      status,
      fundingState: order.funding.state,
      returnUrl: checkout.returnPath,
      ...(status === 'checkout_pending' && checkout.providerTransactionId
        ? {
            checkout: {
              provider: 'paddle' as const,
              mode: checkout.binding.provider.mode,
              transactionId: checkout.providerTransactionId,
            },
          }
        : {}),
    };
  },
});

export const claimOrderLookup = internalMutation({
  args: orderContext,
  returns: v.union(v.null(), v.id('accountOrders')),
  handler: async (ctx, args) => {
    const { order, checkout } = await authorizedOrder(ctx, args, false);
    if (
      order.state !== 'checkout_pending' ||
      !checkout.providerTransactionId ||
      (checkout.claim.nextAttemptAt ?? 0) > args.now
    )
      return null;
    await ctx.db.patch(order._id, {
      checkout: {
        ...checkout,
        claim: { ...checkout.claim, nextAttemptAt: args.now + 15_000 },
      },
    });
    return order._id;
  },
});

export const loadOrderLookup = internalQuery({
  args: { orderId: v.id('accountOrders') },
  handler: async (ctx, { orderId }) => {
    const order = await ctx.db.get(orderId);
    if (
      !order?.checkout?.providerTransactionId ||
      order.state !== 'checkout_pending'
    )
      return null;
    const offer = await ctx.db.get(order.offerConfigId);
    const environment = await ctx.db.get(order.environmentId);
    if (
      !offer ||
      !environment ||
      !samePaymentProvider(
        order.checkout.binding.provider,
        paymentConnection(environment.key),
      )
    )
      return null;
    return {
      order,
      offer,
      transactionId: order.checkout.providerTransactionId,
    };
  },
});

export const noteCancelledOrderLookup = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    transactionId: v.string(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { orderId, transactionId, now }) => {
    const order = await ctx.db.get(orderId);
    if (
      order?.state === 'checkout_pending' &&
      order.checkout?.providerTransactionId === transactionId
    ) {
      await ctx.db.patch(orderId, { state: 'cancelled', updatedAt: now });
      await updateOrderPromotion(ctx, order, 'released', now);
    }
    return null;
  },
});

export const claimAcceptance = internalMutation({
  args: {
    ...orderContext,
    revision: v.number(),
    termsVersion: v.string(),
    termsDigest: v.string(),
    acceptanceKey: v.string(),
    dispatchKey: v.string(),
  },
  handler: async (ctx, args) => {
    const { order, checkout, offer, context } = await authorizedOrder(
      ctx,
      args,
      true,
    );
    if (
      order.revision !== args.revision ||
      order.termsVersion !== args.termsVersion ||
      order.termsDigest !== args.termsDigest
    ) {
      return fail('CONFLICT', 'This quote changed. Request a fresh quote.');
    }
    if (order.acceptanceKey === args.acceptanceKey) return null;
    if (!/^[\w-]{30,128}$/u.test(args.dispatchKey))
      return fail('VALIDATION_ERROR', 'Invalid checkout command identity');
    if (
      order.state !== 'quoted' ||
      order.expiresAt <= args.now ||
      !offer.enabled
    ) {
      return fail('CONFLICT', 'This quote expired or is no longer available.');
    }
    const existing = await ctx.db
      .query('accountOrders')
      .withIndex('by_environment_account_context_acceptance_key', (q) =>
        q
          .eq('environmentId', order.environmentId)
          .eq('accountId', order.accountId)
          .eq('contextKey', order.contextKey)
          .eq('acceptanceKey', args.acceptanceKey),
      )
      .unique();
    if (existing)
      return fail('CONFLICT', 'This confirmation is already in use');
    if (await pendingAccountOrder(ctx, context.account)) {
      return fail('CONFLICT', 'An existing order still needs to finish');
    }
    if (offer.cadence === 'monthly') {
      const active = await ctx.db
        .query('accountSubscriptions')
        .withIndex('by_environment_account_context_state', (q) =>
          q
            .eq('environmentId', order.environmentId)
            .eq('accountId', order.accountId)
            .eq('contextKey', order.contextKey)
            .eq('state', 'active'),
        )
        .first();
      const ending = await ctx.db
        .query('accountSubscriptions')
        .withIndex('by_environment_account_context_state_paid_through', (q) =>
          q
            .eq('environmentId', order.environmentId)
            .eq('accountId', order.accountId)
            .eq('contextKey', order.contextKey)
            .eq('state', 'ended')
            .gt('paidThroughAt', args.now),
        )
        .first();
      if (active || ending)
        return fail(
          'CONFLICT',
          'This account already has an active subscription',
        );
    }
    const discountRedemptionId = await reserveOrderPromotion(
      ctx,
      order,
      offer,
      args.now,
    );
    const fingerprint = JSON.stringify([
      order.publicId,
      order.revision,
      order.termsDigest,
      order.money,
      order.items,
      order.promotion ?? null,
    ]);
    await ctx.db.patch(order._id, {
      acceptedAt: args.now,
      acceptanceKey: args.acceptanceKey,
      acceptanceFingerprint: fingerprint,
      state: 'accepted',
      ...(discountRedemptionId ? { discountRedemptionId } : {}),
      updatedAt: args.now,
      checkout: {
        ...checkout,
        claim: {
          ...checkout.claim,
          key: args.dispatchKey,
          fingerprint,
          state: 'dispatching',
          attemptCount: 1,
          claimedAt: args.now,
        },
      },
    });
    return {
      orderId: order._id,
      correlationKey: args.dispatchKey,
      binding: checkout.binding,
      cadence: offer.cadence,
      items: order.items,
      money: order.money,
      ...(order.promotion ? { promotion: order.promotion } : {}),
    };
  },
});

export const resolveDispatch = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    result: v.union(
      v.object({ kind: v.literal('bound'), transactionId: v.string() }),
      v.object({
        kind: v.literal('review'),
        transactionId: v.optional(v.string()),
        code: v.string(),
      }),
      v.object({ kind: v.literal('cancelled'), code: v.string() }),
    ),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { orderId, result, now }) => {
    const order = await ctx.db.get(orderId);
    if (!order?.checkout || order.checkout.claim.state !== 'dispatching')
      return null;
    const checkout = order.checkout;
    if (result.kind !== 'cancelled' && result.transactionId) {
      const { connectionKey, mode } = checkout.binding.provider;
      const sameId = await ctx.db
        .query('accountOrders')
        .withIndex('by_provider_connection_mode_transaction', (q) =>
          q
            .eq('checkout.binding.provider.connectionKey', connectionKey)
            .eq('checkout.binding.provider.mode', mode)
            .eq('checkout.providerTransactionId', result.transactionId),
        )
        .unique();
      if (sameId && sameId._id !== orderId) {
        return fail('CONFLICT', 'Provider transaction already has an order');
      }
    }
    await ctx.db.patch(orderId, {
      state:
        result.kind === 'bound'
          ? 'checkout_pending'
          : result.kind === 'review'
            ? 'reconciling'
            : 'cancelled',
      updatedAt: now,
      ...(result.kind === 'bound'
        ? {}
        : {
            funding: {
              state:
                result.kind === 'review'
                  ? ('unknown' as const)
                  : ('declined' as const),
              reasonCode: result.code,
            },
          }),
      checkout: {
        ...checkout,
        ...(result.kind !== 'cancelled' && result.transactionId
          ? { providerTransactionId: result.transactionId }
          : {}),
        claim: {
          ...checkout.claim,
          state:
            result.kind === 'review'
              ? 'unknown'
              : result.kind === 'bound'
                ? 'resolved'
                : 'terminal',
          ...(result.kind !== 'bound' ? { errorCode: result.code } : {}),
        },
      },
    });
    if (result.kind === 'cancelled')
      await updateOrderPromotion(ctx, order, 'released', now);
    return null;
  },
});

export const loadInterruptedDispatch = internalQuery({
  args: { orderPublicId: v.string(), now: v.number() },
  handler: async (ctx, { orderPublicId, now }) => {
    const provider = activePaymentConnection();
    const environmentKey = paymentEnvironmentKey(provider.mode);
    const environment = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) => q.eq('key', environmentKey))
      .unique();
    if (!environment) return fail('NOT_FOUND', 'Order was not found');
    const order = await ctx.db
      .query('accountOrders')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id).eq('publicId', orderPublicId),
      )
      .unique();
    const checkout = order?.checkout;
    if (
      !order ||
      !checkout ||
      checkout.providerTransactionId ||
      !samePaymentProvider(checkout.binding.provider, provider) ||
      (checkout.claim.state !== 'unknown' &&
        (checkout.claim.state !== 'dispatching' ||
          checkout.claim.claimedAt === undefined ||
          checkout.claim.claimedAt + 30_000 > now))
    )
      return fail('CONFLICT', 'The order has no recoverable dispatch');
    const offer = await ctx.db.get(order.offerConfigId);
    if (!offer || offer.environmentId !== environment._id)
      return fail('NOT_FOUND', 'Offer was not found');
    return { order, checkout, offer };
  },
});

export const bindRecoveredDispatch = internalMutation({
  args: {
    orderId: v.id('accountOrders'),
    dispatchKey: v.string(),
    transactionId: v.string(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { orderId, dispatchKey, transactionId, now }) => {
    const order = await ctx.db.get(orderId);
    const checkout = order?.checkout;
    if (
      !order ||
      !checkout ||
      checkout.claim.key !== dispatchKey ||
      (checkout.claim.state !== 'unknown' &&
        checkout.claim.state !== 'dispatching') ||
      checkout.providerTransactionId
    )
      return fail('CONFLICT', 'The order changed during recovery');
    const { connectionKey, mode } = checkout.binding.provider;
    const prior = await ctx.db
      .query('accountOrders')
      .withIndex('by_provider_connection_mode_transaction', (q) =>
        q
          .eq('checkout.binding.provider.connectionKey', connectionKey)
          .eq('checkout.binding.provider.mode', mode)
          .eq('checkout.providerTransactionId', transactionId),
      )
      .unique();
    if (prior)
      return fail(
        'CONFLICT',
        'The transaction is already bound to another order',
      );
    await ctx.db.patch(orderId, {
      state: 'checkout_pending',
      funding: { state: 'awaiting' },
      checkout: {
        ...checkout,
        providerTransactionId: transactionId,
        claim: { ...checkout.claim, state: 'resolved', errorCode: undefined },
      },
      updatedAt: now,
    });
    return null;
  },
});
