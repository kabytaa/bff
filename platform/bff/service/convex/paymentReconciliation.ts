import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { action, internalAction, type ActionCtx } from './_generated/server';
import { reconcilePaymentAdjustment } from './billingPayments';
import { requireOperator } from './lib/authorization';
import { randomPublicIdentifier } from './lib/customerCrypto';
import {
  exactInitialOffer,
  exactProviderItems,
  matchesQuotedMoney,
  observedMoney,
  verifiedInitialPeriod,
} from './lib/paymentEvidence';
import {
  paddleClientFromEnvironment,
  type PaddleTransactionObservation,
} from './lib/paddle';
import { fail } from './lib/errors';
import { activePaymentConnection } from './lib/paymentConfiguration';
import { paddleMethodReplacementFromEnvironment } from './lib/paddleMethodReplacement';
import {
  paddleSubscriptionChangesFromEnvironment,
  type PaddleSubscriptionChangeTransaction,
} from './lib/paddleSubscriptionChanges';
import {
  lineFingerprint,
  matchesUnproratedRenewalLine,
  matchesUnproratedRenewalMoney,
  nominalItemsTotal,
  quoteDeferredLines,
} from './lib/subscriptionChanges';
import {
  reconcileSubscriptionChangeState,
  reconcileSubscriptionChangeTransaction,
} from './paymentSubscriptionCommands';

async function reconcileSubscriptionEvent(
  ctx: ActionCtx,
  event: Doc<'paymentProviderEvents'>,
  transaction: PaddleSubscriptionChangeTransaction,
) {
  if (transaction.origin === 'subscription_update')
    return (
      event.kind === 'transaction.completed' &&
      (await reconcileSubscriptionChangeTransaction(ctx, event, transaction))
    );
  const { subscriptionId, customerId, addressId, period, capturedAt } =
    transaction;
  if (!period) return false;
  const subscription = await ctx.runQuery(
    internal.paymentSubscriptions.byProviderId,
    { provider: event.provider, subscriptionId },
  );
  if (
    !subscription ||
    subscription.environmentId !== event.environmentId ||
    subscription.binding.customerId !== customerId ||
    subscription.binding.addressId !== addressId
  )
    return false;
  if (
    event.kind === 'transaction.payment_failed' &&
    transaction.status === 'past_due' &&
    capturedAt === null
  ) {
    return await ctx.runMutation(
      internal.paymentSubscriptions.recordFailedRenewal,
      {
        eventId: event._id,
        subscriptionId,
        customerId,
        addressId,
        billingStartsAt: period.startsAt,
        observedAt: transaction.updatedAt,
        now: Date.now(),
      },
    );
  }
  if (
    event.kind !== 'transaction.completed' ||
    transaction.status !== 'completed' ||
    capturedAt === null ||
    transaction.discountId !== null ||
    transaction.money.creditMinor !== 0 ||
    transaction.money.creditToBalanceMinor !== 0 ||
    transaction.money.balanceMinor !== 0
  )
    return false;
  const target = await ctx.runQuery(
    internal.paymentSubscriptions.renewalTarget,
    { subscriptionId: subscription._id },
  );
  const remote = await paddleClientFromEnvironment(
    event.provider.mode,
    process.env,
  ).getSubscription(subscriptionId);
  if (!target || !remote.ok || remote.data.status !== 'active') return false;
  const coverage = remote.data.currentBillingPeriod;
  const matchingCoverage =
    !!coverage &&
    ((coverage.startsAt === period.startsAt &&
      coverage.endsAt === period.endsAt) ||
      coverage.startsAt >= period.endsAt);
  const oldLines = quoteDeferredLines(transaction.lines, period.startsAt);
  const recurringLines = transaction.lines.filter(
    (line) => !oldLines.includes(line),
  );
  const taxModes = new Set(remote.data.items.map((item) => item.taxMode));
  if (
    taxModes.size !== 1 ||
    !remote.data.items.every(
      (item) => item.taxMode === 'internal' || item.taxMode === 'external',
    )
  )
    return false;
  const taxBasis: Doc<'accountOrders'>['money']['taxBasis'] =
    remote.data.items[0]?.taxMode === 'internal' ? 'inclusive' : 'exclusive';
  const exactItemsAndBilling =
    matchingCoverage &&
    remote.data.customerId === customerId &&
    remote.data.addressId === addressId &&
    remote.data.collectionMode === 'automatic' &&
    remote.data.billingCycle.frequency === 1 &&
    remote.data.billingCycle.interval === 'month' &&
    remote.data.items.every(
      (item) =>
        item.recurring && item.status === 'active' && item.trialPeriod === null,
    ) &&
    exactProviderItems(
      target.items,
      remote.data.items,
      transaction.money.currency,
    ) &&
    target.items.length === recurringLines.length &&
    target.items.every((item) =>
      recurringLines.some((line) =>
        matchesUnproratedRenewalLine(line, item, taxBasis, period),
      ),
    ) &&
    target.deferredLineFingerprint === lineFingerprint(oldLines);
  const { currency, subtotalMinor, discountMinor, taxMinor, totalMinor } =
    transaction.money;
  const money = {
    currency,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor,
    taxBasis,
  } as const;
  const recurringMoney = recurringLines.reduce(
    (sum, line) => ({
      ...sum,
      subtotalMinor: sum.subtotalMinor + line.subtotalMinor,
      discountMinor: sum.discountMinor + line.discountMinor,
      taxMinor: sum.taxMinor + line.taxMinor,
      totalMinor: sum.totalMinor + line.totalMinor,
    }),
    {
      currency,
      taxBasis,
      subtotalMinor: 0,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 0,
    },
  );
  await ctx.runMutation(internal.paymentSubscriptions.applyRenewal, {
    eventId: event._id,
    subscriptionId,
    customerId,
    addressId,
    observedRevision: subscription.revision,
    startsAt: period.startsAt,
    endsAt: period.endsAt,
    providerUpdatedAt: remote.data.updatedAt,
    capturedAt,
    capturedMinor: transaction.capturedMinor,
    exactItemsAndBilling,
    money,
    recurringMoney,
    deferredLineFingerprint: lineFingerprint(oldLines),
    orderPublicId: randomPublicIdentifier('order'),
    paymentPublicId: randomPublicIdentifier('payment'),
    now: Date.now(),
  });
  return true;
}

async function reconcileUnboundRenewal(
  ctx: ActionCtx,
  event: NonNullable<Awaited<ReturnType<typeof loadEvent>>>['event'],
  transaction: PaddleTransactionObservation,
) {
  const { subscriptionId, billingPeriod, capturedAt, customerId, addressId } =
    transaction;
  if (
    transaction.origin !== 'subscription_recurring' ||
    transaction.status !== 'completed' ||
    !subscriptionId ||
    !billingPeriod ||
    capturedAt === null ||
    !customerId ||
    !addressId
  )
    return false;
  const subscription = await ctx.runQuery(
    internal.paymentSubscriptions.byProviderId,
    {
      provider: event.provider,
      subscriptionId,
    },
  );
  if (
    !subscription ||
    subscription.environmentId !== event.environmentId ||
    subscription.binding.customerId !== customerId
  )
    return false;
  const client = paddleClientFromEnvironment(event.provider.mode, process.env);
  const detail = await client.getSubscription(subscriptionId);
  const money = observedMoney(transaction);
  if (!detail.ok || !money) return false;
  const observed = detail.data;
  const period = observed.currentBillingPeriod;
  const providerConfirmsCoverage =
    period !== null &&
    ((period.startsAt === billingPeriod.startsAt &&
      period.endsAt === billingPeriod.endsAt) ||
      period.startsAt >= billingPeriod.endsAt);
  const exactItemsAndBilling =
    transaction.recurringLinesFull === true &&
    matchesUnproratedRenewalMoney(
      money,
      nominalItemsTotal(subscription.effectiveItems),
    ) &&
    exactInitialOffer(
      {
        items: subscription.effectiveItems,
        customerId: subscription.binding.customerId,
        addressId: subscription.binding.addressId,
        currency: observed.currency,
        cadence: 'monthly',
      },
      transaction,
    ) &&
    observed.collectionMode === 'automatic' &&
    transaction.collectionMode === 'automatic' &&
    transaction.money.balanceMinor === 0 &&
    observed.subscriptionId === subscriptionId &&
    observed.customerId === customerId &&
    observed.addressId === addressId &&
    observed.status === 'active' &&
    providerConfirmsCoverage &&
    observed.items.every(
      (item) => item.status === 'active' && item.recurring,
    ) &&
    exactProviderItems(
      subscription.effectiveItems,
      observed.items,
      money.currency,
    );
  await ctx.runMutation(internal.paymentSubscriptions.applyRenewal, {
    eventId: event._id,
    subscriptionId,
    customerId,
    addressId,
    money,
    exactItemsAndBilling,
    observedRevision: subscription.revision,
    startsAt: billingPeriod.startsAt,
    endsAt: billingPeriod.endsAt,
    capturedAt,
    capturedMinor: transaction.capturedMinor,
    providerUpdatedAt: observed.updatedAt,
    orderPublicId: randomPublicIdentifier('order'),
    paymentPublicId: randomPublicIdentifier('payment'),
    now: Date.now(),
  });
  return true;
}

function loadEvent(ctx: ActionCtx, eventId: Id<'paymentProviderEvents'>) {
  return ctx.runQuery(internal.paymentEvents.load, { eventId });
}

async function reconcile(ctx: ActionCtx, eventId: Id<'paymentProviderEvents'>) {
  const loaded = await loadEvent(ctx, eventId);
  if (!loaded) return;
  const { event, order, offer } = loaded;
  const note = (
    result:
      | 'unmatched'
      | 'provider_unavailable'
      | 'provider_evidence_invalid'
      | 'payment_failed'
      | 'cancelled'
      | 'subscription_seen'
      | 'adjustment_seen',
  ) =>
    ctx.runMutation(internal.paymentEvents.noteStatus, {
      eventId,
      result,
      now: Date.now(),
    });

  if (
    event.kind === 'adjustment.created' ||
    event.kind === 'adjustment.updated'
  ) {
    await note(await reconcilePaymentAdjustment(ctx, event));
    return;
  }
  if (event.kind === 'subscription.created') {
    await note('subscription_seen');
    return;
  }
  const client = paddleClientFromEnvironment(event.provider.mode, process.env);
  if (
    event.kind === 'subscription.updated' ||
    event.kind === 'subscription.canceled'
  ) {
    const local = await ctx.runQuery(
      internal.paymentSubscriptions.byProviderId,
      {
        provider: event.provider,
        subscriptionId: event.providerObjectId,
      },
    );
    if (!local || local.environmentId !== event.environmentId) {
      await note('unmatched');
      return;
    }
    const lookup = await client.getSubscription(event.providerObjectId);
    if (!lookup.ok) {
      await note('provider_unavailable');
      return;
    }
    const observed = lookup.data;
    if (
      observed.customerId !== local.binding.customerId ||
      observed.addressId !== local.binding.addressId ||
      observed.status === 'paused' ||
      observed.status === 'trialing'
    ) {
      await note('provider_evidence_invalid');
      return;
    }
    if (
      event.kind === 'subscription.updated' &&
      observed.status === 'active' &&
      local.activeChangeOrderId &&
      (await reconcileSubscriptionChangeState(ctx, local)) === 'pending'
    ) {
      await note('unmatched');
      return;
    }
    await ctx.runMutation(internal.paymentSubscriptions.reconcileLifecycle, {
      eventId,
      subscriptionId: observed.subscriptionId,
      customerId: observed.customerId,
      addressId: observed.addressId,
      providerStatus: observed.status,
      ...(observed.scheduledChange?.action === 'cancel'
        ? { cancellationAt: observed.scheduledChange.effective_at }
        : {}),
      providerUpdatedAt: observed.updatedAt,
      now: Date.now(),
    });
    return;
  }
  if (!order?.checkout || !offer) {
    if (
      event.kind === 'transaction.completed' ||
      event.kind === 'transaction.payment_failed'
    ) {
      const observed = await paddleSubscriptionChangesFromEnvironment(
        process.env,
        undefined,
        event.provider.mode,
      ).lookupTransaction(event.providerObjectId);
      if (observed.ok) {
        if (!(await reconcileSubscriptionEvent(ctx, event, observed.data)))
          await note('unmatched');
        return;
      }
    }
  }
  const result = await client.getTransaction(event.providerObjectId);
  if (
    (!result.ok ||
      result.data.origin === 'subscription_payment_method_change') &&
    !order?.checkout &&
    (event.kind === 'transaction.completed' ||
      event.kind === 'transaction.canceled')
  ) {
    const observed = await paddleMethodReplacementFromEnvironment(
      process.env,
      undefined,
      event.provider.mode,
    ).lookup(event.providerObjectId);
    if (observed.ok) {
      if (
        !(await ctx.runMutation(
          internal.paymentMethodReplacement.noteReplacementObservation,
          {
            eventId,
            provider: event.provider,
            observation: observed.data,
            now: Date.now(),
          },
        ))
      )
        await note('unmatched');
      return;
    }
    if (result.ok) {
      await note('provider_evidence_invalid');
      return;
    }
  }
  if (!result.ok) {
    await note('provider_unavailable');
    return;
  }
  const transaction = result.data;
  if (!order?.checkout || !offer) {
    if (
      event.kind === 'transaction.completed' &&
      (await reconcileUnboundRenewal(ctx, event, transaction))
    )
      return;
    await note('unmatched');
    return;
  }
  if (event.kind === 'transaction.canceled') {
    await note(
      transaction.status === 'canceled'
        ? 'cancelled'
        : 'provider_evidence_invalid',
    );
    return;
  }
  if (event.kind === 'transaction.payment_failed') {
    if (transaction.capturedAt !== null || transaction.status === 'completed') {
      // The completed event owns collection. Keep the older failure from racing it.
      await note('subscription_seen');
    } else {
      await note('payment_failed');
    }
    return;
  }
  if (event.kind !== 'transaction.completed') return;
  const outcome = await settleBoundOrder(ctx, order, offer, transaction, {
    eventId,
  });
  if (outcome !== 'settled') await note(outcome);
}

async function settleBoundOrder(
  ctx: ActionCtx,
  order: Doc<'accountOrders'>,
  offer: Doc<'offerConfigs'>,
  transaction: PaddleTransactionObservation,
  evidence:
    | { eventId: Id<'paymentProviderEvents'> }
    | { orderId: Id<'accountOrders'>; lookupTransactionId: string },
) {
  if (transaction.status !== 'completed' || transaction.capturedAt === null) {
    return 'provider_unavailable' as const;
  }

  const money = observedMoney(transaction);
  if (!money || !transaction.customerId || !order.checkout) {
    return 'provider_evidence_invalid' as const;
  }
  let subscription: ReturnType<typeof verifiedInitialPeriod> = null;
  if (offer.cadence === 'monthly' && transaction.subscriptionId) {
    const client = paddleClientFromEnvironment(
      order.checkout.binding.provider.mode,
      process.env,
    );
    const observed = await client.getSubscription(transaction.subscriptionId);
    if (!observed.ok) {
      return 'provider_unavailable' as const;
    }
    subscription = verifiedInitialPeriod(order, transaction, observed.data);
  }
  const exactItemsAndBilling =
    exactInitialOffer(
      {
        items: order.items,
        customerId: order.checkout.binding.customerId,
        addressId: order.checkout.binding.addressId,
        currency: order.money.currency,
        cadence: offer.cadence,
        discountId: order.promotion?.providerDiscountId,
      },
      transaction,
    ) &&
    transaction.collectionMode === 'automatic' &&
    transaction.origin === 'api' &&
    transaction.money.balanceMinor === 0 &&
    (offer.cadence === 'monthly'
      ? subscription !== null
      : transaction.subscriptionId === null);

  await ctx.runMutation(internal.paymentEvents.settle, {
    ...evidence,
    paymentPublicId: randomPublicIdentifier('payment'),
    subscriptionPublicId: randomPublicIdentifier('subscription'),
    customerId: transaction.customerId,
    money,
    capturedMinor: transaction.capturedMinor,
    capturedAt: transaction.capturedAt,
    exactItemsAndBilling,
    ...(subscription ? { subscription } : {}),
    now: Date.now(),
  });
  return 'settled' as const;
}

export const verifyBoundOrder = internalAction({
  args: { orderId: v.id('accountOrders') },
  returns: v.null(),
  handler: async (ctx, { orderId }) => {
    const lookup = await ctx.runQuery(internal.paymentOrders.loadOrderLookup, {
      orderId,
    });
    if (!lookup?.order.checkout) return null;
    const client = paddleClientFromEnvironment(
      lookup.order.checkout.binding.provider.mode,
      process.env,
    );
    const result = await client.getTransaction(lookup.transactionId);
    if (!result.ok) return null;
    if (result.data.status === 'canceled') {
      await ctx.runMutation(internal.paymentOrders.noteCancelledOrderLookup, {
        orderId,
        transactionId: lookup.transactionId,
        now: Date.now(),
      });
    } else {
      await settleBoundOrder(ctx, lookup.order, lookup.offer, result.data, {
        orderId,
        lookupTransactionId: lookup.transactionId,
      });
    }
    return null;
  },
});

/** Rebind an independently located candidate. This action never creates a provider transaction. */
export const recoverInterruptedCheckout = action({
  args: { orderPublicId: v.string(), providerTransactionId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await requireOperator(ctx);
    const now = Date.now();
    const { order, checkout, offer } = await ctx.runQuery(
      internal.paymentOrders.loadInterruptedDispatch,
      {
        orderPublicId: args.orderPublicId,
        now,
      },
    );
    const client = paddleClientFromEnvironment(
      checkout.binding.provider.mode,
      process.env,
    );
    const lookup = await client.getTransaction(
      args.providerTransactionId,
      checkout.claim.key,
    );
    if (!lookup.ok)
      return fail('CONFLICT', 'The candidate could not be verified');
    const transaction = lookup.data;
    const money = observedMoney(transaction);
    if (
      !transaction.dispatchKeyMatches ||
      transaction.origin !== 'api' ||
      transaction.collectionMode !== 'automatic' ||
      checkout.claim.claimedAt === undefined ||
      transaction.createdAt === null ||
      transaction.createdAt + 1_000 < checkout.claim.claimedAt ||
      transaction.createdAt > checkout.claim.claimedAt + 30_000 ||
      !money ||
      !matchesQuotedMoney(order.money, money) ||
      !exactInitialOffer(
        {
          items: order.items,
          customerId: checkout.binding.customerId,
          addressId: checkout.binding.addressId,
          currency: order.money.currency,
          cadence: offer.cadence,
          discountId: order.promotion?.providerDiscountId,
        },
        transaction,
      ) ||
      (transaction.status !== 'ready' && transaction.status !== 'completed')
    ) {
      return fail(
        'CONFLICT',
        'The candidate does not match the interrupted command',
      );
    }
    await ctx.runMutation(internal.paymentOrders.bindRecoveredDispatch, {
      orderId: order._id,
      dispatchKey: checkout.claim.key,
      transactionId: transaction.transactionId,
      now,
    });
    if (transaction.status === 'completed') {
      await settleBoundOrder(ctx, order, offer, transaction, {
        orderId: order._id,
        lookupTransactionId: transaction.transactionId,
      });
    }
    return null;
  },
});

export const run = internalAction({
  args: { eventId: v.id('paymentProviderEvents') },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    await reconcile(ctx, eventId);
    return null;
  },
});

export const retry = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    try {
      paddleClientFromEnvironment(activePaymentConnection().mode, process.env);
    } catch {
      return null;
    }
    const ready = await ctx.runQuery(internal.paymentEvents.ready, {
      now: Date.now(),
    });
    // One interrupted provider lookup must not block other due receipts.
    await Promise.all(
      ready.map((eventId) =>
        ctx.scheduler.runAfter(0, internal.paymentReconciliation.run, {
          eventId,
        }),
      ),
    );
    return null;
  },
});
