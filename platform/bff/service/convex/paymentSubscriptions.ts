import { v } from 'convex/values';
import { internal } from './_generated/api';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import type { Doc } from './_generated/dataModel';
import { schedulePaymentEventRetry } from './paymentEvents';
import { fail } from './lib/errors';
import { queryMemberships } from './lib/membershipStorage';
import { grantOrderBenefits } from './lib/paymentBenefits';
import {
  calculateRenewalGraceEnd,
  cancellationPending,
  failedCurrentRenewal,
  renewalGraceDays,
} from './lib/paymentGrace';
import {
  accountBilling,
  paymentConnection,
  paymentEnvironmentKey,
  samePaymentProvider,
  sandboxEnvironmentKey,
} from './lib/paymentConfiguration';
import { paymentMoney, paymentProvider } from './lib/paymentSchema';
import {
  matchesUnproratedRenewalMoney,
  maximumDeferredChanges,
  nominalItemsTotal,
} from './lib/subscriptionChanges';

async function boundSubscription(
  ctx: QueryCtx | MutationCtx,
  provider: Doc<'paymentProviderEvents'>['provider'],
  subscriptionId: string,
) {
  if (
    !samePaymentProvider(
      provider,
      paymentConnection(paymentEnvironmentKey(provider.mode)),
    )
  )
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

async function renewalSourceOrders(
  ctx: QueryCtx | MutationCtx,
  subscription: Doc<'accountSubscriptions'>,
) {
  const scheduled = subscription.scheduledChangeOrderId
    ? await ctx.db.get(subscription.scheduledChangeOrderId)
    : null;
  if (
    scheduled &&
    (scheduled.subscriptionId !== subscription._id ||
      scheduled.funding.state !== 'scheduled' ||
      scheduled.subscriptionChange?.mode !== 'at_renewal' ||
      scheduled.subscriptionChange.renewalAt !== subscription.paidThroughAt)
  )
    return fail(
      'CONFLICT',
      'Scheduled change evidence does not match the renewal',
    );
  const applied =
    scheduled?.subscriptionChange?.claim?.state === 'resolved'
      ? scheduled
      : null;
  const deferredIds = subscription.deferredChangeOrderIds ?? [];
  if (
    deferredIds.length > maximumDeferredChanges ||
    new Set(deferredIds).size !== deferredIds.length
  )
    return fail('CONFLICT', 'Deferred change references need review');
  const deferred = await Promise.all(
    deferredIds.map(async (id) => {
      const order = await ctx.db.get(id);
      if (
        !order ||
        order.subscriptionId !== subscription._id ||
        order.kind !== 'subscription_change' ||
        order.funding.state !== 'deferred' ||
        order.funding.dueAt !== subscription.paidThroughAt ||
        !order.subscriptionChange?.deferredLineFingerprint ||
        order.subscriptionChange.deferredMinor !== order.funding.amountMinor
      )
        return fail(
          'CONFLICT',
          'Deferred charge evidence does not match the renewal',
        );
      return {
        orderId: order._id,
        allocatedMinor: order.funding.amountMinor,
        fingerprint: order.subscriptionChange.deferredLineFingerprint,
      };
    }),
  );
  const lines = deferred
    .flatMap((order) => JSON.parse(order.fingerprint) as string[])
    .sort();
  return { scheduled, applied, deferred, fingerprint: JSON.stringify(lines) };
}

export const renewalTarget = internalQuery({
  args: { subscriptionId: v.id('accountSubscriptions') },
  handler: async (ctx, { subscriptionId }) => {
    const subscription = await ctx.db.get(subscriptionId);
    if (!subscription) return null;
    const { applied, fingerprint } = await renewalSourceOrders(
      ctx,
      subscription,
    );
    return {
      items: applied?.items ?? subscription.effectiveItems,
      deferredLineFingerprint: fingerprint,
    };
  },
});

const renewalNoticeOrigin = 'https://tablecards-dev.tofler.app';

function renewalNoticeCaptureEnabled() {
  return (
    process.env.BFF_PADDLE_SANDBOX_RENEWAL_NOTICE_MODE === 'capture' &&
    process.env.BFF_CUSTOMER_AUTH_ISSUER === 'https://auth-dev.tofler.app'
  );
}

export const captureRenewalFailureNotice = internalMutation({
  args: {
    subscriptionId: v.id('accountSubscriptions'),
    coveredThroughAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, { subscriptionId, coveredThroughAt }) => {
    const subscription = await ctx.db.get(subscriptionId);
    const failure = subscription?.renewalFailure;
    if (
      !subscription ||
      failure?.coveredThroughAt !== coveredThroughAt ||
      failure.graceEndsAt === undefined ||
      failure.notice?.state !== 'queued' ||
      coveredThroughAt > Date.now()
    )
      return null;

    const recipientUserId = failure.notice.recipientUserId;
    const [environment, account, recipient, membership] = await Promise.all([
      ctx.db.get(subscription.environmentId),
      ctx.db.get(subscription.accountId),
      ctx.db.get(recipientUserId),
      queryMemberships(ctx, subscription.environmentId).then((query) =>
        query
          .withIndex('by_environment_account_user', (q) =>
            q
              .eq('environmentId', subscription.environmentId)
              .eq('accountId', subscription.accountId)
              .eq('userId', recipientUserId),
          )
          .unique(),
      ),
    ]);
    const providerBinding = account?.sandboxBilling?.providerBinding;
    const authorized =
      failedCurrentRenewal(subscription) &&
      renewalNoticeCaptureEnabled() &&
      environment?.key === sandboxEnvironmentKey &&
      environment.customerAuth?.transport.webOrigins.includes(
        renewalNoticeOrigin,
      ) &&
      subscription.binding.provider.connectionKey ===
        process.env.BFF_PADDLE_SANDBOX_CONNECTION &&
      account?.environmentId === subscription.environmentId &&
      account.ownerUserId === recipientUserId &&
      account.sandboxBilling?.contextKey === subscription.contextKey &&
      providerBinding !== undefined &&
      samePaymentProvider(
        providerBinding.provider,
        subscription.binding.provider,
      ) &&
      providerBinding.customerId === subscription.binding.customerId &&
      providerBinding.addressId === subscription.binding.addressId &&
      membership?.role === 'owner' &&
      recipient?.environmentId === subscription.environmentId &&
      recipient.isTestUser;
    // Capture only known synthetic addresses. There is no sender in this path.
    const address = authorized ? recipient.verifiedEmail : undefined;
    const deadline = new Date(failure.graceEndsAt);
    const notice =
      address &&
      address.length <= 254 &&
      /^[a-z0-9._+%-]+@[a-z0-9][a-z0-9.-]*\.invalid$/iu.test(address) &&
      Number.isFinite(deadline.valueOf())
        ? {
            state: 'captured' as const,
            recipientUserId,
            recipient: address,
            subject: 'Your TableCards subscription renewal payment failed',
            text: [
              'We could not collect your TableCards subscription renewal payment.',
              `To retry, sign in, select your workspace, and choose Retry renewal payment in Settings: ${renewalNoticeOrigin}/settings`,
              `If payment is still missing, access that depends on the subscription becomes limited at ${deadline.toISOString()} (UTC). New subscription AI credits require a successful payment.`,
            ].join('\n\n'),
            capturedAt: Date.now(),
          }
        : { state: 'suppressed' as const };
    await ctx.db.patch(subscriptionId, {
      renewalFailure: { ...failure, notice },
    });
    return null;
  },
});

export const recordFailedRenewal = internalMutation({
  args: {
    eventId: v.id('paymentProviderEvents'),
    subscriptionId: v.string(),
    customerId: v.string(),
    addressId: v.string(),
    billingStartsAt: v.number(),
    observedAt: v.number(),
    now: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const event = await ctx.db.get(args.eventId);
    if (
      !event ||
      event.traffic !== 'platform' ||
      event.kind !== 'transaction.payment_failed' ||
      (event.state !== 'received' && event.state !== 'unmatched')
    )
      return false;
    const subscription = await boundSubscription(
      ctx,
      event.provider,
      args.subscriptionId,
    );
    if (
      !subscription ||
      subscription.environmentId !== event.environmentId ||
      subscription.state !== 'active' ||
      subscription.binding.customerId !== args.customerId ||
      subscription.binding.addressId !== args.addressId
    )
      return false;
    if (args.billingStartsAt > subscription.paidThroughAt) return false;
    if (
      args.billingStartsAt === subscription.paidThroughAt &&
      subscription.cancellationAt === undefined &&
      subscription.nextBillingAt === subscription.paidThroughAt &&
      args.observedAt >= (subscription.renewalFailure?.occurredAt ?? 0)
    ) {
      const { paidThroughAt, renewalFailure } = subscription;
      const account = await ctx.db.get(subscription.accountId);
      const billing = account && accountBilling(account);
      if (
        !account ||
        account.environmentId !== subscription.environmentId ||
        billing?.contextKey !== subscription.contextKey
      )
        return false;
      const existingEpisode =
        renewalFailure?.coveredThroughAt === paidThroughAt
          ? renewalFailure
          : undefined;
      const queueNotice =
        event.provider.mode === 'sandbox' &&
        !existingEpisode &&
        renewalNoticeCaptureEnabled();
      const notice = queueNotice
        ? { state: 'queued' as const, recipientUserId: account.ownerUserId }
        : existingEpisode?.notice;
      await ctx.db.patch(subscription._id, {
        renewalFailure: {
          transactionId: event.providerObjectId,
          occurredAt: args.observedAt,
          coveredThroughAt: paidThroughAt,
          notice,
          graceEndsAt:
            existingEpisode?.graceEndsAt ??
            calculateRenewalGraceEnd(
              paidThroughAt,
              renewalGraceDays(
                billing.renewalGraceDays,
                undefined,
                event.provider.mode,
              ),
            ),
        },
        updatedAt: args.now,
      });
      if (queueNotice)
        await ctx.scheduler.runAt(
          Math.max(args.now, paidThroughAt),
          internal.paymentSubscriptions.captureRenewalFailureNotice,
          { subscriptionId: subscription._id, coveredThroughAt: paidThroughAt },
        );
    }
    await ctx.db.patch(event._id, {
      state: 'processed',
      nextAttemptAt: undefined,
      updatedAt: args.now,
    });
    return true;
  },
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
      const claim = subscription.cancellationClaim;
      const confirmedCancellationAt =
        args.cancellationAt ??
        (args.providerStatus === 'canceled'
          ? subscription.cancellationAt
          : undefined);
      if (args.providerStatus === 'canceled') {
        const { scheduled, deferred } = await renewalSourceOrders(
          ctx,
          subscription,
        );
        for (const prior of deferred)
          await ctx.db.patch(prior.orderId, {
            funding: {
              state: 'declined',
              reasonCode: 'subscription_canceled_before_deferred_collection',
            },
            updatedAt: args.now,
          });
        if (scheduled)
          await ctx.db.patch(scheduled._id, {
            state: 'cancelled',
            funding: {
              state: 'declined',
              reasonCode: 'subscription_canceled_before_change',
            },
            updatedAt: args.now,
          });
      }
      await ctx.db.patch(subscription._id, {
        lifecycleObservedAt: args.providerUpdatedAt,
        cancellationAt: confirmedCancellationAt,
        ...(claim &&
        cancellationPending(subscription) &&
        (confirmedCancellationAt === claim.expectedPaidThroughAt ||
          (args.providerStatus === 'canceled' &&
            args.providerUpdatedAt >= claim.expectedPaidThroughAt))
          ? { cancellationClaim: { ...claim, state: 'confirmed' as const } }
          : {}),
        ...(args.providerStatus === 'canceled'
          ? {
              state: 'ended' as const,
              scheduledChangeOrderId: undefined,
              deferredChangeOrderIds: undefined,
              renewalFailure: undefined,
            }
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
    deferredLineFingerprint: v.optional(v.string()),
    recurringMoney: v.optional(paymentMoney),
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
        (subscription.revision !== args.observedRevision ||
          subscription.activeChangeOrderId !== undefined))
    ) {
      const nextAttemptAt = await schedulePaymentEventRetry(
        ctx,
        event,
        args.now,
      );
      await ctx.db.patch(event._id, {
        state: nextAttemptAt !== undefined ? 'unmatched' : 'review',
        errorCode: 'renewal_predecessor_unresolved',
        nextAttemptAt,
        updatedAt: args.now,
      });
      return null;
    }

    const { scheduled, applied, deferred, fingerprint } =
      await renewalSourceOrders(ctx, subscription);
    const [account, offer] = await Promise.all([
      ctx.db.get(accountId),
      ctx.db.get(applied?.offerConfigId ?? subscription.effectiveOfferConfigId),
    ]);
    if (
      !account ||
      accountBilling(account)?.contextKey !== contextKey ||
      account.environmentId !== environmentId ||
      !offer ||
      offer.environmentId !== environmentId
    ) {
      return fail('CONFLICT', 'Renewal benefit scope is unavailable');
    }
    const deferredAmount = deferred.reduce(
      (sum, item) => sum + item.allocatedMinor,
      0,
    );
    const renewalAllocation = args.capturedMinor - deferredAmount;
    const recurringMoney = args.recurringMoney ?? args.money;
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
      renewalAllocation > 0 &&
      recurringMoney.totalMinor === renewalAllocation &&
      matchesUnproratedRenewalMoney(
        recurringMoney,
        nominalItemsTotal(applied?.items ?? subscription.effectiveItems),
      ) &&
      recurringMoney.currency === args.money.currency &&
      recurringMoney.taxBasis === args.money.taxBasis &&
      (args.deferredLineFingerprint ?? '[]') === fingerprint &&
      (!applied ||
        args.money.totalMinor === applied.subscriptionChange?.nextTotalMinor) &&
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
      items: applied?.items ?? subscription.effectiveItems,
      money: recurringMoney,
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
      allocations: [
        { orderId, allocatedMinor: renewalAllocation },
        ...deferred.map(({ orderId, allocatedMinor }) => ({
          orderId,
          allocatedMinor,
        })),
      ],
    });
    for (const prior of deferred)
      await ctx.db.patch(prior.orderId, {
        funding: {
          state: 'collected',
          paymentId,
          providerOccurredAt: args.capturedAt,
        },
        updatedAt: args.now,
      });
    if (scheduled)
      await ctx.db.patch(
        scheduled._id,
        applied
          ? {
              state: 'fulfilled',
              funding: { state: 'no_charge' },
              fulfilledAt: args.now,
              fulfillmentKey: transactionId,
              updatedAt: args.now,
            }
          : {
              state: 'reconciling',
              funding: {
                state: 'unknown',
                reasonCode: 'not_applied_before_renewal',
              },
              updatedAt: args.now,
            },
      );
    await ctx.db.patch(subscription._id, {
      periodStartAt: args.startsAt,
      paidThroughAt: args.endsAt,
      nextBillingAt: args.endsAt,
      renewalFailure: undefined,
      ...(subscription.cancellationClaim &&
      cancellationPending(subscription) &&
      subscription.cancellationClaim.expectedPaidThroughAt === args.startsAt
        ? {
            cancellationClaim: {
              ...subscription.cancellationClaim,
              state: 'rejected' as const,
            },
          }
        : {}),
      scheduledChangeOrderId: undefined,
      deferredChangeOrderIds: undefined,
      ...(applied
        ? {
            effectiveOfferConfigId: applied.offerConfigId,
            effectiveItems: applied.items,
          }
        : {}),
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
