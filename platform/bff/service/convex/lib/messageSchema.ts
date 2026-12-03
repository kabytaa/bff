import { defineTable } from 'convex/server';
import { v } from 'convex/values';
import {
  actorValidator,
  draftValidator,
  emailEnvelopeValidator,
  entryKindValidator,
  runStateValidator,
  safePropertiesValidator,
} from './operatorWorkConfiguration';

const { sourceRunId: legacyDraftSource, ...draftFields } =
  draftValidator.fields;
void legacyDraftSource;
export const messageDraftValidator = v.object({
  ...draftFields,
  sourceMessageId: v.optional(v.id('conversationMessages')),
});
export const messageExecutionValidator = v.object({
  publicId: v.optional(v.string()),
  triggeringMessageId: v.id('conversationMessages'),
  botKey: v.string(),
  botVersion: v.number(),
  configurationRevision: v.number(),
  skillVersions: v.array(v.object({ key: v.string(), version: v.number() })),
  model: v.string(),
  state: runStateValidator,
  capturedDraftId: v.optional(v.string()),
  pageContext: v.optional(safePropertiesValidator),
  pageContextFingerprint: v.optional(v.string()),
  pendingClientTool: v.optional(
    v.object({
      callId: v.string(),
      name: v.string(),
      arguments: safePropertiesValidator,
      pageContextFingerprint: v.string(),
    }),
  ),
  clientToolResult: v.optional(safePropertiesValidator),
  attempts: v.array(
    v.object({
      id: v.string(),
      provider: v.string(),
      model: v.string(),
      outcome: v.union(
        v.literal('running'),
        v.literal('completed'),
        v.literal('failed'),
      ),
      startedAt: v.number(),
      completedAt: v.optional(v.number()),
      inputTokens: v.optional(v.number()),
      outputTokens: v.optional(v.number()),
      error: v.optional(v.string()),
    }),
  ),
  toolUsage: v.optional(v.array(v.string())),
  error: v.optional(v.string()),
  resultMessageId: v.optional(v.id('conversationMessages')),
  resultPendingId: v.optional(v.string()),
  startedAt: v.number(),
  updatedAt: v.number(),
});
export const messageTables = {
  conversationMessages: defineTable({
    environmentId: v.id('businessEnvironments'),
    conversationId: v.id('conversations'),
    publicId: v.string(),
    kind: entryKindValidator,
    visibility: v.union(v.literal('customer'), v.literal('internal')),
    actor: actorValidator,
    actorKey: v.string(),
    text: v.string(),
    messageState: v.union(
      v.literal('planned'),
      v.literal('draft'),
      v.literal('published'),
      v.literal('no_reply'),
      v.literal('failed'),
      v.literal('superseded'),
    ),
    createdAt: v.number(),
    updatedAt: v.number(),
    idempotencyKey: v.optional(v.string()),
    referencedMessageId: v.optional(v.id('conversationMessages')),
    sourceMessageId: v.optional(v.id('conversationMessages')),
    providerInboundMessageId: v.optional(v.string()),
    internetMessageId: v.optional(v.string()),
    envelope: v.optional(emailEnvelopeValidator),
    draft: v.optional(messageDraftValidator),
    execution: v.optional(messageExecutionValidator),
    legacyEntryId: v.optional(v.id('conversationEntries')),
    legacyRunId: v.optional(v.id('botRuns')),
  })
    .index('by_conversation_created_at', ['conversationId', 'createdAt'])
    .index('by_environment_inbound_message', [
      'environmentId',
      'providerInboundMessageId',
    ])
    .index('by_conversation_idempotency', ['conversationId', 'idempotencyKey'])
    .index('by_environment_actor_created_at', [
      'environmentId',
      'actorKey',
      'createdAt',
    ])
    .index('by_conversation_started_at', [
      'conversationId',
      'execution.startedAt',
    ])
    .index('by_environment_started_at', [
      'environmentId',
      'execution.startedAt',
    ])
    .index('by_started_at', ['execution.startedAt'])
    .index('by_environment_state_updated_at', [
      'environmentId',
      'execution.state',
      'execution.updatedAt',
    ])
    .index('by_conversation_trigger', [
      'conversationId',
      'execution.triggeringMessageId',
    ])
    .index('by_environment_public_id', ['environmentId', 'publicId'])
    .index('by_environment_execution_public_id', [
      'environmentId',
      'execution.publicId',
    ])
    .index('by_legacy_entry', ['legacyEntryId'])
    .index('by_legacy_run', ['legacyRunId']),
};
