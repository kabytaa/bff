import { v, type Infer } from 'convex/values';

import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { requireOperator } from './lib/authorization';
import { randomPublicIdentifier, sha256Base64Url } from './lib/customerCrypto';
import { fail } from './lib/errors';
import { appendEntry, systemActor } from './lib/operationsCore';
import { providerAdjustmentEvidence } from './lib/paymentAdjustmentSchema';
import {
  paddleAdjustments,
  providerTransactionItemId,
  refundableMinor,
  showsDurableAdjustments,
  type PaddleAdjustment,
} from './lib/paddleAdjustments';
import {
  activePaymentConnection,
  paymentEnvironmentKey,
  samePaymentProvider,
} from './lib/paymentConfiguration';

const approvalLifetime = 15 * 60_000;
const maxAdjustments = 25;
const openStates = ['dispatching', 'unknown', 'pending_approval'];

async function environment(ctx: QueryCtx) {
  const provider = activePaymentConnection();
  const environmentKey = paymentEnvironmentKey(provider.mode);
  const business = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) => q.eq('key', environmentKey))
    .unique();
  if (!business) return fail('NOT_FOUND', 'Billing environment is unavailable');
  return { provider, environmentId: business._id };
}

async function operationAndPayment(ctx: QueryCtx, publicId: string) {
  const { provider, environmentId } = await environment(ctx);
  const operation = await ctx.db
    .query('accountOperations')
    .withIndex('by_environment_public_id', (q) =>
      q.eq('environmentId', environmentId).eq('publicId', publicId),
    )
    .unique();
  const payment = operation && (await ctx.db.get(operation.paymentId));
  if (
    !operation ||
    !payment ||
    payment.environmentId !== environmentId ||
    payment.accountId !== operation.accountId ||
    payment.contextKey !== operation.contextKey ||
    payment.state !== 'collected' ||
    !samePaymentProvider(payment.binding.provider, provider)
  )
    return fail('NOT_FOUND', 'The refund operation was not found');
  return { operation, payment };
}

function fullyCashFunded(payment: Doc<'accountPayments'>) {
  return (
    payment.money.totalMinor > 0 &&
    payment.allocations.length > 0 &&
    payment.allocations.every(
      (entry) =>
        Number.isSafeInteger(entry.allocatedMinor) && entry.allocatedMinor > 0,
    ) &&
    payment.allocations.reduce(
      (sum, entry) => sum + entry.allocatedMinor,
      0,
    ) === payment.money.totalMinor
  );
}

const proposalFields = {
  accountPublicId: v.string(),
  paymentPublicId: v.string(),
  itemId: v.string(),
  amountMinor: v.number(),
  currency: v.string(),
  reason: v.string(),
  conversationId: v.optional(v.id('conversations')),
};

export const proposePartialRefund = mutation({
  args: proposalFields,
  handler: async (ctx, args) => {
    const actor = await requireOperator(ctx);
    const { provider, environmentId } = await environment(ctx);
    const { itemId, amountMinor, currency } = args;
    const reason = args.reason.trim();
    if (
      !providerTransactionItemId.safeParse(itemId).success ||
      !Number.isSafeInteger(amountMinor) ||
      amountMinor <= 0 ||
      !/^[A-Z]{3}$/u.test(currency) ||
      !reason ||
      reason.length > 300
    )
      return fail('VALIDATION_ERROR', 'Enter valid partial refund terms');
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environmentId)
          .eq('publicId', args.accountPublicId),
      )
      .unique();
    const payment = await ctx.db
      .query('accountPayments')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environmentId)
          .eq('publicId', args.paymentPublicId),
      )
      .unique();
    if (
      !account ||
      !payment ||
      payment.accountId !== account._id ||
      payment.state !== 'collected' ||
      !fullyCashFunded(payment) ||
      !samePaymentProvider(payment.binding.provider, provider) ||
      payment.money.currency !== currency ||
      amountMinor >= payment.money.totalMinor
    )
      return fail('NOT_FOUND', 'No matching refundable payment');
    if (args.conversationId) {
      const conversation = await ctx.db.get(args.conversationId);
      if (
        conversation?.environmentId !== environmentId ||
        conversation.accountId !== account._id
      )
        return fail(
          'NOT_FOUND',
          'The conversation does not belong to this account',
        );
    }
    const now = Date.now();
    const publicId = randomPublicIdentifier('operation');
    await ctx.db.insert('accountOperations', {
      publicId,
      environmentId,
      accountId: account._id,
      contextKey: payment.contextKey,
      conversationId: args.conversationId,
      paymentId: payment._id,
      kind: 'partial_refund',
      origin: 'operator',
      proposal: { itemId, amountMinor, currency, reason },
      proposedBy: actor.tokenIdentifier,
      state: 'proposed',
      expiresAt: now + approvalLifetime,
      createdAt: now,
      updatedAt: now,
    });
    return {
      operationId: publicId,
      amountMinor,
      currency,
      expiresAt: now + approvalLifetime,
    };
  },
});

const approvalFields = {
  operationId: v.string(),
  expectedPaymentId: v.string(),
  expectedItemId: v.string(),
  expectedAmountMinor: v.number(),
  expectedCurrency: v.string(),
};

export const claimPartialRefund = internalMutation({
  args: { ...approvalFields, actor: v.string() },
  handler: async (ctx, args) => {
    const { operation, payment } = await operationAndPayment(
      ctx,
      args.operationId,
    );
    const now = Date.now();
    const proposal = operation.proposal;
    if (
      !fullyCashFunded(payment) ||
      operation.state !== 'proposed' ||
      operation.expiresAt <= now ||
      payment.publicId !== args.expectedPaymentId ||
      proposal.itemId !== args.expectedItemId ||
      proposal.amountMinor !== args.expectedAmountMinor ||
      proposal.currency !== args.expectedCurrency
    )
      return fail('CONFLICT', 'The refund proposal is no longer approvable');
    const adjustments = payment.adjustments ?? [];
    if (
      adjustments.length >= maxAdjustments ||
      adjustments.some((item) => openStates.includes(item.state))
    )
      return fail('CONFLICT', 'Resolve the current payment adjustment first');
    await ctx.db.patch(payment._id, {
      adjustments: [
        ...adjustments,
        {
          operationId: operation._id,
          itemId: proposal.itemId,
          amountMinor: proposal.amountMinor,
          startedAt: now,
          state: 'dispatching',
        },
      ],
      updatedAt: now,
    });
    await ctx.db.patch(operation._id, {
      state: 'in_progress',
      approvedBy: args.actor,
      approvedAt: now,
      updatedAt: now,
    });
    return { operation, payment };
  },
});

const observation = v.object({
  state: v.union(
    v.literal('unknown'),
    v.literal('pending_approval'),
    v.literal('approved'),
    v.literal('rejected'),
    v.literal('reversed'),
  ),
  providerAdjustmentId: v.optional(v.string()),
  observedAt: v.optional(v.number()),
});

async function recordRefundObservation(
  ctx: MutationCtx,
  operation: Doc<'accountOperations'>,
  payment: Doc<'accountPayments'>,
  next: Infer<typeof observation>,
  now: number,
) {
  const adjustments = payment.adjustments ?? [];
  const current = adjustments.find(
    (item) => item.operationId === operation._id,
  );
  if (!current) return fail('CONFLICT', 'The refund was never dispatched');
  if (
    (current.providerAdjustmentId &&
      current.providerAdjustmentId !== next.providerAdjustmentId) ||
    (current.observedAt !== undefined &&
      (next.observedAt ?? 0) <= current.observedAt) ||
    adjustments.some(
      (item) =>
        item.operationId !== current.operationId &&
        next.providerAdjustmentId !== undefined &&
        item.providerAdjustmentId === next.providerAdjustmentId,
    )
  )
    return { state: operation.state };
  if (
    (current.state === 'approved' && next.state !== 'reversed') ||
    current.state === 'reversed' ||
    current.state === 'rejected'
  )
    return { state: operation.state };
  const state: Doc<'accountOperations'>['state'] =
    next.state === 'approved'
      ? 'succeeded'
      : next.state === 'rejected' || next.state === 'reversed'
        ? 'failed'
        : next.state === 'unknown'
          ? 'review'
          : 'in_progress';
  await ctx.db.patch(payment._id, {
    adjustments: adjustments.map((item) =>
      item.operationId === operation._id ? { ...item, ...next } : item,
    ),
    updatedAt: now,
  });
  await ctx.db.patch(operation._id, { state, updatedAt: now });
  return { state };
}

export const recordAdjustment = internalMutation({
  args: { operationId: v.string(), observation },
  returns: v.object({
    state: v.union(
      v.literal('proposed'),
      v.literal('in_progress'),
      v.literal('review'),
      v.literal('succeeded'),
      v.literal('failed'),
    ),
  }),
  handler: async (ctx, args) => {
    const { operation, payment } = await operationAndPayment(
      ctx,
      args.operationId,
    );
    return await recordRefundObservation(
      ctx,
      operation,
      payment,
      args.observation,
      Date.now(),
    );
  },
});

export const loadAdjustment = internalQuery({
  args: { operationId: v.string() },
  handler: async (ctx, { operationId }) =>
    await operationAndPayment(ctx, operationId),
});

function reconciliationReason(
  operation: Pick<Doc<'accountOperations'>, 'publicId'>,
) {
  return `TableCards operator refund ${operation.publicId}`;
}

function matches(
  entry: PaddleAdjustment,
  operation: Doc<'accountOperations'>,
  payment: Doc<'accountPayments'>,
) {
  return (
    entry.action === 'refund' &&
    entry.reason === reconciliationReason(operation) &&
    entry.transaction_id === payment.providerTransactionId &&
    entry.customer_id === payment.binding.customerId &&
    entry.currency_code === operation.proposal.currency &&
    entry.items.length === 1 &&
    entry.items[0]?.item_id === operation.proposal.itemId &&
    entry.items[0].totals.total === operation.proposal.amountMinor &&
    entry.totals.total === operation.proposal.amountMinor &&
    Number.isFinite(entry.updated_at)
  );
}

function persist(
  ctx: ActionCtx,
  id: string,
  state: 'unknown' | 'rejected',
  confirmed?: PaddleAdjustment,
): Promise<{ state: Doc<'accountOperations'>['state'] }> {
  return ctx.runMutation(internal.billingPayments.recordAdjustment, {
    operationId: id,
    observation: confirmed
      ? {
          state: confirmed.status,
          providerAdjustmentId: confirmed.id,
          observedAt: confirmed.updated_at,
        }
      : { state },
  });
}

export const approveAndDispatchPartialRefund = action({
  args: approvalFields,
  handler: async (
    ctx,
    args,
  ): Promise<{ state: Doc<'accountOperations'>['state'] }> => {
    const actor = await requireOperator(ctx);
    const client = paddleAdjustments(undefined, activePaymentConnection().mode);
    const { operation, payment } = await ctx.runMutation(
      internal.billingPayments.claimPartialRefund,
      { ...args, actor: actor.tokenIdentifier },
    );
    const providerId = payment.providerTransactionId;
    const [transaction, history] = await Promise.all([
      client.getTransaction(providerId),
      client.list(providerId),
    ]);
    const localHistory = (payment.adjustments ?? []).flatMap((entry) => {
      if (
        !entry.providerAdjustmentId ||
        entry.observedAt === undefined ||
        (entry.state !== 'approved' &&
          entry.state !== 'rejected' &&
          entry.state !== 'reversed')
      )
        return [];
      return [
        {
          providerAdjustmentId: entry.providerAdjustmentId,
          state: entry.state,
          amountMinor: entry.amountMinor,
          observedAt: entry.observedAt,
        },
      ];
    });
    if (
      !transaction.ok ||
      !history.ok ||
      !showsDurableAdjustments(history.data, [
        ...localHistory,
        ...(payment.adjustmentEvidence ?? []),
      ]) ||
      transaction.data.customer_id !== payment.binding.customerId ||
      transaction.data.currency_code !== operation.proposal.currency ||
      transaction.data.details.totals.total !== payment.money.totalMinor ||
      operation.proposal.amountMinor >
        refundableMinor(
          transaction.data,
          history.data,
          operation.proposal.itemId,
        )
    )
      return persist(ctx, operation.publicId, 'rejected');
    const result = await client.createRefund({
      transactionId: providerId,
      itemId: operation.proposal.itemId,
      amountMinor: operation.proposal.amountMinor,
      reason: reconciliationReason(operation),
    });
    if (!result.ok)
      return persist(
        ctx,
        operation.publicId,
        result.code === 'provider_rejected' ? 'rejected' : 'unknown',
      );
    return persist(
      ctx,
      operation.publicId,
      'unknown',
      matches(result.data, operation, payment) ? result.data : undefined,
    );
  },
});

/** Read back an adjustment after an ambiguous response. Never submits another refund. */
export const refreshPartialRefund = action({
  args: { operationId: v.string() },
  handler: async (
    ctx,
    { operationId },
  ): Promise<{ state: Doc<'accountOperations'>['state'] }> => {
    await requireOperator(ctx);
    const { operation, payment } = await ctx.runQuery(
      internal.billingPayments.loadAdjustment,
      { operationId },
    );
    const current = payment.adjustments?.find(
      (item) => item.operationId === operation._id,
    );
    if (!current) return { state: operation.state };
    const result = await paddleAdjustments(
      undefined,
      payment.binding.provider.mode,
    ).list(payment.providerTransactionId);
    if (!result.ok) return { state: operation.state };
    const matching = result.data.filter(
      (entry) =>
        matches(entry, operation, payment) &&
        (!current.providerAdjustmentId ||
          current.providerAdjustmentId === entry.id),
    );
    if (matching.length !== 1) return { state: operation.state };
    return persist(ctx, operation.publicId, 'unknown', matching[0]);
  },
});

const adjustmentLabels = new Map([
  ['refund', 'Refund'],
  ['chargeback', 'Chargeback'],
  ['chargeback_reverse', 'Chargeback reversal'],
  ['chargeback_warning', 'Chargeback warning'],
  ['chargeback_warning_reverse', 'Chargeback warning reversal'],
  ['credit_reverse', 'Credit reversal'],
]);

type AdjustmentEvidence = NonNullable<
  Doc<'accountPayments'>['adjustmentEvidence']
>[number];

async function updateAdjustmentCase(
  ctx: MutationCtx,
  payment: Doc<'accountPayments'>,
  evidence: AdjustmentEvidence,
  now: number,
) {
  const label = adjustmentLabels.get(evidence.action);
  if (!label) return;
  // One payment can have multiple provider adjustment IDs, including reversals.
  const publicId = `conversation_${await sha256Base64Url(`payment-adjustments:${payment._id}`)}`;
  const existing = await ctx.db
    .query('conversations')
    .withIndex('by_environment_public_id', (q) =>
      q.eq('environmentId', payment.environmentId).eq('publicId', publicId),
    )
    .unique();
  if (
    existing &&
    (existing.kind !== 'support' ||
      existing.accountId !== payment.accountId ||
      existing.messageStorage !== 'messages')
  )
    return;

  const idempotencyKey = `adjustment:${evidence.providerAdjustmentId}:${evidence.observedAt}`;
  if (existing) {
    const note = await ctx.db
      .query('conversationMessages')
      .withIndex('by_conversation_idempotency', (q) =>
        q
          .eq('conversationId', existing._id)
          .eq('idempotencyKey', idempotencyKey),
      )
      .unique();
    if (note) return;
  }

  let conversation = existing;
  if (!conversation) {
    const [environment, account] = await Promise.all([
      ctx.db.get(payment.environmentId),
      ctx.db.get(payment.accountId),
    ]);
    if (
      !environment?.operatorWork?.enabled ||
      account?.environmentId !== environment._id
    )
      return;
    const owner = await ctx.db.get(account.ownerUserId);
    if (owner?.environmentId !== environment._id || !owner.verifiedEmail)
      return;
    const conversationId = await ctx.db.insert('conversations', {
      environmentId: environment._id,
      publicId,
      kind: 'support',
      botKey: environment.operatorWork.support.botKey,
      messageStorage: 'messages',
      userId: owner._id,
      accountId: account._id,
      subject: `Payment adjustment review for ${payment.publicId}`,
      contactEmail: owner.verifiedEmail,
      status: 'open',
      waitingSince: now,
      createdAt: now,
      updatedAt: now,
    });
    conversation = await ctx.db.get(conversationId);
  }
  if (!conversation) return;
  await appendEntry(ctx, conversation, {
    kind: 'operator_note',
    actor: systemActor,
    visibility: 'internal',
    idempotencyKey,
    createdAt: now,
    text: `Paddle verified a payment adjustment. ${label}: ${evidence.state.replace('_', ' ')}. Amount: ${evidence.amountMinor} ${evidence.currency} minor units. Payment: ${payment.publicId}. Adjustment: ${evidence.providerAdjustmentId}. Provider updated at ${new Date(evidence.observedAt).toISOString()}.`,
  });
  if (existing)
    await ctx.db.patch(existing._id, {
      status: 'open',
      waitingSince: existing.waitingSince ?? now,
      updatedAt: now,
    });
}

export const storeProviderAdjustmentEvidence = internalMutation({
  args: {
    eventId: v.id('paymentProviderEvents'),
    transactionId: v.string(),
    customerId: v.string(),
    evidence: providerAdjustmentEvidence,
    operatorRefund: v.optional(
      v.object({ operationPublicId: v.string(), itemId: v.string() }),
    ),
  },
  returns: v.union(v.null(), v.literal('limit'), v.literal('recorded')),
  handler: async (
    ctx,
    { eventId, transactionId, customerId, evidence, operatorRefund },
  ) => {
    const event = await ctx.db.get(eventId);
    if (
      !event ||
      event.traffic !== 'platform' ||
      !['adjustment.created', 'adjustment.updated'].includes(event.kind) ||
      event.providerObjectId !== evidence.providerAdjustmentId
    )
      return null;
    const payment = await ctx.db
      .query('accountPayments')
      .withIndex('by_provider_connection_mode_transaction', (q) =>
        q
          .eq('binding.provider.connectionKey', event.provider.connectionKey)
          .eq('binding.provider.mode', event.provider.mode)
          .eq('providerTransactionId', transactionId),
      )
      .unique();
    if (
      !payment ||
      payment.environmentId !== event.environmentId ||
      !samePaymentProvider(payment.binding.provider, event.provider) ||
      payment.binding.customerId !== customerId ||
      payment.money.currency !== evidence.currency
    )
      return null;
    const operation =
      operatorRefund && evidence.action === 'refund'
        ? await ctx.db
            .query('accountOperations')
            .withIndex('by_environment_public_id', (q) =>
              q
                .eq('environmentId', payment.environmentId)
                .eq('publicId', operatorRefund.operationPublicId),
            )
            .unique()
        : null;
    const dispatch =
      operation &&
      payment.adjustments?.find((entry) => entry.operationId === operation._id);
    const linkedOperation =
      operation &&
      dispatch &&
      evidence.action === 'refund' &&
      operation.environmentId === payment.environmentId &&
      operation.accountId === payment.accountId &&
      operation.contextKey === payment.contextKey &&
      operation.paymentId === payment._id &&
      operation.approvedBy !== undefined &&
      operation.proposal.amountMinor === evidence.amountMinor &&
      operation.proposal.currency === evidence.currency &&
      operatorRefund?.itemId === operation.proposal.itemId &&
      (dispatch.providerAdjustmentId === evidence.providerAdjustmentId ||
        (dispatch.providerAdjustmentId === undefined &&
          openStates.includes(dispatch.state) &&
          !payment.adjustments?.some(
            (entry) =>
              entry.providerAdjustmentId === evidence.providerAdjustmentId,
          )))
        ? operation
        : null;
    const previous = payment.adjustmentEvidence ?? [];
    const matching = previous.find(
      (entry) => entry.providerAdjustmentId === evidence.providerAdjustmentId,
    );
    if (!matching && previous.length >= maxAdjustments) return 'limit' as const;
    const now = Date.now();
    const newObservation =
      !matching || matching.observedAt < evidence.observedAt;
    const exactReplay =
      matching?.observedAt === evidence.observedAt &&
      matching.amountMinor === evidence.amountMinor &&
      matching.action === evidence.action &&
      matching.currency === evidence.currency &&
      matching.state === evidence.state;
    if (newObservation) {
      await ctx.db.patch(payment._id, {
        adjustmentEvidence: [
          ...previous.filter(
            (entry) =>
              entry.providerAdjustmentId !== evidence.providerAdjustmentId,
          ),
          evidence,
        ],
        updatedAt: now,
      });
    }
    if (newObservation || exactReplay) {
      if (linkedOperation)
        // Bind the first verified ID before another receipt can claim the dispatch.
        await recordRefundObservation(
          ctx,
          linkedOperation,
          payment,
          {
            state: evidence.state,
            providerAdjustmentId: evidence.providerAdjustmentId,
            observedAt: evidence.observedAt,
          },
          now,
        );
      if (!linkedOperation || evidence.state === 'reversed')
        // An equal replay may be the first observation with operator support configured.
        await updateAdjustmentCase(ctx, payment, evidence, now);
    }
    await ctx.db.patch(event._id, {
      paymentId: payment._id,
      updatedAt: now,
    });
    return 'recorded' as const;
  },
});

export async function reconcilePaymentAdjustment(
  ctx: ActionCtx,
  event: Doc<'paymentProviderEvents'>,
): Promise<
  | 'adjustment_seen'
  | 'unmatched'
  | 'provider_unavailable'
  | 'provider_evidence_invalid'
> {
  const result = await paddleAdjustments(
    undefined,
    event.provider.mode,
  ).getAdjustment(event.providerObjectId);
  if (!result.ok)
    return result.code === 'provider_unavailable'
      ? 'provider_unavailable'
      : 'provider_evidence_invalid';
  const data = result.data;
  if (!Number.isFinite(data.updated_at)) return 'provider_evidence_invalid';
  const operationPublicId =
    /^TableCards operator refund (operation_[A-Za-z\d_-]{16,128})$/u.exec(
      data.reason,
    )?.[1];
  const [item] = data.items;
  const stored = await ctx.runMutation(
    internal.billingPayments.storeProviderAdjustmentEvidence,
    {
      eventId: event._id,
      transactionId: data.transaction_id,
      customerId: data.customer_id,
      ...(operationPublicId &&
      data.reason === reconciliationReason({ publicId: operationPublicId }) &&
      data.action === 'refund' &&
      data.items.length === 1 &&
      item?.totals.total === data.totals.total
        ? { operatorRefund: { operationPublicId, itemId: item.item_id } }
        : {}),
      evidence: {
        providerAdjustmentId: data.id,
        amountMinor: data.totals.total,
        currency: data.currency_code,
        action: data.action,
        state: data.status,
        observedAt: data.updated_at,
      },
    },
  );
  if (!stored) return 'unmatched';
  if (stored === 'limit') return 'provider_evidence_invalid';
  return 'adjustment_seen';
}
