import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const accountId = 'account_fresh_login_0001';
const userId = 'user_fresh_login_00001';
const current = makeFunctionReference<
  'action',
  { accessToken: string },
  { id: string; source: string; aiBatchesRemaining: number }
>('productAccess:current');
const projects = makeFunctionReference<'query', { state: 'active' }, unknown[]>(
  'projects:list',
);
const preview = makeFunctionReference<
  'action',
  {
    accessToken: string;
    offerKey: 'event_pass' | 'planner_pro';
    projectId?: string;
  },
  { checkoutUrl: string; expiresAt: number }
>('productAccess:previewSandboxCheckout');
const availability = makeFunctionReference<
  'action',
  { accessToken: string },
  { available: boolean }
>('productAccess:getSandboxCheckoutAvailability');
const beginPurchase = makeFunctionReference<
  'action',
  {
    accessToken: string;
    offerKey: 'event_pass' | 'planner_pro';
    idempotencyKey: string;
    projectId?: string;
  },
  { checkoutUrl: string; expiresAt: number }
>('productAccess:beginPurchase');
const purchaseOptions = makeFunctionReference<
  'action',
  { accessToken: string },
  { available: boolean }
>('productAccess:purchaseOptions');

function identity() {
  return {
    tokenIdentifier: `https://auth-dev.tofler.app|${userId}`,
    issuer: 'https://auth-dev.tofler.app',
    subject: userId,
    version: 1,
    environmentKey: 'tablecards-development',
    sessionId: 'session_fresh_login001',
    contextType: 'account',
    accountId,
    membershipId: 'membership_fresh_login01',
    role: 'owner',
    permissions: ['account:read'],
  };
}

describe.each(['unified', 'legacy'] as const)(
  'TableCards %s purchase entry',
  (entry) => {
    const unified = entry === 'unified';
    const options = unified ? purchaseOptions : availability;

    it('lets an owner preview an Event Pass for an active project in that workspace', async () => {
      const projectId = 'project_active_in_workspace';
      const otherProjectId = 'project_other_workspace';
      const archivedProjectId = 'project_archived_in_workspace';
      const accessToken = 'synthetic_sandbox_account_token';
      const checkoutUrl = `https://auth-dev.tofler.app/billing#environment=tablecards-development&order=billing_order_reference_1&proof=${'a'.repeat(43)}`;
      const fixture = vi.fn<typeof fetch>(async (input, init) => {
        expect(new Headers(init?.headers).get('authorization')).toBe(
          `Bearer ${accessToken}`,
        );
        const { pathname, searchParams } = new URL(String(input));
        if (pathname === '/v1/billing/orders/availability') {
          if (unified && init?.method === 'GET') {
            expect(searchParams.get('expectedAccountId')).toBe(accountId);
          } else {
            expect(init?.method).toBe('POST');
            expect(JSON.parse(String(init?.body))).toEqual({
              expectedAccountId: accountId,
            });
          }
          return Response.json({
            available: true,
            ...(unified ? { offers: ['event_pass'] } : {}),
          });
        }
        expect(pathname).toBe('/v1/billing/orders/preview');
        expect(JSON.parse(String(init?.body))).toEqual({
          offerKey: 'event_pass',
          expectedAccountId: accountId,
          returnUrl: 'https://tablecards-dev.tofler.app/settings',
          resource: { kind: 'project', publicId: projectId },
        });
        return Response.json({ checkoutUrl, expiresAt: 1_800_000_000_000 });
      });
      vi.stubGlobal('fetch', fixture);
      const t = convexTest({ schema, modules, transactionLimits: true });
      await t.run(async (ctx) => {
        for (const [publicId, owner, state] of [
          [projectId, accountId, 'active'],
          [otherProjectId, 'account_other_workspace', 'active'],
          [archivedProjectId, accountId, 'archived'],
        ] as const) {
          await ctx.db.insert('projects', {
            accountId: owner,
            publicId,
            state,
            createdByUserId: userId,
            title: 'Sandbox test reception',
            designKind: 'predefined',
            designReference: 'minimal-ivory',
            guestCount: 1,
            revision: 1,
            createdAt: 1,
            updatedAt: 1,
          });
        }
      });
      const owner = t.withIdentity(identity());
      const member = t.withIdentity({ ...identity(), role: 'member' });
      const start = (
        actor: typeof owner,
        args: {
          accessToken: string;
          offerKey: 'event_pass' | 'planner_pro';
          projectId?: string;
        },
      ) =>
        unified
          ? actor.action(beginPurchase, {
              ...args,
              idempotencyKey: 'test_checkout_request_0001',
            })
          : actor.action(preview, args);
      await expect(owner.action(options, { accessToken })).resolves.toEqual({
        available: true,
        ...(unified
          ? {
              offers: ['event_pass'],
              projectScopedOffers: ['event_pass'],
              promotionsAvailable: true,
            }
          : {}),
      });
      await expect(member.action(options, { accessToken })).resolves.toEqual({
        available: false,
      });
      await expect(
        start(member, {
          accessToken,
          offerKey: 'event_pass',
          projectId,
        }),
      ).rejects.toThrow('FORBIDDEN');
      for (const projectId of [otherProjectId, archivedProjectId]) {
        await expect(
          start(owner, {
            accessToken,
            offerKey: 'event_pass',
            projectId,
          }),
        ).rejects.toThrow('NOT_FOUND');
      }
      await expect(
        start(owner, {
          accessToken,
          offerKey: 'planner_pro',
          projectId,
        }),
      ).rejects.toThrow('INVALID_INPUT');
      expect(fixture).toHaveBeenCalledTimes(unified ? 3 : 1);
      expect(
        fixture.mock.calls.every(([input]) =>
          new URL(String(input)).pathname.endsWith('/availability'),
        ),
      ).toBe(true);
      await expect(
        start(owner, { accessToken, offerKey: 'event_pass', projectId }),
      ).resolves.toMatchObject({ checkoutUrl });
      expect(fixture).toHaveBeenCalledTimes(unified ? 5 : 2);
    });
  },
);

// Each action module creates an SDK client that captures its transport at import.
beforeEach(() => vi.resetModules());

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('fresh-account product access with development mocks disabled', () => {
  it('initializes the promised Free batch and loads empty projects without a development mock or AI call', async () => {
    vi.stubEnv('TABLECARDS_DEVELOPMENT_MOCKS_ENABLED', 'false');
    const requests: string[] = [];
    // Only the cross-service transport is substituted. The SDK parsing,
    // TableCards action, account guard and project query run normally.
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input));
        requests.push(url.pathname);
        if (url.pathname === '/v1/checkouts/availability')
          return Response.json({ available: false });
        if (url.pathname === '/v1/product-access') {
          return Response.json({
            version: 1,
            accountId,
            offerKey: 'free',
            offerRevision: 1,
            source: 'default',
            featureFlags: [],
            numericLimits: [],
            unitGrants: [],
            effectiveAt: 1,
            updatedAt: 1,
          });
        }
        if (url.pathname === '/v1/product-access/default') {
          expect(
            new Headers(init?.headers).get('x-tofler-service-authorization'),
          ).toBe('Bearer checkout_service_secret_000000000001');
          const grant = JSON.parse(String(init?.body));
          expect(grant).toMatchObject({
            offerKey: 'free',
            unitGrants: [
              {
                unitType: 'ai_background_batch',
                periodKey: 'welcome-lifetime-v1',
                allowance: 1,
              },
            ],
          });
          return Response.json({
            version: 1,
            accountId,
            source: 'default',
            effectiveAt: 1,
            updatedAt: 1,
            ...grant,
          });
        }
        if (url.pathname === '/v1/product-access/units') {
          return Response.json({
            accountId,
            unitType: 'ai_background_batch',
            periodKey: 'welcome-lifetime-v1',
            allowance: 1,
            reserved: 0,
            consumed: 0,
            available: 1,
            updatedAt: 1,
          });
        }
        throw new Error(`Unexpected request: ${url.pathname}`);
      },
    );
    const t = convexTest({ schema, modules, transactionLimits: true });
    const caller = t.withIdentity(identity());
    const [access, library] = await Promise.all([
      caller.action(current, { accessToken: 'synthetic_fresh_account_token' }),
      caller.query(projects, { state: 'active' }),
    ]);
    expect(access).toMatchObject({
      id: 'free',
      source: 'default',
      maximumActiveProjects: 1,
      aiBatchesRemaining: 1,
    });
    expect(library).toEqual([]);
    expect(requests).toEqual([
      '/v1/product-access',
      '/v1/product-access/default',
      '/v1/product-access/units',
      '/v1/checkouts/availability',
    ]);
    expect(
      await t.run(async (ctx) => await ctx.db.query('aiBatches').take(1)),
    ).toEqual([]);
  });

  it('preserves an already consumed Free batch without requesting another grant', async () => {
    vi.stubEnv('TABLECARDS_DEVELOPMENT_MOCKS_ENABLED', 'false');
    const requests: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url.pathname);
      if (url.pathname === '/v1/checkouts/availability')
        return Response.json({ available: false });
      if (url.pathname === '/v1/product-access') {
        return Response.json({
          version: 1,
          accountId,
          offerKey: 'free',
          offerRevision: 1,
          source: 'default',
          featureFlags: [],
          numericLimits: [],
          unitGrants: [
            {
              unitType: 'ai_background_batch',
              periodKey: 'welcome-lifetime-v1',
              allowance: 1,
            },
          ],
          effectiveAt: 1,
          updatedAt: 1,
        });
      }
      if (url.pathname === '/v1/product-access/units') {
        return Response.json({
          accountId,
          unitType: 'ai_background_batch',
          periodKey: 'welcome-lifetime-v1',
          allowance: 1,
          reserved: 0,
          consumed: 1,
          available: 0,
          updatedAt: 2,
        });
      }
      throw new Error(`Unexpected request: ${url.pathname}`);
    });
    const t = convexTest({ schema, modules, transactionLimits: true });
    await expect(
      t
        .withIdentity(identity())
        .action(current, { accessToken: 'synthetic_fresh_account_token' }),
    ).resolves.toMatchObject({
      id: 'free',
      source: 'default',
      aiBatchesRemaining: 0,
    });
    expect(requests).toEqual([
      '/v1/product-access',
      '/v1/product-access/units',
      '/v1/checkouts/availability',
    ]);
  });

  it('uses an upgrade that wins the default-initialization race', async () => {
    vi.stubEnv('TABLECARDS_DEVELOPMENT_MOCKS_ENABLED', 'false');
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (
        path === '/v1/product-access' ||
        path === '/v1/product-access/default'
      ) {
        const upgraded = path.endsWith('/default');
        return Response.json({
          version: 1,
          accountId,
          offerKey: upgraded ? 'studio' : 'free',
          offerRevision: 1,
          source: upgraded ? 'provider' : 'default',
          featureFlags: [],
          numericLimits: [],
          unitGrants: upgraded
            ? [
                {
                  unitType: 'ai_background_batch',
                  periodKey: 'billing-cycle:1:2',
                  allowance: 30,
                },
              ]
            : [],
          effectiveAt: 1,
          updatedAt: 1,
        });
      }
      if (path === '/v1/product-access/units') {
        return Response.json({
          accountId,
          unitType: 'ai_background_batch',
          periodKey: 'billing-cycle:1:2',
          allowance: 30,
          reserved: 0,
          consumed: 0,
          available: 30,
          updatedAt: 1,
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    const t = convexTest({ schema, modules, transactionLimits: true });
    await expect(
      t
        .withIdentity(identity())
        .action(current, { accessToken: 'synthetic_fresh_account_token' }),
    ).resolves.toMatchObject({
      id: 'studio',
      source: 'provider',
      aiBatchesRemaining: 30,
      collaborationSeats: 5,
    });
  });

  it('refuses an unauthenticated access read before any BFF or AI call', async () => {
    vi.stubEnv('TABLECARDS_DEVELOPMENT_MOCKS_ENABLED', 'false');
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const t = convexTest({ schema, modules, transactionLimits: true });
    await expect(
      t.action(current, { accessToken: 'synthetic_fresh_account_token' }),
    ).rejects.toThrow('UNAUTHENTICATED');
    expect(network).not.toHaveBeenCalled();
  });
});
