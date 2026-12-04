import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { internal } from './_generated/api';
import schema from './schema';
import { executionView } from './lib/messageStorage';

const modules = import.meta.glob('./**/*.ts');
async function fixture() {
  vi.useFakeTimers();
  vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
  const t = convexTest(schema, modules);
  const data = await t.run(async (ctx) => {
    const now = Date.now();
    const environmentId = await ctx.db.insert('businessEnvironments', {
      key: 'migration-development',
      businessName: 'Migration',
      environmentName: 'Development',
      updatedAt: now,
    });
    const conversationId = await ctx.db.insert('conversations', {
      environmentId,
      publicId: 'conversation_migration01',
      kind: 'helper',
      botKey: 'helper',
      createdAt: now,
      updatedAt: now,
    });
    const inputId = await ctx.db.insert('conversationEntries', {
      environmentId,
      conversationId,
      publicId: 'entry_inputmigration01',
      kind: 'customer_message',
      visibility: 'customer',
      actor: { kind: 'customer', label: 'Customer' },
      actorKey: 'customer:test',
      text: 'Question',
      createdAt: now,
    });
    const answerId = await ctx.db.insert('conversationEntries', {
      environmentId,
      conversationId,
      publicId: 'entry_answermigration01',
      kind: 'bot_answer',
      visibility: 'customer',
      actor: { kind: 'bot', label: 'Helper' },
      actorKey: 'bot:helper',
      text: 'Reviewed answer',
      createdAt: now + 1,
    });
    const runId = await ctx.db.insert('botRuns', {
      environmentId,
      conversationId,
      triggerEntryId: inputId,
      publicId: 'run_migrationexact01',
      botKey: 'helper',
      botVersion: 1,
      configurationRevision: 1,
      skillVersions: [],
      model: 'gemma4-26b',
      state: 'completed',
      attempts: [
        {
          id: 'attempt_migration01',
          provider: 'synthetic',
          model: 'gemma4-26b',
          outcome: 'completed',
          startedAt: now,
          completedAt: now + 1,
        },
      ],
      resultEntryId: answerId,
      startedAt: now,
      updatedAt: now + 1,
    });
    await ctx.db.patch(answerId, { sourceRunId: runId });
    await ctx.db.patch(conversationId, { latestCustomerEntryId: inputId });
    const feedbackId = await ctx.db.insert('feedbackRecords', {
      environmentId,
      conversationId,
      answerEntryId: answerId,
      evidenceKind: 'helper',
      questionVersion: 1,
      question: 'Helpful?',
      createdAt: now + 2,
      rating: 'yes',
    });
    return {
      environmentId,
      conversationId,
      inputId,
      answerId,
      runId,
      feedbackId,
    };
  });
  return { t, ...data };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
describe('staged native conversation message migration', () => {
  it('refuses production or a disabled development migration boundary', async () => {
    const state = await fixture();
    vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'disabled');
    await expect(
      state.t.mutation(internal.operationsMessageMigration.stageConversation, {
        conversationId: state.conversationId,
      }),
    ).rejects.toThrow('development-only');
    vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.environmentId, { key: 'migration-production' });
    });
    await expect(
      state.t.mutation(internal.operationsMessageMigration.stageConversation, {
        conversationId: state.conversationId,
      }),
    ).rejects.toThrow('development-only');
    expect(
      await state.t.run((ctx) =>
        ctx.db.query('conversationMessages').collect(),
      ),
    ).toEqual([]);
  });

  it('coalesces only explicit results, preserves identities and private evidence, and repeats without duplication', async () => {
    const state = await fixture();
    const args = { conversationId: state.conversationId };
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        args,
      ),
    ).toEqual({ alreadyActive: false, messages: 2 });
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        args,
      ),
    ).toEqual({ alreadyActive: false, messages: 2 });
    const copied = await state.t.run(async (ctx) => ({
      messages: await ctx.db.query('conversationMessages').collect(),
      conversation: await ctx.db.get(state.conversationId),
      feedback: await ctx.db.get(state.feedbackId),
      legacy: await ctx.db.get(state.answerId),
    }));
    const answer = copied.messages.find(
      (message) => message.legacyEntryId === state.answerId,
    )!;
    expect(answer.publicId).toBe('entry_answermigration01');
    expect(executionView(answer)?.publicId).toBe('run_migrationexact01');
    expect(answer.sourceMessageId).toBe(answer._id);
    expect(answer.execution?.resultMessageId).toBe(answer._id);
    expect(copied.feedback?.answerMessageId).toBe(answer._id);
    expect(copied.feedback?.answerEntryId).toBe(state.answerId);
    expect(copied.legacy?.sourceRunId).toBe(state.runId);
    expect(copied.conversation?.messageStorage).toBe('migrating');
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.rollbackStagedConversation,
        args,
      ),
    ).toBe(true);
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        args,
      ),
    ).toEqual({ alreadyActive: false, messages: 2 });
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.activateConversation,
        args,
      ),
    ).toBe(true);
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.activateConversation,
        args,
      ),
    ).toBe(false);
    await expect(
      state.t.mutation(
        internal.operationsMessageMigration.rollbackStagedConversation,
        args,
      ),
    ).rejects.toThrow('forward repair');
  });

  it('refuses active external work and out-of-conversation references atomically', async () => {
    const state = await fixture();
    const args = { conversationId: state.conversationId };
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.runId, { state: 'running' });
    });
    await expect(
      state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        args,
      ),
    ).rejects.toThrow('Drain active');
    expect(
      await state.t.run((ctx) =>
        ctx.db.query('conversationMessages').collect(),
      ),
    ).toEqual([]);
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.runId, { state: 'completed' });
      const other = await ctx.db.insert('conversations', {
        environmentId: state.environmentId,
        publicId: 'conversation_othermigration',
        kind: 'helper',
        botKey: 'helper',
        createdAt: 1,
        updatedAt: 1,
      });
      const entry = await ctx.db.insert('conversationEntries', {
        environmentId: state.environmentId,
        conversationId: other,
        publicId: 'entry_othermigration',
        kind: 'operator_note',
        visibility: 'internal',
        actor: { kind: 'system', label: 'System' },
        actorKey: 'system',
        text: 'Private unrelated note',
        createdAt: 1,
      });
      await ctx.db.patch(state.answerId, { referencedEntryId: entry });
    });
    await expect(
      state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        args,
      ),
    ).rejects.toThrow('outside this conversation');
    expect(
      await state.t.run((ctx) =>
        ctx.db.query('conversationMessages').collect(),
      ),
    ).toEqual([]);
  });

  it('keeps queued human Send exact and dormant until activation without renewing its authority', async () => {
    const state = await fixture();
    const deliveryId = await state.t.run(async (ctx) => {
      const now = Date.now();
      const envelope = {
        from: 'Support <support@example.invalid>',
        to: 'customer@example.invalid',
        replyTo: 'reply@example.invalid',
        subject: 'Exact reviewed subject',
        text: 'Exact reviewed body',
        headers: [],
        attachmentIds: [],
      };
      const outgoingId = await ctx.db.insert('conversationEntries', {
        environmentId: state.environmentId,
        conversationId: state.conversationId,
        publicId: 'entry_humanapproved01',
        kind: 'outgoing_reply',
        visibility: 'customer',
        actor: { kind: 'operator', label: 'Andrew' },
        actorKey: 'operator:reviewer',
        text: envelope.text,
        envelope,
        createdAt: now,
      });
      const id = await ctx.db.insert('emailDeliveries', {
        environmentId: state.environmentId,
        conversationId: state.conversationId,
        entryId: outgoingId,
        triggerEntryId: state.inputId,
        provider: 'resend',
        purpose: 'reply',
        payloadFingerprint: 'exact-approved-fingerprint',
        idempotencyKey: 'exact-existing-provider-key',
        state: 'queued',
        attemptCount: 0,
        approver: { kind: 'operator', label: 'Andrew' },
        approvedAt: now,
        pendingId: 'pending_exactreviewed01',
        replyTokenHash: 'secret-hash-not-plaintext',
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.patch(state.conversationId, {
        kind: 'support',
        status: 'open',
        contactEmail: envelope.to,
        subject: 'Exact reviewed subject',
        unstartedDeliveryId: id,
        currentDraft: {
          pendingId: 'pending_exactreviewed01',
          to: envelope.to,
          from: envelope.from,
          subject: envelope.subject,
          text: envelope.text,
          state: 'needs_review',
          updatedAt: now,
          editor: { kind: 'operator', label: 'Andrew' },
          configurationRevision: 1,
          fingerprint: 'exact-approved-fingerprint',
        },
      });
      return id;
    });
    const before = await state.t.run((ctx) => ctx.db.get(deliveryId));
    await state.t.mutation(
      internal.operationsMessageMigration.stageConversation,
      { conversationId: state.conversationId },
    );
    expect(
      await state.t.mutation(internal.operationsState.claimDelivery, {
        deliveryId,
      }),
    ).toBe(null);
    await state.t.mutation(
      internal.operationsMessageMigration.activateConversation,
      { conversationId: state.conversationId },
    );
    const after = await state.t.run((ctx) => ctx.db.get(deliveryId));
    expect(after).toMatchObject(before!);
    expect(after?.messageId).toBeDefined();
    expect(after?.triggeringMessageId).toBeDefined();
    const message = await state.t.run((ctx) => ctx.db.get(after!.messageId!));
    expect(message?.text).toBe('Exact reviewed body');
    expect(message?.envelope?.text).toBe('Exact reviewed body');
    expect(message?.draft?.pendingId).toBe('pending_exactreviewed01');
    const claim = await state.t.mutation(
      internal.operationsState.claimDelivery,
      { deliveryId },
    );
    expect(claim?.idempotencyKey).toBe('exact-existing-provider-key');
    expect(claim?.envelope.text).toBe('Exact reviewed body');
    expect(
      await state.t.mutation(internal.operationsState.claimDelivery, {
        deliveryId,
      }),
    ).toBe(null);
  });

  it('does not infer an execution source from nearby timestamps or matching text', async () => {
    const state = await fixture();
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.runId, { resultEntryId: undefined });
      await ctx.db.patch(state.answerId, { sourceRunId: undefined });
    });
    expect(
      await state.t.mutation(
        internal.operationsMessageMigration.stageConversation,
        { conversationId: state.conversationId },
      ),
    ).toMatchObject({ messages: 3 });
    const answer = await state.t.run((ctx) =>
      ctx.db
        .query('conversationMessages')
        .withIndex('by_legacy_entry', (q) =>
          q.eq('legacyEntryId', state.answerId),
        )
        .unique(),
    );
    expect(answer?.execution).toBeUndefined();
    expect(answer?.sourceMessageId).toBeUndefined();
  });
});
