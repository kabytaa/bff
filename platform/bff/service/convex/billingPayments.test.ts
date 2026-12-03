import { BACKOFFICE_OPERATOR_EMAILS } from '@bff/static-config';
import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api, internal } from './_generated/api';
import {
  refundableMinor,
  showsDurableAdjustments,
  type RefundTransaction,
} from './lib/paddleAdjustments';
import schema from './schema';

const environmentKey = 'tablecards-development';
const transactionId = `txn_${'t'.repeat(26)}`;
const itemId = `txnitm_${'i'.repeat(26)}`;
const customerId = `ctm_${'c'.repeat(26)}`;
const accountPublicId = 'account_refund_fixture';
const paymentPublicId = 'payment_refund_fixture';

const transaction: RefundTransaction = {
  id: transactionId,
  status: 'completed',
  customer_id: customerId,
  currency_code: 'USD',
  details: {
    totals: { total: 1200 },
    line_items: [
      { id: itemId, totals: { total: 500 } },
      { id: `txnitm_${'z'.repeat(26)}`, totals: { total: 700 } },
    ],
  },
};

const approved = {
  id: `adj_${'a'.repeat(26)}`,
  action: 'refund',
  reason: 'Prior partial',
  transaction_id: transactionId,
  customer_id: customerId,
  currency_code: 'USD',
  status: 'approved' as const,
  updated_at: 1,
  totals: { total: 200 },
  items: [{ item_id: itemId, totals: { total: 200 } }],
};

async function fixture() {
  vi.stubEnv('BFF_PADDLE_SANDBOX_CONNECTION', 'fixture-refund');
  vi.stubEnv('BFF_CUSTOMER_AUTH_ISSUER', 'https://auth-dev.tofler.app');
  const t = convexTest({ schema, modules: import.meta.glob('./**/*.ts') });
  const actor = t.withIdentity({
    issuer: 'https://accounts.google.com',
    subject: 'fixture-operator',
    email: BACKOFFICE_OPERATOR_EMAILS[0],
    emailVerified: true,
  });
  const now = Date.now();
  await t.run(async (ctx) => {
    const environmentId = await ctx.db.insert('businessEnvironments', {
      key: environmentKey,
      businessName: 'Fixture',
      environmentName: 'Development',
      updatedAt: now,
    });
    const principalId = await ctx.db.insert('authPrincipals', {
      createdAt: now,
    });
    const ownerUserId = await ctx.db.insert('businessUsers', {
      principalId,
      firstSignInProvisioningCompletedAt: now,
      activeMembershipCount: 1,
      ownedAccountCount: 1,
      environmentId,
      publicId: 'user_refund_fixture',
      verifiedEmail: 'refund@example.invalid',
      displayName: 'Fixture',
      createdAt: now,
      updatedAt: now,
    });
    const accountId = await ctx.db.insert('accounts', {
      environmentId,
      publicId: accountPublicId,
      pendingInvitationCount: 0,
      displayName: 'Fixture',
      ownerUserId,
      activeMembershipCount: 1,
      createdAt: now,
      updatedAt: now,
    });
    const money = {
      currency: 'USD',
      subtotalMinor: 1200,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 1200,
      taxBasis: 'exclusive' as const,
    };
    const provider = {
      kind: 'paddle',
      mode: 'sandbox',
      connectionKey: 'fixture-refund',
    } as const;
    const offerConfigId = await ctx.db.insert('offerConfigs', {
      provider,
      environmentId,
      offerKey: 'fixture',
      revision: 1,
      label: 'Fixture',
      cadence: 'one_time',
      currency: 'USD',
      items: [],
      enabled: false,
      termsVersion: 'fixture',
      termsDigest: 'fixture',
      createdAt: now,
      updatedAt: now,
    });
    const orderId = await ctx.db.insert('accountOrders', {
      environmentId,
      accountId,
      ownerUserId,
      contextKey: 'sandbox',
      publicId: 'order_refund_fixture',
      offerConfigId,
      kind: 'initial',
      revision: 1,
      offerRevision: 1,
      state: 'fulfilled',
      items: [],
      termsVersion: 'fixture',
      termsDigest: 'fixture',
      expiresAt: now,
      funding: { state: 'no_charge' },
      money,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert('accountPayments', {
      environmentId,
      accountId,
      publicId: paymentPublicId,
      contextKey: 'sandbox',
      binding: {
        provider: {
          kind: 'paddle',
          mode: 'sandbox',
          connectionKey: 'fixture-refund',
        },
        customerId,
        addressId: `add_${'d'.repeat(26)}`,
      },
      providerTransactionId: transactionId,
      state: 'collected',
      money: {
        currency: 'USD',
        subtotalMinor: 1200,
        discountMinor: 0,
        taxMinor: 0,
        totalMinor: 1200,
        taxBasis: 'exclusive',
      },
      providerOccurredAt: now,
      allocations: [{ orderId, allocatedMinor: 1200 }],
      verification: 'verified_lookup',
      createdAt: now,
      updatedAt: now,
    });
  });
  const proposal = {
    accountPublicId,
    paymentPublicId,
    itemId,
    amountMinor: 200,
    currency: 'USD',
    reason: 'Duplicate purchase request',
  };
  const propose = () =>
    actor.mutation(api.billingPayments.proposePartialRefund, proposal);
  const claim = (operationId: string, expectedAmountMinor = 200) =>
    t.mutation(internal.billingPayments.claimPartialRefund, {
      operationId,
      expectedAmountMinor,
      expectedPaymentId: paymentPublicId,
      expectedCurrency: 'USD',
      expectedItemId: itemId,
      actor: 'fixture-operator',
    });
  return { t, proposal, propose, claim };
}

afterEach(() => vi.unstubAllEnvs());

describe('operator refund and payment execution', () => {
  it('reserves the exact approved adjustment once, with separate provider evidence', async () => {
    const { t, proposal, propose, claim } = await fixture();
    await expect(
      t.mutation(api.billingPayments.proposePartialRefund, proposal),
    ).rejects.toThrow('Authentication is required');
    const first = await propose();
    const second = await propose();
    await expect(claim(first.operationId, 201)).rejects.toThrow(
      'no longer approvable',
    );
    const result = await Promise.allSettled([
      claim(first.operationId),
      claim(second.operationId),
    ]);
    expect(result.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    const winner = result[0]?.status === 'fulfilled' ? first : second;
    const loser = winner === first ? second : first;
    const record = (
      observation: Parameters<
        typeof t.mutation<typeof internal.billingPayments.recordAdjustment>
      >[1]['observation'],
    ) =>
      t.mutation(internal.billingPayments.recordAdjustment, {
        operationId: winner.operationId,
        observation,
      });
    expect(await record({ state: 'unknown' })).toEqual({ state: 'review' });
    await expect(claim(loser.operationId)).rejects.toThrow(
      'Resolve the current payment adjustment',
    );
    expect(
      await record({
        state: 'approved',
        providerAdjustmentId: approved.id,
        observedAt: 20,
      }),
    ).toEqual({ state: 'succeeded' });
    expect(
      await record({
        state: 'pending_approval',
        providerAdjustmentId: approved.id,
        observedAt: 19,
      }),
    ).toEqual({ state: 'succeeded' });
    await expect(claim(loser.operationId)).resolves.toBeTruthy();
    const payment = await t.run(async (ctx) =>
      ctx.db.query('accountPayments').unique(),
    );
    expect(payment?.adjustments?.map((a) => a.state)).toEqual([
      'approved',
      'dispatching',
    ]);
    expect(payment?.state).toBe('collected');
  });

  it('refuses cash refunds for a change financed partly with provider credits', async () => {
    const { t, propose } = await fixture();
    await t.run(async (ctx) => {
      const payment = await ctx.db.query('accountPayments').unique();
      if (!payment) throw new Error('Missing fixture payment');
      await ctx.db.patch(payment._id, {
        allocations: payment.allocations.map((item) => ({
          ...item,
          allocatedMinor: 100,
        })),
      });
    });
    await expect(propose()).rejects.toThrow(
      'No matching refundable Sandbox payment',
    );
  });

  it('refuses a stale provider list that omits an already acknowledged refund', () => {
    const saved = [
      {
        providerAdjustmentId: approved.id,
        state: 'approved' as const,
        amountMinor: 200,
        observedAt: 1,
      },
    ];
    expect(showsDurableAdjustments([approved], saved)).toBe(true);
    expect(showsDurableAdjustments([], saved)).toBe(false);
    expect(
      showsDurableAdjustments(
        [{ ...approved, status: 'pending_approval' }],
        saved,
      ),
    ).toBe(false);
  });

  it('bounds new partial amounts by the item, overall payment and provider history', () => {
    expect(refundableMinor(transaction, [approved], itemId)).toBe(300);
    expect(
      refundableMinor(
        transaction,
        [{ ...approved, status: 'pending_approval' }],
        itemId,
      ),
    ).toBe(0);
    expect(
      refundableMinor(
        transaction,
        [{ ...approved, action: 'chargeback' }],
        itemId,
      ),
    ).toBe(0);
    expect(
      refundableMinor(
        transaction,
        [{ ...approved, currency_code: 'CAD' }],
        itemId,
      ),
    ).toBe(0);
  });
});
