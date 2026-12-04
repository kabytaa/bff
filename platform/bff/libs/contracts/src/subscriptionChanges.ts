import { z } from 'zod';

import { publicIdentifierSchema } from './auth';
import { paddleModeSchema, parseBillingHandoffFragment } from './billing';
import {
  productAccessIdempotencyKeySchema,
  productAccessKeySchema,
} from './productAccess';

export const SUBSCRIPTION_CHANGE_OPTIONS_PATH =
  '/v1/billing/subscription-changes/options';
export const SUBSCRIPTION_CHANGE_PREVIEW_PATH =
  '/v1/billing/subscription-changes/preview';
export const SUBSCRIPTION_CHANGE_ACCEPT_PATH =
  '/v1/billing/subscription-changes/accept';
export const SUBSCRIPTION_CHANGE_STATUS_PATH =
  '/v1/billing/subscription-changes/status';
export const SUBSCRIPTION_RENEWAL_RECOVERY_PATH =
  '/v1/billing/subscription-renewal/recovery';
export const SUBSCRIPTION_RENEWAL_HANDOFF_PATH =
  '/v1/billing/subscription-renewal/handoff';
export const SUBSCRIPTION_STOP_RENEWAL_PATH =
  '/v1/billing/subscription-renewal/stop';
export const SUBSCRIPTION_METHOD_REPLACEMENT_PATH =
  '/v1/billing/subscription-payment-method';
export const SUBSCRIPTION_METHOD_HANDOFF_PATH =
  '/v1/billing/subscription-payment-method/handoff';

const activeProjectCount = z.number().int().min(0).max(101);
const moneyMinor = z.number().int().nonnegative();
const when = z.number().int().positive();
const version = z.string().min(1).max(128);
const termsDigest = z.string().regex(/^[A-Fa-f0-9]{64}$/u);
export const subscriptionChangeQuantitySchema = z
  .object({
    itemKey: productAccessKeySchema,
    quantity: z.number().int().min(0).max(999_999),
  })
  .strict();

export const subscriptionChangePreviewRequestSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    offerKey: productAccessKeySchema,
    quantities: z.array(subscriptionChangeQuantitySchema).min(1).max(8),
    activeProjectCount,
  })
  .strict();
export const subscriptionChangeAcceptRequestSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    orderId: publicIdentifierSchema,
    activeProjectCount,
    revision: z.number().int().positive(),
    termsVersion: version,
    termsDigest,
    acceptanceKey: productAccessIdempotencyKeySchema,
  })
  .strict();
export const subscriptionChangeStatusRequestSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    orderId: publicIdentifierSchema,
  })
  .strict();

export const subscriptionChangeQuoteSchema = z
  .object({
    orderId: publicIdentifierSchema,
    offerKey: productAccessKeySchema,
    revision: z.number().int().positive(),
    termsVersion: version,
    termsDigest,
    mode: z.enum(['immediate', 'deferred', 'at_renewal']),
    currency: z.string().regex(/^[A-Z]{3}$/u),
    dueNowMinor: moneyMinor,
    providerCreditMinor: moneyMinor,
    deferredMinor: moneyMinor,
    nextTotalMinor: moneyMinor,
    recurringTotalMinor: moneyMinor,
    renewalAt: when,
    effectiveAt: when,
    expiresAt: when,
    replacesScheduledChange: z.boolean(),
    items: z.array(subscriptionChangeQuantitySchema).min(1).max(8),
    state: z.enum([
      'quoted',
      'scheduled',
      'processing',
      'applied',
      'declined',
      'review',
    ]),
  })
  .strict();
export const subscriptionChangePreviewResponseSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({ kind: z.literal('unchanged') }).strict(),
    z
      .object({
        kind: z.literal('quote'),
        quote: subscriptionChangeQuoteSchema,
      })
      .strict(),
  ],
);

const optionItem = z
  .object({
    itemKey: productAccessKeySchema,
    label: z.string().max(128),
    min: moneyMinor,
    max: moneyMinor,
  })
  .strict();
const option = z
  .object({
    offerKey: productAccessKeySchema,
    label: z.string().max(128),
    items: z.array(optionItem).min(1).max(8),
  })
  .strict();
const cancellationOptionSchema = z
  .object({
    subscriptionId: publicIdentifierSchema,
    state: z.enum(['available', 'pending']),
  })
  .strict();
export const subscriptionChangeOptionsSchema = z
  .object({
    current: z
      .object({
        offerKey: productAccessKeySchema,
        paidThroughAt: when,
        cancellationAt: when.optional(),
        cancellation: cancellationOptionSchema.optional(),
        failure: z.boolean(),
        recoveryUntil: when.optional(),
        quantities: z.array(subscriptionChangeQuantitySchema).min(1).max(8),
        scheduled: z.boolean(),
        processing: z.boolean(),
      })
      .strict()
      .nullable(),
    offers: z.array(option).max(16),
  })
  .strict();
export const subscriptionStopRenewalRequestSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    subscriptionId: publicIdentifierSchema,
    expectedPaidThroughAt: when,
    requestKey: productAccessIdempotencyKeySchema,
  })
  .strict();
export const subscriptionStopRenewalResponseSchema = z.discriminatedUnion(
  'state',
  [
    z.object({ state: z.literal('confirmed'), cancellationAt: when }).strict(),
    z.object({ state: z.literal('pending') }).strict(),
    z.object({ state: z.literal('rejected') }).strict(),
  ],
);
export type SubscriptionStopRenewalRequest = z.infer<
  typeof subscriptionStopRenewalRequestSchema
>;
export type SubscriptionStopRenewalResponse = z.infer<
  typeof subscriptionStopRenewalResponseSchema
>;
export const subscriptionRenewalRecoverySchema = z.discriminatedUnion(
  'available',
  [
    z.object({ available: z.literal(false) }).strict(),
    z
      .object({
        available: z.literal(true),
        checkoutUrl: z
          .url({ protocol: /^https$/u })
          .max(2048)
          .refine((value) => {
            const url = new URL(value);
            return (
              url.pathname === '/billing/recovery' &&
              !url.search &&
              !url.username &&
              !url.password &&
              parseBillingHandoffFragment(url.hash) !== null
            );
          }),
        dueMinor: moneyMinor,
        currency: z.string().regex(/^[A-Z]{3}$/u),
        paidThroughAt: when,
      })
      .strict(),
  ],
);
export const subscriptionRenewalHandoffSchema = z
  .object({
    mode: paddleModeSchema,
    providerTransactionId: z.string().regex(/^txn_[a-z\d]{26}$/u),
    dueMinor: moneyMinor,
    currency: z.string().regex(/^[A-Z]{3}$/u),
    paidThroughAt: when,
  })
  .strict();
export type SubscriptionRenewalRecovery = z.infer<
  typeof subscriptionRenewalRecoverySchema
>;

export const subscriptionMethodLaunchSchema = z
  .object({
    checkoutUrl: z
      .url({ protocol: /^https$/u })
      .max(2048)
      .refine((value) => {
        const url = new URL(value);
        return (
          url.pathname === '/billing/payment-method' &&
          !url.search &&
          !url.username &&
          !url.password &&
          parseBillingHandoffFragment(url.hash) !== null
        );
      }),
  })
  .strict();

export const subscriptionMethodHandoffSchema = z.discriminatedUnion('state', [
  z
    .object({
      state: z.enum([
        'available',
        'processing',
        'review',
        'completed',
        'cancelled',
      ]),
    })
    .strict(),
  z
    .object({
      state: z.literal('ready'),
      mode: paddleModeSchema,
      dueMinor: z.literal(0),
      providerTransactionId: z.string().regex(/^txn_[a-z\d]{26}$/u),
    })
    .strict(),
]);

export type SubscriptionMethodHandoff = z.infer<
  typeof subscriptionMethodHandoffSchema
>;

export type SubscriptionChangeOptions = z.infer<
  typeof subscriptionChangeOptionsSchema
>;
export type SubscriptionChangePreviewRequest = z.infer<
  typeof subscriptionChangePreviewRequestSchema
>;
export type SubscriptionChangeAcceptRequest = z.infer<
  typeof subscriptionChangeAcceptRequestSchema
>;
export type SubscriptionChangeQuote = z.infer<
  typeof subscriptionChangeQuoteSchema
>;
