import type { OperatorWorkConfiguration } from '@bff/contracts';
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
const provider = {
  kind: 'paddle',
  mode: 'sandbox',
  connectionKey: 'fixture-refund',
} as const;
const operatorWork: OperatorWorkConfiguration = {
  version: 1,
  enabled: true,
  presentation: {
    productName: 'Fixture',
    helpUrl: 'https://example.invalid/help',
    contactEmail: 'help@example.invalid',
  },
  support: {
    botKey: 'support',
    fromEmail: 'help@example.invalid',
    fromName: 'Fixture Support',
    receivingAddress: 'help@example.invalid',
    replyDomain: 'reply.example.invalid',
    receiptText: 'Received.',
    surveyQuestion: 'Did this help?',
  },
  bots: [],
  skills: [],
  events: [],
  pageCapabilities: [],
};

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

async function fixture(options: { support?: boolean } = {}) {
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
  const ids = await t.run(async (ctx) => {
    const environmentId = await ctx.db.insert('businessEnvironments', {
      key: environmentKey,
      businessName: 'Fixture',
      environmentName: 'Development',
      ...(options.support ? { operatorWork } : {}),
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
    const paymentId = await ctx.db.insert('accountPayments', {
      environmentId,
      accountId,
      publicId: paymentPublicId,
      contextKey: 'sandbox',
      binding: {
        provider,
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
    return { accountId, environmentId, ownerUserId, paymentId, orderId };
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
  return { t, proposal, propose, claim, ids };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

type RemoteAdjustment = Omit<typeof approved, 'status'> & {
  status: 'pending_approval' | 'approved' | 'rejected' | 'reversed';
};

function sendAdjustment(t: Awaited<ReturnType<typeof fixture>>['t']) {
  vi.stubEnv(
    'BFF_PADDLE_SANDBOX_API_KEY',
    ['pdl', 'sdbx', 'apikey', 'a'.repeat(26), 'b'.repeat(22), 'ccc'].join('_'),
  );
  let suffix = 0;
  return async (adjustment: RemoteAdjustment) => {
    const providerFetch = vi.fn<typeof fetch>(async () =>
      Response.json({
        data: {
          ...adjustment,
          updated_at: new Date(adjustment.updated_at).toISOString(),
          totals: { total: String(adjustment.totals.total) },
          items: adjustment.items.map((item) => ({
            item_id: item.item_id,
            totals: { total: String(item.totals.total) },
          })),
        },
      }),
    );
    vi.stubGlobal('fetch', providerFetch);
    const now = Date.now();
    const eventId = await t.mutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: `evt_${String(++suffix).padStart(26, 'e')}`,
      kind: 'adjustment.updated',
      providerObjectId: adjustment.id,
      providerOccurredAt: now,
      payloadDigest: 'a'.repeat(64),
      now,
    });
    await t.action(internal.paymentReconciliation.run, { eventId });
    expect(providerFetch).toHaveBeenCalledExactlyOnceWith(
      `https://sandbox-api.paddle.com/adjustments/${adjustment.id}`,
      expect.objectContaining({ method: 'GET' }),
    );
    return eventId;
  };
}

describe('provider adjustment support cases', () => {
  it('updates one internal payment case for a dispute and reversal and ignores stale or duplicate snapshots', async () => {
    const { t, ids } = await fixture({ support: true });
    const send = sendAdjustment(t);
    const dispute = {
      ...approved,
      action: 'chargeback',
      updated_at: 20,
      reason: 'Untrusted private provider text',
    };
    const first = await send(dispute);
    const replay = await send(dispute);
    const stale = await send({ ...dispute, updated_at: 10 });
    const reversal = await send({
      ...dispute,
      id: `adj_${'r'.repeat(26)}`,
      action: 'chargeback_reverse',
      updated_at: 30,
    });
    await t.run(async (ctx) => {
      const payment = await ctx.db.get(ids.paymentId);
      expect(payment?.adjustmentEvidence?.map((row) => row.observedAt)).toEqual(
        [20, 30],
      );
      expect(payment?.state).toBe('collected');
      expect((await ctx.db.get(ids.orderId))?.state).toBe('fulfilled');
      for (const eventId of [first, replay, stale, reversal])
        expect(await ctx.db.get(eventId)).toMatchObject({
          paymentId: ids.paymentId,
          state: 'processed',
        });
      const conversation = await ctx.db.query('conversations').unique();
      expect(conversation).toMatchObject({
        kind: 'support',
        status: 'open',
        accountId: ids.accountId,
        userId: ids.ownerUserId,
        contactEmail: 'refund@example.invalid',
      });
      const notes = await ctx.db.query('conversationMessages').take(3);
      expect(notes).toHaveLength(2);
      for (const note of notes) {
        expect(note).toMatchObject({
          conversationId: conversation?._id,
          kind: 'operator_note',
          visibility: 'internal',
          actor: { kind: 'system' },
        });
        expect(note.text).toContain(paymentPublicId);
        expect(note.text).not.toContain(dispute.reason);
        expect(note.execution).toBeUndefined();
      }
      expect(notes.map((note) => note.text)).toEqual([
        expect.stringContaining('Chargeback: approved'),
        expect.stringContaining('Chargeback reversal: approved'),
      ]);
      expect(notes[0]?.text).toContain(dispute.id);
      expect(notes[1]?.text).toContain(new Date(30).toISOString());
      expect(await ctx.db.query('emailDeliveries').first()).toBeNull();
      expect(await ctx.db.query('botRuns').first()).toBeNull();
      expect(await ctx.db.query('accountOperations').first()).toBeNull();
      expect(await ctx.db.query('accountBenefits').first()).toBeNull();
    });
  });

  it('records evidence without configured support and can create the case on a later observation', async () => {
    const { t, ids } = await fixture();
    const send = sendAdjustment(t);
    await send(approved);
    await t.run(async (ctx) => {
      expect(await ctx.db.query('conversations').first()).toBeNull();
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustmentEvidence,
      ).toHaveLength(1);
      await ctx.db.patch(ids.environmentId, { operatorWork });
    });
    await send(approved);
    await t.run(async (ctx) => {
      expect(await ctx.db.query('conversations').unique()).toBeTruthy();
      expect(await ctx.db.query('conversationMessages').unique()).toBeTruthy();
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustmentEvidence,
      ).toHaveLength(1);
    });
  });

  it('does not open a case or update evidence for an adjustment on another customer', async () => {
    vi.useFakeTimers();
    const { t, ids } = await fixture({ support: true });
    const eventId = await sendAdjustment(t)({
      ...approved,
      customer_id: `ctm_${'x'.repeat(26)}`,
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.get(eventId)).toMatchObject({ state: 'unmatched' });
      expect(await ctx.db.query('conversations').first()).toBeNull();
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustmentEvidence,
      ).toBeUndefined();
    });
  });

  it('only lets the provider marker suppress a new case when it matches an approved, dispatched operator refund', async () => {
    const { t, ids, propose, claim } = await fixture({ support: true });
    const send = sendAdjustment(t);
    const operation = await propose();
    await claim(operation.operationId);
    const reason = `TableCards operator refund ${operation.operationId}`;

    await send({ ...approved, reason });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('conversations').first()).toBeNull();
      expect(await ctx.db.query('accountOperations').unique()).toMatchObject({
        state: 'succeeded',
      });
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustmentEvidence,
      ).toHaveLength(1);
    });

    await send({ ...approved, id: `adj_${'b'.repeat(26)}`, reason });
    await send({
      ...approved,
      reason,
      status: 'reversed',
      updated_at: 20,
      items: [{ item_id: `txnitm_${'z'.repeat(26)}`, totals: { total: 200 } }],
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('conversations').unique()).toBeTruthy();
      expect(await ctx.db.query('conversationMessages').take(3)).toHaveLength(
        2,
      );
      expect(await ctx.db.query('accountOperations').unique()).toMatchObject({
        state: 'succeeded',
      });
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustmentEvidence,
      ).toHaveLength(2);
    });
  });

  it('requires the exact operator marker and opens a case for a verified operator refund reversal', async () => {
    const { t, ids, propose, claim } = await fixture({ support: true });
    const send = sendAdjustment(t);
    const operation = await propose();
    await claim(operation.operationId);
    const reason = `TableCards operator refund ${operation.operationId}`;

    await send({
      ...approved,
      reason: `tableCards operator refund ${operation.operationId}`,
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('accountOperations').unique()).toMatchObject({
        state: 'in_progress',
      });
      expect(
        (await ctx.db.get(ids.paymentId))?.adjustments?.[0]
          ?.providerAdjustmentId,
      ).toBeUndefined();
      expect(await ctx.db.query('conversationMessages').unique()).toBeTruthy();
    });
    const operatorRefundId = `adj_${'o'.repeat(26)}`;
    await send({ ...approved, id: operatorRefundId, reason, updated_at: 20 });
    await send({
      ...approved,
      id: operatorRefundId,
      reason,
      status: 'reversed',
      updated_at: 30,
    });
    await t.run(async (ctx) => {
      expect(await ctx.db.query('accountOperations').unique()).toMatchObject({
        state: 'failed',
      });
      expect(await ctx.db.query('conversations').unique()).toBeTruthy();
      expect(
        (await ctx.db.query('conversationMessages').take(3)).map(
          (row) => row.text,
        ),
      ).toEqual([
        expect.stringContaining('Refund: approved'),
        expect.stringContaining('Refund: reversed'),
      ]);
    });
  });

  it('binds only one matching adjustment to the same in-flight operator refund under concurrency', async () => {
    const { t, ids, propose, claim } = await fixture({ support: true });
    const operation = await propose();
    await claim(operation.operationId);
    const now = Date.now();
    const adjustmentIds = ['p', 'q'].map((value) => `adj_${value.repeat(26)}`);
    const observations = await Promise.all(
      adjustmentIds.map(async (providerAdjustmentId, index) => {
        const eventId = await t.mutation(internal.paymentEvents.receive, {
          provider,
          providerEventId: `evt_${String(index + 1).padStart(26, 'e')}`,
          kind: 'adjustment.updated',
          providerObjectId: providerAdjustmentId,
          providerOccurredAt: now,
          payloadDigest: 'a'.repeat(64),
          now,
        });
        return {
          eventId,
          transactionId,
          customerId,
          evidence: {
            providerAdjustmentId,
            amountMinor: 200,
            currency: 'USD',
            action: 'refund',
            state: 'approved' as const,
            observedAt: now,
          },
          operatorRefund: { operationPublicId: operation.operationId, itemId },
        };
      }),
    );
    await Promise.all(
      observations.map((observation) =>
        t.mutation(
          internal.billingPayments.storeProviderAdjustmentEvidence,
          observation,
        ),
      ),
    );
    await t.run(async (ctx) => {
      const payment = await ctx.db.get(ids.paymentId);
      const boundId = payment?.adjustments?.[0]?.providerAdjustmentId;
      expect(adjustmentIds).toContain(boundId);
      expect(payment?.adjustmentEvidence).toHaveLength(2);
      expect(await ctx.db.query('accountOperations').unique()).toMatchObject({
        state: 'succeeded',
      });
      expect(await ctx.db.query('conversations').unique()).toBeTruthy();
      const unboundId = adjustmentIds.find((id) => id !== boundId);
      expect(
        (await ctx.db.query('conversationMessages').unique())?.text,
      ).toContain(unboundId);
    });
  });
});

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
    await expect(propose()).rejects.toThrow('No matching refundable payment');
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
