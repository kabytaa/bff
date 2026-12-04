import { describe, expect, it, vi } from 'vitest';

import { paddleSubscriptionChangesFromEnvironment } from './paddleSubscriptionChanges';

const fakeKey = [
  'pdl',
  'sdbx',
  'apikey',
  'a'.repeat(26),
  'b'.repeat(22),
  'ccc',
].join('_');
const env = { BFF_PADDLE_SANDBOX_API_KEY: fakeKey };
const subscriptionId = `sub_${'s'.repeat(26)}`;
const transactionId = `txn_${'t'.repeat(26)}`;
const priceId = `pri_${'p'.repeat(26)}`;
const oldPriceId = `pri_${'o'.repeat(26)}`;
const customer_id = `ctm_${'c'.repeat(26)}`;
const address_id = `add_${'a'.repeat(26)}`;
const period = {
  starts_at: '2026-12-03T10:00:00Z',
  ends_at: '2027-01-03T10:00:00Z',
};
const nextPeriod = {
  starts_at: period.ends_at,
  ends_at: '2027-02-03T10:00:00Z',
};
const midpoint = '2026-12-18T10:00:00Z';
const proration = {
  rate: '0.5000',
  billing_period: { starts_at: midpoint, ends_at: period.ends_at },
};
const recurring = { rate: '1', billing_period: nextPeriod };
const interval = { interval: 'month', frequency: 1 };
const claim = 'change_synthetic_command_1';

function item(
  price: string,
  quantity: number,
  subtotal: number,
  prorated: typeof proration | typeof recurring,
) {
  return {
    price_id: price,
    quantity,
    totals: {
      subtotal: String(subtotal),
      total: String(subtotal),
      tax: '0',
      discount: '0',
    },
    proration: prorated,
  };
}

function detail(
  amount: number,
  lines: ReturnType<typeof item>[],
  balance = amount,
) {
  return {
    totals: {
      currency_code: 'USD',
      subtotal: String(amount),
      tax: '0',
      discount: '0',
      total: String(amount),
      grand_total: String(amount),
      credit: '0',
      credit_to_balance: '0',
      balance: String(balance),
    },
    line_items: lines,
  };
}

const sub = {
  id: subscriptionId,
  customer_id,
  address_id,
  status: 'active',
  collection_mode: 'automatic',
  currency_code: 'USD',
  custom_data: { bff_change_ref: claim, private: 'discarded' },
  current_billing_period: period,
  next_billed_at: period.ends_at,
  updated_at: midpoint,
  scheduled_change: null,
  discount: null,
  billing_cycle: interval,
  items: [
    {
      quantity: 1,
      status: 'active',
      recurring: true,
      price: {
        id: priceId,
        billing_cycle: interval,
        trial_period: null,
        tax_mode: 'external',
        unit_price: { amount: '1000', currency_code: 'USD' },
      },
    },
  ],
};

describe('Paddle Sandbox subscription commands', () => {
  it('pins PATCH to Sandbox and sends the complete item set with prevent-change behavior', async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ data: sub }),
    );
    const client = paddleSubscriptionChangesFromEnvironment(env, fetcher);
    await expect(
      client.apply({
        subscriptionId,
        billingMode: 'prorated_immediately',
        items: [{ priceId, quantity: 1 }],
        correlationKey: claim,
      }),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        updatedAt: Date.parse(midpoint),
        correlationKey: claim,
        nextBilledAt: Date.parse(period.ends_at),
      },
    });
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toBe(
      `https://sandbox-api.paddle.com/subscriptions/${subscriptionId}`,
    );
    expect(options).toMatchObject({ method: 'PATCH', redirect: 'error' });
    expect(JSON.parse(String(options?.body))).toEqual({
      items: [{ price_id: priceId, quantity: 1 }],
      proration_billing_mode: 'prorated_immediately',
      on_payment_failure: 'prevent_change',
      custom_data: { bff_change_ref: claim },
    });
  });

  it('keeps negative proration, next invoice and recurring totals distinct', async () => {
    const recurringDetails = detail(1000, [item(priceId, 1, 1000, recurring)]);
    const proratedLines = [
      item(priceId, 1, 500, proration),
      item(oldPriceId, -1, -490, proration),
    ];
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        data: {
          ...sub,
          recurring_transaction_details: recurringDetails,
          immediate_transaction: null,
          next_transaction: {
            billing_period: nextPeriod,
            details: detail(1010, [
              ...recurringDetails.line_items,
              ...proratedLines,
            ]),
          },
        },
      }),
    );
    const client = paddleSubscriptionChangesFromEnvironment(env, fetcher);
    await expect(
      client.preview({
        subscriptionId,
        billingMode: 'prorated_next_billing_period',
        items: [{ priceId, quantity: 1 }],
      }),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        immediate: null,
        recurring: { money: { totalMinor: 1000 } },
        next: {
          money: { totalMinor: 1010 },
          lines: [
            { quantity: 1, totalMinor: 1000 },
            { quantity: 1, totalMinor: 500 },
            { quantity: -1, totalMinor: -490 },
          ],
        },
      },
    });
  });

  it('preserves a failed renewal identity and never treats failed attempts as capture', async () => {
    const failed = {
      id: transactionId,
      subscription_id: subscriptionId,
      customer_id,
      address_id,
      status: 'past_due',
      origin: 'subscription_recurring',
      collection_mode: 'automatic',
      currency_code: 'USD',
      custom_data: null,
      discount_id: null,
      updated_at: period.ends_at,
      created_at: period.ends_at,
      billing_period: nextPeriod,
      details: detail(500, [item(priceId, 1, 500, recurring)]),
      payments: [
        {
          payment_attempt_id: '00000000-0000-4000-8000-000000000001',
          status: 'error',
          amount: '500',
          captured_at: null,
        },
      ],
    };
    const client = paddleSubscriptionChangesFromEnvironment(env, async () =>
      Response.json({ data: failed }),
    );
    await expect(
      client.lookupTransaction(transactionId),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        status: 'past_due',
        transactionId,
        subscriptionId,
        customerId: customer_id,
        addressId: address_id,
        capturedAt: null,
        capturedMinor: 0,
      },
    });
  });
});
