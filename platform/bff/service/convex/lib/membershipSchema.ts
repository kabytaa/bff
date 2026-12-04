import { defineTable } from 'convex/server';
import { v } from 'convex/values';

// Native union keeps unresolved references to already-deleted legacy members
// truthful. Active membership operations always use the selected table.
export const membershipIdValidator = v.union(
  v.id('memberships'),
  v.id('accountMemberships'),
);
export const membershipStorageValidator = v.object({
  phase: v.union(v.literal('staging'), v.literal('active')),
  fingerprint: v.string(),
  memberCount: v.number(),
  unresolvedHistoricalReferences: v.number(),
  stagedAt: v.number(),
  activatedAt: v.optional(v.number()),
});
export const accountMemberships = defineTable({
  environmentId: v.id('businessEnvironments'),
  accountId: v.id('accounts'),
  userId: v.id('businessUsers'),
  publicId: v.string(),
  role: v.union(v.literal('owner'), v.literal('admin'), v.literal('member')),
  createdAt: v.number(),
  updatedAt: v.number(),
  legacyMembershipId: v.optional(v.id('memberships')),
})
  .index('by_environment_account_user', [
    'environmentId',
    'accountId',
    'userId',
  ])
  .index('by_environment_user_account', [
    'environmentId',
    'userId',
    'accountId',
  ])
  .index('by_environment_account_role', ['environmentId', 'accountId', 'role'])
  .index('by_environment_public_id', ['environmentId', 'publicId'])
  .index('by_legacy_membership', ['legacyMembershipId']);
