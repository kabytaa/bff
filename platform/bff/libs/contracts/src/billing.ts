import { z } from 'zod';

import { publicIdentifierSchema } from './auth';
import {
  productAccessIdempotencyKeySchema,
  productAccessKeySchema,
} from './productAccess';

export const BILLING_ORDER_PREVIEW_PATH = '/v1/billing/orders/preview';
export const BILLING_ORDER_AVAILABILITY_PATH =
  '/v1/billing/orders/availability';
export const BILLING_ORDER_ACCEPT_PATH = '/v1/billing/orders/accept';
export const BILLING_ORDER_STATUS_PATH = '/v1/billing/orders/status';

export const billingAvailabilitySchema = z
  .object({
    available: z.boolean(),
    offers: z.array(productAccessKeySchema).max(16).optional(),
    personalOffer: z
      .object({
        key: productAccessKeySchema,
        label: z.string().min(1).max(120),
        validBefore: z.number().int().positive(),
        offers: z.array(productAccessKeySchema).min(1).max(8),
        reminder: z.enum(['scheduled', 'opted_out']).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type BillingAvailability = z.infer<typeof billingAvailabilitySchema>;

export const billingAccountReturnSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    optOutPromotionKey: productAccessKeySchema.optional(),
  })
  .strict();
export type BillingAccountReturn = z.infer<typeof billingAccountReturnSchema>;

const billingRevisionSchema = z.number().int().positive();
const billingTermsVersionSchema = z.string().trim().min(1).max(128);
const billingTermsDigestSchema = z.string().regex(/^[A-Fa-f0-9]{64}$/u);
const timestampSchema = z.number().int().positive();
const minorAmountSchema = z.number().int().nonnegative();
const billingUrlSchema = z
  .string()
  .max(2048)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Expected a credential-free HTTPS URL');

export const billingMoneySchema = z
  .object({
    currency: z.string().regex(/^[A-Z]{3}$/u),
    subtotalMinor: minorAmountSchema,
    discountMinor: minorAmountSchema,
    taxMinor: minorAmountSchema,
    totalMinor: minorAmountSchema,
    taxBasis: z.enum(['inclusive', 'exclusive']),
  })
  .strict();

export const billingResourceSchema = z
  .object({ kind: z.literal('project'), publicId: publicIdentifierSchema })
  .strict();

export const billingPromotionInputSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('code'),
      value: z
        .string()
        .trim()
        .min(3)
        .max(48)
        .regex(/^[A-Za-z0-9_-]+$/u),
    })
    .strict(),
  z
    .object({
      kind: z.literal('link'),
      value: z.string().regex(/^[A-Za-z0-9_-]{32,64}$/u),
    })
    .strict(),
  z
    .object({ kind: z.literal('personal'), value: productAccessKeySchema })
    .strict(),
]);
export type BillingPromotionInput = z.infer<typeof billingPromotionInputSchema>;

// Only the trusted Business server may submit the project reference, after it
// verifies that the current authenticated account owns that exact resource.
export const billingPreviewRequestSchema = z
  .object({
    offerKey: productAccessKeySchema,
    expectedAccountId: publicIdentifierSchema,
    returnUrl: billingUrlSchema,
    resource: billingResourceSchema.optional(),
    promotion: billingPromotionInputSchema.optional(),
  })
  .strict();

export const billingHandoffSchema = z
  .object({
    environmentKey: z
      .string()
      .min(3)
      .max(64)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
    orderId: publicIdentifierSchema,
    proof: z
      .string()
      .min(43)
      .max(512)
      .regex(/^[A-Za-z0-9_.-]+$/u),
  })
  .strict();

export const billingPreviewResponseSchema = z
  .object({ checkoutUrl: billingUrlSchema, expiresAt: timestampSchema })
  .strict()
  .refine(({ checkoutUrl }) => {
    if (!URL.canParse(checkoutUrl)) return false;
    const url = new URL(checkoutUrl);
    return (
      url.pathname === '/billing' &&
      !url.search &&
      parseBillingHandoffFragment(url.hash) !== null
    );
  }, 'Expected a scoped billing handoff URL');

export const billingAcceptRequestSchema = z
  .object({
    orderId: publicIdentifierSchema,
    revision: billingRevisionSchema,
    termsVersion: billingTermsVersionSchema,
    termsDigest: billingTermsDigestSchema,
    acceptanceKey: productAccessIdempotencyKeySchema,
  })
  .strict();

const paddleSandboxHandoffSchema = z
  .object({
    provider: z.literal('paddle'),
    mode: z.literal('sandbox'),
    transactionId: z.string().regex(/^txn_[a-z0-9]{26}$/u),
  })
  .strict();

export const billingOrderStatusSchema = z
  .object({
    orderId: publicIdentifierSchema,
    revision: billingRevisionSchema,
    offerName: z.string().trim().min(1).max(120),
    cadence: z.enum(['one_time', 'monthly']),
    items: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(120),
            quantity: z.number().int().positive().max(1_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(8),
    money: billingMoneySchema,
    promotion: z
      .object({
        label: z.string().trim().min(1).max(120),
        appliesTo: z.enum(['this_order', 'first_bill']),
      })
      .strict()
      .optional(),
    termsVersion: billingTermsVersionSchema,
    termsDigest: billingTermsDigestSchema,
    termsUrl: billingUrlSchema,
    expiresAt: timestampSchema,
    status: z.enum([
      'quoted',
      'accepted',
      'checkout_pending',
      'reconciling',
      'fulfilled',
      'cancelled',
    ]),
    fundingState: z
      .enum(['awaiting', 'declined', 'mismatch', 'unknown', 'collected'])
      .optional(),
    returnUrl: billingUrlSchema,
    checkout: paddleSandboxHandoffSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.checkout && value.status !== 'checkout_pending') {
      context.addIssue({
        code: 'custom',
        message: 'A transaction may be opened only while checkout is pending.',
        path: ['checkout'],
      });
    }
    if (
      URL.canParse(value.termsUrl) &&
      URL.canParse(value.returnUrl) &&
      new URL(value.termsUrl).origin !== new URL(value.returnUrl).origin
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Terms and return must use the same registered Business origin.',
        path: ['termsUrl'],
      });
    }
  });

export type BillingMoney = z.infer<typeof billingMoneySchema>;
export type BillingPreviewRequest = z.infer<typeof billingPreviewRequestSchema>;
export type BillingPreviewResponse = z.infer<
  typeof billingPreviewResponseSchema
>;
export type BillingHandoff = z.infer<typeof billingHandoffSchema>;
export type BillingAcceptRequest = z.infer<typeof billingAcceptRequestSchema>;
export type BillingOrderStatus = z.infer<typeof billingOrderStatusSchema>;

export function parseBillingHandoffFragment(
  fragment: string,
): BillingHandoff | null {
  if (!fragment.startsWith('#') || fragment.length > 1024) return null;
  const params = new URLSearchParams(fragment.slice(1));
  const fields = ['environment', 'order', 'proof'] as const;
  if (
    params.size !== fields.length ||
    fields.some((name) => params.getAll(name).length !== 1)
  ) {
    return null;
  }
  const parsed = billingHandoffSchema.safeParse({
    environmentKey: params.get('environment'),
    orderId: params.get('order'),
    proof: params.get('proof'),
  });
  return parsed.success ? parsed.data : null;
}
