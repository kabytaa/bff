import { describe, expect, it, vi } from 'vitest';

import { createBffPurchaseClient } from './purchase';

const checkoutOrigin = 'https://auth-dev.tofler.app';
const context = { contextToken: 'authenticated_account_fixture' };
const expectedAccountId = 'account_public_identifier';
const returnUrl = 'https://tablecards-dev.tofler.app/settings';
const expiresAt = 1_800_000_000_000;
const providerHandoff = `${checkoutOrigin}/billing#environment=tablecards-development&order=billing_order_reference_1&proof=${'a'.repeat(43)}`;
const legacyHandoff = `${checkoutOrigin}/checkout?checkout=checkout_reference_000001`;
const providerAvailability = {
  available: true,
  offers: ['event_pass', 'studio', 'unknown_offer'],
  personalOffer: {
    key: 'winback',
    label: 'Save on Studio',
    validBefore: expiresAt,
    offers: ['studio', 'unknown_offer'],
  },
};

function client(fetch: typeof globalThis.fetch) {
  return createBffPurchaseClient({
    bffBaseUrl: 'https://bff-dev.example.invalid',
    environmentKey: 'tablecards-development',
    serviceToken: 'fixture_checkout_service_credential',
    checkoutOrigin,
    legacyOffers: ['studio'],
    offers: ['event_pass', 'studio'],
    projectScopedOffers: ['event_pass'],
    fetch,
  });
}

function request(offerKey: string) {
  return {
    preview: { offerKey, expectedAccountId, returnUrl },
    projectSelected: false,
    resolveProject: vi.fn(async () => ({
      kind: 'project' as const,
      publicId: 'project_public_identifier',
    })),
    legacyCheckoutRequest: vi.fn(() => ({
      idempotencyKey: 'checkout_request_0000000001',
      offer: {
        key: 'studio',
        revision: 1,
        displayName: 'Studio',
        priceUsdCents: 1900,
        billing: 'monthly' as const,
      },
      grant: {
        offerKey: 'studio',
        offerRevision: 1,
        featureFlags: [{ key: 'team_access', enabled: true }],
        numericLimits: [],
        unitGrants: [],
      },
      accountPolicy: {
        seatLimit: 5,
        adminRoleEnabled: true,
        memberInvitationsEnabled: true,
      },
      returnUrl,
    })),
  };
}

describe('shared purchase routing', () => {
  it('uses the authorized provider options and scopes a purchase at the Business server', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      const { pathname, searchParams } = new URL(String(input));
      if (pathname === '/v1/billing/orders/availability') {
        if (init?.method === 'POST') {
          expect(JSON.parse(String(init.body))).toEqual({
            expectedAccountId,
            optOutPromotionKey: 'winback',
          });
        } else {
          expect(searchParams.get('expectedAccountId')).toBe(expectedAccountId);
        }
        return Response.json(providerAvailability);
      }
      expect(pathname).toBe('/v1/billing/orders/preview');
      expect(JSON.parse(String(init?.body))).toEqual({
        ...request('event_pass').preview,
        resource: { kind: 'project', publicId: 'project_public_identifier' },
        promotion: { kind: 'code', value: 'sample' },
      });
      return Response.json({ checkoutUrl: providerHandoff, expiresAt });
    });
    const purchase = client(fetch);
    await expect(
      purchase.purchaseOptions(context, {
        expectedAccountId,
        optOutPromotionKey: 'winback',
      }),
    ).resolves.toEqual({
      available: true,
      offers: ['event_pass', 'studio'],
      projectScopedOffers: ['event_pass'],
      promotionsAvailable: true,
      personalOffer: {
        ...providerAvailability.personalOffer,
        offers: ['studio'],
      },
    });

    const launch = request('event_pass');
    await expect(
      purchase.beginPurchase(context, {
        ...launch,
        projectSelected: true,
        preview: {
          ...launch.preview,
          promotion: { kind: 'code', value: 'sample' },
        },
      }),
    ).resolves.toEqual({ checkoutUrl: providerHandoff, expiresAt });
    expect(launch.resolveProject).toHaveBeenCalledOnce();
    expect(launch.legacyCheckoutRequest).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('uses legacy checkout only after explicit provider unavailability and legacy authorization', async () => {
    const launch = request('studio');
    const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
      switch (new URL(String(input)).pathname) {
        case '/v1/billing/orders/availability':
          return Response.json({ available: false, offers: [] });
        case '/v1/checkouts/availability':
          return Response.json({ available: true });
        case '/v1/checkouts':
          expect(JSON.parse(String(init?.body))).toEqual(
            launch.legacyCheckoutRequest(),
          );
          return Response.json({
            provider: 'mock',
            checkoutUrl: legacyHandoff,
            expiresAt,
          });
        default:
          throw new Error('Unexpected request');
      }
    });
    const purchase = client(fetch);
    await expect(
      purchase.purchaseOptions(context, { expectedAccountId }),
    ).resolves.toEqual({
      available: true,
      offers: ['studio'],
      projectScopedOffers: [],
      promotionsAvailable: false,
    });
    await expect(purchase.beginPurchase(context, launch)).resolves.toEqual({
      checkoutUrl: legacyHandoff,
      expiresAt,
    });
    await expect(
      purchase.beginPurchase(context, {
        ...launch,
        preview: {
          ...launch.preview,
          promotion: { kind: 'code', value: 'sample' },
        },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it.each([
    ['unavailable service', () => Response.json({}, { status: 503 })],
    ['malformed availability', () => Response.json({})],
  ])('does not fall back on %s', async (_label, response) => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => response());
    const purchase = client(fetch);
    await expect(
      purchase.purchaseOptions(context, { expectedAccountId }),
    ).rejects.toMatchObject({ code: 'RETRYABLE_UNAVAILABLE' });
    await expect(
      purchase.beginPurchase(context, request('studio')),
    ).rejects.toMatchObject({ code: 'RETRYABLE_UNAVAILABLE' });
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [input] of fetch.mock.calls) {
      expect(new URL(String(input)).pathname).toBe(
        '/v1/billing/orders/availability',
      );
    }
  });

  it.each([
    ['failed quote', () => Response.json({}, { status: 503 })],
    [
      'cross-origin quote',
      () =>
        Response.json({
          checkoutUrl: providerHandoff.replace(
            checkoutOrigin,
            'https://elsewhere.example',
          ),
          expiresAt,
        }),
    ],
  ])('does not fall back after a %s', async (_label, response) => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementationOnce(async () => Response.json(providerAvailability))
      .mockImplementationOnce(async () => response());
    await expect(
      client(fetch).beginPurchase(context, request('studio')),
    ).rejects.toMatchObject({ code: 'RETRYABLE_UNAVAILABLE' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetch.mock.calls[1]?.[0])).pathname).toBe(
      '/v1/billing/orders/preview',
    );
  });
});
