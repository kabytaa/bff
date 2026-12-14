import rateLimiterTest from '@convex-dev/rate-limiter/test';
import { convexTest } from 'convex-test';
import { afterEach, expect, it, vi } from 'vitest';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const environment = 'example-production';
const token = 'only-a-synthetic-report-fixture'.repeat(2);
const now = Date.UTC(2026, 7, 5, 9);
const setup = async () => {
  vi.useFakeTimers();
  vi.setSystemTime(now - 86400000);
  vi.stubEnv(
    'BFF_MONITORING_SECRETS_JSON',
    JSON.stringify({
      [environment]: { token, successKey: 'ready', failureKey: 'broken' },
    }),
  );
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  await t.run(async (ctx) => {
    const environmentId = await ctx.db.insert('businessEnvironments', {
      key: environment,
      environmentName: 'Production',
      businessName: 'Example',
      updatedAt: Date.now(),
      operatorWork: {
        version: 1,
        enabled: true,
        presentation: {
          productName: 'Example',
          helpUrl: 'https://example.invalid/',
          contactEmail: 'test@example.invalid',
        },
        support: {
          botKey: 'support',
          fromEmail: 'test@example.invalid',
          fromName: 'Example',
          receivingAddress: 'test@example.invalid',
          replyDomain: 'example.invalid',
          receiptText: 'Received',
          surveyQuestion: 'OK?',
        },
        events: [],
        bots: [],
        skills: [],
        pageCapabilities: [],
        kpis: [
          {
            label: 'Active',
            description: 'Active',
            measure: 'active_customers',
            eventNames: ['ok', 'failure'],
            key: 'active',
          },
          {
            label: 'Ready',
            description: 'Ready',
            measure: 'event_count',
            eventNames: ['ok'],
            key: 'ready',
          },
          {
            label: 'Failed',
            description: 'Failed',
            measure: 'event_count',
            eventNames: ['failure'],
            key: 'broken',
          },
        ],
      },
    });
    for (const test of [false, true]) {
      const at = Date.now();
      const principalId = await ctx.db.insert('authPrincipals', {
        createdAt: at,
      });
      const userId = await ctx.db.insert('businessUsers', {
        environmentId,
        principalId,
        isTestUser: test,
        publicId: 'private-id',
        displayName: 'Private name',
        verifiedEmail: 'hidden@example.invalid',
        firstSignInProvisioningCompletedAt: at,
        activeMembershipCount: 1,
        ownedAccountCount: 1,
        createdAt: at,
        updatedAt: at,
      });
      for (const [i, name] of ['ok', 'ok', 'failure', 'failure'].entries())
        await ctx.db.insert('businessEvents', {
          userId,
          environmentId,
          occurredAt: at,
          receivedAt: at,
          name,
          version: 1,
          deduplicationId: userId + i,
          properties: {
            reason: i === 3 ? 'RATE_LIMITED' : 'EXPORT_FAILED',
            project_reference: 'private-id',
          },
        });
      const accountId = await ctx.db.insert('accounts', {
        environmentId,
        ownerUserId: userId,
        publicId: 'private-id',
        activeMembershipCount: 1,
        pendingInvitationCount: 0,
        createdAt: at,
        updatedAt: at,
      });
      for (const mode of ['live', 'sandbox'] as const) {
        const paymentId = await ctx.db.insert('accountPayments', {
          adjustmentEvidence: [
            {
              providerAdjustmentId: 'adj',
              amountMinor: 100,
              currency: 'USD',
              action: 'refund',
              state: 'approved',
              observedAt: at,
            },
          ],
          environmentId,
          accountId,
          contextKey: mode,
          publicId: 'private-id',
          providerTransactionId: 'private-id',
          binding: {
            provider: { connectionKey: 'private-id', kind: 'paddle', mode },
            customerId: 'private-id',
            addressId: 'private-id',
          },
          money: {
            currency: 'USD',
            subtotalMinor: 100,
            totalMinor: 100,
            taxMinor: 0,
            discountMinor: 0,
            taxBasis: 'inclusive',
          },
          state: 'collected',
          verification: 'verified_lookup',
          providerOccurredAt: at,
          allocations: [],
          createdAt: at,
          updatedAt: at,
        });
        for (const kind of ['adjustment.created', 'adjustment.updated'])
          await ctx.db.insert('paymentProviderEvents', {
            environmentId,
            paymentId,
            state: 'processed',
            traffic: 'platform',
            provider: { mode, kind: 'paddle', connectionKey: 'private-id' },
            providerEventId: 'event-' + kind,
            kind,
            providerObjectId: 'adj',
            providerOccurredAt: at,
            receivedAt: at,
            updatedAt: at,
            payloadDigest: 'digest',
          });
      }
    }
    await ctx.db.insert('paymentProviderEvents', {
      environmentId,
      state: 'processing',
      traffic: 'platform',
      provider: { mode: 'live', kind: 'paddle', connectionKey: 'private-id' },
      providerEventId: 'private-id',
      kind: 'unknown',
      providerObjectId: 'private-id',
      providerOccurredAt: Date.now(),
      receivedAt: Date.now(),
      updatedAt: Date.now(),
      payloadDigest: 'private-id',
    });
  });
  vi.setSystemTime(now);
  return (key = environment, period = 'yesterday', auth = token) =>
    t.fetch('/v1/monitoring/report?environment=' + key + '&period=' + period, {
      headers: { authorization: 'Bearer ' + auth },
    });
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});
it('counts one day, excludes test activity and Sandbox, and reports blocked access without identifiers', async () => {
  const read = await setup();
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const data = await response.json();
  expect(data).toMatchObject({
    signups: 1,
    active: 1,
    firstOutcomes: 1,
    customersWithOutcome: 1,
    outcomes: 2,
    errors: 1,
    payments: 1,
    refunds: 1,
    purchases: 0,
    accessPending: 1,
    paymentReview: true,
    complete: true,
  });
  expect(JSON.stringify(data)).not.toMatch(
    /hidden|private|customerId|example.invalid|EXPORT_FAILED/iu,
  );
  expect(await (await read(environment, 'previous')).json()).toMatchObject({
    active: 0,
    outcomes: 0,
    signups: 0,
    lastEvent: null,
  });
});
it('limits reads to the authenticated Business, fixed windows and rate', async () => {
  const read = await setup();
  expect((await read('elsewhere-production')).status).toBe(403);
  expect((await read(environment, 'recent', 'wrong')).status).toBe(403);
  expect((await read(environment, 'all')).status).toBe(400);
  for (let n = 0; n < 10; n++)
    expect((await read(environment, 'recent')).status).toBe(200);
  expect((await read()).status).toBe(429);
  vi.stubEnv('BFF_MONITORING_SECRETS_JSON', 'bad');
  expect((await read()).status).toBe(403);
});
