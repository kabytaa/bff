import { v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import type { Doc, Id } from './_generated/dataModel';
import { internal } from './_generated/api';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from './_generated/server';
import { fail } from './lib/errors';
import { randomPublicIdentifier } from './lib/customerCrypto';
import type { MessageDraft, MessageExecution } from './lib/messageStorage';

// A deliberately bounded development cutover, never a table-wide scan or delete.
// Larger conversations need a separately reviewed paginated migration.
const migrationLimit = 200;
function bounded<T>(rows: T[], label: string): T[] {
  if (rows.length > migrationLimit)
    return fail('CONFLICT', `${label} exceeds the reviewed migration bound`);
  return rows;
}
function mapped<T extends string>(
  map: Map<T, Id<'conversationMessages'>>,
  id: T,
) {
  return (
    map.get(id) ??
    fail('CONFLICT', 'A legacy message reference is outside this conversation')
  );
}
async function requireDevelopment(
  ctx: MutationCtx,
  conversation: Doc<'conversations'>,
) {
  const environment = await ctx.db.get(conversation.environmentId);
  if (
    process.env.BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED !== 'enabled' ||
    !environment?.key.endsWith('-development')
  )
    return fail('FORBIDDEN', 'Conversation cutover is development-only');
}
async function stage(ctx: MutationCtx, conversation: Doc<'conversations'>) {
  await requireDevelopment(ctx, conversation);
  if (conversation.messageStorage === 'messages')
    return { alreadyActive: true, messages: 0 };
  const conversationId = conversation._id;
  const environmentId = conversation.environmentId;
  const entries = bounded(
    await ctx.db
      .query('conversationEntries')
      .withIndex('by_conversation_created_at', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Messages',
  );
  const runs = bounded(
    await ctx.db
      .query('botRuns')
      .withIndex('by_conversation_started_at', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Executions',
  );
  const deliveries = bounded(
    await ctx.db
      .query('emailDeliveries')
      .withIndex('by_conversation_created_at', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Deliveries',
  );
  const attachments = bounded(
    await ctx.db
      .query('supportAttachments')
      .withIndex('by_conversation_entry', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Attachments',
  );
  const receipts = bounded(
    await ctx.db
      .query('emailWebhookReceipts')
      .withIndex('by_conversation', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Webhook receipts',
  );
  const feedback = bounded(
    await ctx.db
      .query('feedbackRecords')
      .withIndex('by_conversation', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1),
    'Feedback',
  );
  if (
    runs.some((run) => run.state === 'running' || run.state === 'queued') ||
    deliveries.some((delivery) => delivery.state === 'dispatching')
  )
    return fail(
      'CONFLICT',
      'Drain active executions and dispatching deliveries before message migration',
    );
  for (const row of [
    ...entries,
    ...runs,
    ...deliveries,
    ...attachments,
    ...feedback,
  ]) {
    if (row.environmentId !== environmentId)
      return fail(
        'CONFLICT',
        'Legacy row is outside its conversation environment',
      );
  }
  if (
    receipts.some(
      (row) =>
        row.environmentId !== undefined && row.environmentId !== environmentId,
    )
  )
    return fail(
      'CONFLICT',
      'Legacy webhook receipt is outside its environment',
    );
  const entryMap = new Map<
    Id<'conversationEntries'>,
    Id<'conversationMessages'>
  >();
  const runMap = new Map<Id<'botRuns'>, Id<'conversationMessages'>>();
  for (const entry of entries) {
    const existing = await ctx.db
      .query('conversationMessages')
      .withIndex('by_legacy_entry', (q) => q.eq('legacyEntryId', entry._id))
      .unique();
    if (
      existing &&
      (existing.environmentId !== environmentId ||
        existing.conversationId !== conversationId)
    )
      return fail('CONFLICT', 'Legacy message mapping is outside its scope');
    const value = {
      environmentId,
      conversationId,
      publicId: entry.publicId,
      kind: entry.kind,
      visibility: entry.visibility,
      actor: entry.actor,
      actorKey: entry.actorKey,
      text: entry.text,
      createdAt: entry.createdAt,
      updatedAt: entry.createdAt,
      messageState: 'published' as const,
      idempotencyKey: entry.idempotencyKey,
      providerInboundMessageId: entry.providerInboundMessageId,
      internetMessageId: entry.internetMessageId,
      envelope: entry.envelope,
      legacyEntryId: entry._id,
    };
    if (existing) await ctx.db.patch(existing._id, value);
    entryMap.set(
      entry._id,
      existing?._id ?? (await ctx.db.insert('conversationMessages', value)),
    );
  }
  for (const run of runs) {
    const existing = await ctx.db
      .query('conversationMessages')
      .withIndex('by_legacy_run', (q) => q.eq('legacyRunId', run._id))
      .unique();
    const resultId = run.resultEntryId
      ? mapped(entryMap, run.resultEntryId)
      : undefined;
    const result = resultId ? await ctx.db.get(resultId) : null;
    const legacyResult = run.resultEntryId
      ? entries.find((entry) => entry._id === run.resultEntryId)
      : undefined;
    if (legacyResult?.sourceRunId && legacyResult.sourceRunId !== run._id)
      return fail(
        'CONFLICT',
        'Legacy execution result has conflicting provenance',
      );
    if (
      result &&
      (result.kind !== 'bot_answer' ||
        (result.legacyRunId && result.legacyRunId !== run._id))
    )
      return fail('CONFLICT', 'Legacy execution has an ambiguous result');
    if (
      existing &&
      (existing.environmentId !== environmentId ||
        existing.conversationId !== conversationId ||
        (resultId && existing._id !== resultId))
    )
      return fail('CONFLICT', 'Legacy execution mapping is inconsistent');
    const execution: MessageExecution = {
      publicId: run.publicId,
      triggeringMessageId: mapped(entryMap, run.triggerEntryId),
      botKey: run.botKey,
      botVersion: run.botVersion,
      configurationRevision: run.configurationRevision,
      skillVersions: run.skillVersions,
      model: run.model,
      state: run.state,
      capturedDraftId: run.capturedDraftId,
      pageContext: run.pageContext,
      pageContextFingerprint: run.pageContextFingerprint,
      pendingClientTool: run.pendingClientTool,
      clientToolResult: run.clientToolResult,
      attempts: run.attempts,
      toolUsage: run.toolUsage,
      error: run.error,
      resultMessageId: resultId,
      resultPendingId: run.resultPendingId,
      startedAt: run.startedAt,
      updatedAt: run.updatedAt,
    };
    const messageId =
      resultId ??
      existing?._id ??
      (await ctx.db.insert('conversationMessages', {
        environmentId,
        conversationId,
        publicId: run.publicId,
        kind: conversation.kind === 'helper' ? 'bot_answer' : 'outgoing_reply',
        visibility: 'internal',
        actor: { kind: 'bot', label: run.botKey },
        actorKey: `bot:${run.botKey}`,
        text: '',
        messageState:
          run.state === 'failed'
            ? 'failed'
            : run.state === 'stale'
              ? 'superseded'
              : 'planned',
        createdAt: run.startedAt,
        updatedAt: run.updatedAt,
      }));
    await ctx.db.patch(messageId, { execution, legacyRunId: run._id });
    runMap.set(run._id, messageId);
  }
  for (const entry of entries) {
    await ctx.db.patch(mapped(entryMap, entry._id), {
      referencedMessageId: entry.referencedEntryId
        ? mapped(entryMap, entry.referencedEntryId)
        : undefined,
      sourceMessageId: entry.sourceRunId
        ? mapped(runMap, entry.sourceRunId)
        : undefined,
    });
  }
  let draftId: Id<'conversationMessages'> | undefined;
  if (conversation.currentDraft) {
    const { sourceRunId, ...legacyDraft } = {
      ...conversation.currentDraft,
      sourceRunId:
        'sourceRunId' in conversation.currentDraft
          ? conversation.currentDraft.sourceRunId
          : undefined,
    };
    const sourceMessageId = sourceRunId
      ? mapped(runMap, sourceRunId)
      : undefined;
    const draft: MessageDraft = {
      ...legacyDraft,
      ...(sourceMessageId ? { sourceMessageId } : {}),
    };
    // Approved Send already owns an immutable published message and delivery.
    const approved = deliveries.find(
      (delivery) => delivery.pendingId === draft.pendingId && delivery.entryId,
    );
    const source = sourceMessageId ? await ctx.db.get(sourceMessageId) : null;
    draftId = approved?.entryId
      ? mapped(entryMap, approved.entryId)
      : source && source.messageState !== 'published'
        ? source._id
        : conversation.currentDraftMessageId;
    if (!draftId)
      draftId = await ctx.db.insert('conversationMessages', {
        environmentId,
        conversationId,
        publicId: randomPublicIdentifier('message'),
        kind: 'outgoing_reply',
        visibility: 'internal',
        actor: draft.editor,
        actorKey: `draft:${draft.editor.kind}`,
        text: draft.text,
        messageState: 'draft',
        createdAt: draft.updatedAt,
        updatedAt: draft.updatedAt,
      });
    await ctx.db.patch(draftId, {
      draft,
      ...(!approved
        ? { text: draft.text, messageState: 'draft' as const }
        : {}),
    });
  }
  for (const delivery of deliveries) {
    if (!delivery.entryId)
      return fail('CONFLICT', 'Legacy delivery has no exact message reference');
    await ctx.db.patch(delivery._id, {
      messageId: mapped(entryMap, delivery.entryId),
      triggeringMessageId: delivery.triggerEntryId
        ? mapped(entryMap, delivery.triggerEntryId)
        : undefined,
    });
  }
  for (const attachment of attachments) {
    if (!attachment.entryId)
      return fail(
        'CONFLICT',
        'Legacy attachment has no exact message reference',
      );
    await ctx.db.patch(attachment._id, {
      messageId: mapped(entryMap, attachment.entryId),
    });
  }
  for (const receipt of receipts)
    if (receipt.entryId)
      await ctx.db.patch(receipt._id, {
        messageId: mapped(entryMap, receipt.entryId),
      });
  for (const item of feedback)
    if (item.answerEntryId)
      await ctx.db.patch(item._id, {
        answerMessageId: mapped(entryMap, item.answerEntryId),
      });
  await ctx.db.patch(conversationId, {
    messageStorage: 'migrating',
    currentDraftMessageId: draftId,
    activeMessageId: conversation.activeRunId
      ? mapped(runMap, conversation.activeRunId)
      : undefined,
    latestCustomerMessageId: conversation.latestCustomerEntryId
      ? mapped(entryMap, conversation.latestCustomerEntryId)
      : undefined,
  });
  return {
    alreadyActive: false,
    messages: new Set([
      ...entryMap.values(),
      ...runMap.values(),
      ...(draftId ? [draftId] : []),
    ]).size,
  };
}
const args = { conversationId: v.id('conversations') };
export const stageConversation = internalMutation({
  args,
  returns: v.object({ alreadyActive: v.boolean(), messages: v.number() }),
  handler: async (ctx, { conversationId }) =>
    stage(
      ctx,
      (await ctx.db.get(conversationId)) ??
        fail('NOT_FOUND', 'Conversation was not found'),
    ),
});
export const activateConversation = internalMutation({
  args,
  returns: v.boolean(),
  handler: async (ctx, { conversationId }) => {
    const conversation =
      (await ctx.db.get(conversationId)) ??
      fail('NOT_FOUND', 'Conversation was not found');
    if (conversation.messageStorage === 'messages') return false;
    if (conversation.messageStorage !== 'migrating')
      return fail(
        'CONFLICT',
        'Stage and review the conversation before activation',
      );
    // Revalidate all exact references against retained legacy sources atomically.
    await stage(ctx, conversation);
    const staged = await ctx.db.get(conversationId);
    const draft = staged?.currentDraftMessageId
      ? (await ctx.db.get(staged.currentDraftMessageId))?.draft
      : undefined;
    await ctx.db.patch(conversationId, {
      messageStorage: 'messages',
      currentDraft: draft,
    });
    const deliveries = await ctx.db
      .query('emailDeliveries')
      .withIndex('by_conversation_created_at', (q) =>
        q.eq('conversationId', conversationId),
      )
      .take(migrationLimit + 1);
    for (const delivery of deliveries)
      if (delivery.state === 'queued')
        await ctx.scheduler.runAfter(
          Math.max(0, (delivery.nextAttemptAt ?? Date.now()) - Date.now()),
          internal.operationsMail.processDelivery,
          { deliveryId: delivery._id },
        );
    return true;
  },
});
export const rollbackStagedConversation = internalMutation({
  args,
  returns: v.boolean(),
  handler: async (ctx, { conversationId }) => {
    const conversation =
      (await ctx.db.get(conversationId)) ??
      fail('NOT_FOUND', 'Conversation was not found');
    await requireDevelopment(ctx, conversation);
    if (conversation.messageStorage === 'messages')
      return fail(
        'CONFLICT',
        'Activated conversations require forward repair; rollback cannot discard new work',
      );
    if (conversation.messageStorage !== 'migrating') return false;
    // Leave copied rows and additive references intact for repeatable restaging.
    // Legacy pointers and drafts have never been changed while staged.
    await ctx.db.patch(conversationId, {
      messageStorage: undefined,
      activeMessageId: undefined,
      latestCustomerMessageId: undefined,
    });
    return true;
  },
});

/** Read-only, bounded inventory for the operator-controlled development cutover. */
export const listConversations = internalQuery({
  args: {
    environmentId: v.id('businessEnvironments'),
    kind: v.union(v.literal('helper'), v.literal('support')),
    paginationOpts: paginationOptsValidator,
  },
  returns: v.object({
    page: v.array(
      v.object({
        conversationId: v.id('conversations'),
        publicId: v.string(),
        storage: v.union(
          v.literal('legacy'),
          v.literal('migrating'),
          v.literal('messages'),
        ),
        legacyActiveRunId: v.optional(v.id('botRuns')),
        unstartedDeliveryId: v.optional(v.id('emailDeliveries')),
      }),
    ),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => {
    if (args.paginationOpts.numItems < 1 || args.paginationOpts.numItems > 50)
      return fail('VALIDATION_ERROR', 'Page size must be between 1 and 50');
    const page = await ctx.db
      .query('conversations')
      .withIndex('by_environment_kind_updated_at', (q) =>
        q.eq('environmentId', args.environmentId).eq('kind', args.kind),
      )
      .order('asc')
      .paginate(args.paginationOpts);
    return {
      page: page.page.map((conversation) => ({
        conversationId: conversation._id,
        publicId: conversation.publicId,
        storage: conversation.messageStorage ?? ('legacy' as const),
        ...(conversation.activeRunId
          ? { legacyActiveRunId: conversation.activeRunId }
          : {}),
        ...(conversation.unstartedDeliveryId
          ? { unstartedDeliveryId: conversation.unstartedDeliveryId }
          : {}),
      })),
      isDone: page.isDone,
      continueCursor: page.continueCursor,
    };
  },
});
