import type { Infer } from 'convex/values';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './errors';
import type {
  messageExecutionValidator,
  messageDraftValidator,
} from './messageSchema';

export type MessageExecution = Infer<typeof messageExecutionValidator>;
export type MessageDraft = Infer<typeof messageDraftValidator>;
export type ExecutionView = MessageExecution &
  Pick<
    Doc<'conversationMessages'>,
    '_id' | '_creationTime' | 'environmentId' | 'conversationId' | 'publicId'
  >;
export function executionView(
  message: Doc<'conversationMessages'> | null,
): ExecutionView | null {
  return message?.execution
    ? {
        ...message.execution,
        _id: message._id,
        _creationTime: message._creationTime,
        environmentId: message.environmentId,
        conversationId: message.conversationId,
        publicId: message.execution.publicId ?? message.publicId,
      }
    : null;
}
export async function getMessageExecution(
  ctx: QueryCtx | MutationCtx,
  id: Id<'conversationMessages'>,
) {
  return executionView(await ctx.db.get(id));
}
export async function patchMessageExecution(
  ctx: MutationCtx,
  id: Id<'conversationMessages'>,
  patch: Partial<MessageExecution>,
) {
  const message = await ctx.db.get(id);
  if (!message?.execution)
    return fail('NOT_FOUND', 'Planned message execution is unavailable');
  const execution = { ...message.execution, ...patch };
  if (
    execution.attempts.length > 3 ||
    execution.skillVersions.length > 32 ||
    (execution.toolUsage?.length ?? 0) > 40
  )
    return fail(
      'VALIDATION_ERROR',
      'Message execution evidence exceeds its bound',
    );
  await ctx.db.patch(id, {
    execution,
    updatedAt: execution.updatedAt,
    ...(patch.state === 'failed'
      ? { messageState: 'failed' as const }
      : patch.state === 'stale'
        ? { messageState: 'superseded' as const }
        : patch.state === 'queued'
          ? { messageState: 'planned' as const }
          : {}),
  });
}
export function assertMessageStorage(conversation: Doc<'conversations'>) {
  if (conversation.messageStorage !== 'messages')
    return fail(
      'CONFLICT',
      'Conversation message migration is required before this operation',
    );
}
export async function getCurrentMessageDraft(
  ctx: QueryCtx | MutationCtx,
  conversation: Doc<'conversations'>,
): Promise<MessageDraft | undefined> {
  assertMessageStorage(conversation);
  if (!conversation.currentDraftMessageId) return undefined;
  const message = await ctx.db.get(conversation.currentDraftMessageId);
  if (
    !message ||
    message.environmentId !== conversation.environmentId ||
    message.conversationId !== conversation._id
  )
    return fail(
      'CONFIGURATION_ERROR',
      'Current draft message is outside its conversation',
    );
  return message.draft;
}
export async function storeMessageDraft(
  ctx: MutationCtx,
  conversation: Doc<'conversations'>,
  messageId: Id<'conversationMessages'>,
  draft: MessageDraft,
) {
  assertMessageStorage(conversation);
  const message = await ctx.db.get(messageId);
  if (
    !message ||
    message.environmentId !== conversation.environmentId ||
    message.conversationId !== conversation._id ||
    message.messageState === 'published'
  )
    return fail('CONFLICT', 'The approved message cannot be edited');
  await ctx.db.patch(messageId, {
    draft,
    text: draft.text,
    messageState: 'draft',
    updatedAt: draft.updatedAt,
  });
  // Compatibility projection only: exact Send reloads the authoritative message.
  await ctx.db.patch(conversation._id, {
    currentDraftMessageId: messageId,
    currentDraft: draft,
    updatedAt: draft.updatedAt,
  });
}

export function requiredMessageId(
  id: Id<'conversationMessages'> | undefined,
): Id<'conversationMessages'> {
  return id ?? fail('CONFLICT', 'The message reference requires migration');
}
