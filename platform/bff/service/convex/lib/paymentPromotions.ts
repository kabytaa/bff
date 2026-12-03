import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { findAccessGrant } from '../productAccess';
import { fail } from './errors';

export type PromotionSelection = {
  kind: 'code' | 'link' | 'personal';
  value: string;
};
type ReadCtx = QueryCtx | MutationCtx;
type PromotionAccount = Pick<Doc<'accounts'>, '_id' | 'environmentId'>;
type PromotionOffer = Pick<
  Doc<'offerConfigs'>,
  'offerKey' | 'cadence' | 'currency'
>;
const unavailable = () =>
  fail(
    'VALIDATION_ERROR',
    'This promotion is unavailable for the selected offer or workspace',
  );

export function normalizePromotionCode(input: string): string {
  return input.trim().toUpperCase();
}

export async function accountHasPaid(ctx: ReadCtx, account: PromotionAccount) {
  const [collected, legacy] = await Promise.all([
    ctx.db
      .query('accountPayments')
      .withIndex('by_environment_account_context_state', (q) =>
        q
          .eq('environmentId', account.environmentId)
          .eq('accountId', account._id)
          .eq('contextKey', 'sandbox')
          .eq('state', 'collected'),
      )
      .first(),
    findAccessGrant(ctx, account.environmentId, account._id),
  ]);
  return collected !== null || legacy?.source === 'provider';
}

async function assertPromotionEligible(
  ctx: ReadCtx,
  input: {
    config: Doc<'discountConfigs'>;
    authorization: Doc<'accountCommercialAuthorizations'> | null;
    account: PromotionAccount;
    userId: Id<'businessUsers'>;
    offer: PromotionOffer;
    now: number;
  },
) {
  const { config, authorization, account, userId, offer, now } = input;
  if (
    config.environmentId !== account.environmentId ||
    !config.enabled ||
    now < config.validFrom ||
    now >= config.validBefore ||
    config.appliesTo !==
      (offer.cadence === 'monthly' ? 'first_bill' : 'this_order') ||
    !config.offerKeys.includes(offer.offerKey) ||
    (config.amount.kind === 'fixed' &&
      config.amount.currency !== offer.currency) ||
    (config.availability.kind === 'private') !== Boolean(authorization)
  )
    return unavailable();
  if (authorization) {
    if (
      authorization.environmentId !== account.environmentId ||
      authorization.accountId !== account._id ||
      authorization.contextKey !== 'sandbox' ||
      authorization.recipientUserId !== userId ||
      authorization.discountConfigId !== config._id ||
      now >= authorization.validBefore
    )
      return unavailable();
    for (const state of ['reserved', 'settled'] as const) {
      const claim = await ctx.db
        .query('accountDiscountRedemptions')
        .withIndex('by_authorization_state', (q) =>
          q.eq('authorizationId', authorization._id).eq('state', state),
        )
        .first();
      if (claim) return unavailable();
    }
  }
  if (config.neverPaidOnly && (await accountHasPaid(ctx, account)))
    return unavailable();

  let accountUses = 0;
  let globalUses = 0;
  for (const state of ['reserved', 'settled'] as const) {
    accountUses += (
      await ctx.db
        .query('accountDiscountRedemptions')
        .withIndex('by_environment_account_discount_state', (q) =>
          q
            .eq('environmentId', account.environmentId)
            .eq('accountId', account._id)
            .eq('contextKey', 'sandbox')
            .eq('discountKey', config.discountKey)
            .eq('state', state),
        )
        .take(config.maximumPerAccount)
    ).length;
    if (config.maximumRedemptions !== undefined) {
      globalUses += (
        await ctx.db
          .query('accountDiscountRedemptions')
          .withIndex('by_environment_discount_state', (q) =>
            q
              .eq('environmentId', account.environmentId)
              .eq('contextKey', 'sandbox')
              .eq('discountKey', config.discountKey)
              .eq('state', state),
          )
          .take(config.maximumRedemptions)
      ).length;
    }
  }
  if (
    accountUses >= config.maximumPerAccount ||
    (config.maximumRedemptions !== undefined &&
      globalUses >= config.maximumRedemptions)
  )
    return unavailable();
}

export async function resolveOrderPromotion(
  ctx: ReadCtx,
  input: {
    selection: PromotionSelection;
    account: PromotionAccount;
    userId: Id<'businessUsers'>;
    offer: PromotionOffer;
    now: number;
  },
): Promise<NonNullable<Doc<'accountOrders'>['promotion']>> {
  const { selection, account } = input;
  const authorization =
    selection.kind === 'link'
      ? await ctx.db
          .query('accountCommercialAuthorizations')
          .withIndex('by_environment_token_digest', (q) =>
            q
              .eq('environmentId', account.environmentId)
              .eq('tokenDigest', selection.value),
          )
          .unique()
      : selection.kind === 'personal'
        ? await ctx.db
            .query('accountCommercialAuthorizations')
            .withIndex('by_environment_account_context_discount', (q) =>
              q
                .eq('environmentId', account.environmentId)
                .eq('accountId', account._id)
                .eq('contextKey', 'sandbox')
                .eq('discountKey', selection.value),
            )
            .unique()
        : null;
  const config =
    selection.kind === 'code'
      ? await ctx.db
          .query('discountConfigs')
          .withIndex('by_environment_code_enabled', (q) =>
            q
              .eq('environmentId', account.environmentId)
              .eq('publicCode', normalizePromotionCode(selection.value))
              .eq('enabled', true),
          )
          .unique()
      : authorization
        ? await ctx.db.get(authorization.discountConfigId)
        : null;
  if (!config) return unavailable();
  await assertPromotionEligible(ctx, { ...input, config, authorization });
  return {
    discountConfigId: config._id,
    discountKey: config.discountKey,
    revision: config.revision,
    label: config.label,
    providerDiscountId: config.providerDiscountId,
    amount: config.amount,
    appliesTo: config.appliesTo,
    claimBefore: Math.min(
      config.validBefore,
      authorization?.validBefore ?? config.validBefore,
    ),
    ...(authorization ? { authorizationId: authorization._id } : {}),
  };
}

export async function matchesReservedPromotion(
  ctx: ReadCtx,
  order: Doc<'accountOrders'>,
  selection: PromotionSelection,
) {
  const promotion = order.promotion;
  if (!promotion) return false;
  if (selection.kind === 'personal') {
    return (
      Boolean(promotion.authorizationId) &&
      promotion.discountKey === selection.value
    );
  }
  if (selection.kind === 'link') {
    const authorization = promotion.authorizationId
      ? await ctx.db.get(promotion.authorizationId)
      : null;
    return (
      authorization?.accountId === order.accountId &&
      authorization.tokenDigest === selection.value
    );
  }
  const config = await ctx.db.get(promotion.discountConfigId);
  return (
    config?.availability.kind === 'public' &&
    config.publicCode === normalizePromotionCode(selection.value)
  );
}

export async function visibleAccountPromotion(
  ctx: ReadCtx,
  account: PromotionAccount,
  userId: Id<'businessUsers'>,
  offers: readonly PromotionOffer[],
  now: number,
) {
  const authorizations = await ctx.db
    .query('accountCommercialAuthorizations')
    .withIndex('by_environment_account_context_discount', (q) =>
      q
        .eq('environmentId', account.environmentId)
        .eq('accountId', account._id)
        .eq('contextKey', 'sandbox'),
    )
    .take(4);
  for (const authorization of authorizations) {
    const config = await ctx.db.get(authorization.discountConfigId);
    if (
      !config ||
      authorization.delivery !== 'fixture_capture' ||
      authorization.recipientUserId !== userId ||
      authorization.validBefore <= now
    )
      continue;
    const matches = offers.filter(
      (offer) =>
        config.offerKeys.includes(offer.offerKey) &&
        config.appliesTo ===
          (offer.cadence === 'monthly' ? 'first_bill' : 'this_order') &&
        (config.amount.kind !== 'fixed' ||
          config.amount.currency === offer.currency),
    );
    const first = matches[0];
    if (!first) continue;
    try {
      await assertPromotionEligible(ctx, {
        config,
        authorization,
        account,
        userId,
        offer: first,
        now,
      });
      return {
        key: config.discountKey,
        label: config.label,
        validBefore: Math.min(config.validBefore, authorization.validBefore),
        offers: matches.map((offer) => offer.offerKey),
      };
    } catch {
      // This issuance is not currently actionable for the workspace.
    }
  }
  return undefined;
}

export function exactPromotionAmount(order: {
  promotion?: Pick<NonNullable<Doc<'accountOrders'>['promotion']>, 'amount'>;
  money: Doc<'accountOrders'>['money'];
}) {
  const { promotion, money } = order;
  if (!promotion) return money.discountMinor === 0;
  if (money.discountMinor <= 0 || money.subtotalMinor <= money.discountMinor)
    return false;
  if (promotion.amount.kind === 'fixed') {
    return (
      money.taxBasis === 'exclusive' &&
      money.currency === promotion.amount.currency &&
      money.discountMinor === promotion.amount.amountMinor
    );
  }
  return (
    money.discountMinor ===
    Math.round((money.subtotalMinor * promotion.amount.basisPoints) / 10_000)
  );
}

export async function reserveOrderPromotion(
  ctx: MutationCtx,
  order: Doc<'accountOrders'>,
  offer: PromotionOffer,
  now: number,
) {
  const promotion = order.promotion;
  if (!promotion) return undefined;
  const config = await ctx.db.get(promotion.discountConfigId);
  const authorization = promotion.authorizationId
    ? await ctx.db.get(promotion.authorizationId)
    : null;
  if (
    !config ||
    config.revision !== promotion.revision ||
    config.providerDiscountId !== promotion.providerDiscountId ||
    Boolean(authorization) !== Boolean(promotion.authorizationId)
  )
    return unavailable();
  await assertPromotionEligible(ctx, {
    config,
    authorization,
    account: { _id: order.accountId, environmentId: order.environmentId },
    userId: order.ownerUserId,
    offer,
    now,
  });
  return await ctx.db.insert('accountDiscountRedemptions', {
    ...promotion,
    environmentId: order.environmentId,
    accountId: order.accountId,
    contextKey: order.contextKey,
    orderId: order._id,
    state: 'reserved',
    currency: order.money.currency,
    discountMinor: order.money.discountMinor,
    reservedAt: now,
  });
}

export async function updateOrderPromotion(
  ctx: MutationCtx,
  order: Doc<'accountOrders'>,
  state: 'settled' | 'released',
  now: number,
  subscriptionId?: Id<'accountSubscriptions'>,
) {
  if (!order.discountRedemptionId) return;
  const redemption = await ctx.db.get(order.discountRedemptionId);
  if (
    redemption?.orderId !== order._id ||
    redemption.accountId !== order.accountId ||
    redemption.environmentId !== order.environmentId ||
    redemption.contextKey !== order.contextKey ||
    redemption.state !== 'reserved'
  ) {
    return fail('CONFLICT', 'The promotion claim does not match the order');
  }
  await ctx.db.patch(
    redemption._id,
    state === 'settled'
      ? { state, settledAt: now, ...(subscriptionId ? { subscriptionId } : {}) }
      : { state, releasedAt: now },
  );
}
