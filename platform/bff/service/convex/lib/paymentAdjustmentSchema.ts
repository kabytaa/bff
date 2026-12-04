import { defineTable } from 'convex/server';
import { v } from 'convex/values';

export const providerAdjustment = v.object({
  operationId: v.id('accountOperations'),
  state: v.union(
    v.literal('dispatching'),
    v.literal('unknown'),
    v.literal('pending_approval'),
    v.literal('approved'),
    v.literal('rejected'),
    v.literal('reversed'),
  ),
  providerAdjustmentId: v.optional(v.string()),
  amountMinor: v.number(),
  itemId: v.string(),
  startedAt: v.number(),
  observedAt: v.optional(v.number()),
});

export const providerAdjustmentEvidence = v.object({
  providerAdjustmentId: v.string(),
  amountMinor: v.number(),
  currency: v.string(),
  action: v.string(),
  state: v.union(
    v.literal('pending_approval'),
    v.literal('approved'),
    v.literal('rejected'),
    v.literal('reversed'),
  ),
  observedAt: v.number(),
});

export const accountOperations = defineTable({
  environmentId: v.id('businessEnvironments'),
  accountId: v.id('accounts'),
  contextKey: v.union(v.literal('sandbox'), v.literal('live')),
  publicId: v.string(),
  conversationId: v.optional(v.id('conversations')),
  kind: v.literal('partial_refund'),
  origin: v.literal('operator'),
  paymentId: v.id('accountPayments'),
  proposal: v.object({
    itemId: v.string(),
    amountMinor: v.number(),
    currency: v.string(),
    reason: v.string(),
  }),
  proposedBy: v.string(),
  approvedBy: v.optional(v.string()),
  approvedAt: v.optional(v.number()),
  state: v.union(
    v.literal('proposed'),
    v.literal('in_progress'),
    v.literal('review'),
    v.literal('succeeded'),
    v.literal('failed'),
  ),
  expiresAt: v.number(),
  createdAt: v.number(),
  updatedAt: v.number(),
})
  .index('by_environment_public_id', ['environmentId', 'publicId'])
  .index('by_environment_account_created_at', [
    'environmentId',
    'accountId',
    'createdAt',
  ])
  .index('by_conversation_created_at', ['conversationId', 'createdAt']);
