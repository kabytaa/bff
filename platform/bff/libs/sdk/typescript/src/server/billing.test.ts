import { describe, expect, it, vi } from 'vitest';

import { BffBillingError, createBffBillingClient } from './billing';

const bffBaseUrl = 'https://bff-dev.example.invalid';
const environmentKey = 'tablecards-development';
const serviceToken = 'fixture_checkout_service_credential';
const contextToken = 'fixture_authenticated_account_context';
const request = {
  offerKey: 'event-pass',
  expectedAccountId: 'account_public_identifier',
  returnUrl: 'https://tablecards-dev.tofler.app/account',
  resource: { kind: 'project', publicId: 'project_public_identifier' } as const,
};

describe('BFF server billing SDK', () => {
  it('reads sandbox availability using both scoped credentials', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ available: true }),
    );
    const client = createBffBillingClient({
      bffBaseUrl,
      environmentKey,
      serviceToken,
      fetch,
    });
    await expect(client.getAvailability({ contextToken })).resolves.toEqual({
      available: true,
    });
    const call = fetch.mock.calls[0];
    expect(String(call?.[0])).toBe(
      `${bffBaseUrl}/v1/billing/orders/availability`,
    );
    expect(call?.[1]).toMatchObject({
      method: 'GET',
      headers: {
        authorization: `Bearer ${contextToken}`,
        'x-tofler-environment': environmentKey,
        'x-tofler-service-authorization': `Bearer ${serviceToken}`,
      },
    });
    expect(call?.[1]?.body).toBeUndefined();
  });

  it('forwards only bounded Business scope and refuses redirects with credentials', async () => {
    const checkoutUrl = `https://auth-dev.tofler.app/billing#environment=${environmentKey}&order=billing_order_reference_1&proof=${'a'.repeat(43)}`;
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ checkoutUrl, expiresAt: 1_800_000_000_000 }),
    );
    const client = createBffBillingClient({
      bffBaseUrl,
      environmentKey,
      serviceToken,
      fetch,
    });
    await expect(
      client.preview({ contextToken }, request),
    ).resolves.toMatchObject({ checkoutUrl });
    const call = fetch.mock.calls[0];
    expect(String(call?.[0])).toBe(`${bffBaseUrl}/v1/billing/orders/preview`);
    expect(call?.[1]).toMatchObject({
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      headers: {
        authorization: `Bearer ${contextToken}`,
        'x-tofler-environment': environmentKey,
        'x-tofler-service-authorization': `Bearer ${serviceToken}`,
      },
      body: JSON.stringify(request),
    });
  });

  it('fails closed without leaking a provider response or returning an invalid link', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({
        checkoutUrl: 'https://auth-dev.tofler.app/checkout',
        expiresAt: 1,
      }),
    );
    const client = createBffBillingClient({
      bffBaseUrl,
      environmentKey,
      serviceToken,
      fetch,
    });
    await expect(client.preview({ contextToken }, request)).rejects.toEqual(
      new BffBillingError('RETRYABLE_UNAVAILABLE', 503),
    );
  });
});
