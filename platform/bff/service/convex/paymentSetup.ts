import { MAX_ACCOUNT_SEAT_LIMIT, publicIdentifierSchema } from '@bff/contracts';
import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { requireOperator } from './lib/authorization';
import { fail } from './lib/errors';
import { rebuildBenefitSummary } from './lib/paymentBenefits';
import {
  samePaymentProvider,
  sandboxConnection,
  sandboxEnvironmentKey,
} from './lib/paymentConfiguration';
import { offerConfigFields, paymentProviderBinding } from './lib/paymentSchema';
import { testCheckoutAvailable } from './mockCheckout';
import { findAccessGrant } from './productAccess';

const businessKey = /^[a-z][a-z0-9_]{0,79}$/u;
const MAX_SOURCE_QUANTITY = 1_000_000;

async function getDevelopmentEnvironment(ctx: MutationCtx | QueryCtx) {
  const provider = sandboxConnection(sandboxEnvironmentKey);
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) => q.eq('key', sandboxEnvironmentKey))
    .unique();
  if (!environment?.customerAuth) {
    return fail(
      'CONFIGURATION_ERROR',
      'The development Business is not configured',
    );
  }
  return { provider, environment };
}

export const inspectSandboxAccount = query({
  args: { accountPublicId: v.string() },
  handler: async (ctx, { accountPublicId }) => {
    await requireOperator(ctx);
    const { environment } = await getDevelopmentEnvironment(ctx);
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id).eq('publicId', accountPublicId),
      )
      .unique();
    if (!account?.sandboxBilling)
      return fail('NOT_FOUND', 'Sandbox account was not found');
    const scope = {
      environmentId: environment._id,
      accountId: account._id,
      contextKey: 'sandbox' as const,
    };
    const [orders, payments, active, ended] = await Promise.all([
      ctx.db
        .query('accountOrders')
        .withIndex('by_environment_account_context_created_at', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId)
            .eq('contextKey', scope.contextKey),
        )
        .order('desc')
        .take(20),
      ctx.db
        .query('accountPayments')
        .withIndex('by_environment_account_context_created_at', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId)
            .eq('contextKey', scope.contextKey),
        )
        .order('desc')
        .take(20),
      ctx.db
        .query('accountSubscriptions')
        .withIndex('by_environment_account_context_state', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId)
            .eq('contextKey', scope.contextKey)
            .eq('state', 'active'),
        )
        .take(5),
      ctx.db
        .query('accountSubscriptions')
        .withIndex('by_environment_account_context_state', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId)
            .eq('contextKey', scope.contextKey)
            .eq('state', 'ended'),
        )
        .order('desc')
        .take(15),
    ]);
    return {
      accountPublicId,
      lane: account.sandboxBilling.lane,
      accessRevision: account.sandboxBilling.accessRevision,
      orders: orders.map((order) => ({
        orderId: order.publicId,
        state: order.state,
        funding: order.funding.state,
        mode: 'sandbox' as const,
        orderKind: order.kind,
        money: order.money,
        createdAt: order.createdAt,
        dispatchState: order.checkout?.claim.state,
      })),
      payments: payments.map((payment) => ({
        paymentId: payment.publicId,
        providerTransactionId: payment.providerTransactionId,
        amount: payment.money,
        state: payment.state,
        verification: payment.verification,
        allocatedOrderCount: payment.allocations.length,
        occurredAt: payment.providerOccurredAt,
      })),
      subscriptions: [...active, ...ended].map((subscription) => ({
        subscriptionId: subscription.publicId,
        providerSubscriptionId: subscription.providerSubscriptionId,
        state: subscription.state,
        paidThroughAt: subscription.paidThroughAt,
        nextBillingAt: subscription.nextBillingAt,
        cancellationAt: subscription.cancellationAt,
      })),
    };
  },
});

function boundedInteger(value: number, lower: number, upper: number) {
  return Number.isSafeInteger(value) && value >= lower && value <= upper;
}

function validOffer(
  input: Omit<
    Doc<'offerConfigs'>,
    | '_id'
    | '_creationTime'
    | 'provider'
    | 'environmentId'
    | 'enabled'
    | 'createdAt'
    | 'updatedAt'
  >,
) {
  if (
    !businessKey.test(input.offerKey) ||
    !boundedInteger(input.revision, 1, 100_000) ||
    !/^[A-Z]{3}$/u.test(input.currency) ||
    !input.label.trim() ||
    input.label.length > 120 ||
    !input.termsVersion.trim() ||
    input.termsVersion.length > 128 ||
    !/^[a-f0-9]{64}$/u.test(input.termsDigest) ||
    input.items.length === 0 ||
    input.items.length > 8 ||
    new Set(input.items.map((item) => item.key)).size !== input.items.length ||
    new Set(input.items.map((item) => item.providerPriceId)).size !==
      input.items.length
  ) {
    return false;
  }
  return input.items.every(
    (item) =>
      businessKey.test(item.key) &&
      item.label.trim() &&
      item.label.length <= 120 &&
      /^pri_[a-z0-9]{26}$/u.test(item.providerPriceId) &&
      boundedInteger(item.minQuantity, 1, MAX_SOURCE_QUANTITY) &&
      boundedInteger(item.maxQuantity, item.minQuantity, MAX_SOURCE_QUANTITY) &&
      boundedInteger(item.unitAmountMinor, 1, MAX_SOURCE_QUANTITY) &&
      item.benefits.length <= 12 &&
      new Set(item.benefits.map((benefit) => benefit.capability.key)).size ===
        item.benefits.length &&
      item.benefits.every(
        (benefit) =>
          businessKey.test(benefit.capability.key) &&
          boundedInteger(benefit.quantity, 1, MAX_SOURCE_QUANTITY) &&
          (benefit.capability.behavior !== 'permission' ||
            benefit.quantity === 1) &&
          (benefit.interval.kind !== 'fixed_days' ||
            boundedInteger(benefit.interval.days, 1, 365)) &&
          (benefit.interval.kind !== 'funded_period' ||
            input.cadence === 'monthly') &&
          (input.cadence !== 'monthly' ||
            benefit.interval.kind === 'funded_period'),
      ),
  );
}

export const publishOffer = mutation({
  args: {
    offerKey: offerConfigFields.offerKey,
    revision: offerConfigFields.revision,
    label: offerConfigFields.label,
    cadence: offerConfigFields.cadence,
    currency: offerConfigFields.currency,
    items: offerConfigFields.items,
    termsVersion: offerConfigFields.termsVersion,
    termsDigest: offerConfigFields.termsDigest,
    expectedActiveRevision: v.union(v.number(), v.null()),
  },
  returns: v.id('offerConfigs'),
  handler: async (ctx, { expectedActiveRevision, ...offer }) => {
    await requireOperator(ctx);
    const { environment, provider } = await getDevelopmentEnvironment(ctx);
    if (!validOffer(offer))
      return fail('VALIDATION_ERROR', 'The Sandbox offer is invalid');
    const previous = await ctx.db
      .query('offerConfigs')
      .withIndex('by_environment_offer_enabled', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('offerKey', offer.offerKey)
          .eq('enabled', true),
      )
      .unique();
    if (
      expectedActiveRevision !== (previous?.revision ?? null) ||
      offer.revision !== (previous?.revision ?? 0) + 1
    ) {
      return fail('CONFLICT', 'Sandbox offer publication changed');
    }
    const now = Date.now();
    if (previous)
      await ctx.db.patch(previous._id, { enabled: false, updatedAt: now });
    return await ctx.db.insert('offerConfigs', {
      ...offer,
      environmentId: environment._id,
      provider,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const optInSandboxAccount = mutation({
  args: {
    accountPublicId: v.string(),
    binding: paymentProviderBinding,
  },
  returns: v.null(),
  handler: async (ctx, { accountPublicId, binding }) => {
    await requireOperator(ctx);
    const { environment, provider } = await getDevelopmentEnvironment(ctx);
    if (
      !samePaymentProvider(provider, binding.provider) ||
      !/^ctm_[a-z0-9]{26}$/u.test(binding.customerId) ||
      !/^add_[a-z0-9]{26}$/u.test(binding.addressId) ||
      !publicIdentifierSchema.safeParse(accountPublicId).success
    ) {
      return fail('VALIDATION_ERROR', 'The Sandbox account binding is invalid');
    }
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id).eq('publicId', accountPublicId),
      )
      .unique();
    if (!account) return fail('NOT_FOUND', 'Account was not found');
    if (account.sandboxBilling) {
      const current = account.sandboxBilling.providerBinding;
      if (
        account.sandboxBilling.lane === 'active' &&
        current?.customerId === binding.customerId &&
        current.addressId === binding.addressId &&
        samePaymentProvider(current.provider, provider)
      )
        return null;
      return fail(
        'CONFLICT',
        'The account is already assigned to Sandbox billing',
      );
    }
    const user = await ctx.db.get(account.ownerUserId);
    const membership = await ctx.db
      .query('memberships')
      .withIndex('by_environment_account_user', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('accountId', account._id)
          .eq('userId', account.ownerUserId),
      )
      .unique();
    if (
      !user ||
      !membership ||
      account.activeMembershipCount > MAX_ACCOUNT_SEAT_LIMIT ||
      !(await testCheckoutAvailable(ctx, {
        environment,
        account,
        user,
        membership,
      }))
    ) {
      return fail(
        'FORBIDDEN',
        'Sandbox billing requires a test Owner and all-test account',
      );
    }

    const [grant, checkouts, buckets, holds] = await Promise.all([
      findAccessGrant(ctx, environment._id, account._id),
      ctx.db
        .query('checkoutAttempts')
        .withIndex('by_environment_account_idempotency', (q) =>
          q.eq('environmentId', environment._id).eq('accountId', account._id),
        )
        .take(51),
      ctx.db
        .query('accountUnitBuckets')
        .withIndex('by_environment_account', (q) =>
          q.eq('environmentId', environment._id).eq('accountId', account._id),
        )
        .take(13),
      ctx.db
        .query('accountUnitReservations')
        .withIndex('by_environment_account_idempotency', (q) =>
          q.eq('environmentId', environment._id).eq('accountId', account._id),
        )
        .take(101),
    ]);
    const now = Date.now();
    if (
      !grant ||
      grant.source !== 'default' ||
      grant.offerKey !== 'free' ||
      account.policyOverrides ||
      checkouts.length > 50 ||
      buckets.length > 12 ||
      holds.length > 100 ||
      checkouts.some((attempt) => attempt.status === 'pending') ||
      holds.some((hold) => hold.state === 'reserved') ||
      grant.featureFlags.length +
        grant.numericLimits.length +
        grant.unitGrants.length >
        36 ||
      grant.unitGrants.some(
        (unit) =>
          unit.renewal !== undefined ||
          unit.periodKey !== 'welcome-lifetime-v1',
      ) ||
      buckets.some(
        (bucket) =>
          bucket.reserved !== 0 ||
          !boundedInteger(bucket.consumed, 0, bucket.allowance) ||
          !grant.unitGrants.some(
            (unit) =>
              unit.unitType === bucket.unitType &&
              unit.periodKey === bucket.periodKey &&
              unit.allowance === bucket.allowance,
          ),
      )
    ) {
      return fail(
        'CONFLICT',
        'This account needs a clean default-access baseline',
      );
    }
    const benefits = [
      ...grant.featureFlags
        .filter((flag) => flag.enabled)
        .map((flag) => ({
          key: flag.key,
          behavior: 'permission' as const,
          quantity: 1,
        })),
      ...grant.numericLimits.map((limit) => ({
        key: limit.key,
        behavior: 'capacity' as const,
        quantity: limit.value,
      })),
      ...grant.unitGrants.map((unit) => ({
        key: unit.unitType,
        behavior: 'consumable' as const,
        quantity: unit.allowance,
      })),
    ];
    if (
      benefits.some(
        (benefit) =>
          !businessKey.test(benefit.key) ||
          !boundedInteger(benefit.quantity, 0, MAX_SOURCE_QUANTITY),
      ) ||
      new Set(benefits.map((benefit) => benefit.key)).size !== benefits.length
    ) {
      return fail('CONFLICT', 'The default benefit baseline needs review');
    }
    const scope = {
      environmentId: environment._id,
      accountId: account._id,
      contextKey: 'sandbox' as const,
    };
    await ctx.db.patch(account._id, {
      sandboxBilling: {
        contextKey: 'sandbox',
        lane: 'active',
        accessRevision: 1,
        providerBinding: binding,
        updatedAt: now,
      },
    });
    for (const { key, behavior, quantity } of benefits) {
      const bucket =
        behavior === 'consumable'
          ? buckets.find((row) => row.unitType === key)
          : undefined;
      const consumed = bucket?.consumed ?? 0;
      const effectKey = `opening:${grant._id}:${key}`;
      const benefitId = await ctx.db.insert('accountBenefits', {
        ...scope,
        effectKey,
        capability: { key, behavior },
        scope: { kind: 'account' },
        scopeKey: 'account',
        quantity,
        source: {
          kind: 'legacy_default',
          grantId: grant._id,
          occurrenceKey: 'default_opening',
          ...(bucket ? { bucketId: bucket._id } : {}),
        },
        effectiveAt: grant.effectiveAt,
        priority: 100,
        ...(behavior === 'consumable'
          ? { counters: { consumed, reserved: 0 } }
          : {}),
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert('accountBenefitTransactions', {
        ...scope,
        recordType: 'effect',
        effectKey,
        benefitId,
        kind: 'opening',
        availableDelta: quantity - consumed,
        reservedDelta: 0,
        consumedDelta: consumed,
        occurredAt: now,
        createdAt: now,
        updatedAt: now,
      });
    }
    await rebuildBenefitSummary(ctx, {
      ...scope,
      scope: { kind: 'account' },
      now,
    });
    return null;
  },
});

export const closeSandboxIntake = mutation({
  args: { accountPublicId: v.string() },
  returns: v.null(),
  handler: async (ctx, { accountPublicId }) => {
    await requireOperator(ctx);
    const { environment } = await getDevelopmentEnvironment(ctx);
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id).eq('publicId', accountPublicId),
      )
      .unique();
    if (!account?.sandboxBilling)
      return fail('NOT_FOUND', 'Sandbox account was not found');
    await ctx.db.patch(account._id, {
      sandboxBilling: {
        ...account.sandboxBilling,
        lane: 'intake_closed',
        updatedAt: Date.now(),
      },
    });
    return null;
  },
});
