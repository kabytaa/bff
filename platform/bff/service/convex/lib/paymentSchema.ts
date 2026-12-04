import { defineTable } from 'convex/server';
import { v } from 'convex/values';

import {
  accountOperations,
  providerAdjustment,
  providerAdjustmentEvidence,
} from './paymentAdjustmentSchema';
import {
  orderPromotion,
  promotionRedemptionId,
} from './paymentPromotionSchema';

const key = v.string();
const number = v.number();
const contextKey = v.union(v.literal('sandbox'), v.literal('live'));
const environmentId = v.id('businessEnvironments');
const accountId = v.id('accounts');
const userId = v.id('businessUsers');
const orderId = v.id('accountOrders');
const benefitId = v.id('accountBenefits');
const offerConfigId = v.id('offerConfigs');
const paymentId = v.id('accountPayments');
const reservationId = v.id('accountBenefitTransactions');
const billingScope = { environmentId, accountId, contextKey };
const timestamps = { createdAt: number, updatedAt: number };

export const paymentProvider = v.object({
  kind: v.literal('paddle'),
  mode: contextKey,
  connectionKey: key,
});
export const paymentProviderBinding = v.object({
  provider: paymentProvider,
  customerId: key,
  addressId: key,
});
export const benefitScope = v.union(
  v.object({ kind: v.literal('account') }),
  v.object({
    kind: v.literal('resource'),
    resourceKind: key,
    resourceKey: key,
  }),
);
export const benefitCapability = v.object({
  key,
  behavior: v.union(
    v.literal('permission'),
    v.literal('capacity'),
    v.literal('consumable'),
  ),
});
export const benefitSpec = v.object({
  capability: benefitCapability,
  quantity: number,
  scope: v.union(v.literal('account'), v.literal('selected_resource')),
  interval: v.union(
    v.object({ kind: v.literal('persistent') }),
    v.object({ kind: v.literal('fixed_days'), days: number }),
    v.object({ kind: v.literal('funded_period') }),
  ),
});
export const paymentMoney = v.object({
  currency: key,
  subtotalMinor: number,
  discountMinor: number,
  taxMinor: number,
  totalMinor: number,
  taxBasis: v.union(v.literal('inclusive'), v.literal('exclusive')),
});
export const offerItem = v.object({
  key,
  label: key,
  minQuantity: number,
  maxQuantity: number,
  providerPriceId: key,
  unitAmountMinor: number,
  benefits: v.array(benefitSpec),
});
export const acceptedOfferItem = v.object({
  itemKey: key,
  providerPriceId: key,
  quantity: number,
  unitAmountMinor: number,
  scope: benefitScope,
  benefits: v.array(benefitSpec),
});
const commandClaim = v.object({
  key,
  fingerprint: key,
  state: v.union(
    v.literal('ready'),
    v.literal('dispatching'),
    v.literal('unknown'),
    v.literal('resolved'),
    v.literal('terminal'),
  ),
  attemptCount: number,
  claimedAt: v.optional(number),
  nextAttemptAt: v.optional(number),
  errorCode: v.optional(key),
});
const funding = v.union(
  v.object({
    state: v.union(
      v.literal('awaiting'),
      v.literal('declined'),
      v.literal('mismatch'),
      v.literal('unknown'),
    ),
    reasonCode: v.optional(key),
  }),
  v.object({
    state: v.literal('collected'),
    paymentId,
    providerOccurredAt: number,
  }),
  v.object({
    state: v.literal('deferred'),
    dueAt: number,
    amountMinor: number,
  }),
  v.object({ state: v.literal('no_charge') }),
  v.object({ state: v.literal('scheduled') }),
);

export const subscriptionChangeTerms = v.object({
  sourceRevision: number,
  providerVersionAt: number,
  periodStartAt: number,
  renewalAt: number,
  nextEndsAt: number,
  effectiveAt: number,
  mode: v.union(
    v.literal('immediate'),
    v.literal('deferred'),
    v.literal('at_renewal'),
  ),
  dueNowMinor: number,
  providerCreditMinor: number,
  deferredMinor: number,
  nextTotalMinor: number,
  recurringTotalMinor: number,
  pricingFingerprint: key,
  deferredLineFingerprint: v.optional(key),
  priorScheduledOrderId: v.optional(orderId),
});

const subscriptionChange = v.object({
  ...subscriptionChangeTerms.fields,
  claim: v.optional(commandClaim),
  providerObservedAt: v.optional(number),
});
const benefitSource = v.union(
  v.object({
    kind: v.literal('order'),
    orderId,
    itemKey: key,
    occurrenceKey: key,
  }),
  v.object({
    kind: v.literal('legacy_default'),
    grantId: v.id('accountAccessGrants'),
    bucketId: v.optional(v.id('accountUnitBuckets')),
    occurrenceKey: key,
  }),
);

const billingFields = {
  accessRevision: number,
  lane: v.union(
    v.literal('preparing'),
    v.literal('active'),
    v.literal('intake_closed'),
  ),
  providerBinding: v.optional(paymentProviderBinding),
  renewalGraceDays: v.optional(number),
  updatedAt: number,
};

export const sandboxBilling = v.object({
  ...billingFields,
  contextKey: v.literal('sandbox'),
});
export const liveBilling = v.object({
  ...billingFields,
  contextKey: v.literal('live'),
});

export const offerConfigFields = {
  environmentId,
  offerKey: key,
  revision: number,
  enabled: v.boolean(),
  label: key,
  cadence: v.union(v.literal('one_time'), v.literal('monthly')),
  currency: key,
  provider: paymentProvider,
  items: v.array(offerItem),
  termsVersion: key,
  termsDigest: key,
  ...timestamps,
};

export const paymentTables = {
  offerConfigs: defineTable(offerConfigFields)
    .index('by_environment_offer_revision', [
      'environmentId',
      'offerKey',
      'revision',
    ])
    .index('by_environment_offer_enabled', [
      'environmentId',
      'offerKey',
      'enabled',
    ])
    .index('by_environment_enabled', ['environmentId', 'enabled']),
  accountOrders: defineTable({
    ...billingScope,
    publicId: key,
    ownerUserId: userId,
    kind: v.union(
      v.literal('initial'),
      v.literal('renewal'),
      v.literal('subscription_change'),
    ),
    subscriptionId: v.optional(v.id('accountSubscriptions')),
    subscriptionChange: v.optional(subscriptionChange),
    revision: number,
    state: v.union(
      v.literal('quoted'),
      v.literal('accepted'),
      v.literal('checkout_pending'),
      v.literal('reconciling'),
      v.literal('fulfilled'),
      v.literal('cancelled'),
    ),
    offerConfigId,
    offerRevision: number,
    items: v.array(acceptedOfferItem),
    money: paymentMoney,
    termsVersion: key,
    termsDigest: key,
    expiresAt: number,
    promotion: v.optional(orderPromotion),
    discountRedemptionId: v.optional(promotionRedemptionId),
    acceptedAt: v.optional(number),
    acceptanceKey: v.optional(key),
    acceptanceFingerprint: v.optional(key),
    checkout: v.optional(
      v.object({
        binding: paymentProviderBinding,
        providerTransactionId: v.optional(key),
        returnPath: key,
        claim: commandClaim,
      }),
    ),
    funding,
    fulfilledAt: v.optional(number),
    fulfillmentKey: v.optional(key),
    ...timestamps,
  })
    .index('by_environment_public_id', ['environmentId', 'publicId'])
    .index('by_environment_account_context_created_at', [
      'environmentId',
      'accountId',
      'contextKey',
      'createdAt',
    ])
    .index('by_environment_account_context_state', [
      'environmentId',
      'accountId',
      'contextKey',
      'state',
    ])
    .index('by_environment_account_context_acceptance_key', [
      'environmentId',
      'accountId',
      'contextKey',
      'acceptanceKey',
    ])
    .index('by_provider_connection_mode_transaction', [
      'checkout.binding.provider.connectionKey',
      'checkout.binding.provider.mode',
      'checkout.providerTransactionId',
    ])
    .index('by_environment_claim_state_next_attempt', [
      'environmentId',
      'checkout.claim.state',
      'checkout.claim.nextAttemptAt',
    ]),
  accountPayments: defineTable({
    ...billingScope,
    publicId: key,
    binding: paymentProviderBinding,
    providerTransactionId: key,
    state: v.union(v.literal('collected'), v.literal('mismatch')),
    money: paymentMoney,
    providerOccurredAt: number,
    allocations: v.array(v.object({ orderId, allocatedMinor: number })),
    verification: v.union(
      v.literal('platform_webhook_and_lookup'),
      v.literal('verified_lookup'),
    ),
    providerEventId: v.optional(v.id('paymentProviderEvents')),
    adjustments: v.optional(v.array(providerAdjustment)),
    adjustmentEvidence: v.optional(v.array(providerAdjustmentEvidence)),
    ...timestamps,
  })
    .index('by_environment_public_id', ['environmentId', 'publicId'])
    .index('by_provider_connection_mode_transaction', [
      'binding.provider.connectionKey',
      'binding.provider.mode',
      'providerTransactionId',
    ])
    .index('by_environment_account_context_state', [
      'environmentId',
      'accountId',
      'contextKey',
      'state',
    ])
    .index('by_environment_account_context_created_at', [
      'environmentId',
      'accountId',
      'contextKey',
      'createdAt',
    ]),
  accountOperations,
  accountSubscriptions: defineTable({
    ...billingScope,
    publicId: key,
    initialOrderId: orderId,
    discountRedemptionId: v.optional(promotionRedemptionId),
    binding: paymentProviderBinding,
    providerSubscriptionId: key,
    state: v.union(v.literal('active'), v.literal('ended')),
    periodStartAt: number,
    paidThroughAt: number,
    nextBillingAt: v.optional(number),
    cancellationAt: v.optional(number),
    cancellationClaim: v.optional(
      v.object({
        requestKey: key,
        requesterUserId: userId,
        expectedPaidThroughAt: number,
        requestedAt: number,
        state: v.union(
          v.literal('dispatching'),
          v.literal('unknown'),
          v.literal('confirmed'),
          v.literal('rejected'),
        ),
      }),
    ),
    lifecycleObservedAt: v.optional(number),
    activeChangeOrderId: v.optional(orderId),
    scheduledChangeOrderId: v.optional(orderId),
    deferredChangeOrderIds: v.optional(v.array(orderId)),
    renewalFailure: v.optional(
      v.object({
        transactionId: key,
        occurredAt: number,
        coveredThroughAt: v.optional(number),
        graceEndsAt: v.optional(number),
        notice: v.optional(
          v.union(
            v.object({ state: v.literal('queued'), recipientUserId: userId }),
            v.object({
              state: v.literal('captured'),
              recipientUserId: userId,
              recipient: key,
              subject: key,
              text: key,
              capturedAt: number,
            }),
            v.object({ state: v.literal('suppressed') }),
          ),
        ),
      }),
    ),
    paymentMethodReplacement: v.optional(
      v.object({
        claimKey: v.string(),
        userId,
        membershipPublicId: v.string(),
        sessionPublicId: v.string(),
        consentIssuedAt: v.number(),
        subscriptionRevision: v.number(),
        claimedAt: v.number(),
        state: v.union(
          v.literal('dispatching'),
          v.literal('bound'),
          v.literal('unknown'),
          v.literal('completed'),
          v.literal('cancelled'),
        ),
        transactionId: v.optional(v.string()),
        resolvedAt: v.optional(v.number()),
      }),
    ),
    effectiveOfferConfigId: offerConfigId,
    effectiveItems: v.array(acceptedOfferItem),
    providerOccurredAt: number,
    revision: number,
    ...timestamps,
  })
    .index('by_provider_connection_mode_subscription', [
      'binding.provider.connectionKey',
      'binding.provider.mode',
      'providerSubscriptionId',
    ])
    .index('by_environment_account_context_state', [
      'environmentId',
      'accountId',
      'contextKey',
      'state',
    ])
    .index('by_environment_account_context_state_paid_through', [
      'environmentId',
      'accountId',
      'contextKey',
      'state',
      'paidThroughAt',
    ]),
  accountBenefits: defineTable({
    ...billingScope,
    ...timestamps,
    effectKey: key,
    capability: benefitCapability,
    scope: benefitScope,
    scopeKey: key,
    quantity: number,
    source: benefitSource,
    effectiveAt: number,
    expiresAt: v.optional(number),
    priority: number,
    counters: v.optional(v.object({ consumed: number, reserved: number })),
  })
    .index('by_environment_account_context_effect_key', [
      'environmentId',
      'accountId',
      'contextKey',
      'effectKey',
    ])
    .index('by_environment_account_context_scope_capability_priority', [
      'environmentId',
      'accountId',
      'contextKey',
      'scopeKey',
      'capability.key',
      'priority',
    ])
    .index('by_environment_account_context_scope_effective_at', [
      'environmentId',
      'accountId',
      'contextKey',
      'scopeKey',
      'effectiveAt',
    ]),
  accountBenefitSummary: defineTable({
    ...billingScope,
    ...timestamps,
    scope: benefitScope,
    scopeKey: key,
    sourceRevision: number,
    asOf: number,
    validBefore: v.optional(number),
    totals: v.array(
      v.object({ capability: benefitCapability, quantity: number }),
    ),
  }).index('by_environment_account_context_scope', [
    'environmentId',
    'accountId',
    'contextKey',
    'scopeKey',
  ]),
  accountBenefitTransactions: defineTable(
    v.union(
      v.object({
        ...billingScope,
        ...timestamps,
        recordType: v.literal('reservation'),
        publicId: key,
        userId,
        workKey: key,
        fingerprint: key,
        scopeKey: key,
        capabilityKey: key,
        state: v.union(
          v.literal('reserved'),
          v.literal('committed'),
          v.literal('released'),
          v.literal('expired'),
        ),
        allocations: v.array(v.object({ benefitId, amount: number })),
        expiresAt: number,
      }),
      v.object({
        ...billingScope,
        ...timestamps,
        recordType: v.literal('effect'),
        effectKey: key,
        benefitId,
        reservationId: v.optional(reservationId),
        kind: v.union(
          v.literal('opening'),
          v.literal('grant'),
          v.literal('reserve'),
          v.literal('commit'),
          v.literal('release'),
        ),
        availableDelta: number,
        reservedDelta: number,
        consumedDelta: number,
        occurredAt: number,
      }),
    ),
  )
    .index('by_environment_account_context_type_work_key', [
      'environmentId',
      'accountId',
      'contextKey',
      'recordType',
      'workKey',
    ])
    .index('by_environment_type_public_id', [
      'environmentId',
      'recordType',
      'publicId',
    ])
    .index('by_type_state_expiry', ['recordType', 'state', 'expiresAt'])
    .index('by_environment_account_context_type_effect_key', [
      'environmentId',
      'accountId',
      'contextKey',
      'recordType',
      'effectKey',
    ])
    .index('by_benefit_type_occurred_at', [
      'benefitId',
      'recordType',
      'occurredAt',
    ])
    .index('by_reservation_type_occurred_at', [
      'reservationId',
      'recordType',
      'occurredAt',
    ]),
  paymentProviderEvents: defineTable({
    provider: paymentProvider,
    environmentId,
    traffic: v.union(v.literal('platform'), v.literal('simulation')),
    providerEventId: key,
    kind: key,
    providerObjectId: key,
    providerOccurredAt: number,
    receivedAt: number,
    updatedAt: number,
    payloadDigest: key,
    state: v.union(
      v.literal('received'),
      v.literal('processing'),
      v.literal('processed'),
      v.literal('unmatched'),
      v.literal('review'),
    ),
    orderId: v.optional(orderId),
    paymentId: v.optional(paymentId),
    nextAttemptAt: v.optional(number),
    errorCode: v.optional(key),
  })
    .index('by_provider_connection_mode_traffic_event', [
      'provider.connectionKey',
      'provider.mode',
      'traffic',
      'providerEventId',
    ])
    .index('by_environment_traffic_state_next_attempt', [
      'environmentId',
      'traffic',
      'state',
      'nextAttemptAt',
    ])
    .index('by_provider_connection_mode_traffic_object_occurred_at', [
      'provider.connectionKey',
      'provider.mode',
      'traffic',
      'providerObjectId',
      'providerOccurredAt',
    ]),
};
