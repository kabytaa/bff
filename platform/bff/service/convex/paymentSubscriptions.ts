import { v } from 'convex/values';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { fail } from './lib/errors';
import { grantOrderBenefits } from './lib/paymentBenefits';
import {
  samePaymentProvider,
  sandboxConnection,
  sandboxEnvironmentKey,
} from './lib/paymentConfiguration';
import { paymentMoney, paymentProvider } from './lib/paymentSchema';

async function boundSubscription(
  ctx: QueryCtx | MutationCtx,
  provider: Doc<'paymentProviderEvents'>['provider'],
  subscriptionId: string,
) {
  if (!samePaymentProvider(provider, sandboxConnection(sandboxEnvironmentKey)))
    return null;
  return await ctx.db
    .query('accountSubscriptions')
    .withIndex('by_provider_connection_mode_subscription', (q) =>
      q
        .eq('binding.provider.connectionKey', provider.connectionKey)
        .eq('binding.provider.mode', provider.mode)
        .eq('providerSubscriptionId', subscriptionId),
    )
    .unique();
}

export const byProviderId = internalQuery({
  args: { provider: paymentProvider, subscriptionId: v.string() },
  handler: async (ctx, { provider, subscriptionId }) =>
    await boundSubscription(ctx, provider, subscriptionId),
});

export const reconcileLifecycle = internalMutation({
  args: {
    eventId: v.id('paymentProviderEvents'),
    subscriptionId: v.string(),
    customerId: v.string(),
    addressId: v.string(),
    providerStatus: v.union(
      v.literal('active'),
      v.literal('past_due'),
      v.literal('canceled'),
    ),
    cancellationAt: v.optional(v.number()),
    providerUpdatedAt: v.number(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (
      !event ||
      event.traffic !== 'platform' ||
      (event.state !== 'received' && event.state !== 'unmatched') ||
      (event.kind !== 'subscription.updated' &&
        event.kind !== 'subscription.canceled') ||
      event.providerObjectId !== args.subscriptionId
    )
      return null;
    const subscription = await boundSubscription(
      ctx,
      event.provider,
      args.subscriptionId,
    );
    if (
      !subscription ||
      subscription.environmentId !== event.environmentId ||
      subscription.binding.customerId !== args.customerId ||
      subscription.binding.addressId !== args.addressId
    )
      return null;
    const latest =
      subscription.lifecycleObservedAt ?? subscription.providerOccurredAt;
    if (args.providerUpdatedAt >= latest && subscription.state !== 'ended') {
      await ctx.db.patch(subscription._id, {
        lifecycleObservedAt: args.providerUpdatedAt,
        cancellationAt: args.cancellationAt,
        ...(args.providerStatus === 'canceled'
          ? { state: 'ended' as const }
          : {}),
        nextBillingAt:
          args.providerStatus === 'canceled' ||
          args.cancellationAt !== undefined
            ? undefined
            : subscription.paidThroughAt,
        updatedAt: args.now,
      });
    }
    await ctx.db.patch(event._id, {
      state: 'processed',
      updatedAt: args.now,
      nextAttemptAt: undefined,
    });
    return null;
  },
});

export const applyRenewal = internalMutation({
  args: {
    eventId: v.id('paymentProviderEvents'),
    subscriptionId: v.string(),
    customerId: v.string(),
    addressId: v.string(),
    observedRevision: v.number(),
    startsAt: v.number(),
    endsAt: v.number(),
    providerUpdatedAt: v.number(),
    capturedAt: v.number(),
    capturedMinor: v.number(),
    exactItemsAndBilling: v.boolean(),
    money: paymentMoney,
    orderPublicId: v.string(),
    paymentPublicId: v.string(),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (
      !event ||
      event.traffic !== 'platform' ||
      event.kind !== 'transaction.completed' ||
      (event.state !== 'received' && event.state !== 'unmatched')
    )
      return null;
    const subscription = await boundSubscription(
      ctx,
      event.provider,
      args.subscriptionId,
    );
    if (!subscription || subscription.environmentId !== event.environmentId)
      return null;
    const { binding, environmentId, accountId, contextKey } = subscription;
    const transactionId = event.providerObjectId;
    const existing = await ctx.db
      .query('accountPayments')
      .withIndex('by_provider_connection_mode_transaction', (q) =>
        q
          .eq('binding.provider.connectionKey', binding.provider.connectionKey)
          .eq('binding.provider.mode', binding.provider.mode)
          .eq('providerTransactionId', transactionId),
      )
      .unique();
    if (existing) {
      if (
        existing.accountId !== accountId ||
        existing.environmentId !== environmentId
      ) {
        return fail(
          'CONFLICT',
          'Renewal payment ownership conflicts with the subscription',
        );
      }
      await ctx.db.patch(event._id, {
        state: existing.state === 'collected' ? 'processed' : 'review',
        paymentId: existing._id,
        orderId: existing.allocations[0]?.orderId,
        updatedAt: args.now,
        nextAttemptAt: undefined,
      });
      return null;
    }

    // Provider delivery order does not define the funded period sequence. A
    // future period remains recoverable until its predecessor has been applied.
    if (
      args.startsAt > subscription.paidThroughAt ||
      (args.startsAt === subscription.paidThroughAt &&
        subscription.revision !== args.observedRevision)
    ) {
      const retry = args.now - event.receivedAt < 30 * 60 * 1000;
      await ctx.db.patch(event._id, {
        state: retry ? 'unmatched' : 'review',
        errorCode: 'renewal_predecessor_unresolved',
        nextAttemptAt: retry ? args.now + 60_000 : undefined,
        updatedAt: args.now,
      });
      return null;
    }

    const [account, offer] = await Promise.all([
      ctx.db.get(accountId),
      ctx.db.get(subscription.effectiveOfferConfigId),
    ]);
    if (
      !account?.sandboxBilling ||
      account.environmentId !== environmentId ||
      !offer ||
      offer.environmentId !== environmentId
    ) {
      return fail('CONFLICT', 'Renewal benefit scope is unavailable');
    }
    const matches =
      args.exactItemsAndBilling &&
      subscription.state === 'active' &&
      subscription.revision === args.observedRevision &&
      binding.customerId === args.customerId &&
      binding.addressId === args.addressId &&
      subscription.paidThroughAt === args.startsAt &&
      args.endsAt > args.startsAt &&
      args.capturedAt >= args.startsAt - 60_000 &&
      args.capturedAt < args.endsAt &&
      args.capturedAt <= args.now + 60_000 &&
      args.capturedMinor === args.money.totalMinor &&
      args.capturedMinor > 0 &&
      args.money.discountMinor === 0 &&
      args.money.currency === offer.currency;
    const scope = { environmentId, accountId, contextKey };
    const paymentId = await ctx.db.insert('accountPayments', {
      ...scope,
      publicId: args.paymentPublicId,
      binding,
      providerTransactionId: transactionId,
      state: matches ? 'collected' : 'mismatch',
      money: args.money,
      providerOccurredAt: args.capturedAt,
      allocations: [],
      verification: 'platform_webhook_and_lookup',
      providerEventId: event._id,
      createdAt: args.now,
      updatedAt: args.now,
    });
    if (!matches) {
      await ctx.db.patch(event._id, {
        state: 'review',
        paymentId,
        errorCode: 'renewal_period_or_terms_mismatch',
        updatedAt: args.now,
        nextAttemptAt: undefined,
      });
      return null;
    }
    const orderId = await ctx.db.insert('accountOrders', {
      ...scope,
      publicId: args.orderPublicId,
      ownerUserId: account.ownerUserId,
      kind: 'renewal',
      subscriptionId: subscription._id,
      revision: 1,
      state: 'fulfilled',
      offerConfigId: offer._id,
      offerRevision: offer.revision,
      items: subscription.effectiveItems,
      money: args.money,
      termsVersion: offer.termsVersion,
      termsDigest: offer.termsDigest,
      expiresAt: args.endsAt,
      funding: {
        state: 'collected',
        paymentId,
        providerOccurredAt: args.capturedAt,
      },
      fulfilledAt: args.now,
      fulfillmentKey: transactionId,
      createdAt: args.now,
      updatedAt: args.now,
    });
    await ctx.db.patch(paymentId, {
      allocations: [{ orderId, allocatedMinor: args.capturedMinor }],
    });
    await ctx.db.patch(subscription._id, {
      periodStartAt: args.startsAt,
      paidThroughAt: args.endsAt,
      nextBillingAt: args.endsAt,
      providerOccurredAt: Math.max(
        subscription.providerOccurredAt,
        args.providerUpdatedAt,
      ),
      revision: subscription.revision + 1,
      updatedAt: args.now,
    });
    await ctx.db.patch(event._id, {
      state: 'processed',
      paymentId,
      orderId,
      updatedAt: args.now,
      nextAttemptAt: undefined,
    });
    await grantOrderBenefits(ctx, {
      orderId,
      occurrenceKey: transactionId,
      effectiveAt: args.startsAt,
      fundedPeriodEndAt: args.endsAt,
      now: args.now,
    });
    return null;
  },
});
