import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import type { Doc } from '../_generated/dataModel';
import schema from '../schema';
import { internal } from '../_generated/api';
import {
  CUSTOMER_AUTH_CONFIGURATION_VERSION,
  DEFAULT_ACCOUNT_POLICY,
  DEFAULT_BUSINESS_ACCOUNT_POLICY,
  DEFAULT_SESSION_POLICY,
} from '@bff/contracts';
import {
  benefitScopeKey,
  expireBenefitReservations,
  grantOrderBenefits,
  rebuildBenefitSummary,
  reserveBenefitUnits,
  settleBenefitReservation,
  sandboxAccountPolicy,
  type BenefitScope,
} from './paymentBenefits';

const modules = import.meta.glob('../**/*.ts');
const NOW = Date.UTC(2026, 11, 3);
const DAY = 86_400_000;
const resource: BenefitScope = {
  kind: 'resource',
  resourceKind: 'tablecards_project',
  resourceKey: 'project_event_001',
};
const money = {
  currency: 'USD',
  subtotalMinor: 500,
  discountMinor: 0,
  taxMinor: 0,
  totalMinor: 500,
  taxBasis: 'exclusive' as const,
};
const provider = {
  kind: 'paddle' as const,
  mode: 'sandbox' as const,
  connectionKey: 'development-paddle',
};
const binding = { provider, customerId: 'ctm_test', addressId: 'add_test' };
const specs: Doc<'accountOrders'>['items'][number]['benefits'] = [
  {
    capability: { key: 'premium_designs', behavior: 'permission' },
    quantity: 1,
    scope: 'selected_resource',
    interval: { kind: 'fixed_days', days: 90 },
  },
  {
    capability: { key: 'maximum_cards_per_project', behavior: 'capacity' },
    quantity: 500,
    scope: 'selected_resource',
    interval: { kind: 'fixed_days', days: 90 },
  },
  {
    capability: { key: 'ai_background_batch', behavior: 'consumable' },
    quantity: 2,
    scope: 'selected_resource',
    interval: { kind: 'fixed_days', days: 90 },
  },
];

async function fixture(benefits = specs) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const environmentId = await ctx.db.insert('businessEnvironments', {
      key: 'tablecards-development',
      businessName: 'TableCards',
      environmentName: 'Development',
      updatedAt: NOW,
    });
    const principalId = await ctx.db.insert('authPrincipals', {
      createdAt: NOW,
    });
    const userId = await ctx.db.insert('businessUsers', {
      environmentId,
      principalId,
      publicId: 'user_owner',
      verifiedEmail: 'synthetic@example.invalid',
      displayName: 'Test',
      isTestUser: true,
      firstSignInProvisioningCompletedAt: NOW,
      activeMembershipCount: 1,
      ownedAccountCount: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const accountId = await ctx.db.insert('accounts', {
      environmentId,
      publicId: 'account_test',
      ownerUserId: userId,
      activeMembershipCount: 1,
      pendingInvitationCount: 0,
      sandboxBilling: {
        contextKey: 'sandbox',
        lane: 'active',
        accessRevision: 0,
        updatedAt: NOW,
      },
      createdAt: NOW,
      updatedAt: NOW,
    });
    await ctx.db.insert('memberships', {
      environmentId,
      accountId,
      userId,
      publicId: 'membership_test',
      role: 'owner',
      createdAt: NOW,
      updatedAt: NOW,
    });
    const offerConfigId = await ctx.db.insert('offerConfigs', {
      environmentId,
      offerKey: 'event_pass',
      revision: 1,
      enabled: true,
      label: 'Event Pass',
      cadence: 'one_time',
      currency: 'USD',
      provider,
      items: [
        {
          key: 'pass',
          label: 'Event Pass',
          minQuantity: 1,
          maxQuantity: 1,
          providerPriceId: 'pri_test',
          unitAmountMinor: 500,
          benefits,
        },
      ],
      termsVersion: '1',
      termsDigest: 'a'.repeat(64),
      createdAt: NOW,
      updatedAt: NOW,
    });
    const orderId = await ctx.db.insert('accountOrders', {
      environmentId,
      accountId,
      contextKey: 'sandbox',
      publicId: 'order_test',
      ownerUserId: userId,
      kind: 'initial',
      revision: 1,
      state: 'accepted',
      offerConfigId,
      offerRevision: 1,
      items: [
        {
          itemKey: 'pass',
          providerPriceId: 'pri_test',
          quantity: 1,
          unitAmountMinor: 500,
          scope: resource,
          benefits,
        },
      ],
      money,
      termsVersion: '1',
      termsDigest: 'a'.repeat(64),
      expiresAt: NOW + DAY,
      funding: { state: 'awaiting' },
      createdAt: NOW,
      updatedAt: NOW,
    });
    const paymentId = await ctx.db.insert('accountPayments', {
      environmentId,
      accountId,
      contextKey: 'sandbox',
      publicId: 'payment_test',
      binding,
      providerTransactionId: 'txn_test',
      state: 'collected',
      money,
      providerOccurredAt: NOW,
      allocations: [{ orderId, allocatedMinor: 500 }],
      verification: 'verified_lookup',
      createdAt: NOW,
      updatedAt: NOW,
    });
    await ctx.db.patch(orderId, {
      funding: { state: 'collected', paymentId, providerOccurredAt: NOW },
    });
    return { environmentId, accountId, userId, orderId, paymentId };
  });
  const scope = {
    environmentId: ids.environmentId,
    accountId: ids.accountId,
    contextKey: 'sandbox' as const,
  };
  const grant = (
    overrides: Partial<Parameters<typeof grantOrderBenefits>[1]> = {},
  ) =>
    t.run((ctx) =>
      grantOrderBenefits(ctx, {
        orderId: ids.orderId,
        occurrenceKey: 'txn_test',
        effectiveAt: NOW,
        now: NOW,
        ...overrides,
      }),
    );
  const reserve = (
    overrides: Partial<Parameters<typeof reserveBenefitUnits>[1]> = {},
  ) =>
    t.run((ctx) =>
      reserveBenefitUnits(ctx, {
        ...scope,
        userId: ids.userId,
        scope: resource,
        capabilityKey: 'ai_background_batch',
        amount: 1,
        workKey: 'work_001',
        publicId: 'hold_001',
        expiresAt: NOW + 60_000,
        now: NOW,
        ...overrides,
      }),
    );
  const records = () =>
    t.run(async (ctx) => ({
      benefits: await ctx.db.query('accountBenefits').take(50),
      transactions: await ctx.db.query('accountBenefitTransactions').take(100),
      summaries: await ctx.db.query('accountBenefitSummary').take(20),
    }));
  return { t, ids, scope, grant, reserve, records };
}

describe('sandbox payment benefit accounting', () => {
  it('pins Event Pass to its exact event and funded occurrence, with no replay extension or duplicate grant', async () => {
    const f = await fixture();
    const ids = await f.grant();
    expect(await f.grant({ now: NOW + DAY })).toEqual(ids);
    const state = await f.records();
    expect(state.benefits).toHaveLength(3);
    expect(state.transactions).toHaveLength(3);
    for (const benefit of state.benefits) {
      expect(benefit.scope).toEqual(resource);
      expect(benefit.expiresAt).toBe(NOW + 90 * DAY);
      expect(benefit.effectiveAt).toBe(NOW);
    }
    expect(
      state.benefits.find((b) => b.capability.behavior === 'consumable')
        ?.counters,
    ).toEqual({ consumed: 0, reserved: 0 });
    expect(
      state.benefits.find((b) => b.capability.behavior === 'permission')
        ?.counters,
    ).toBeUndefined();
    await expect(
      f.grant({ occurrenceKey: 'another_callback' }),
    ).rejects.toThrow('Grant replay changed');
    expect(await f.grant({ effectiveAt: NOW + DAY })).toEqual(ids);
    await expect(
      f.reserve({
        scope: { ...resource, resourceKey: 'other_event' } as BenefitScope,
      }),
    ).rejects.toThrow('scoped unit allowance');
    expect((await f.records()).benefits).toHaveLength(3);
  });

  it('requires collected, matching funding and rolls back an invalid later benefit', async () => {
    const f = await fixture();
    await f.t.run((ctx) => ctx.db.patch(f.ids.paymentId, { allocations: [] }));
    await expect(f.grant()).rejects.toThrow('Funding does not cover');
    expect((await f.records()).benefits).toHaveLength(0);
    await f.t.run((ctx) =>
      ctx.db.patch(f.ids.paymentId, {
        allocations: [{ orderId: f.ids.orderId, allocatedMinor: 1 }],
      }),
    );
    await expect(f.grant()).rejects.toThrow('Funding does not cover');
    expect((await f.records()).benefits).toHaveLength(0);
    const invalid = await fixture([
      ...specs,
      { ...specs[0]!, interval: { kind: 'funded_period' } },
    ]);
    await expect(invalid.grant()).rejects.toThrow('funded benefit interval');
    expect((await invalid.records()).benefits).toHaveLength(0);
  });

  it('rebuilds future/expired summaries at exact validity boundaries and preserves default consumption', async () => {
    const f = await fixture();
    await f.grant();
    await f.t.run(async (ctx) => {
      const grantId = await ctx.db.insert('accountAccessGrants', {
        environmentId: f.ids.environmentId,
        accountId: f.ids.accountId,
        offerKey: 'free',
        offerRevision: 1,
        source: 'default',
        featureFlags: [],
        numericLimits: [],
        unitGrants: [],
        updatedByUserId: f.ids.userId,
        effectiveAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert('accountBenefits', {
        ...f.scope,
        effectKey: 'free-opening',
        capability: { key: 'ai_background_batch', behavior: 'consumable' },
        scope: resource,
        scopeKey: benefitScopeKey(resource),
        quantity: 2,
        source: { kind: 'legacy_default', grantId, occurrenceKey: 'lifetime' },
        effectiveAt: NOW,
        priority: 1,
        counters: { consumed: 1, reserved: 0 },
        createdAt: NOW,
        updatedAt: NOW,
      });
      await rebuildBenefitSummary(ctx, {
        ...f.scope,
        scope: resource,
        now: NOW,
      });
    });
    expect(
      (await f.records()).summaries[0]?.totals.find(
        (t) => t.capability.key === 'ai_background_batch',
      )?.quantity,
    ).toBe(2);
    await f.t.run((ctx) =>
      rebuildBenefitSummary(ctx, {
        ...f.scope,
        scope: resource,
        now: NOW + 90 * DAY,
      }),
    );
    const summary = (await f.records()).summaries[0]!;
    expect(summary.totals).toEqual([
      {
        capability: { key: 'ai_background_batch', behavior: 'consumable' },
        quantity: 1,
      },
    ]);
    expect(summary.validBefore).toBeUndefined();
  });

  it('holds, commits and replays once without a second debit, and rejects changed identity or wrong user', async () => {
    const f = await fixture();
    await f.grant();
    const hold = await f.reserve();
    expect((await f.reserve())._id).toBe(hold._id);
    await expect(f.reserve({ amount: 2 })).rejects.toThrow('changed inputs');
    const stranger = await f.t.run(async (ctx) => {
      const user = await ctx.db.get(f.ids.userId);
      const { _id: _omit, _creationTime: _time, ...fields } = user!;
      void _omit;
      void _time;
      return await ctx.db.insert('businessUsers', {
        ...fields,
        publicId: 'stranger',
      });
    });
    await expect(
      f.t.run((ctx) =>
        settleBenefitReservation(ctx, {
          ...f.scope,
          userId: stranger,
          reservationId: hold._id,
          workKey: 'work_001',
          action: 'commit',
          now: NOW + 1,
        }),
      ),
    ).rejects.toThrow('context does not match');
    const settle = () =>
      f.t.run((ctx) =>
        settleBenefitReservation(ctx, {
          ...f.scope,
          userId: f.ids.userId,
          reservationId: hold._id,
          workKey: 'work_001',
          action: 'commit',
          now: NOW + 1,
        }),
      );
    expect((await settle()).state).toBe('committed');
    expect((await settle()).state).toBe('committed');
    expect((await f.reserve()).state).toBe('committed');
    const state = await f.records();
    expect(
      state.benefits.find((b) => b.capability.behavior === 'consumable')
        ?.counters,
    ).toEqual({ consumed: 1, reserved: 0 });
    expect(
      state.transactions.filter(
        (t) => t.recordType === 'effect' && t.kind === 'commit',
      ),
    ).toHaveLength(1);
  });

  it('reserves multiple pinned sources and refuses overspend without partial counter writes', async () => {
    const f = await fixture();
    await f.grant();
    await f.t.run(async (ctx) => {
      const source = (await ctx.db.query('accountBenefits').take(10)).find(
        (b) => b.capability.behavior === 'consumable',
      )!;
      const { _id: _omit, _creationTime: _time, ...fields } = source;
      void _omit;
      void _time;
      await ctx.db.insert('accountBenefits', {
        ...fields,
        effectKey: 'independent-pack',
        quantity: 3,
        expiresAt: NOW + DAY,
      });
    });
    const hold = await f.reserve({ amount: 4 });
    expect(hold.allocations.map((a) => a.amount)).toEqual([3, 1]);
    const before = await f.records();
    await expect(
      f.reserve({
        workKey: 'another_work',
        publicId: 'another_hold',
        amount: 2,
      }),
    ).rejects.toThrow('scoped unit allowance');
    expect((await f.records()).benefits).toEqual(before.benefits);
    await f.t.run((ctx) =>
      settleBenefitReservation(ctx, {
        ...f.scope,
        userId: f.ids.userId,
        reservationId: hold._id,
        workKey: 'work_001',
        action: 'release',
        now: NOW + 1,
      }),
    );
    expect(
      (await f.records()).benefits
        .filter((b) => b.capability.behavior === 'consumable')
        .map((b) => b.counters),
    ).toEqual([
      { consumed: 0, reserved: 0 },
      { consumed: 0, reserved: 0 },
    ]);
  });

  it('bounds a hold by source expiry and never revives expired units on late release or commit', async () => {
    const f = await fixture();
    await f.grant();
    const hold = await f.reserve({
      now: NOW + 90 * DAY - 1,
      expiresAt: NOW + 91 * DAY,
    });
    expect(hold.expiresAt).toBe(NOW + 90 * DAY);
    const settled = await f.t.run((ctx) =>
      settleBenefitReservation(ctx, {
        ...f.scope,
        userId: f.ids.userId,
        reservationId: hold._id,
        workKey: 'work_001',
        action: 'commit',
        now: NOW + 90 * DAY,
      }),
    );
    expect(settled.state).toBe('expired');
    const state = await f.records();
    expect(state.summaries[0]?.totals).toEqual([]);
    expect(
      state.transactions.find(
        (t) => t.recordType === 'effect' && t.kind === 'release',
      ),
    ).toMatchObject({ availableDelta: 0, reservedDelta: -1, consumedDelta: 0 });
    expect(
      await f.t.run((ctx) =>
        expireBenefitReservations(ctx, { now: NOW + 91 * DAY }),
      ),
    ).toBe(0);
  });

  it('expiry recovery releases only expired holds and preserves spendable source validity', async () => {
    const f = await fixture();
    await f.grant();
    await f.reserve();
    await f.reserve({
      workKey: 'later_work',
      publicId: 'later_hold',
      expiresAt: NOW + 120_000,
    });
    expect(
      await f.t.run((ctx) =>
        expireBenefitReservations(ctx, { now: NOW + 60_000 }),
      ),
    ).toBe(1);
    expect(
      await f.t.run((ctx) =>
        expireBenefitReservations(ctx, { now: NOW + 60_000 }),
      ),
    ).toBe(0);
    const state = await f.records();
    expect(
      state.benefits.find((b) => b.capability.behavior === 'consumable')
        ?.counters,
    ).toEqual({ consumed: 0, reserved: 1 });
    expect(
      state.transactions
        .filter((t) => t.recordType === 'reservation')
        .map((t) => t.state)
        .sort(),
    ).toEqual(['expired', 'reserved']);
  });
  it('returns the original terminal hold after its deadline and rejects cross-account settlement', async () => {
    const f = await fixture();
    await f.grant();
    const hold = await f.reserve();
    const replay = await f.reserve({ now: NOW + 60_000 });
    expect(replay._id).toBe(hold._id);
    expect(replay.state).toBe('expired');
    expect((await f.reserve({ now: NOW + 120_000 }))._id).toBe(hold._id);
    const otherAccountId = await f.t.run(async (ctx) => {
      const account = await ctx.db.get(f.ids.accountId);
      const { _id, _creationTime, ...fields } = account!;
      void _id;
      void _creationTime;
      return await ctx.db.insert('accounts', {
        ...fields,
        publicId: 'other_account',
      });
    });
    await expect(
      f.t.run((ctx) =>
        settleBenefitReservation(ctx, {
          ...f.scope,
          accountId: otherAccountId,
          userId: f.ids.userId,
          reservationId: hold._id,
          workKey: 'work_001',
          action: 'commit',
          now: NOW + 1,
        }),
      ),
    ).rejects.toThrow('context does not match');
  });

  it('rejects a tampered cross-resource allocation without releasing either source', async () => {
    const f = await fixture();
    await f.grant();
    const hold = await f.reserve();
    await f.t.run((ctx) =>
      ctx.db.patch(hold.allocations[0]!.benefitId, {
        scopeKey: 'another-resource',
      }),
    );
    await expect(
      f.t.run((ctx) =>
        settleBenefitReservation(ctx, {
          ...f.scope,
          userId: f.ids.userId,
          reservationId: hold._id,
          workKey: 'work_001',
          action: 'release',
          now: NOW + 1,
        }),
      ),
    ).rejects.toThrow('Pinned benefit allocation');
    expect(
      (await f.records()).benefits.find(
        (b) => b.capability.behavior === 'consumable',
      )?.counters?.reserved,
    ).toBe(1);
  });

  it('does not overspend when competing work reserves the final units', async () => {
    const f = await fixture();
    await f.grant();
    const results = await Promise.allSettled([
      f.reserve({ amount: 2 }),
      f.reserve({
        amount: 2,
        workKey: 'competing_work',
        publicId: 'competing_hold',
      }),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(
      (await f.records()).benefits.find(
        (b) => b.capability.behavior === 'consumable',
      )?.counters,
    ).toEqual({ consumed: 0, reserved: 2 });
  });
  it('uses only the verified funded period and refreshes a future summary without inventing renewal', async () => {
    const f = await fixture([
      {
        capability: { key: 'ai_background_batch', behavior: 'consumable' },
        quantity: 3,
        scope: 'account',
        interval: { kind: 'funded_period' },
      },
    ]);
    const accountScope = { kind: 'account' as const };
    await expect(f.grant()).rejects.toThrow('funded benefit interval');
    await f.grant({ effectiveAt: NOW + DAY, fundedPeriodEndAt: NOW + 2 * DAY });
    expect((await f.records()).summaries[0]).toMatchObject({
      totals: [],
      validBefore: NOW + DAY,
    });
    await f.t.run((ctx) =>
      rebuildBenefitSummary(ctx, {
        ...f.scope,
        scope: accountScope,
        now: NOW + DAY,
      }),
    );
    expect((await f.records()).summaries[0]).toMatchObject({
      totals: [
        {
          capability: { key: 'ai_background_batch', behavior: 'consumable' },
          quantity: 3,
        },
      ],
      validBefore: NOW + 2 * DAY,
    });
    await expect(
      f.grant({ effectiveAt: NOW + DAY, fundedPeriodEndAt: NOW + 3 * DAY }),
    ).rejects.toThrow('Grant replay changed');
    await f.t.run((ctx) =>
      rebuildBenefitSummary(ctx, {
        ...f.scope,
        scope: accountScope,
        now: NOW + 2 * DAY,
      }),
    );
    expect((await f.records()).summaries[0]?.totals).toEqual([]);
    expect((await f.records()).benefits).toHaveLength(1);
  });
  it('projects exact scoped Sandbox rights through existing endpoints and spends only with service authority', async () => {
    const f = await fixture();
    await f.grant();
    const auth = {
      environmentKey: 'tablecards-development',
      userPublicId: 'user_owner',
      accountPublicId: 'account_test',
      membershipPublicId: 'membership_test',
    };
    await f.t.run(async (ctx) => {
      await ctx.db.patch(f.ids.environmentId, {
        customerAuth: {
          version: CUSTOMER_AUTH_CONFIGURATION_VERSION,
          callbackUrl: 'https://api.tablecards-dev.tofler.app/auth/callback',
          definitionRevision: 1,
          definitionFingerprint: 'fnv1a64:0000000000000000',
          presentation: {
            productName: 'TableCards',
            theme: 'system',
            accentColor: '#314EC6',
          },
          enabledProviders: ['google'],
          developmentAutomationEnabled: true,
          transport: {
            webOrigins: ['https://tablecards-dev.tofler.app'],
            sessionAdapterBaseUrl: 'https://api.tablecards-dev.tofler.app',
            defaultPostLoginPath: '/',
          },
          sessionPolicy: DEFAULT_SESSION_POLICY,
          accountPolicy: DEFAULT_BUSINESS_ACCOUNT_POLICY,
          accountDefaults: DEFAULT_ACCOUNT_POLICY,
        },
      });
      const grantId = await ctx.db.insert('accountAccessGrants', {
        environmentId: f.ids.environmentId,
        accountId: f.ids.accountId,
        offerKey: 'free',
        offerRevision: 1,
        source: 'default',
        featureFlags: [],
        numericLimits: [],
        unitGrants: [],
        updatedByUserId: f.ids.userId,
        effectiveAt: NOW,
        createdAt: NOW,
        updatedAt: NOW,
      });
      for (const [key, quantity] of [
        ['maximum_cards_per_project', 25],
        ['maximum_active_projects', 1],
      ] as const)
        await ctx.db.insert('accountBenefits', {
          ...f.scope,
          effectKey: key,
          capability: { key, behavior: 'capacity' },
          scope: { kind: 'account' },
          scopeKey: 'account',
          quantity,
          source: { kind: 'legacy_default', grantId, occurrenceKey: 'free' },
          effectiveAt: NOW,
          priority: 1,
          createdAt: NOW,
          updatedAt: NOW,
        });
    });
    const selected = {
      resourceKind: 'tablecards_project',
      resourceKey: 'project_event_001',
    };
    const access = await f.t.query(internal.productAccess.currentForAccount, {
      ...auth,
      resource: selected,
      now: NOW,
    });
    expect(access.numericLimits).toEqual(
      expect.arrayContaining([
        { key: 'maximum_cards_per_project', value: 500 },
        { key: 'maximum_active_projects', value: 1 },
      ]),
    );
    expect(access.featureFlags).toContainEqual({
      key: 'premium_designs',
      enabled: true,
    });
    expect(access.sandbox).toMatchObject({
      contextKey: 'sandbox',
      validBefore: NOW + 60_000,
    });
    const account = await f.t.query(internal.productAccess.currentForAccount, {
      ...auth,
      now: NOW,
    });
    expect(account.numericLimits).toContainEqual({
      key: 'maximum_cards_per_project',
      value: 25,
    });
    expect(account.source).toBe('default');
    const reserve = {
      ...auth,
      resource: selected,
      unitType: 'ai_background_batch',
      amount: 1,
      idempotencyKey: 'job_scoped_event_0001',
      reservationPublicId: 'unit_reservation_event_0001',
      now: NOW,
    };
    await expect(
      f.t.mutation(internal.unitLedger.reserveForAccount, reserve),
    ).rejects.toThrow('trusted Business service');
    const held = await f.t.mutation(internal.unitLedger.reserveForAccount, {
      ...reserve,
      serviceAuthorized: true,
    });
    expect(held).toMatchObject({
      kind: 'ok',
      result: { balance: { allowance: 2, reserved: 1, available: 1 } },
    });
    const transition = {
      ...auth,
      reservationId: reserve.reservationPublicId,
      idempotencyKey: reserve.idempotencyKey,
      now: NOW + 1,
    };
    await expect(
      f.t.mutation(internal.unitLedger.releaseForAccount, transition),
    ).rejects.toThrow('trusted Business service');
    expect(
      await f.t.mutation(internal.unitLedger.commitForAccount, {
        ...transition,
        serviceAuthorized: true,
      }),
    ).toMatchObject({
      reservation: { state: 'committed' },
      balance: { consumed: 1, reserved: 0, available: 1 },
    });
    expect(
      await f.t.query(internal.unitLedger.balanceForAccount, {
        ...auth,
        unitType: 'ai_background_batch',
        now: NOW,
      }),
    ).toMatchObject({ allowance: 0, available: 0 });
    expect(
      await f.t.query(internal.unitLedger.balanceForAccount, {
        ...auth,
        resource: selected,
        unitType: 'ai_background_batch',
        now: NOW,
      }),
    ).toMatchObject({ allowance: 2, consumed: 1, available: 1 });
    const next = {
      ...reserve,
      idempotencyKey: 'job_scoped_event_0002',
      reservationPublicId: 'unit_reservation_event_0002',
      serviceAuthorized: true,
    };
    await f.t.mutation(internal.unitLedger.reserveForAccount, next);
    await f.t.run((ctx) =>
      ctx.db.patch(f.ids.accountId, { activeMembershipCount: 2 }),
    );
    expect(
      (
        await f.t.query(internal.productAccess.currentForAccount, {
          ...auth,
          resource: selected,
          now: NOW,
        })
      ).sandbox?.restricted,
    ).toBe(true);
    await expect(
      f.t.mutation(internal.unitLedger.reserveForAccount, {
        ...next,
        idempotencyKey: 'job_scoped_event_0003',
        reservationPublicId: 'unit_reservation_event_0003',
      }),
    ).rejects.toThrow('over its paid seat limit');
    expect(
      await f.t.mutation(internal.unitLedger.commitForAccount, {
        ...auth,
        reservationId: next.reservationPublicId,
        idempotencyKey: next.idempotencyKey,
        serviceAuthorized: true,
        now: NOW + 1,
      }),
    ).toMatchObject({
      reservation: { state: 'released' },
      balance: { consumed: 1, reserved: 0, available: 1 },
    });
    expect(
      await f.t.mutation(internal.unitLedger.reserveForAccount, {
        ...reserve,
        serviceAuthorized: true,
      }),
    ).toMatchObject({
      kind: 'ok',
      result: { reservation: { state: 'committed' } },
    });
  });

  it('pins resource work across account-wide and exact-resource sources without accepting a foreign event', async () => {
    const f = await fixture();
    await f.grant();
    await f.t.run(async (ctx) => {
      const source = (await ctx.db.query('accountBenefits').take(10)).find(
        (b) => b.capability.behavior === 'consumable',
      )!;
      const { _id, _creationTime, ...fields } = source;
      void _id;
      void _creationTime;
      await ctx.db.insert('accountBenefits', {
        ...fields,
        effectKey: 'account-pack',
        scope: { kind: 'account' },
        scopeKey: 'account',
        quantity: 3,
        expiresAt: NOW + DAY,
      });
    });
    const hold = await f.reserve({ amount: 4 });
    expect(hold.allocations.map((a) => a.amount)).toEqual([3, 1]);
    expect(hold.scopeKey).toBe(benefitScopeKey(resource));
    await f.t.run((ctx) =>
      settleBenefitReservation(ctx, {
        ...f.scope,
        userId: f.ids.userId,
        reservationId: hold._id,
        workKey: 'work_001',
        action: 'commit',
        now: NOW + 1,
      }),
    );
    const state = await f.records();
    expect(
      state.benefits
        .filter((b) => b.capability.behavior === 'consumable')
        .map((b) => b.counters?.consumed)
        .sort(),
    ).toEqual([1, 3]);
    expect(state.summaries).toHaveLength(2);
    await expect(
      f.reserve({
        scope: {
          kind: 'resource',
          resourceKind: 'tablecards_project',
          resourceKey: 'foreign_event',
        },
      }),
    ).rejects.toThrow('changed inputs');
  });
  it('derives seats from currently valid sources and preserves members when a funded team period expires', async () => {
    const f = await fixture([
      {
        capability: { key: 'collaboration_seats', behavior: 'capacity' },
        quantity: 5,
        scope: 'account',
        interval: { kind: 'funded_period' },
      },
      {
        capability: { key: 'team_access', behavior: 'permission' },
        quantity: 1,
        scope: 'account',
        interval: { kind: 'funded_period' },
      },
    ]);
    await f.grant({ fundedPeriodEndAt: NOW + DAY });
    await f.t.run((ctx) =>
      ctx.db.patch(f.ids.accountId, { activeMembershipCount: 3 }),
    );
    expect(
      await f.t.run((ctx) =>
        sandboxAccountPolicy(ctx, { ...f.scope, now: NOW }),
      ),
    ).toEqual({
      seatLimit: 5,
      adminRoleEnabled: true,
      memberInvitationsEnabled: true,
      restricted: false,
    });
    expect(
      await f.t.run((ctx) =>
        sandboxAccountPolicy(ctx, { ...f.scope, now: NOW + DAY }),
      ),
    ).toEqual({
      seatLimit: 1,
      adminRoleEnabled: false,
      memberInvitationsEnabled: false,
      restricted: true,
    });
    expect(
      (await f.t.run((ctx) => ctx.db.get(f.ids.accountId)))
        ?.activeMembershipCount,
    ).toBe(3);
  });
});
