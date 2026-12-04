import { queryMemberships } from './lib/membershipStorage';
import { MAX_ACCOUNT_SEAT_LIMIT, publicIdentifierSchema } from '@bff/contracts';
import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { requireOperator } from './lib/authorization';
import { fail } from './lib/errors';
import { rebuildBenefitSummary } from './lib/paymentBenefits';
import {
  accountBilling,
  activePaymentConnection,
  paymentEnvironmentKey,
  samePaymentProvider,
  sandboxConnection,
  sandboxEnvironmentKey,
} from './lib/paymentConfiguration';
import { offerConfigFields, paymentProviderBinding } from './lib/paymentSchema';
import { discountConfigInput } from './lib/paymentPromotionSchema';
import {
  accountHasPaid,
  activeReturningPromotion,
  issuedPromotionActionable,
  normalizePromotionCode,
} from './lib/paymentPromotions';
import { testCheckoutAvailable } from './mockCheckout';
import {
  canSetUpLiveBilling,
  requireSandboxOwner,
  verifySession,
} from './paymentOrders';
import {
  accountContextArgs,
  findAccessGrant,
  resolveAccountContext,
} from './productAccess';

const businessKey = /^[a-z][a-z0-9_]{0,79}$/u;
const MAX_SOURCE_QUANTITY = 1_000_000;
const DAY_MILLISECONDS = 86_400_000;
const liveAddressRetryDelay = 2 * 60_000;

async function getPaymentEnvironment(
  ctx: MutationCtx | QueryCtx,
  sandboxOnly = false,
) {
  const provider = sandboxOnly
    ? sandboxConnection(sandboxEnvironmentKey)
    : activePaymentConnection();
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) =>
      q.eq('key', paymentEnvironmentKey(provider.mode)),
    )
    .unique();
  if (!environment?.customerAuth) {
    return fail(
      'CONFIGURATION_ERROR',
      'The payment Business is not configured',
    );
  }
  return { provider, environment };
}

export const inspectSandboxAccount = query({
  args: { accountPublicId: v.string() },
  handler: async (ctx, { accountPublicId }) => {
    await requireOperator(ctx);
    const { environment } = await getPaymentEnvironment(ctx, true);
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
    const [orders, payments, active, ended, operations] = await Promise.all([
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
      ctx.db
        .query('accountOperations')
        .withIndex('by_environment_account_created_at', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId),
        )
        .order('desc')
        .take(20),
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
        adjustments: payment.adjustments?.map((adjustment) => ({
          state: adjustment.state,
          amountMinor: adjustment.amountMinor,
          providerAdjustmentId: adjustment.providerAdjustmentId,
          observedAt: adjustment.observedAt,
        })),
        adjustmentEvidence: payment.adjustmentEvidence,
      })),
      operations: operations.map((operation) => ({
        operationId: operation.publicId,
        kind: operation.kind,
        state: operation.state,
        amountMinor: operation.proposal.amountMinor,
        currency: operation.proposal.currency,
        createdAt: operation.createdAt,
        approvedAt: operation.approvedAt,
        updatedAt: operation.updatedAt,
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
    !input.items.some((item) => item.minQuantity > 0) ||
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
      boundedInteger(
        item.minQuantity,
        input.cadence === 'monthly' ? 0 : 1,
        MAX_SOURCE_QUANTITY,
      ) &&
      boundedInteger(
        item.maxQuantity,
        Math.max(item.minQuantity, 1),
        MAX_SOURCE_QUANTITY,
      ) &&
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
    const { environment, provider } = await getPaymentEnvironment(ctx);
    if (!validOffer(offer))
      return fail('VALIDATION_ERROR', 'The offer is invalid');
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
      return fail('CONFLICT', 'Offer publication changed');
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

export const publishDiscount = mutation({
  args: {
    ...discountConfigInput,
    expectedActiveRevision: v.union(v.number(), v.null()),
  },
  returns: v.id('discountConfigs'),
  handler: async (ctx, { expectedActiveRevision, ...discount }) => {
    await requireOperator(ctx);
    const { environment } = await getPaymentEnvironment(ctx);
    const now = Date.now();
    const rule = discount.returningAccountRule;
    if (rule) {
      if (
        discount.availability.kind !== 'private' ||
        !discount.neverPaidOnly ||
        !boundedInteger(rule.waitDays, 1, 365) ||
        !boundedInteger(rule.claimDays, 1, 7) ||
        (rule.reminderLeadHours !== undefined &&
          !boundedInteger(rule.reminderLeadHours, 24, 48))
      ) {
        return fail(
          'VALIDATION_ERROR',
          'The returning-account promotion rule is invalid',
        );
      }
      const active = await activeReturningPromotion(ctx, environment._id);
      if (active && active.discountKey !== discount.discountKey)
        return fail('CONFLICT', 'One returning-account rule is already active');
    }
    const publicCode =
      discount.availability.kind === 'public'
        ? normalizePromotionCode(discount.availability.code)
        : undefined;
    const amountIsSupported =
      discount.amount.kind === 'fixed'
        ? boundedInteger(discount.amount.amountMinor, 1, 100_000) &&
          /^[A-Z]{3}$/u.test(discount.amount.currency)
        : boundedInteger(discount.amount.basisPoints, 1, 9_999);
    if (
      !businessKey.test(discount.discountKey) ||
      discount.discountKey.length > 64 ||
      !boundedInteger(discount.revision, 1, 100_000) ||
      !discount.label.trim() ||
      discount.label.length > 120 ||
      !/^dsc_[a-z\d]{26}$/u.test(discount.providerDiscountId) ||
      !amountIsSupported ||
      discount.offerKeys.length < 1 ||
      discount.offerKeys.length > 8 ||
      new Set(discount.offerKeys).size !== discount.offerKeys.length ||
      !discount.offerKeys.every((key) => businessKey.test(key)) ||
      !boundedInteger(discount.maximumPerAccount, 1, 100) ||
      (discount.maximumRedemptions !== undefined &&
        !boundedInteger(discount.maximumRedemptions, 1, 1_000)) ||
      !Number.isSafeInteger(discount.validFrom) ||
      discount.validFrom < 0 ||
      !Number.isSafeInteger(discount.validBefore) ||
      discount.validBefore <= Math.max(now, discount.validFrom) ||
      (publicCode !== undefined && !/^[A-Z0-9_-]{3,48}$/u.test(publicCode))
    ) {
      return fail('VALIDATION_ERROR', 'The promotion settings are unsupported');
    }
    for (const offerKey of discount.offerKeys) {
      const offer = await ctx.db
        .query('offerConfigs')
        .withIndex('by_environment_offer_enabled', (q) =>
          q
            .eq('environmentId', environment._id)
            .eq('offerKey', offerKey)
            .eq('enabled', true),
        )
        .unique();
      if (
        !offer ||
        offer.items.length !== 1 ||
        offer.items[0]?.minQuantity !== 1 ||
        offer.items[0]?.maxQuantity !== 1 ||
        (offer.cadence === 'monthly') !==
          (discount.appliesTo === 'first_bill') ||
        (discount.amount.kind === 'fixed' &&
          (discount.amount.currency !== offer.currency ||
            discount.amount.amountMinor >= offer.items[0].unitAmountMinor))
      ) {
        return fail(
          'VALIDATION_ERROR',
          'Only positive single-item promotion quotes are supported',
        );
      }
    }
    const previous = await ctx.db
      .query('discountConfigs')
      .withIndex('by_environment_discount_enabled', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('discountKey', discount.discountKey)
          .eq('enabled', true),
      )
      .unique();
    const sameCode = publicCode
      ? await ctx.db
          .query('discountConfigs')
          .withIndex('by_environment_code_enabled', (q) =>
            q
              .eq('environmentId', environment._id)
              .eq('publicCode', publicCode)
              .eq('enabled', true),
          )
          .unique()
      : null;
    if (
      (sameCode && sameCode._id !== previous?._id) ||
      expectedActiveRevision !== (previous?.revision ?? null) ||
      discount.revision !== (previous?.revision ?? 0) + 1
    ) {
      return fail('CONFLICT', 'Promotion publication changed');
    }
    if (previous)
      await ctx.db.patch(previous._id, { enabled: false, updatedAt: now });
    return await ctx.db.insert('discountConfigs', {
      ...discount,
      environmentId: environment._id,
      enabled: true,
      ...(publicCode
        ? {
            publicCode,
            availability: { kind: 'public' as const, code: publicCode },
          }
        : {}),
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const issuePrivateOffer = mutation({
  args: {
    accountPublicId: v.string(),
    discountConfigId: v.id('discountConfigs'),
    tokenDigest: v.string(),
    claimDays: v.number(),
    delivery: v.union(v.literal('operator'), v.literal('fixture_capture')),
    activationDelayDays: v.optional(v.number()),
  },
  returns: v.object({
    id: v.id('accountCommercialAuthorizations'),
    validBefore: v.number(),
  }),
  handler: async (ctx, args) => {
    await requireOperator(ctx);
    const { environment, provider } = await getPaymentEnvironment(ctx);
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('publicId', args.accountPublicId),
      )
      .unique();
    const config = await ctx.db.get(args.discountConfigId);
    const owner = account ? await ctx.db.get(account.ownerUserId) : null;
    const now = Date.now();
    if (
      !account ||
      !owner ||
      (provider.mode === 'sandbox'
        ? accountBilling(account)?.lane !== 'active' ||
          owner.isTestUser !== true
        : owner.isTestUser === true) ||
      !config ||
      config.environmentId !== environment._id ||
      !config.enabled ||
      config.availability.kind !== 'private' ||
      now < config.validFrom ||
      now >= config.validBefore ||
      !boundedInteger(args.claimDays, 1, 7) ||
      !/^[A-Za-z0-9_-]{43}$/u.test(args.tokenDigest) ||
      (config.neverPaidOnly && (await accountHasPaid(ctx, account)))
    ) {
      return fail(
        'VALIDATION_ERROR',
        'Private offer is unavailable for this workspace',
      );
    }
    if (
      args.delivery === 'fixture_capture' &&
      (provider.mode !== 'sandbox' ||
        !config.neverPaidOnly ||
        args.activationDelayDays === undefined ||
        !boundedInteger(args.activationDelayDays, 1, 365) ||
        account._creationTime + args.activationDelayDays * DAY_MILLISECONDS >
          now)
    ) {
      return fail(
        'VALIDATION_ERROR',
        'The account has not reached the configured activation delay',
      );
    }
    const scope = {
      environmentId: environment._id,
      accountId: account._id,
      contextKey: provider.mode,
    };
    const prior = await ctx.db
      .query('accountCommercialAuthorizations')
      .withIndex('by_environment_account_context_discount', (q) =>
        q
          .eq('environmentId', scope.environmentId)
          .eq('accountId', scope.accountId)
          .eq('contextKey', scope.contextKey)
          .eq('discountKey', config.discountKey),
      )
      .first();
    const duplicateToken = await ctx.db
      .query('accountCommercialAuthorizations')
      .withIndex('by_environment_token_digest', (q) =>
        q
          .eq('environmentId', scope.environmentId)
          .eq('tokenDigest', args.tokenDigest),
      )
      .first();
    if (prior || duplicateToken)
      return fail('CONFLICT', 'A private offer was already issued');
    const validBefore = Math.min(
      config.validBefore,
      now + args.claimDays * DAY_MILLISECONDS,
    );
    const id = await ctx.db.insert('accountCommercialAuthorizations', {
      ...scope,
      discountConfigId: config._id,
      discountKey: config.discountKey,
      recipientUserId: owner._id,
      tokenDigest: args.tokenDigest,
      issuedAt: now,
      validBefore,
      delivery: args.delivery,
      ...(args.delivery === 'fixture_capture' &&
      validBefore - now > DAY_MILLISECONDS
        ? { reminderDueAt: validBefore - DAY_MILLISECONDS }
        : {}),
    });
    return { id, validBefore };
  },
});

async function captureDueReminder(
  ctx: MutationCtx,
  authorizationId: Id<'accountCommercialAuthorizations'>,
) {
  const { environment, provider } = await getPaymentEnvironment(ctx);
  const record = await ctx.db.get(authorizationId);
  const now = Date.now();
  if (
    provider.mode !== 'sandbox' ||
    !record ||
    record.environmentId !== environment._id ||
    record.delivery !== 'fixture_capture' ||
    record.reminderDueAt === undefined ||
    now < record.reminderDueAt ||
    now >= record.validBefore ||
    record.reminderOptedOutAt !== undefined ||
    record.reminderCapturedAt !== undefined
  )
    return false;
  const account = await ctx.db.get(record.accountId);
  const config = await ctx.db.get(record.discountConfigId);
  const recipient = await ctx.db.get(record.recipientUserId);
  if (
    !account ||
    account.sandboxBilling?.lane !== 'active' ||
    !config?.enabled ||
    config.environmentId !== environment._id ||
    account.ownerUserId !== record.recipientUserId ||
    recipient?.isTestUser !== true
  )
    return false;
  const membership = await (
    await queryMemberships(ctx, environment._id)
  )
    .withIndex('by_environment_account_user', (q) =>
      q
        .eq('environmentId', environment._id)
        .eq('accountId', account._id)
        .eq('userId', recipient._id),
    )
    .unique();
  if (
    !membership ||
    account.environmentId !== environment._id ||
    recipient.environmentId !== environment._id
  )
    return false;
  try {
    await requireSandboxOwner(
      ctx,
      { account, environment, user: recipient, membership },
      true,
    );
  } catch {
    return false;
  }
  if (!(await issuedPromotionActionable(ctx, config, record, account, now)))
    return false;
  await ctx.db.patch(record._id, { reminderCapturedAt: now });
  return true;
}

export const capturePrivateOfferReminder = mutation({
  args: { authorizationId: v.id('accountCommercialAuthorizations') },
  returns: v.boolean(),
  handler: async (ctx, { authorizationId }) => {
    await requireOperator(ctx);
    return await captureDueReminder(ctx, authorizationId);
  },
});

export const captureScheduledPromotionReminder = internalMutation({
  args: { authorizationId: v.id('accountCommercialAuthorizations') },
  returns: v.boolean(),
  handler: async (ctx, { authorizationId }) =>
    await captureDueReminder(ctx, authorizationId),
});

export const optInSandboxAccount = mutation({
  args: {
    accountPublicId: v.string(),
    binding: paymentProviderBinding,
  },
  returns: v.null(),
  handler: async (ctx, { accountPublicId, binding }) => {
    await requireOperator(ctx);
    const { environment, provider } = await getPaymentEnvironment(ctx, true);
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
    const membership = await (
      await queryMemberships(ctx, environment._id)
    )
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

    await openProviderBilling(ctx, environment, account, binding);
    return null;
  },
});

async function openProviderBilling(
  ctx: MutationCtx,
  environment: Doc<'businessEnvironments'>,
  account: Doc<'accounts'>,
  binding: {
    provider: ReturnType<typeof activePaymentConnection>;
    customerId: string;
    addressId: string;
  },
) {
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
        unit.renewal !== undefined || unit.periodKey !== 'welcome-lifetime-v1',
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
    contextKey: binding.provider.mode,
  };
  const lane = {
    lane: 'active' as const,
    accessRevision: 1,
    providerBinding: binding,
    updatedAt: now,
  };
  await ctx.db.patch(
    account._id,
    scope.contextKey === 'live'
      ? { liveBilling: { ...lane, contextKey: 'live' } }
      : { sandboxBilling: { ...lane, contextKey: 'sandbox' } },
  );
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
}

const liveSetupScope = {
  ...accountContextArgs,
  sessionPublicId: v.string(),
  now: v.number(),
};

export const liveBillingSetup = internalQuery({
  args: liveSetupScope,
  handler: async (ctx, args) => {
    const context = await resolveAccountContext(ctx, args);
    await verifySession(ctx, context, args.sessionPublicId, args.now);
    if (
      context.membership.role !== 'owner' ||
      context.account.ownerUserId !== context.user._id ||
      context.user.isTestUser === true
    )
      return fail('FORBIDDEN', 'You cannot set up billing for this workspace');
    if (!canSetUpLiveBilling(context)) return null;
    return {
      accountId: context.account.publicId,
      email: context.user.verifiedEmail,
    };
  },
});

export const claimLiveBillingAddress = internalMutation({
  args: { ...liveSetupScope, addressKey: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { addressKey, ...scope }) => {
    const context = await resolveAccountContext(ctx, scope);
    await verifySession(ctx, context, scope.sessionPublicId, scope.now);
    const prior = context.account.liveBillingAddressClaim;
    if (
      !canSetUpLiveBilling(context) ||
      (prior && scope.now - prior.claimedAt < liveAddressRetryDelay)
    )
      return false;
    await ctx.db.patch(context.account._id, {
      liveBillingAddressClaim: { addressKey, claimedAt: scope.now },
    });
    return true;
  },
});

export const releaseLiveBillingAddress = internalMutation({
  args: { ...liveSetupScope, addressKey: v.string() },
  returns: v.null(),
  handler: async (ctx, { addressKey, ...scope }) => {
    const context = await resolveAccountContext(ctx, scope);
    const claim = context.account.liveBillingAddressClaim;
    if (
      claim?.addressKey === addressKey &&
      claim.claimedAt === scope.now &&
      !context.account.liveBilling
    )
      await ctx.db.patch(context.account._id, {
        liveBillingAddressClaim: undefined,
      });
    return null;
  },
});

export const attachLiveBilling = internalMutation({
  args: {
    ...liveSetupScope,
    addressKey: v.string(),
    binding: paymentProviderBinding,
  },
  returns: v.null(),
  handler: async (ctx, { addressKey, binding, ...scope }) => {
    const context = await resolveAccountContext(ctx, scope);
    await verifySession(ctx, context, scope.sessionPublicId, scope.now);
    const provider = activePaymentConnection();
    if (
      provider.mode !== 'live' ||
      !samePaymentProvider(provider, binding.provider)
    )
      return fail('FORBIDDEN', 'The payment connection is unavailable');
    if (!canSetUpLiveBilling(context)) {
      const current = accountBilling(context.account)?.providerBinding;
      if (
        context.membership.role === 'owner' &&
        context.account.ownerUserId === context.user._id &&
        context.user.isTestUser !== true &&
        current?.customerId === binding.customerId &&
        current.addressId === binding.addressId &&
        samePaymentProvider(current.provider, provider)
      )
        return null;
      return fail('CONFLICT', 'Billing setup changed. Refresh and try again.');
    }
    if (
      context.account.liveBillingAddressClaim &&
      context.account.liveBillingAddressClaim.addressKey !== addressKey
    )
      return fail('CONFLICT', 'Another billing location is being verified');
    await openProviderBilling(
      ctx,
      context.environment,
      context.account,
      binding,
    );
    await ctx.db.patch(context.account._id, {
      liveBillingAddressClaim: undefined,
    });
    return null;
  },
});

export const closeSandboxIntake = mutation({
  args: { accountPublicId: v.string() },
  returns: v.null(),
  handler: async (ctx, { accountPublicId }) => {
    await requireOperator(ctx);
    const { environment } = await getPaymentEnvironment(ctx, true);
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
