import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOMER_AUTH_CONFIGURATION_VERSION,
  DEFAULT_ACCOUNT_POLICY,
  DEFAULT_BUSINESS_ACCOUNT_POLICY,
  DEFAULT_SESSION_POLICY,
  SUBSCRIPTION_RENEWAL_HANDOFF_PATH,
} from '@bff/contracts';

import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { makeBillingHandoff } from './lib/paymentHandoff';
import {
  readApplicableBenefitSources,
  rebuildBenefitSummary,
} from './lib/paymentBenefits';
import { renewalGraceDays } from './lib/paymentGrace';
import {
  classifySubscriptionChange,
  matchesUnproratedRenewalLine,
  periodicBenefitIncrease,
  scheduledChangeLeadMs,
} from './lib/subscriptionChanges';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const now = Date.UTC(2026, 11, 3, 10);
const day = 86_400_000;
const periodStartAt = now - 15 * day;
const renewalAt = now + 15 * day;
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
const providerSubscriptionId = `sub_${'s'.repeat(26)}`;
const environmentKey = 'tablecards-development';
const sessionPublicId = 'session_change_fixture_0001';
const scope = { kind: 'account' } as const;
const interval = { kind: 'funded_period' } as const;
const money = {
  currency: 'USD',
  subtotalMinor: 240,
  taxMinor: 0,
  discountMinor: 0,
  totalMinor: 240,
  taxBasis: 'exclusive',
} as const;
const termsVersion = 'fixture-v1';
const termsDigest = 'a'.repeat(64);

function item(price: string, value: number, projects: number, units: number) {
  return {
    itemKey: 'plan',
    providerPriceId: `pri_${price.repeat(26)}`,
    quantity: 1,
    unitAmountMinor: value,
    scope,
    benefits: [
      {
        capability: {
          key: 'maximum_active_projects',
          behavior: 'capacity' as const,
        },
        quantity: projects,
        scope: 'account' as const,
        interval,
      },
      {
        capability: {
          key: 'ai_background_batch',
          behavior: 'consumable' as const,
        },
        quantity: units,
        scope: 'account' as const,
        interval,
      },
      {
        capability: { key: 'premium_designs', behavior: 'permission' as const },
        quantity: 1,
        scope: 'account' as const,
        interval,
      },
    ],
  };
}
const base = item('p', 500, 5, 10);
const higher = item('q', 980, 25, 30);
const lower = item('r', 300, 1, 4);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function fixture() {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv('BFF_PADDLE_SANDBOX_CONNECTION', provider.connectionKey);
  vi.stubEnv('BFF_CUSTOMER_AUTH_ISSUER', 'https://auth-dev.tofler.app');
  const t = convexTest({ schema, modules, transactionLimits: true });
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
    subject: 'subscription-owner',
    profile: {
      verifiedEmail: 'fixture@example.invalid',
      displayName: 'Fixture Owner',
    },
    candidates: {
      userPublicId: 'user_subscription_owner',
      accountPublicId: 'account_subscription_owner',
      membershipPublicId: 'membership_subscription_owner',
    },
    now,
  });
  if (owner.kind !== 'ok' || !owner.customer.accounts[0])
    throw new Error('Missing fixture owner');
  const currentAccount = owner.customer.accounts[0];
  const auth = {
    environmentKey,
    accountPublicId: currentAccount.id,
    userPublicId: owner.customer.user.id,
    membershipPublicId: currentAccount.membership.id,
    sessionPublicId,
  };
  const seeded = await t.run(async (ctx) => {
    const environment = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) => q.eq('key', environmentKey))
      .unique();
    const user = await ctx.db.query('businessUsers').first();
    const account = await ctx.db.query('accounts').first();
    if (!environment || !account || !user)
      throw new Error('Missing fixture context');
    const scope = {
      environmentId: environment._id,
      accountId: account._id,
      contextKey: 'sandbox' as const,
    };
    await ctx.db.patch(account._id, {
      sandboxBilling: {
        contextKey: 'sandbox',
        accessRevision: 0,
        lane: 'active',
        providerBinding: binding,
        updatedAt: now,
      },
    });
    await ctx.db.patch(user._id, { isTestUser: true });
    await ctx.db.insert('businessSessions', {
      environmentId: environment._id,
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
    const insertOffer = (offerKey: string, selected: typeof base) =>
      ctx.db.insert('offerConfigs', {
        environmentId: environment._id,
        offerKey,
        revision: 1,
        enabled: true,
        label: offerKey,
        cadence: 'monthly',
        currency: 'USD',
        provider,
        termsVersion,
        termsDigest,
        createdAt: now,
        updatedAt: now,
        items: [
          {
            key: selected.itemKey,
            label: 'Plan',
            minQuantity: 1,
            maxQuantity: 1,
            providerPriceId: selected.providerPriceId,
            unitAmountMinor: selected.unitAmountMinor,
            benefits: selected.benefits,
          },
        ],
      });
    const [offerConfigId, upgradeOfferId, downgradeOfferId] = await Promise.all(
      [
        insertOffer('planner_pro', base),
        insertOffer('studio', higher),
        insertOffer('starter', lower),
      ],
    );
    const initialOrderId = await ctx.db.insert('accountOrders', {
      ...scope,
      publicId: 'order_subscription_initial_1',
      ownerUserId: user._id,
      kind: 'initial',
      revision: 1,
      state: 'fulfilled',
      offerConfigId,
      offerRevision: 1,
      items: [base],
      money,
      termsVersion,
      termsDigest,
      expiresAt: renewalAt,
      funding: { state: 'no_charge' },
      createdAt: periodStartAt,
      updatedAt: now,
    });
    const subscriptionId = await ctx.db.insert('accountSubscriptions', {
      ...scope,
      publicId: 'subscription_fixture_0001',
      initialOrderId,
      binding,
      providerSubscriptionId,
      state: 'active',
      periodStartAt,
      paidThroughAt: renewalAt,
      nextBillingAt: renewalAt,
      effectiveOfferConfigId: offerConfigId,
      effectiveItems: [base],
      providerOccurredAt: periodStartAt,
      revision: 1,
      createdAt: periodStartAt,
      updatedAt: now,
    });
    await ctx.db.patch(initialOrderId, { subscriptionId });
    for (const spec of base.benefits)
      await ctx.db.insert('accountBenefits', {
        ...scope,
        effectKey: `previous:${spec.capability.key}`,
        capability: spec.capability,
        scope: { kind: 'account' },
        scopeKey: 'account',
        quantity: spec.quantity,
        source: {
          kind: 'order',
          orderId: initialOrderId,
          occurrenceKey: 'initial',
          itemKey: 'plan',
        },
        effectiveAt: periodStartAt,
        expiresAt: renewalAt,
        priority: 0,
        ...(spec.capability.behavior === 'consumable'
          ? { counters: { consumed: 3, reserved: 2 } }
          : {}),
        createdAt: periodStartAt,
        updatedAt: now,
      });
    return {
      ...scope,
      subscriptionId,
      upgradeOfferId,
      downgradeOfferId,
      account,
      user,
    };
  });
  const ids = seeded;
  const price = (
    mode: NonNullable<Doc<'accountOrders'>['subscriptionChange']>['mode'],
    sourceRevision: number,
    priorScheduledOrderId?: Doc<'accountOrders'>['_id'],
  ) => ({
    mode,
    sourceRevision,
    providerVersionAt: now - 1,
    periodStartAt,
    renewalAt,
    nextEndsAt: renewalAt + 30 * day,
    effectiveAt: mode === 'at_renewal' ? renewalAt : now,
    dueNowMinor: mode === 'immediate' ? 240 : 0,
    providerCreditMinor: 0,
    deferredMinor: mode === 'deferred' ? 10 : 0,
    nextTotalMinor: mode === 'at_renewal' ? 300 : 980,
    recurringTotalMinor: mode === 'at_renewal' ? 300 : 980,
    pricingFingerprint: 'fixture-signed-preview',
    ...(mode === 'deferred'
      ? { deferredLineFingerprint: JSON.stringify(['fixture-deferred-line']) }
      : {}),
    ...(priorScheduledOrderId ? { priorScheduledOrderId } : {}),
  });
  const createQuote = async (
    direction: 'upgrade' | 'downgrade',
    orderPublicId: string,
    sourceRevision: number,
    mode: Parameters<typeof price>[0],
    activeProjectCount = 1,
    priorScheduledOrderId?: Doc<'accountOrders'>['_id'],
  ) => {
    const terms = price(mode, sourceRevision, priorScheduledOrderId);
    const accept = {
      ...auth,
      orderPublicId,
      revision: 1,
      termsVersion,
      termsDigest,
      acceptanceKey: `${orderPublicId}_consent`,
      pricingFingerprint: terms.pricingFingerprint,
      commandKey: `${orderPublicId}_claim`,
      activeProjectCount,
      now,
    };
    const offerKey = direction === 'downgrade' ? 'starter' : 'studio';
    return {
      accept,
      save: () =>
        t.mutation(internal.paymentSubscriptionChanges.saveQuote, {
          ...auth,
          orderPublicId,
          offerKey,
          quantities: [{ itemKey: 'plan', quantity: 1 }],
          activeProjectCount,
          offerConfigId:
            direction === 'downgrade'
              ? ids.downgradeOfferId
              : ids.upgradeOfferId,
          money:
            mode === 'deferred'
              ? { ...money, subtotalMinor: 10, totalMinor: 10 }
              : money,
          terms,
          now,
        }),
    };
  };
  const current = () => t.run((ctx) => ctx.db.get(ids.subscriptionId));
  return { t, ids, auth, current, createQuote };
}

describe('same-subscription native changes', () => {
  it('classifies by capability changes and rounds only the remaining positive allowance per accepted change', () => {
    expect(classifySubscriptionChange([base], [higher])).toBe('upgrade');
    expect(classifySubscriptionChange([base], [lower])).toBe('downgrade');
    expect(classifySubscriptionChange([base], [base])).toBe('unchanged');
    expect(classifySubscriptionChange([base], [item('q', 600, 3, 30)])).toBe(
      'upgrade',
    );
    expect(periodicBenefitIncrease(10, 30, periodStartAt, renewalAt, now)).toBe(
      10,
    );
    expect(periodicBenefitIncrease(10, 11, periodStartAt, renewalAt, now)).toBe(
      1,
    );
    expect(periodicBenefitIncrease(11, 12, periodStartAt, renewalAt, now)).toBe(
      1,
    );
    expect(periodicBenefitIncrease(12, 10, periodStartAt, renewalAt, now)).toBe(
      0,
    );
  });

  it('rejects fractional and underpriced renewal evidence for full-period benefits', () => {
    const period = { startsAt: renewalAt, endsAt: renewalAt + 30 * day };
    const invoiceLine = {
      priceId: base.providerPriceId,
      quantity: base.quantity,
      subtotalMinor: 500,
      totalMinor: 550,
      taxMinor: 50,
      discountMinor: 0,
      period,
      rate: '1.00000',
    };
    expect(
      matchesUnproratedRenewalLine(invoiceLine, base, 'exclusive', period),
    ).toBe(true);
    expect(
      matchesUnproratedRenewalLine(
        { ...invoiceLine, rate: '0.5000' },
        base,
        'exclusive',
        period,
      ),
    ).toBe(false);
    expect(
      matchesUnproratedRenewalLine(
        { ...invoiceLine, subtotalMinor: 250, totalMinor: 300 },
        base,
        'exclusive',
        period,
      ),
    ).toBe(false);
    expect(
      matchesUnproratedRenewalLine(
        { ...invoiceLine, subtotalMinor: 450, totalMinor: 500 },
        base,
        'inclusive',
        period,
      ),
    ).toBe(true);
  });

  it('rejects a downgrade with excessive usage and replaces a scheduled downgrade only on a verified upgrade', async () => {
    const { t, ids, current, createQuote } = await fixture();
    await expect(
      (
        await createQuote(
          'downgrade',
          'order_too_many_projects',
          1,
          'at_renewal',
          2,
        )
      ).save(),
    ).rejects.toThrow('Archive projects');
    const downgrade = await createQuote(
      'downgrade',
      'order_scheduled_downgrade',
      1,
      'at_renewal',
    );
    await downgrade.save();
    await expect(
      t.mutation(
        internal.paymentSubscriptionChanges.claimAcceptance,
        downgrade.accept,
      ),
    ).resolves.toBeNull();
    const pending = await current();
    expect(pending).toMatchObject({
      effectiveItems: [base],
      paidThroughAt: renewalAt,
      revision: 2,
    });
    const priorId = pending!.scheduledChangeOrderId!;
    const failed = await createQuote(
      'upgrade',
      'order_failed_upgrade',
      2,
      'immediate',
      1,
      priorId,
    );
    await failed.save();
    const failedId = (await t.mutation(
      internal.paymentSubscriptionChanges.claimAcceptance,
      failed.accept,
    ))!;
    await t.mutation(internal.paymentSubscriptionChanges.noteDispatch, {
      orderId: failedId,
      result: 'rejected',
      code: 'provider_rejected',
      now,
    });
    expect((await current())?.scheduledChangeOrderId).toBe(priorId);
    const accepted = await createQuote(
      'upgrade',
      'order_accepted_upgrade',
      2,
      'immediate',
      1,
      priorId,
    );
    await accepted.save();
    const orderId = (await t.mutation(
      internal.paymentSubscriptionChanges.claimAcceptance,
      accepted.accept,
    ))!;
    expect((await current())?.scheduledChangeOrderId).toBe(priorId);
    expect((await current())?.effectiveItems).toEqual([base]);
    expect(
      await t.mutation(internal.paymentSubscriptionChanges.claimScheduled, {
        orderId: priorId,
        commandKey: 'blocked_downgrade_123',
        activeProjectCount: 1,
        now: renewalAt - scheduledChangeLeadMs,
      }),
    ).toBe('blocked');
    expect((await current())?.scheduledChangeOrderId).toBe(priorId);
    const finalize = {
      orderId,
      providerObservedAt: now,
      effectiveAt: now,
      now,
      collected: {
        money,
        capturedAt: now,
        capturedMinor: 240,
        paymentPublicId: 'payment_change_fixture_1',
        providerTransactionId: `txn_${'u'.repeat(26)}`,
      },
    };
    expect(
      await t.mutation(
        internal.paymentSubscriptionChanges.applyVerified,
        finalize,
      ),
    ).toBe(true);
    expect(
      await t.mutation(
        internal.paymentSubscriptionChanges.applyVerified,
        finalize,
      ),
    ).toBe(true);
    expect(await current()).toMatchObject({
      providerSubscriptionId,
      paidThroughAt: renewalAt,
      nextBillingAt: renewalAt,
      effectiveItems: [higher],
      revision: 3,
    });
    expect((await current())?.scheduledChangeOrderId).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.get(priorId))).toMatchObject({
      state: 'cancelled',
    });
    const rows = await t.run((ctx) =>
      ctx.db
        .query('accountBenefits')
        .withIndex('by_environment_account_context_scope_effective_at', (q) =>
          q
            .eq('environmentId', ids.environmentId)
            .eq('accountId', ids.accountId)
            .eq('contextKey', 'sandbox')
            .eq('scopeKey', 'account'),
        )
        .take(10),
    );
    expect(
      rows.filter((row) => row.capability.key === 'maximum_active_projects'),
    ).toMatchObject([
      { quantity: 5, expiresAt: now },
      { quantity: 25, expiresAt: renewalAt },
    ]);
    expect(
      rows.filter((row) => row.capability.key === 'ai_background_batch'),
    ).toMatchObject([
      {
        quantity: 10,
        expiresAt: renewalAt,
        counters: { consumed: 3, reserved: 2 },
      },
      {
        quantity: 10,
        expiresAt: renewalAt,
        counters: { consumed: 0, reserved: 0 },
      },
    ]);
  });

  it('schedules a pure decrease without changing effective items before a matching paid renewal', async () => {
    const { t, ids, current, createQuote } = await fixture();
    const downgrade = await createQuote(
      'downgrade',
      'order_downgrade_renewal',
      1,
      'at_renewal',
    );
    await downgrade.save();
    await t.mutation(
      internal.paymentSubscriptionChanges.claimAcceptance,
      downgrade.accept,
    );
    const orderId = (await current())!.scheduledChangeOrderId!;
    const dispatchAt = renewalAt - scheduledChangeLeadMs;
    expect(
      await t.mutation(internal.paymentSubscriptionChanges.claimScheduled, {
        orderId,
        commandKey: 'scheduled_downgrade_123',
        activeProjectCount: 1,
        now: dispatchAt,
      }),
    ).toBe('claimed');
    expect(
      await t.mutation(internal.paymentSubscriptionChanges.applyVerified, {
        orderId,
        providerObservedAt: dispatchAt,
        effectiveAt: dispatchAt,
        now: dispatchAt,
      }),
    ).toBe(true);
    expect(await current()).toMatchObject({
      effectiveItems: [base],
      scheduledChangeOrderId: orderId,
    });
    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: 'evt_downgrade_renewal',
      kind: 'transaction.completed',
      providerObjectId: `txn_${'r'.repeat(26)}`,
      providerOccurredAt: renewalAt,
      payloadDigest: 'a'.repeat(64),
      now: renewalAt,
    });
    const renewalMoney = { ...money, subtotalMinor: 300, totalMinor: 300 };
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      eventId,
      subscriptionId: providerSubscriptionId,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 2,
      startsAt: renewalAt,
      endsAt: renewalAt + 30 * day,
      providerUpdatedAt: renewalAt,
      capturedAt: renewalAt,
      capturedMinor: 300,
      exactItemsAndBilling: true,
      money: renewalMoney,
      orderPublicId: 'order_renewal_fixture_1',
      paymentPublicId: 'payment_renewal_fixture_1',
      now: renewalAt,
    });
    expect(await current()).toMatchObject({
      effectiveItems: [lower],
      effectiveOfferConfigId: ids.downgradeOfferId,
      paidThroughAt: renewalAt + 30 * day,
    });
    expect((await current())?.scheduledChangeOrderId).toBeUndefined();
  });

  it('pins grace and exposes the failed renewal payment only to the exact active Owner session', async () => {
    const { t, auth, current, ids } = await fixture();
    const transactionId = `txn_${'f'.repeat(26)}`;
    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: 'evt_renewal_failed_123',
      kind: 'transaction.payment_failed',
      providerObjectId: transactionId,
      providerOccurredAt: renewalAt,
      payloadDigest: 'a'.repeat(64),
      now: renewalAt,
    });
    expect(
      await t.mutation(internal.paymentSubscriptions.recordFailedRenewal, {
        eventId,
        subscriptionId: providerSubscriptionId,
        customerId: binding.customerId,
        addressId: binding.addressId,
        billingStartsAt: renewalAt,
        observedAt: renewalAt,
        now: renewalAt,
      }),
    ).toBe(true);
    expect(await current()).toMatchObject({
      paidThroughAt: renewalAt,
      renewalFailure: {
        transactionId,
        occurredAt: renewalAt,
        coveredThroughAt: renewalAt,
        graceEndsAt: renewalAt + 3 * day,
      },
    });
    const load = {
      environmentKey,
      accountPublicId: auth.accountPublicId,
      sessionPublicId,
      now,
    };
    expect(
      await t.query(
        internal.paymentSubscriptionChanges.authorizedRecoveryTarget,
        load,
      ),
    ).toMatchObject({
      renewalFailure: { transactionId },
      _id: ids.subscriptionId,
    });
    expect(
      await t.query(
        internal.paymentSubscriptionChanges.authorizedRecoveryTarget,
        { ...load, accountPublicId: 'account_other_workspace' },
      ),
    ).toBeNull();
    expect(
      await t.query(
        internal.paymentSubscriptionChanges.authorizedRecoveryTarget,
        { ...load, sessionPublicId: 'session_unrelated_fixture' },
      ),
    ).toBeNull();
    expect(
      await t.query(
        internal.paymentSubscriptionChanges.authorizedRecoveryTarget,
        { ...load, now: now + day },
      ),
    ).toBeNull();
    const signingKeys = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify'],
    );
    const keyFields = { kid: 'fixture-signing-key', use: 'sig', alg: 'ES256' };
    vi.stubEnv(
      'BFF_CUSTOMER_SIGNING_PRIVATE_JWK',
      JSON.stringify({
        ...(await crypto.subtle.exportKey('jwk', signingKeys.privateKey)),
        ...keyFields,
      }),
    );
    vi.stubEnv(
      'BFF_CUSTOMER_SIGNING_PUBLIC_JWKS',
      JSON.stringify({
        keys: [
          {
            ...(await crypto.subtle.exportKey('jwk', signingKeys.publicKey)),
            ...keyFields,
          },
        ],
      }),
    );
    vi.stubEnv('BFF_PADDLE_SANDBOX_HANDOFF_SECRET', 'a'.repeat(43));
    vi.stubEnv(
      'BFF_PADDLE_SANDBOX_API_KEY',
      ['pdl', 'sdbx', 'apikey', 'a'.repeat(26), 'b'.repeat(22), 'ccc'].join(
        '_',
      ),
    );
    const iso = (value: number) => new Date(value).toISOString();
    const failed = {
      id: transactionId,
      subscription_id: providerSubscriptionId,
      origin: 'subscription_recurring',
      status: 'past_due',
      customer_id: binding.customerId,
      address_id: binding.addressId,
      discount_id: null,
      collection_mode: 'automatic',
      currency_code: 'USD',
      updated_at: iso(renewalAt),
      created_at: iso(renewalAt),
      custom_data: null,
      billing_period: {
        starts_at: iso(renewalAt),
        ends_at: iso(renewalAt + 30 * day),
      },
      payments: [],
      details: {
        totals: {
          currency_code: 'USD',
          subtotal: '500',
          tax: '0',
          discount: '0',
          total: '500',
          grand_total: '500',
          credit: '0',
          credit_to_balance: '0',
          balance: '500',
        },
        line_items: [],
      },
    };
    const billingCycle = { interval: 'month', frequency: 1 };
    let incorrectTransaction = false;
    const remote = vi.fn<typeof fetch>(async (url) => {
      if (String(url).endsWith(`/subscriptions/${providerSubscriptionId}`))
        return Response.json({
          data: {
            id: providerSubscriptionId,
            status: 'past_due',
            customer_id: binding.customerId,
            address_id: binding.addressId,
            collection_mode: 'automatic',
            currency_code: 'USD',
            billing_cycle: billingCycle,
            next_billed_at: null,
            current_billing_period: {
              starts_at: iso(periodStartAt),
              ends_at: iso(renewalAt),
            },
            updated_at: iso(renewalAt),
            items: [
              {
                status: 'active',
                recurring: true,
                quantity: 1,
                price: {
                  id: base.providerPriceId,
                  unit_price: { amount: '500', currency_code: 'USD' },
                  billing_cycle: billingCycle,
                  trial_period: null,
                  tax_mode: 'external',
                },
              },
            ],
          },
        });
      if (String(url).endsWith(`/transactions/${transactionId}`))
        return Response.json({
          data: incorrectTransaction
            ? { ...failed, id: `txn_${'x'.repeat(26)}` }
            : failed,
        });
      throw new Error('Unexpected provider request');
    });
    vi.stubGlobal('fetch', remote);
    const handoff = await makeBillingHandoff(
      environmentKey,
      `renewal:${auth.accountPublicId}`,
      sessionPublicId,
      now,
    );
    const request = (accountId: string) =>
      t.fetch(
        `${SUBSCRIPTION_RENEWAL_HANDOFF_PATH}?account=${encodeURIComponent(accountId)}`,
        {
          headers: {
            origin: 'https://auth-dev.tofler.app',
            authorization: `Bearer ${handoff}`,
            'x-tofler-environment': environmentKey,
          },
        },
      );
    expect((await request('account_other_workspace')).status).toBe(401);
    expect(remote).not.toHaveBeenCalled();
    const response = await request(auth.accountPublicId);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      providerTransactionId: transactionId,
      dueMinor: 500,
      currency: 'USD',
      paidThroughAt: renewalAt,
    });
    incorrectTransaction = true;
    expect((await request(auth.accountPublicId)).status).toBe(400);
    expect(remote).toHaveBeenCalledTimes(4);
  });

  it('extends only the failed subscription’s nonconsumable access through the pinned grace cutoff', async () => {
    const { t, current, ids } = await fixture();
    vi.stubEnv('BFF_PADDLE_SANDBOX_RENEWAL_GRACE_DAYS', '4');
    const { environmentId, accountId, contextKey } = ids;
    const billing = { environmentId, accountId, contextKey };
    const project = {
      kind: 'resource',
      resourceKind: 'project',
      resourceKey: 'fixture-event',
    } as const;
    const read = async (now: number) =>
      await t.run((ctx) =>
        readApplicableBenefitSources(ctx, { ...billing, scope: project, now }),
      );
    const captureFailure = async (
      sequence: number,
      startedAt: number,
      now: number,
    ) => {
      const eventId = await t.mutation(internal.paymentEvents.receive, {
        provider,
        providerEventId: `evt_fixture_renewal_failed_${sequence}`,
        kind: 'transaction.payment_failed',
        providerObjectId: `txn_${'f'.repeat(25)}${sequence}`,
        providerOccurredAt: now,
        payloadDigest: 'a'.repeat(64),
        now,
      });
      return await t.mutation(
        internal.paymentSubscriptions.recordFailedRenewal,
        {
          eventId,
          subscriptionId: providerSubscriptionId,
          customerId: binding.customerId,
          addressId: binding.addressId,
          billingStartsAt: startedAt,
          observedAt: now,
          now,
        },
      );
    };
    const accountingBefore = await t.run(async (ctx) => {
      const subscription = await ctx.db.get(ids.subscriptionId);
      const order = await ctx.db.get(subscription!.initialOrderId);
      const oneTimeId = await ctx.db.insert('accountOrders', {
        ...billing,
        publicId: 'order_grace_other_fixture',
        ownerUserId: order!.ownerUserId,
        kind: 'initial',
        revision: 1,
        state: 'fulfilled',
        offerConfigId: order!.offerConfigId,
        offerRevision: 1,
        items: [base],
        money,
        termsVersion,
        termsDigest,
        expiresAt: renewalAt,
        funding: { state: 'no_charge' },
        createdAt: periodStartAt,
        updatedAt: periodStartAt,
      });
      const specs = [
        {
          capability: { key: 'event_designs', behavior: 'permission' },
          quantity: 1,
          scope: project,
          scopeKey: JSON.stringify([
            'resource',
            project.resourceKind,
            project.resourceKey,
          ]),
          expiresAt: renewalAt + 14 * day,
        },
        {
          capability: { key: 'ai_background_batch', behavior: 'consumable' },
          quantity: 5,
          scope,
          scopeKey: 'account',
          expiresAt: renewalAt + 14 * day,
          counters: { consumed: 0, reserved: 0 },
        },
        {
          capability: { key: 'separate_capacity', behavior: 'capacity' },
          quantity: 2,
          scope,
          scopeKey: 'account',
          expiresAt: renewalAt,
        },
      ] as const;
      for (const spec of specs)
        await ctx.db.insert('accountBenefits', {
          ...billing,
          ...spec,
          effectKey: `other:${spec.capability.key}`,
          source: {
            kind: 'order',
            orderId: oneTimeId,
            itemKey: 'plan',
            occurrenceKey: 'one_time',
          },
          effectiveAt: periodStartAt,
          priority: 0,
          createdAt: periodStartAt,
          updatedAt: periodStartAt,
        });
      return {
        sources: await ctx.db.query('accountBenefits').collect(),
        transactions: await ctx.db
          .query('accountBenefitTransactions')
          .collect(),
      };
    });

    expect(await captureFailure(1, renewalAt + day, renewalAt)).toBe(false);
    expect(
      (await read(renewalAt)).sources.map((source) => source.effectKey).sort(),
    ).toEqual(['other:ai_background_batch', 'other:event_designs']);
    expect(await captureFailure(2, renewalAt, renewalAt + 500)).toBe(true);
    const deadline = renewalAt + 4 * day;
    expect(await current()).toMatchObject({
      periodStartAt,
      paidThroughAt: renewalAt,
      nextBillingAt: renewalAt,
      renewalFailure: { coveredThroughAt: renewalAt, graceEndsAt: deadline },
    });
    const grace = await read(deadline - 1);
    expect(grace.validBefore).toBe(deadline);
    expect(grace.sources.map((source) => source.effectKey).sort()).toEqual([
      'other:ai_background_batch',
      'other:event_designs',
      'previous:maximum_active_projects',
      'previous:premium_designs',
    ]);
    expect(
      grace.sources.find(
        (source) => source.capability.behavior === 'consumable',
      ),
    ).toMatchObject({ quantity: 5, counters: { consumed: 0, reserved: 0 } });
    await t.run(async (ctx) => {
      const account = await ctx.db.get(accountId);
      await ctx.db.patch(accountId, {
        sandboxBilling: { ...account!.sandboxBilling!, renewalGraceDays: 8 },
      });
      await rebuildBenefitSummary(ctx, {
        ...billing,
        scope,
        now: renewalAt + day,
      });
      const summary = await ctx.db.query('accountBenefitSummary').first();
      expect(summary).toMatchObject({ validBefore: deadline });
      expect(await ctx.db.query('accountBenefits').collect()).toEqual(
        accountingBefore.sources,
      );
      expect(
        await ctx.db.query('accountBenefitTransactions').collect(),
      ).toEqual(accountingBefore.transactions);
    });
    expect(await captureFailure(3, renewalAt, renewalAt + day)).toBe(true);
    expect((await current())?.renewalFailure?.graceEndsAt).toBe(deadline);
    expect(
      (await read(deadline)).sources.map((source) => source.effectKey).sort(),
    ).toEqual(['other:ai_background_batch', 'other:event_designs']);

    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: 'evt_grace_paid_later',
      kind: 'transaction.completed',
      providerObjectId: `txn_${'z'.repeat(26)}`,
      providerOccurredAt: deadline + day,
      payloadDigest: 'a'.repeat(64),
      now: deadline + day,
    });
    await t.mutation(internal.paymentSubscriptions.applyRenewal, {
      eventId,
      subscriptionId: providerSubscriptionId,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 1,
      startsAt: renewalAt,
      endsAt: renewalAt + 30 * day,
      providerUpdatedAt: deadline + day,
      capturedAt: deadline + day,
      capturedMinor: 500,
      exactItemsAndBilling: true,
      money: { ...money, subtotalMinor: 500, totalMinor: 500 },
      orderPublicId: 'order_grace_recovered_fixture',
      paymentPublicId: 'payment_grace_recovered_fixture',
      now: deadline + day,
    });
    expect(await current()).toMatchObject({
      periodStartAt: renewalAt,
      paidThroughAt: renewalAt + 30 * day,
    });
    expect((await current())?.renewalFailure).toBeUndefined();
    expect(
      (await read(deadline + day)).sources
        .filter((source) => source.capability.behavior === 'consumable')
        .map((source) => source.quantity)
        .sort((a, b) => a - b),
    ).toEqual([5, 10]);
    expect(await captureFailure(4, renewalAt, deadline + day + 500)).toBe(true);
    expect((await current())?.renewalFailure).toBeUndefined();
    expect(
      await captureFailure(5, renewalAt + 30 * day, renewalAt + 30 * day),
    ).toBe(true);
    expect((await current())?.renewalFailure).toMatchObject({
      coveredThroughAt: renewalAt + 30 * day,
      graceEndsAt: renewalAt + 38 * day,
    });
  });

  it('excludes scheduled or completed cancellation and honors the bounded grace configuration', async () => {
    const { t, current, ids } = await fixture();
    expect(renewalGraceDays(undefined, undefined)).toBe(3);
    expect(renewalGraceDays(0, 'unconfigured')).toBe(0);
    expect(() => renewalGraceDays(undefined, '91')).toThrow();
    await t.run(
      async (ctx) =>
        await ctx.db.patch(ids.subscriptionId, {
          cancellationAt: renewalAt,
          nextBillingAt: undefined,
        }),
    );
    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: 'evt_canceled_failed_renewal',
      kind: 'transaction.payment_failed',
      providerObjectId: `txn_${'q'.repeat(26)}`,
      providerOccurredAt: renewalAt,
      payloadDigest: 'a'.repeat(64),
      now: renewalAt,
    });
    expect(
      await t.mutation(internal.paymentSubscriptions.recordFailedRenewal, {
        eventId,
        subscriptionId: providerSubscriptionId,
        customerId: binding.customerId,
        addressId: binding.addressId,
        billingStartsAt: renewalAt,
        observedAt: renewalAt,
        now: renewalAt,
      }),
    ).toBe(true);
    expect((await current())?.renewalFailure).toBeUndefined();
    const result = await t.run(
      async (ctx) =>
        await readApplicableBenefitSources(ctx, {
          accountId: ids.accountId,
          environmentId: ids.environmentId,
          contextKey: ids.contextKey,
          scope,
          now: renewalAt,
        }),
    );
    expect(result.sources).toEqual([]);
  });

  it('records a tiny deferred amount as unpaid then allocates it once on the verified renewal', async () => {
    const { t, current, createQuote, ids } = await fixture();
    const upgrade = await createQuote(
      'upgrade',
      'order_tiny_deferred_change',
      1,
      'deferred',
    );
    await upgrade.save();
    const orderId = (await t.mutation(
      internal.paymentSubscriptionChanges.claimAcceptance,
      upgrade.accept,
    ))!;
    expect(
      await t.mutation(internal.paymentSubscriptionChanges.applyVerified, {
        orderId,
        providerObservedAt: now,
        effectiveAt: now,
        now,
      }),
    ).toBe(true);
    expect(await current()).toMatchObject({
      effectiveItems: [higher],
      paidThroughAt: renewalAt,
      deferredChangeOrderIds: [orderId],
    });
    expect(await t.run((ctx) => ctx.db.get(orderId))).toMatchObject({
      state: 'fulfilled',
      funding: { state: 'deferred', dueAt: renewalAt, amountMinor: 10 },
    });
    expect(
      await t.run((ctx) => ctx.db.query('accountPayments').take(2)),
    ).toEqual([]);
    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: 'evt_deferred_renewal_123',
      kind: 'transaction.completed',
      providerObjectId: `txn_${'d'.repeat(26)}`,
      providerOccurredAt: renewalAt,
      payloadDigest: 'a'.repeat(64),
      now: renewalAt,
    });
    const args = {
      eventId,
      subscriptionId: providerSubscriptionId,
      customerId: binding.customerId,
      addressId: binding.addressId,
      observedRevision: 2,
      startsAt: renewalAt,
      endsAt: renewalAt + 30 * day,
      providerUpdatedAt: renewalAt,
      capturedAt: renewalAt,
      capturedMinor: 990,
      exactItemsAndBilling: true,
      money: { ...money, subtotalMinor: 990, totalMinor: 990 },
      recurringMoney: { ...money, subtotalMinor: 980, totalMinor: 980 },
      deferredLineFingerprint: JSON.stringify(['fixture-deferred-line']),
      orderPublicId: 'order_deferred_renewal_1',
      paymentPublicId: 'payment_deferred_renewal_1',
      now: renewalAt,
    };
    await t.mutation(internal.paymentSubscriptions.applyRenewal, args);
    await t.mutation(internal.paymentSubscriptions.applyRenewal, args);
    const payments = await t.run((ctx) =>
      ctx.db
        .query('accountPayments')
        .withIndex('by_environment_account_context_created_at', (q) =>
          q
            .eq('environmentId', ids.environmentId)
            .eq('accountId', ids.accountId)
            .eq('contextKey', 'sandbox'),
        )
        .take(2),
    );
    expect(payments).toHaveLength(1);
    expect(payments[0]?.allocations).toMatchObject([
      { allocatedMinor: 980 },
      { orderId, allocatedMinor: 10 },
    ]);
    expect(await t.run((ctx) => ctx.db.get(orderId))).toMatchObject({
      funding: { state: 'collected', paymentId: payments[0]!._id },
    });
    expect((await current())?.deferredChangeOrderIds).toBeUndefined();
  });
});
