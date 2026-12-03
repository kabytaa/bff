import { describe, expect, it, vi } from 'vitest';

import {
  createPaddleSandboxClient,
  paddleSandboxClientFromEnvironment,
  PaddleSandboxConfigurationError,
  PADDLE_SANDBOX_API_KEY,
} from './paddle';

const fakeKey = [
  'pdl',
  'sdbx',
  'apikey',
  'a'.repeat(26),
  'b'.repeat(22),
  'ccc',
].join('_');
const customerId = `ctm_${'c'.repeat(26)}`;
const addressId = `add_${'a'.repeat(26)}`;
const priceId = `pri_${'p'.repeat(26)}`;
const extraPriceId = `pri_${'q'.repeat(26)}`;
const transactionId = `txn_${'t'.repeat(26)}`;
const subscriptionId = `sub_${'s'.repeat(26)}`;
const timestamp = '2026-12-03T08:01:00.123456Z';
const periodEnd = '2027-01-03T08:01:00.123456Z';

const price = {
  id: priceId,
  unit_price: { amount: '500', currency_code: 'USD' },
  tax_mode: 'external',
  billing_cycle: null,
  trial_period: null,
};
const acceptedInput = {
  items: [{ priceId, quantity: 1 }],
  currency: 'USD',
  customerId,
  addressId,
};

function transaction() {
  return {
    id: transactionId,
    customer_id: customerId,
    address_id: addressId,
    discount_id: null,
    subscription_id: null,
    billing_period: null,
    collection_mode: 'automatic',
    status: 'completed',
    origin: 'api',
    updated_at: timestamp,
    created_at: timestamp,
    currency_code: 'USD',
    items: [{ quantity: 1, price }],
    custom_data: {
      bff_order_ref: 'browser-editable',
      email: 'redacted@example.invalid',
    },
    details: {
      totals: {
        subtotal: '500',
        discount: '0',
        tax: '50',
        total: '550',
        credit: '0',
        grand_total: '550',
        balance: '0',
        currency_code: 'USD',
      },
      line_items: [{ price_id: priceId, quantity: 1 }],
    },
    payments: [
      {
        payment_attempt_id: '00000000-0000-4000-8000-000000000001',
        status: 'captured',
        amount: '550',
        captured_at: timestamp,
        method_details: {
          card: { last4: '1234', cardholder_name: 'Private name' },
        },
      },
      {
        payment_attempt_id: '00000000-0000-4000-8000-000000000002',
        status: 'error',
        amount: '550',
        captured_at: null,
        error_code: 'declined',
      },
    ],
  };
}

function stub(response: () => Response | Promise<Response>) {
  const fetcher = vi.fn<typeof fetch>(async () => await response());
  return {
    fetcher,
    client: createPaddleSandboxClient({ apiKey: fakeKey, fetcher }),
  };
}

describe('Paddle Sandbox API adapter', () => {
  it('pins Sandbox and refuses live or malformed keys without exposing them', () => {
    const fetcher = vi.fn<typeof fetch>();
    const liveKey = fakeKey.replace('_sdbx_', '_live_');
    expect(() => paddleSandboxClientFromEnvironment({}, fetcher)).toThrow(
      PaddleSandboxConfigurationError,
    );
    expect(() =>
      paddleSandboxClientFromEnvironment(
        { [PADDLE_SANDBOX_API_KEY]: liveKey },
        fetcher,
      ),
    ).toThrow('A valid Paddle Sandbox API key is required.');
    expect(() =>
      createPaddleSandboxClient({ apiKey: 'invalid test key', fetcher }),
    ).toThrow(PaddleSandboxConfigurationError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('creates a registered automatic transaction and emits only normalized, safe observations', async () => {
    const { client, fetcher } = stub(() =>
      Response.json({ data: transaction() }, { status: 201 }),
    );
    const result = await client.createTransaction({
      ...acceptedInput,
      reconciliationKey: 'commit:synthetic-order',
    });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://sandbox-api.paddle.com/transactions');
    expect(options).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: { 'Paddle-Version': '1', Authorization: `Bearer ${fakeKey}` },
    });
    expect(JSON.parse(String(options?.body))).toEqual({
      items: [{ price_id: priceId, quantity: 1 }],
      currency_code: 'USD',
      customer_id: customerId,
      address_id: addressId,
      collection_mode: 'automatic',
      custom_data: { bff_order_ref: 'commit:synthetic-order' },
    });
    expect(result).toEqual({
      ok: true,
      data: {
        transactionId,
        customerId,
        addressId,
        subscriptionId: null,
        discountId: null,
        status: 'completed',
        origin: 'api',
        collectionMode: 'automatic',
        billingPeriod: null,
        updatedAt: Date.parse(timestamp),
        createdAt: Date.parse(timestamp),
        capturedAt: Date.parse(timestamp),
        capturedMinor: 550,
        items: [
          {
            priceId,
            quantity: 1,
            unitAmountMinor: 500,
            currency: 'USD',
            taxMode: 'external',
            billingCycle: null,
            trialPeriod: null,
          },
        ],
        money: {
          currency: 'USD',
          subtotalMinor: 500,
          discountMinor: 0,
          taxMinor: 50,
          totalMinor: 550,
          creditMinor: 0,
          grandTotalMinor: 550,
          balanceMinor: 0,
          taxBasis: 'exclusive',
        },
      },
    });
  });

  it('compares an interrupted dispatch marker without returning provider metadata', async () => {
    const { client } = stub(() => Response.json({ data: transaction() }));
    await expect(
      client.getTransaction(transactionId, 'browser-editable'),
    ).resolves.toMatchObject({
      ok: true,
      data: { dispatchKeyMatches: true, createdAt: Date.parse(timestamp) },
    });
    const mismatch = await client.getTransaction(
      transactionId,
      'different-order',
    );
    expect(mismatch).toMatchObject({
      ok: true,
      data: { dispatchKeyMatches: false },
    });
    expect(JSON.stringify(mismatch)).not.toContain('browser-editable');
    expect(JSON.stringify(mismatch)).not.toContain('redacted@example.invalid');
  });

  it('previews without a transaction reference and preserves unknown tax basis', async () => {
    const original = transaction();
    const { client, fetcher } = stub(() =>
      Response.json({
        data: {
          customer_id: customerId,
          address_id: addressId,
          discount_id: null,
          currency_code: 'USD',
          items: [
            { price: { ...price, tax_mode: 'account_setting' }, quantity: 1 },
          ],
          details: {
            ...original.details,
            totals: { ...original.details.totals, balance: '550' },
          },
        },
      }),
    );
    await expect(
      client.previewTransaction(acceptedInput),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        customerId,
        addressId,
        money: { taxBasis: null, balanceMinor: 550 },
      },
    });
    expect(fetcher).toHaveBeenCalledWith(
      'https://sandbox-api.paddle.com/transactions/preview',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('rejects invalid IDs, duplicate prices and client-shaped fields before I/O', async () => {
    const { client, fetcher } = stub(() =>
      Response.json({ data: transaction() }),
    );
    const badInput = {
      ...acceptedInput,
      checkout: { url: 'https://other.invalid' },
    };
    for (const result of [
      await client.createTransaction(badInput),
      await client.previewTransaction({
        ...acceptedInput,
        items: [...acceptedInput.items, ...acceptedInput.items],
      }),
      await client.getTransaction('../customers'),
      await client.getSubscription(transactionId),
      await client.createTransaction({
        ...acceptedInput,
        reconciliationKey: 'email@example.invalid',
      }),
    ])
      expect(result).toEqual({ ok: false, code: 'invalid_input' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('fails closed on details mismatch, malformed totals, duplicate captures and wrong IDs', async () => {
    const original = transaction();
    for (const data of [
      { ...original, id: `txn_${'x'.repeat(26)}` },
      {
        ...original,
        details: {
          ...original.details,
          line_items: [{ price_id: extraPriceId, quantity: 1 }],
        },
      },
      {
        ...original,
        details: {
          ...original.details,
          line_items: [{ price_id: priceId, quantity: 2 }],
        },
      },
      {
        ...original,
        details: {
          ...original.details,
          totals: { ...original.details.totals, total: '9007199254740999' },
        },
      },
      {
        ...original,
        details: {
          ...original.details,
          totals: { ...original.details.totals, currency_code: 'EUR' },
        },
      },
      { ...original, payments: [original.payments[0], original.payments[0]] },
    ]) {
      const { client } = stub(() => Response.json({ data }));
      await expect(client.getTransaction(transactionId)).resolves.toEqual({
        ok: false,
        code: 'provider_response_invalid',
      });
    }
  });

  it('separates rejection, unavailable lookups and unknown dispatch with no retries or raw errors', async () => {
    const { client, fetcher } = stub(() => {
      throw new Error('raw private provider failure');
    });
    await expect(client.createTransaction(acceptedInput)).resolves.toEqual({
      ok: false,
      code: 'dispatch_unknown',
    });
    expect(fetcher).toHaveBeenCalledOnce();
    await expect(client.getTransaction(transactionId)).resolves.toEqual({
      ok: false,
      code: 'provider_unavailable',
    });
    const rejected = stub(
      () => new Response('provider private rejection', { status: 422 }),
    );
    await expect(
      rejected.client.createTransaction(acceptedInput),
    ).resolves.toEqual({ ok: false, code: 'provider_rejected', status: 422 });
    const uncertain = stub(
      () => new Response('provider private failure', { status: 500 }),
    );
    await expect(
      uncertain.client.createTransaction(acceptedInput),
    ).resolves.toEqual({ ok: false, code: 'dispatch_unknown', status: 500 });
    const malformedSuccess = stub(() =>
      Response.json({ data: { bogus: true } }),
    );
    await expect(
      malformedSuccess.client.createTransaction(acceptedInput),
    ).resolves.toEqual({ ok: false, code: 'dispatch_unknown' });
  });

  it('exposes exact subscription price set and provider coverage/version timestamps', async () => {
    const billingCycle = { interval: 'month', frequency: 1 };
    const { client, fetcher } = stub(() =>
      Response.json({
        data: {
          id: subscriptionId,
          customer_id: customerId,
          address_id: addressId,
          status: 'active',
          collection_mode: 'automatic',
          currency_code: 'USD',
          billing_cycle: billingCycle,
          current_billing_period: { starts_at: timestamp, ends_at: periodEnd },
          next_billed_at: periodEnd,
          updated_at: timestamp,
          items: [
            {
              price: { ...price, billing_cycle: billingCycle },
              quantity: 1,
              status: 'active',
              recurring: true,
            },
          ],
        },
      }),
    );
    await expect(client.getSubscription(subscriptionId)).resolves.toMatchObject(
      {
        ok: true,
        data: {
          subscriptionId,
          customerId,
          addressId,
          status: 'active',
          collectionMode: 'automatic',
          currency: 'USD',
          nextBilledAt: Date.parse(periodEnd),
          updatedAt: Date.parse(timestamp),
          billingCycle,
          currentBillingPeriod: {
            startsAt: Date.parse(timestamp),
            endsAt: Date.parse(periodEnd),
          },
          items: [
            {
              priceId,
              quantity: 1,
              unitAmountMinor: 500,
              status: 'active',
              recurring: true,
              billingCycle,
            },
          ],
        },
      },
    );
    expect(fetcher).toHaveBeenCalledWith(
      `https://sandbox-api.paddle.com/subscriptions/${subscriptionId}`,
      expect.objectContaining({ method: 'GET' }),
    );
  });
});
