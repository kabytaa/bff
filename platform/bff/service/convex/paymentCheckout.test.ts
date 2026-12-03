import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOMER_AUTH_CONFIGURATION_VERSION,
  DEFAULT_ACCOUNT_POLICY,
  DEFAULT_BUSINESS_ACCOUNT_POLICY,
  DEFAULT_SESSION_POLICY,
} from '@bff/contracts';
import { BACKOFFICE_OPERATOR_EMAILS } from '@bff/static-config';
import { api, internal } from './_generated/api';
import { makeBillingHandoff, verifyBillingHandoff } from './lib/paymentHandoff';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const environmentKey = 'tablecards-development';
const sessionPublicId = 'session_checkout_owner_0001';
const orderPublicId = 'order_checkout_fixture_0001';
const projectPublicId = 'project_checkout_fixture_0001';
const orderArgs = { environmentKey, sessionPublicId, orderPublicId };
const now = Date.UTC(2026, 11, 3, 10);
const day = 86_400_000;
const provider = {
  kind: 'paddle',
  mode: 'sandbox',
  connectionKey: 'fixture-paddle',
} as const;
const binding = {
  provider,
  customerId: `ctm_${'c'.repeat(26)}`,
  addressId: `add_${'a'.repeat(26)}`,
};
const transactionId = `txn_${'t'.repeat(26)}`;
const fixturePriceId = `pri_${'p'.repeat(26)}`;
const termsVersion = 'fixture-2026-12-03';
const termsDigest = 'a'.repeat(64);
const money = {
  currency: 'USD',
  subtotalMinor: 500,
  discountMinor: 0,
  taxMinor: 0,
  totalMinor: 500,
  taxBasis: 'exclusive',
} as const;

async function fixture(cadence: 'one_time' | 'monthly' = 'one_time') {
  vi.stubEnv('BFF_PADDLE_SANDBOX_CONNECTION', provider.connectionKey);
  vi.stubEnv('BFF_CUSTOMER_AUTH_ISSUER', 'https://auth-dev.tofler.app');
  const t = convexTest({ schema, modules, transactionLimits: true });
  const operator = t.withIdentity({
    issuer: 'https://accounts.google.com',
    subject: 'fixture-operator',
    email: BACKOFFICE_OPERATOR_EMAILS[0],
    emailVerified: true,
  });
  await t.mutation(internal.businessEnvironments.create, {
    key: environmentKey,
    businessName: 'TableCards',
    environmentName: 'Development',
  });
  await t.mutation(internal.businessEnvironments.configureCustomerAuth, {
    key: environmentKey,
    expectedRevision: 0,
    configuration: {
      version: CUSTOMER_AUTH_CONFIGURATION_VERSION,
      definitionRevision: 1,
      definitionFingerprint: 'fnv1a64:0000000000000000',
      presentation: {
        productName: 'TableCards',
        theme: 'system',
        accentColor: '#D3573C',
      },
      enabledProviders: ['google'],
      developmentAutomationEnabled: true,
      transport: {
        webOrigins: ['https://tablecards-dev.tofler.app'],
        sessionAdapterBaseUrl: 'https://tablecards-api.invalid',
        defaultPostLoginPath: '/',
      },
      sessionPolicy: DEFAULT_SESSION_POLICY,
      accountPolicy: DEFAULT_BUSINESS_ACCOUNT_POLICY,
      accountDefaults: DEFAULT_ACCOUNT_POLICY,
    },
  });
  const owner = await t.mutation(internal.customerAuth.bootstrapCustomer, {
    environmentKey,
    provider: 'google',
    issuer: 'https://accounts.google.com',
    subject: 'sandbox-checkout-owner',
    profile: {
      verifiedEmail: 'fixture@example.invalid',
      displayName: 'Fixture Owner',
    },
    candidates: {
      userPublicId: 'user_checkout_owner_0001',
      accountPublicId: 'account_checkout_000001',
      membershipPublicId: 'membership_checkout_0001',
    },
    now,
  });
  if (owner.kind !== 'ok' || !owner.customer.accounts[0])
    throw new Error('Missing fixture owner');
  const account = owner.customer.accounts[0];
  const auth = {
    environmentKey,
    userPublicId: owner.customer.user.id,
    accountPublicId: account.id,
    membershipPublicId: account.membership.id,
  };
  await operator.mutation(api.customerBackoffice.setTestUser, {
    environmentKey,
    userPublicId: auth.userPublicId,
    isTestUser: true,
    expectedIsTestUser: false,
  });
  await t.mutation(internal.productAccess.ensureDefaultForAccount, {
    ...auth,
    offerKey: 'free',
    offerRevision: 1,
    featureFlags: [{ key: 'ai_backgrounds', enabled: true }],
    numericLimits: [{ key: 'maximum_cards_per_project', value: 25 }],
    unitGrants: [
      {
        unitType: 'ai_background_batch',
        allowance: 1,
        periodKey: 'welcome-lifetime-v1',
      },
    ],
    now,
  });
  const { sessionId } = await t.run(async (ctx) => {
    const user = await ctx.db.query('businessUsers').first();
    if (!user) throw new Error('Missing fixture user');
    const sessionId = await ctx.db.insert('businessSessions', {
      environmentId: user.environmentId,
      userId: user._id,
      publicId: sessionPublicId,
      handleHash: 'synthetic-handle',
      provider: 'development',
      providerAuthenticatedAt: now,
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now + day,
      absoluteExpiresAt: now + day,
      cleanupAt: now + day,
    });
    return { sessionId };
  });
  const offerKey = cadence === 'one_time' ? 'event_pass' : 'planner_pro';
  const offer = {
    offerKey,
    revision: 1,
    label: cadence === 'one_time' ? 'Event Pass' : 'Planner Pro',
    cadence,
    currency: 'USD',
    termsVersion,
    termsDigest,
    items: [
      {
        key: 'plan',
        label: 'Plan',
        minQuantity: 1,
        maxQuantity: 1,
        providerPriceId: fixturePriceId,
        unitAmountMinor: 500,
        benefits: [
          {
            capability: {
              key: 'ai_background_batch',
              behavior: 'consumable' as const,
            },
            quantity: 2,
            scope:
              cadence === 'one_time'
                ? ('selected_resource' as const)
                : ('account' as const),
            interval:
              cadence === 'one_time'
                ? { kind: 'fixed_days' as const, days: 90 }
                : { kind: 'funded_period' as const },
          },
        ],
      },
    ],
  };
  const unpublished = await operator.mutation(api.paymentSetup.publishOffer, {
    ...offer,
    expectedActiveRevision: null,
  });
  await operator.mutation(api.paymentSetup.optInSandboxAccount, {
    accountPublicId: auth.accountPublicId,
    binding,
  });
  const quote = {
    ...auth,
    money,
    orderPublicId,
    sessionPublicId,
    now,
    offerKey,
    offerConfigId: unpublished,
    ...(cadence === 'one_time' ? { projectPublicId } : {}),
    bindingCustomerId: binding.customerId,
    bindingAddressId: binding.addressId,
    returnUrl: 'https://tablecards-dev.tofler.app/settings',
  };
  const acceptance = {
    ...orderArgs,
    revision: 1,
    termsVersion,
    termsDigest,
    acceptanceKey: 'accept_checkout_00000000001',
    dispatchKey: 'synthetic_command_identity_0000001',
    now,
  };
  async function bind() {
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    const claim = await t.mutation(
      internal.paymentOrders.claimAcceptance,
      acceptance,
    );
    if (!claim) throw new Error('Order dispatch fixture was not claimed');
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: claim.orderId,
      result: { kind: 'bound', transactionId },
      now,
    });
    return claim.orderId;
  }
  async function event(
    suffix: string,
    kind:
      | 'transaction.completed'
      | 'transaction.payment_failed'
      | 'subscription.updated'
      | 'subscription.canceled' = 'transaction.completed',
    objectId = transactionId,
    receivedAt = now + 30_000,
  ) {
    return await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: `evt_${suffix}`,
      kind,
      providerObjectId: objectId,
      providerOccurredAt: now + 30_000,
      payloadDigest: 'b'.repeat(64),
      now: receivedAt,
    });
  }
  function settlement(eventId: Awaited<ReturnType<typeof event>>) {
    return {
      eventId,
      paymentPublicId: 'payment_checkout_fixture_1',
      subscriptionPublicId: 'subscription_checkout_fixture_1',
      customerId: binding.customerId,
      money,
      capturedAt: now + 30_000,
      exactItemsAndBilling: true,
      capturedMinor: 500,
      now: now + 31_000,
      ...(cadence === 'monthly'
        ? {
            subscription: {
              providerSubscriptionId: `sub_${'s'.repeat(26)}`,
              periodStartAt: now + 29_000,
              paidThroughAt: now + 30 * day,
              nextBillingAt: now + 30 * day,
            },
          }
        : {}),
    };
  }
  return {
    t,
    operator,
    auth,
    quote,
    acceptance,
    offer,
    sessionId,
    bind,
    event,
    settlement,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Sandbox checkout and verified funding', () => {
  it('migrates only the default opening balance and closes the legacy mock writer', async () => {
    const { t, auth } = await fixture();
    expect(await t.query(internal.checkouts.availability, auth)).toEqual({
      available: false,
    });
    const state = await t.run(async (ctx) => ({
      legacy: await ctx.db.query('accountAccessGrants').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
      orders: await ctx.db.query('accountOrders').collect(),
    }));
    expect(state.legacy?.source).toBe('default');
    expect(state.orders).toHaveLength(0);
    expect(state.benefits).toHaveLength(3);
    expect(
      state.benefits.every(
        (benefit) => benefit.source.kind === 'legacy_default',
      ),
    ).toBe(true);
  });

  it('only claims an exact, current quote once and invalidates a revoked session', async () => {
    const { t, quote, acceptance, sessionId } = await fixture();
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, {
        ...acceptance,
        termsDigest: 'c'.repeat(64),
      }),
    ).rejects.toThrow('quote changed');
    const claims = await Promise.all([
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    await t.run(async (ctx) => ctx.db.patch(sessionId, { revokedAt: now }));
    await expect(
      t.query(internal.paymentOrders.readOrder, { ...orderArgs, now }),
    ).rejects.toThrow('current session');
  });

  it('requires a new quote after a new offer revision and rejects an unregistered return origin', async () => {
    const { t, quote, operator, acceptance, offer } = await fixture();
    await expect(
      t.mutation(internal.paymentOrders.saveQuote, {
        ...quote,
        returnUrl: 'https://outside.example.invalid/settings',
      }),
    ).rejects.toThrow('origin is unregistered');
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    await operator.mutation(api.paymentSetup.publishOffer, {
      ...offer,
      revision: 2,
      expectedActiveRevision: 1,
    });
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ).rejects.toThrow('no longer available');
  });

  it('resumes an interrupted order without dispatching a second transaction', async () => {
    const { t, quote, acceptance } = await fixture();
    await t.mutation(internal.paymentOrders.saveQuote, quote);
    const claim = await t.mutation(
      internal.paymentOrders.claimAcceptance,
      acceptance,
    );
    if (!claim) throw new Error('Missing fixture claim');
    await t.mutation(internal.paymentOrders.resolveDispatch, {
      orderId: claim.orderId,
      result: { kind: 'review', code: 'dispatch_unknown' },
      now,
    });
    await expect(
      t.mutation(internal.paymentOrders.claimAcceptance, acceptance),
    ).resolves.toBeNull();
    await expect(
      t.query(internal.paymentOrders.loadInterruptedDispatch, {
        orderPublicId,
        now,
      }),
    ).resolves.toMatchObject({ order: { state: 'reconciling' } });
    await expect(
      t.mutation(internal.paymentOrders.bindRecoveredDispatch, {
        orderId: claim.orderId,
        dispatchKey: 'wrong-command',
        transactionId,
        now,
      }),
    ).rejects.toThrow('changed during recovery');
    await t.mutation(internal.paymentOrders.bindRecoveredDispatch, {
      orderId: claim.orderId,
      dispatchKey: claim.correlationKey,
      transactionId,
      now,
    });
    const status = await t.query(internal.paymentOrders.readOrder, {
      ...orderArgs,
      now,
    });
    expect(status).toMatchObject({
      status: 'checkout_pending',
      checkout: { transactionId },
    });
    expect(
      await t.run(async (ctx) => ctx.db.query('accountPayments').first()),
    ).toBeNull();
  });

  it('signed receipt deduplication and separate redelivery only fund the exact event once', async () => {
    const { t, bind, event, settlement } = await fixture();
    await bind();
    const receipt = await event('first');
    expect(await event('first')).toBe(receipt);
    const second = await event('redelivery');
    await Promise.all([
      t.mutation(internal.paymentEvents.settle, settlement(receipt)),
      t.mutation(internal.paymentEvents.settle, settlement(second)),
    ]);
    const state = await t.run(async (ctx) => ({
      orders: await ctx.db.query('accountOrders').collect(),
      payments: await ctx.db.query('accountPayments').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.orders[0]?.state).toBe('fulfilled');
    expect(state.payments).toHaveLength(1);
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order'),
    ).toMatchObject([
      {
        quantity: 2,
        effectiveAt: now + 30_000,
        expiresAt: now + 30_000 + 90 * day,
        scope: {
          kind: 'resource',
          resourceKind: 'project',
          resourceKey: projectPublicId,
        },
      },
    ]);
  });

  it('retains a mismatched collection with no order allocation or paid benefits', async () => {
    const { t, bind, event, settlement } = await fixture();
    await bind();
    await t.mutation(internal.paymentEvents.settle, {
      ...settlement(await event('wrong-total')),
      capturedMinor: 501,
      money: { ...money, totalMinor: 501 },
    });
    const state = await t.run(async (ctx) => ({
      order: await ctx.db.query('accountOrders').first(),
      payment: await ctx.db.query('accountPayments').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.order).toMatchObject({
      state: 'reconciling',
      funding: { state: 'mismatch' },
    });
    expect(state.payment).toMatchObject({ state: 'mismatch', allocations: [] });
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order'),
    ).toHaveLength(0);
  });

  it('ignores a stale failed event after initial funding and keeps the paid monthly coverage', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    const orderId = await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('monthly')),
    );
    await t.mutation(internal.paymentEvents.noteStatus, {
      eventId: await event('old-failure', 'transaction.payment_failed'),
      result: 'payment_failed',
      now: now + 90_000,
    });
    const state = await t.run(async (ctx) => ({
      order: await ctx.db.get(orderId),
      subscription: await ctx.db.query('accountSubscriptions').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.order?.funding.state).toBe('collected');
    expect(state.subscription).toMatchObject({
      state: 'active',
      paidThroughAt: now + 30 * day,
    });
    expect(
      state.benefits.filter((benefit) => benefit.source.kind === 'order')[0],
    ).toMatchObject({ effectiveAt: now + 29_000, expiresAt: now + 30 * day });
  });

  it('binds the private handoff to one order, one Business and a finite expiry', async () => {
    vi.stubEnv('BFF_PADDLE_SANDBOX_HANDOFF_SECRET', 'a'.repeat(43));
    const proof = await makeBillingHandoff(
      environmentKey,
      orderPublicId,
      sessionPublicId,
      now,
    );
    await expect(
      verifyBillingHandoff(environmentKey, orderPublicId, proof, now),
    ).resolves.toBe(sessionPublicId);
    await expect(
      verifyBillingHandoff(environmentKey, 'different-order', proof, now),
    ).rejects.toThrow('invalid or expired');
    await expect(
      verifyBillingHandoff('different-environment', orderPublicId, proof, now),
    ).rejects.toThrow('invalid or expired');
    await expect(
      verifyBillingHandoff(
        environmentKey,
        orderPublicId,
        proof,
        now + 3_600_000,
      ),
    ).rejects.toThrow('invalid or expired');
  });

  it('creates one renewal order and one new allowance for a contiguous funded period', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const renewalTransaction = `txn_${'r'.repeat(26)}`;
    const renewal = await event(
      'renewal',
      'transaction.completed',
      renewalTransaction,
    );
    const renewalReplay = await event(
      'renewal-replay',
      'transaction.completed',
      renewalTransaction,
    );
    const startsAt = now + 30 * day;
    const endsAt = startsAt + 31 * day;
    const input = {
      subscriptionId: `sub_${'s'.repeat(26)}`,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 1,
      startsAt,
      endsAt,
      providerUpdatedAt: startsAt + 3_000,
      capturedAt: startsAt + 1_000,
      capturedMinor: 500,
      exactItemsAndBilling: true,
      money,
      orderPublicId: 'order_renewal_fixture_0001',
      paymentPublicId: 'payment_renewal_fixture_0001',
      now: startsAt + 5_000,
    };
    await Promise.all([
      t.mutation(internal.paymentSubscriptions.applyRenewal, {
        ...input,
        eventId: renewal,
      }),
      t.mutation(internal.paymentSubscriptions.applyRenewal, {
        ...input,
        eventId: renewalReplay,
      }),
    ]);
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      orders: await ctx.db.query('accountOrders').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
      payments: await ctx.db.query('accountPayments').collect(),
    }));
    expect(state.orders.map((order) => order.kind)).toEqual([
      'initial',
      'renewal',
    ]);
    expect(state.payments).toHaveLength(2);
    expect(state.subscription).toMatchObject({
      periodStartAt: startsAt,
      paidThroughAt: endsAt,
      revision: 2,
    });
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toMatchObject([
      {
        expiresAt: startsAt,
        quantity: 2,
        counters: { consumed: 0, reserved: 0 },
      },
      { effectiveAt: startsAt, expiresAt: endsAt, quantity: 2 },
    ]);
  });

  it('records a scheduled cancellation without removing or growing paid coverage', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const subscriptionId = `sub_${'s'.repeat(26)}`;
    const updated = await event(
      'scheduled-cancel',
      'subscription.updated',
      subscriptionId,
    );
    const paidThroughAt = now + 30 * day;
    await t.mutation(internal.paymentSubscriptions.reconcileLifecycle, {
      eventId: updated,
      subscriptionId,
      customerId: binding.customerId,
      addressId: binding.addressId,
      providerStatus: 'active',
      cancellationAt: paidThroughAt,
      providerUpdatedAt: now + day,
      now: now + day,
    });
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.subscription).toMatchObject({
      state: 'active',
      cancellationAt: paidThroughAt,
      paidThroughAt,
    });
    expect(state.subscription?.nextBillingAt).toBeUndefined();
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toMatchObject([{ expiresAt: paidThroughAt, quantity: 2 }]);
  });

  it('applies two contiguous renewals when the later notification arrives first', async () => {
    const { t, bind, event, settlement } = await fixture('monthly');
    await bind();
    await t.mutation(
      internal.paymentEvents.settle,
      settlement(await event('initial-period')),
    );
    const firstStart = now + 30 * day;
    const secondStart = firstStart + 31 * day;
    const secondEnd = secondStart + 30 * day;
    const received = secondStart + 120_000;
    const first = await event(
      'older-cycle',
      'transaction.completed',
      `txn_${'r'.repeat(26)}`,
      received,
    );
    const second = await event(
      'newer-cycle',
      'transaction.completed',
      `txn_${'s'.repeat(26)}`,
      received,
    );
    const common = {
      subscriptionId: `sub_${'s'.repeat(26)}`,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 1,
      providerUpdatedAt: secondStart + 3_000,
      now: received,
      capturedMinor: 500,
      exactItemsAndBilling: true,
      money,
    };
    const later = {
      ...common,
      eventId: second,
      startsAt: secondStart,
      endsAt: secondEnd,
      capturedAt: secondStart + 1_000,
      orderPublicId: 'order_renewal_fixture_second',
      paymentPublicId: 'payment_renewal_fixture_second',
    };
    await t.mutation(internal.paymentSubscriptions.applyRenewal, later);
    const waiting = await t.run(async (ctx) => ctx.db.get(second));
    expect(waiting).toMatchObject({
      state: 'unmatched',
      errorCode: 'renewal_predecessor_unresolved',
    });
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      ...common,
      eventId: first,
      startsAt: firstStart,
      endsAt: secondStart,
      capturedAt: firstStart + 1_000,
      orderPublicId: 'order_renewal_fixture_first',
      paymentPublicId: 'payment_renewal_fixture_first',
    });
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      ...later,
      now: received + 60_000,
      observedRevision: 2,
    });
    const state = await t.run(async (ctx) => ({
      subscription: await ctx.db.query('accountSubscriptions').first(),
      payments: await ctx.db.query('accountPayments').collect(),
      benefits: await ctx.db.query('accountBenefits').collect(),
    }));
    expect(state.subscription).toMatchObject({
      paidThroughAt: secondEnd,
      revision: 3,
    });
    expect(state.payments.map((payment) => payment.state)).toEqual([
      'collected',
      'collected',
      'collected',
    ]);
    expect(
      state.benefits.filter((grant) => grant.source.kind === 'order'),
    ).toHaveLength(3);
  });

  it('settles only after the actual HTTP boundary verifies the signature and fetches exact provider evidence', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now + 31_000);
    const { t, bind } = await fixture();
    await bind();
    const secret = 'fixture-platform-destination-signing-secret';
    const apiKey = [
      'pdl',
      'sdbx',
      'apikey',
      'a'.repeat(26),
      'b'.repeat(22),
      'ccc',
    ].join('_');
    vi.stubEnv('BFF_PADDLE_SANDBOX_WEBHOOK_SECRET', secret);
    vi.stubEnv('BFF_PADDLE_SANDBOX_API_KEY', apiKey);
    const capturedAt = new Date(now + 30_000).toISOString();
    const fetcher = vi.fn(async () =>
      Response.json({
        data: {
          id: transactionId,
          customer_id: binding.customerId,
          address_id: binding.addressId,
          discount_id: null,
          subscription_id: null,
          billing_period: null,
          collection_mode: 'automatic',
          status: 'completed',
          origin: 'api',
          updated_at: capturedAt,
          currency_code: 'USD',
          items: [
            {
              quantity: 1,
              price: {
                id: fixturePriceId,
                unit_price: { amount: '500', currency_code: 'USD' },
                tax_mode: 'external',
                billing_cycle: null,
                trial_period: null,
              },
            },
          ],
          details: {
            totals: {
              subtotal: '500',
              discount: '0',
              tax: '0',
              total: '500',
              credit: '0',
              grand_total: '500',
              balance: '0',
              currency_code: 'USD',
            },
            line_items: [{ price_id: fixturePriceId, quantity: 1 }],
          },
          payments: [
            {
              payment_attempt_id: '00000000-0000-4000-8000-000000000001',
              status: 'captured',
              amount: '500',
              captured_at: capturedAt,
            },
          ],
        },
      }),
    );
    vi.stubGlobal('fetch', fetcher);
    const body = JSON.stringify({
      event_id: `evt_${'a'.repeat(26)}`,
      event_type: 'transaction.completed',
      occurred_at: capturedAt,
      data: { id: transactionId },
    });
    const webhook = '/v1/billing/webhooks/paddle-sandbox';
    const unsigned = await t.fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });
    expect(unsigned.status).toBe(403);
    expect(fetcher).not.toHaveBeenCalled();
    const encoder = new TextEncoder();
    const timestamp = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const mac = new Uint8Array(
      await crypto.subtle.sign(
        'HMAC',
        key,
        encoder.encode(`${timestamp}:${body}`),
      ),
    );
    const hash = Array.from(mac, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    const signed = await t.fetch(webhook, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'paddle-signature': `ts=${timestamp};h1=${hash}`,
      },
      body,
    });
    expect(signed.status).toBe(204);
    await t.finishAllScheduledFunctions(() => vi.runAllTimers());
    const state = await t.run(async (ctx) => ({
      payment: await ctx.db.query('accountPayments').first(),
      order: await ctx.db.query('accountOrders').first(),
      receipt: await ctx.db.query('paymentProviderEvents').first(),
    }));
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      `https://sandbox-api.paddle.com/transactions/${transactionId}`,
      expect.objectContaining({ method: 'GET', redirect: 'error' }),
    );
    expect(state.payment).toMatchObject({
      state: 'collected',
      verification: 'platform_webhook_and_lookup',
    });
    expect(state.receipt).toMatchObject({
      state: 'processed',
      traffic: 'platform',
    });
    expect(state.order).toMatchObject({ state: 'fulfilled' });
  });
});
