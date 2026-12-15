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
import { grantOrderBenefits } from './lib/paymentBenefits';
import {
  samePaymentProvider,
  accountBilling,
  activePaymentConnection,
  paymentEnvironmentKey,
} from './lib/paymentConfiguration';
import { matchesQuotedMoney } from './lib/paymentEvidence';
import { paymentMoney, paymentProvider } from './lib/paymentSchema';
import { updateOrderPromotion } from './lib/paymentPromotions';

const webhookKind = v.union(
  v.literal('transaction.completed'),
  v.literal('transaction.payment_failed'),
  v.literal('transaction.canceled'),
  v.literal('subscription.created'),
  v.literal('subscription.updated'),
  v.literal('subscription.canceled'),
  v.literal('adjustment.created'),
  v.literal('adjustment.updated'),
);
const eventId = v.id('paymentProviderEvents');
const subscriptionEvidence = v.object({
  providerSubscriptionId: v.string(),
  periodStartAt: v.number(),
  paidThroughAt: v.number(),
  nextBillingAt: v.number(),
});

export const receive = internalMutation({
  args: {
    provider: paymentProvider,
    providerEventId: v.string(),
    kind: webhookKind,
    providerObjectId: v.string(),
    providerOccurredAt: v.number(),
    payloadDigest: v.string(),
    now: v.number(),
  },
  returns: eventId,
  handler: async (ctx, { now, ...receipt }) => {
    const provider = activePaymentConnection();
    if (!samePaymentProvider(provider, receipt.provider))
      return fail('FORBIDDEN', 'Unknown payment connection');
    const environment = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) =>
        q.eq('key', paymentEnvironmentKey(provider.mode)),
      )
      .unique();
    if (!environment)
      return fail(
        'CONFIGURATION_ERROR',
        'Payment provider billing is unavailable',
      );
    const existing = await ctx.db
      .query('paymentProviderEvents')
      .withIndex('by_provider_connection_mode_traffic_event', (q) =>
        q
          .eq('provider.connectionKey', provider.connectionKey)
          .eq('provider.mode', provider.mode)
          .eq('traffic', 'platform')
          .eq('providerEventId', receipt.providerEventId),
      )
      .unique();
    if (existing) {
      // Paddle replays the same event with a new notification ID. Keep the
      // first signed body digest and compare the event facts used for lookup.
      if (
        existing.environmentId !== environment._id ||
        existing.kind !== receipt.kind ||
        existing.providerObjectId !== receipt.providerObjectId ||
        existing.providerOccurredAt !== receipt.providerOccurredAt
      ) {
        return fail('CONFLICT', 'The event identity has already been received');
      }
      return existing._id;
    }
    return await ctx.db.insert('paymentProviderEvents', {
      ...receipt,
      environmentId: environment._id,
      traffic: 'platform',
      receivedAt: now,
      updatedAt: now,
      state: 'received',
      nextAttemptAt: now,
    });
  },
});

async function matchingOrder(
  ctx: MutationCtx | QueryCtx,
  event: Doc<'paymentProviderEvents'>,
) {
  const { connectionKey, mode } = event.provider;
  const order = await ctx.db
    .query('accountOrders')
    .withIndex('by_provider_connection_mode_transaction', (q) =>
      q
        .eq('checkout.binding.provider.connectionKey', connectionKey)
        .eq('checkout.binding.provider.mode', mode)
        .eq('checkout.providerTransactionId', event.providerObjectId),
    )
    .unique();
  return order?.environmentId === event.environmentId &&
    order.contextKey === event.provider.mode
    ? order
    : null;
}

function isPending(event: Doc<'paymentProviderEvents'>) {
  return (
    event.traffic === 'platform' &&
    (event.state === 'received' || event.state === 'unmatched')
  );
}

// Schedule in the same mutation that records nextAttemptAt. A competing
// delivery or the hourly sweep may already have scheduled this attempt.
export async function schedulePaymentEventRetry(
  ctx: MutationCtx,
  event: Doc<'paymentProviderEvents'>,
  now: number,
): Promise<number | undefined> {
  if (event.nextAttemptAt !== undefined && event.nextAttemptAt > now)
    return event.nextAttemptAt;
  if (now - event.receivedAt >= 30 * 60_000) return undefined;
  const nextAttemptAt = now + 60_000;
  await ctx.scheduler.runAt(nextAttemptAt, internal.paymentReconciliation.run, {
    eventId: event._id,
  });
  return nextAttemptAt;
}

export const ready = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, { now }) => {
    const provider = activePaymentConnection();
    const environment = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) =>
        q.eq('key', paymentEnvironmentKey(provider.mode)),
      )
      .unique();
    if (!environment) return [];
    const groups = await Promise.all(
      ['received', 'unmatched'].map((state) =>
        ctx.db
          .query('paymentProviderEvents')
          .withIndex('by_environment_traffic_state_next_attempt', (q) =>
            q
              .eq('environmentId', environment._id)
              .eq('traffic', 'platform')
              .eq('state', state as 'received' | 'unmatched')
              .gt('nextAttemptAt', 0)
              .lte('nextAttemptAt', now),
          )
          .take(10),
      ),
    );
    return groups
      .flat()
      .filter((event) => samePaymentProvider(event.provider, provider))
      .map((event) => event._id);
  },
});

export const load = internalQuery({
  args: { eventId },
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (
      !event ||
      !isPending(event) ||
      (event.nextAttemptAt !== undefined && event.nextAttemptAt > Date.now()) ||
      !samePaymentProvider(event.provider, activePaymentConnection())
    )
      return null;
    const order = await matchingOrder(ctx, event);
    const offer = order ? await ctx.db.get(order.offerConfigId) : null;
    return { event, order, offer };
  },
});

export const noteStatus = internalMutation({
  args: {
    eventId,
    result: v.union(
      v.literal('unmatched'),
      v.literal('provider_unavailable'),
      v.literal('provider_evidence_invalid'),
      v.literal('payment_failed'),
      v.literal('cancelled'),
      v.literal('subscription_seen'),
      v.literal('adjustment_seen'),
    ),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { eventId, result, now }) => {
    const event = await ctx.db.get(eventId);
    if (!event || !isPending(event)) return null;
    const order = await matchingOrder(ctx, event);
    if (order && order.state === 'checkout_pending') {
      if (result === 'payment_failed') {
        await ctx.db.patch(order._id, {
          funding: { state: 'declined', reasonCode: 'provider_payment_failed' },
          updatedAt: now,
        });
      } else if (result === 'cancelled') {
        await ctx.db.patch(order._id, { state: 'cancelled', updatedAt: now });
        await updateOrderPromotion(ctx, order, 'released', now);
      }
    }
    const retryable =
      result === 'provider_unavailable' || result === 'unmatched';
    const nextAttemptAt = retryable
      ? await schedulePaymentEventRetry(ctx, event, now)
      : undefined;
    await ctx.db.patch(event._id, {
      state:
        nextAttemptAt !== undefined
          ? result === 'unmatched'
            ? 'unmatched'
            : 'received'
          : retryable || result === 'provider_evidence_invalid'
            ? 'review'
            : 'processed',
      nextAttemptAt,
      updatedAt: now,
      orderId: order?._id,
      errorCode:
        retryable || result === 'provider_evidence_invalid'
          ? result
          : undefined,
    });
    return null;
  },
});

export const settle = internalMutation({
  args: {
    eventId: v.optional(eventId),
    orderId: v.optional(v.id('accountOrders')),
    lookupTransactionId: v.optional(v.string()),
    paymentPublicId: v.string(),
    subscriptionPublicId: v.string(),
    customerId: v.string(),
    money: paymentMoney,
    capturedMinor: v.number(),
    capturedAt: v.number(),
    exactItemsAndBilling: v.boolean(),
    subscription: v.optional(subscriptionEvidence),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const activeProvider = activePaymentConnection();
    if (args.eventId && args.orderId)
      return fail('VALIDATION_ERROR', 'Ambiguous evidence source');
    const event = args.eventId ? await ctx.db.get(args.eventId) : null;
    if (
      args.eventId &&
      (!event ||
        !isPending(event) ||
        event.kind !== 'transaction.completed' ||
        !samePaymentProvider(event.provider, activeProvider))
    )
      return null;
    const order = event
      ? await matchingOrder(ctx, event)
      : args.orderId
        ? await ctx.db.get(args.orderId)
        : null;
    const providerTransactionId =
      event?.providerObjectId ?? args.lookupTransactionId;
    if (
      !order?.checkout ||
      !order.acceptedAt ||
      !providerTransactionId ||
      order.checkout.providerTransactionId !== providerTransactionId ||
      !samePaymentProvider(order.checkout.binding.provider, activeProvider)
    )
      return null;
    const account = await ctx.db.get(order.accountId);
    const offer = await ctx.db.get(order.offerConfigId);
    if (
      !account ||
      accountBilling(account)?.contextKey !== order.contextKey ||
      order.contextKey !== activeProvider.mode ||
      !offer ||
      offer.environmentId !== order.environmentId
    ) {
      return fail('CONFLICT', 'The settlement scope is unavailable');
    }

    const binding = order.checkout.binding;
    const { connectionKey, mode } = binding.provider;
    const existing = await ctx.db
      .query('accountPayments')
      .withIndex('by_provider_connection_mode_transaction', (q) =>
        q
          .eq('binding.provider.connectionKey', connectionKey)
          .eq('binding.provider.mode', mode)
          .eq('providerTransactionId', providerTransactionId),
      )
      .unique();
    if (existing) {
      if (
        existing.environmentId !== order.environmentId ||
        existing.accountId !== order.accountId
      ) {
        return fail('CONFLICT', 'Payment ownership conflicts with the order');
      }
      if (event) {
        await ctx.db.patch(event._id, {
          state: existing.state === 'collected' ? 'processed' : 'review',
          orderId: order._id,
          paymentId: existing._id,
          nextAttemptAt: undefined,
          updatedAt: args.now,
        });
      }
      return null;
    }

    const subscription = args.subscription;
    const activeSubscription = subscription
      ? await ctx.db
          .query('accountSubscriptions')
          .withIndex('by_environment_account_context_state', (q) =>
            q
              .eq('environmentId', order.environmentId)
              .eq('accountId', order.accountId)
              .eq('contextKey', order.contextKey)
              .eq('state', 'active'),
          )
          .first()
      : null;
    const sameProviderSubscription = subscription
      ? await ctx.db
          .query('accountSubscriptions')
          .withIndex('by_provider_connection_mode_subscription', (q) =>
            q
              .eq('binding.provider.connectionKey', connectionKey)
              .eq('binding.provider.mode', mode)
              .eq(
                'providerSubscriptionId',
                subscription.providerSubscriptionId,
              ),
          )
          .unique()
      : null;
    const matches =
      order.kind === 'initial' &&
      (order.state === 'checkout_pending' || order.state === 'reconciling') &&
      args.exactItemsAndBilling &&
      args.customerId === binding.customerId &&
      args.capturedAt >= order.acceptedAt &&
      args.capturedAt <= args.now + 60_000 &&
      args.capturedMinor === order.money.totalMinor &&
      matchesQuotedMoney(order.money, args.money) &&
      (offer.cadence === 'monthly') === Boolean(subscription) &&
      !activeSubscription &&
      !sameProviderSubscription;
    const scope = {
      accountId: order.accountId,
      environmentId: order.environmentId,
      contextKey: order.contextKey,
    };
    const paymentId = await ctx.db.insert('accountPayments', {
      ...scope,
      publicId: args.paymentPublicId,
      // The order binding remains the expected account. A mismatch has no allocation.
      binding,
      providerTransactionId,
      state: matches ? 'collected' : 'mismatch',
      money: args.money,
      providerOccurredAt: args.capturedAt,
      allocations: matches
        ? [{ orderId: order._id, allocatedMinor: args.capturedMinor }]
        : [],
      verification: event ? 'platform_webhook_and_lookup' : 'verified_lookup',
      ...(event ? { providerEventId: event._id } : {}),
      createdAt: args.now,
      updatedAt: args.now,
    });
    if (event) {
      await ctx.db.patch(event._id, {
        state: matches ? 'processed' : 'review',
        orderId: order._id,
        paymentId,
        errorCode: matches ? undefined : 'payment_terms_mismatch',
        nextAttemptAt: undefined,
        updatedAt: args.now,
      });
    }
    if (!matches) {
      await ctx.db.patch(order._id, {
        state: 'reconciling',
        funding: { state: 'mismatch', reasonCode: 'payment_terms_mismatch' },
        updatedAt: args.now,
      });
      return null;
    }

    let subscriptionId: Doc<'accountSubscriptions'>['_id'] | undefined;
    if (subscription) {
      subscriptionId = await ctx.db.insert('accountSubscriptions', {
        ...scope,
        publicId: args.subscriptionPublicId,
        initialOrderId: order._id,
        ...(order.discountRedemptionId
          ? { discountRedemptionId: order.discountRedemptionId }
          : {}),
        binding,
        ...subscription,
        state: 'active',
        effectiveOfferConfigId: order.offerConfigId,
        effectiveItems: order.items,
        providerOccurredAt: args.capturedAt,
        revision: 1,
        createdAt: args.now,
        updatedAt: args.now,
      });
    }
    await ctx.db.patch(order._id, {
      ...(subscriptionId ? { subscriptionId } : {}),
      funding: {
        state: 'collected',
        paymentId,
        providerOccurredAt: args.capturedAt,
      },
      state: 'fulfilled',
      fulfilledAt: args.now,
      fulfillmentKey: providerTransactionId,
      updatedAt: args.now,
    });
    await updateOrderPromotion(ctx, order, 'settled', args.now, subscriptionId);
    await grantOrderBenefits(ctx, {
      orderId: order._id,
      occurrenceKey: providerTransactionId,
      effectiveAt: subscription?.periodStartAt ?? args.capturedAt,
      fundedPeriodEndAt: subscription?.paidThroughAt,
      now: args.now,
    });
    return null;
  },
});
