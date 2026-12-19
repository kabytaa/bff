import { z } from 'zod';

import { publicIdentifierSchema } from './auth';
import {
  productAccessIdempotencyKeySchema,
  productAccessKeySchema,
} from './productAccess';

export const BILLING_LINK_PATH = '/v1/billing/link';
export const BILLING_LINK_RESUME_PATH = '/v1/billing/link/resume';
export const BILLING_LINK_WINDOW_MS = 15 * 60 * 1000;

export const billingLinkRequestSchema = z
  .object({
    transactionId: z.string().regex(/^txn_[a-z0-9]{26}$/u),
  })
  .strict();
export const billingLinkReferenceSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{32}\.\d{13}\.[A-Za-z0-9_-]{43}$/u);
export const billingLinkResumeRequestSchema = z
  .object({
    expectedAccountId: publicIdentifierSchema,
    reference: billingLinkReferenceSchema,
  })
  .strict();

export const BILLING_ORDER_PREVIEW_PATH = '/v1/billing/orders/preview';
export const BILLING_ORDER_AVAILABILITY_PATH =
  '/v1/billing/orders/availability';
export const BILLING_ORDER_ACCEPT_PATH = '/v1/billing/orders/accept';
export const BILLING_ORDER_STATUS_PATH = '/v1/billing/orders/status';

export const billingAvailabilitySchema = z
  .object({
    available: z.boolean(),
    offers: z.array(productAccessKeySchema).max(16).optional(),
    billingLocationRequired: z.boolean().optional(),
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

// Source: https://developer.paddle.com/concepts/sell/supported-countries-locales/
export const billingCountryCodes =
  'AD AE AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BZ CA CC CG CH CI CK CL CM CN CO CR CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV MA MC MD ME MF MG MH MK MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RW SA SB SC SE SG SH SI SJ SK SL SM SN SR ST SV SX SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VG VI VN VU WF WS XK YT ZA ZM'.split(
    ' ',
  );
const countriesWithPostalCodes = new Set(
  'AU CA DE ES FR GB IN IT NL US'.split(' '),
);

export function billingPostalCodeRequired(country: string) {
  return countriesWithPostalCodes.has(country);
}

export const billingLocationSchema = z
  .object({
    country: z.string().refine((value) => billingCountryCodes.includes(value)),
    postalCode: z
      .string()
      .trim()
      .min(1)
      .max(20)
      .regex(/^[\p{L}\p{N} -]+$/u)
      .transform((value) => value.toUpperCase())
      .optional(),
  })
  .strict()
  .refine(
    (location) =>
      Boolean(location.postalCode) ||
      !billingPostalCodeRequired(location.country),
    {
      path: ['postalCode'],
      message: 'A billing postal code is required for this country',
    },
  );
export type BillingLocation = z.infer<typeof billingLocationSchema>;

// Only the trusted Business server may submit the project reference, after it
// verifies that the current authenticated account owns that exact resource.
export const billingPreviewRequestSchema = z
  .object({
    offerKey: productAccessKeySchema,
    expectedAccountId: publicIdentifierSchema,
    returnUrl: billingUrlSchema,
    resource: billingResourceSchema.optional(),
    promotion: billingPromotionInputSchema.optional(),
    billingLocation: billingLocationSchema.optional(),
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

export const billingLinkResponseSchema = z
  .object({
    accountOrigin: billingUrlSchema.refine(
      (value) => URL.canParse(value) && new URL(value).origin === value,
    ),
    reference: billingLinkReferenceSchema,
  })
  .strict();

export const billingLinkResumeResponseSchema = z
  .object({ checkoutUrl: billingUrlSchema })
  .strict()
  .refine(({ checkoutUrl }) => {
    if (!URL.canParse(checkoutUrl)) return false;
    const url = new URL(checkoutUrl);
    return (
      ['/billing', '/billing/recovery'].includes(url.pathname) &&
      !url.search &&
      parseBillingHandoffFragment(url.hash) !== null
    );
  }, 'Expected a scoped billing handoff URL');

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

export const paddleModeSchema = z.enum(['sandbox', 'live']);

const paddleHandoffSchema = z
  .object({
    provider: z.literal('paddle'),
    mode: paddleModeSchema,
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
    checkout: paddleHandoffSchema.optional(),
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
