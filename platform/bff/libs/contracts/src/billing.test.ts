import { describe, expect, it } from 'vitest';

import {
  billingAcceptRequestSchema,
  billingOrderStatusSchema,
  billingPreviewRequestSchema,
  billingPreviewResponseSchema,
} from './billing';

const orderId = 'billing_order_reference_1';
const termsDigest = 'a'.repeat(64);
const expiresAt = 1_800_000_000_000;
const quote = {
  orderId,
  revision: 1,
  offerName: 'Event Pass',
  cadence: 'one_time',
  items: [{ label: 'Event Pass', quantity: 1 }],
  money: {
    currency: 'USD',
    subtotalMinor: 500,
    discountMinor: 0,
    taxMinor: 0,
    totalMinor: 500,
    taxBasis: 'exclusive',
  },
  termsVersion: 'sandbox-1',
  termsDigest,
  termsUrl: 'https://tablecards-dev.tofler.app/terms',
  expiresAt,
  status: 'quoted',
  returnUrl: 'https://tablecards-dev.tofler.app/account',
};

describe('shared billing contracts', () => {
  it('accepts a trusted project reference and rejects browser prices and transaction IDs', () => {
    const request = {
      offerKey: 'event-pass',
      expectedAccountId: 'account_public_identifier',
      returnUrl: quote.returnUrl,
      resource: { kind: 'project', publicId: 'project_public_identifier' },
    };
    expect(billingPreviewRequestSchema.safeParse(request).success).toBe(true);
    expect(
      billingPreviewRequestSchema.safeParse({ ...request, price: 500 }).success,
    ).toBe(false);
    const acceptance = {
      orderId,
      revision: 1,
      termsVersion: quote.termsVersion,
      termsDigest,
      acceptanceKey: 'acceptance_key_reference',
    };
    expect(billingAcceptRequestSchema.safeParse(acceptance).success).toBe(true);
    expect(
      billingAcceptRequestSchema.safeParse({
        ...acceptance,
        transactionId: 'any',
      }).success,
    ).toBe(false);
  });

  it('requires the private handoff in the fragment of the shared page', () => {
    const fields = `environment=tablecards-development&order=${orderId}&proof=${'a'.repeat(43)}`;
    const origin = 'https://auth-dev.tofler.app';
    for (const [path, valid] of [
      [`/billing#${fields}`, true],
      [`/billing?${fields}`, false],
      [`/checkout#${fields}`, false],
      [`/billing#${fields}&proof=${'b'.repeat(43)}`, false],
      [`/billing?_ptxn=txn_untrusted#${fields}`, false],
    ] as const) {
      expect(
        billingPreviewResponseSchema.safeParse({
          checkoutUrl: origin + path,
          expiresAt,
        }).success,
      ).toBe(valid);
    }
  });

  it('allows a pending checkout handoff only for a valid provider mode and same-Business terms', () => {
    const checkout = {
      provider: 'paddle',
      mode: 'sandbox',
      transactionId: `txn_${'a'.repeat(26)}`,
    };
    expect(billingOrderStatusSchema.safeParse(quote).success).toBe(true);
    expect(
      billingOrderStatusSchema.safeParse({ ...quote, checkout }).success,
    ).toBe(false);
    expect(
      billingOrderStatusSchema.safeParse({
        ...quote,
        status: 'checkout_pending',
        checkout,
      }).success,
    ).toBe(true);
    expect(
      billingOrderStatusSchema.safeParse({
        ...quote,
        status: 'checkout_pending',
        checkout: { ...checkout, mode: 'live' },
      }).success,
    ).toBe(true);
    expect(
      billingOrderStatusSchema.safeParse({
        ...quote,
        status: 'checkout_pending',
        checkout: { ...checkout, mode: 'staging' },
      }).success,
    ).toBe(false);
    expect(
      billingOrderStatusSchema.safeParse({
        ...quote,
        termsUrl: 'https://elsewhere.invalid/terms',
      }).success,
    ).toBe(false);
  });
});
