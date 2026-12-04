import { defineTable } from 'convex/server';
import { v } from 'convex/values';

const environmentId = v.id('businessEnvironments');
const accountId = v.id('accounts');
const contextKey = v.union(v.literal('sandbox'), v.literal('live'));
const accountScope = { environmentId, accountId, contextKey };

export const promotionAmount = v.union(
  v.object({ kind: v.literal('percent'), basisPoints: v.number() }),
  v.object({
    kind: v.literal('fixed'),
    currency: v.string(),
    amountMinor: v.number(),
  }),
);

export const commercialPromotionFacts = {
  discountKey: v.string(),
  revision: v.number(),
  label: v.string(),
  providerDiscountId: v.string(),
  appliesTo: v.union(v.literal('this_order'), v.literal('first_bill')),
  amount: promotionAmount,
};

export const orderPromotion = v.object({
  ...commercialPromotionFacts,
  discountConfigId: v.id('discountConfigs'),
  authorizationId: v.optional(v.id('accountCommercialAuthorizations')),
  claimBefore: v.number(),
});

export const promotionRedemptionId = v.id('accountDiscountRedemptions');

export const discountConfigInput = {
  ...commercialPromotionFacts,
  availability: v.union(
    v.object({ kind: v.literal('public'), code: v.string() }),
    v.object({ kind: v.literal('private') }),
  ),
  offerKeys: v.array(v.string()),
  neverPaidOnly: v.boolean(),
  maximumPerAccount: v.number(),
  maximumRedemptions: v.optional(v.number()),
  validFrom: v.number(),
  validBefore: v.number(),
  returningAccountRule: v.optional(
    v.object({
      waitDays: v.number(),
      claimDays: v.number(),
      reminderLeadHours: v.optional(v.number()),
    }),
  ),
};

export const paymentPromotionTables = {
  discountConfigs: defineTable({
    ...discountConfigInput,
    environmentId,
    enabled: v.boolean(),
    publicCode: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index('by_environment_discount_enabled', [
      'environmentId',
      'discountKey',
      'enabled',
    ])
    .index('by_environment_code_enabled', [
      'environmentId',
      'publicCode',
      'enabled',
    ])
    .index('by_environment_enabled_returning_wait', [
      'environmentId',
      'enabled',
      'returningAccountRule.waitDays',
    ]),

  accountCommercialAuthorizations: defineTable({
    ...accountScope,
    discountConfigId: v.id('discountConfigs'),
    discountKey: v.string(),
    recipientUserId: v.id('businessUsers'),
    tokenDigest: v.optional(v.string()),
    issuedAt: v.number(),
    validBefore: v.number(),
    delivery: v.union(
      v.literal('operator'),
      v.literal('fixture_capture'),
      v.literal('in_app'),
    ),
    reminderDueAt: v.optional(v.number()),
    reminderCapturedAt: v.optional(v.number()),
    reminderOptedOutAt: v.optional(v.number()),
  })
    .index('by_environment_token_digest', ['environmentId', 'tokenDigest'])
    .index('by_environment_account_context_discount', [
      'environmentId',
      'accountId',
      'contextKey',
      'discountKey',
    ]),

  accountDiscountRedemptions: defineTable({
    ...accountScope,
    ...commercialPromotionFacts,
    discountConfigId: v.id('discountConfigs'),
    authorizationId: v.optional(v.id('accountCommercialAuthorizations')),
    orderId: v.id('accountOrders'),
    subscriptionId: v.optional(v.id('accountSubscriptions')),
    state: v.union(
      v.literal('reserved'),
      v.literal('settled'),
      v.literal('released'),
    ),
    currency: v.string(),
    discountMinor: v.number(),
    claimBefore: v.number(),
    reservedAt: v.number(),
    settledAt: v.optional(v.number()),
    releasedAt: v.optional(v.number()),
  })
    .index('by_order', ['orderId'])
    .index('by_environment_account_discount_state', [
      'environmentId',
      'accountId',
      'contextKey',
      'discountKey',
      'state',
    ])
    .index('by_environment_discount_state', [
      'environmentId',
      'contextKey',
      'discountKey',
      'state',
    ])
    .index('by_authorization_state', ['authorizationId', 'state']),
};
