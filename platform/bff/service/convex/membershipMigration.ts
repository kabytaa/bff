import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { fail } from './lib/errors';
import { sha256Base64Url } from './lib/customerCrypto';
import type { MembershipId } from './lib/membershipStorage';

// Reviewed against the December 3 inventory; never an unbounded backfill.
export const MEMBERSHIP_MIGRATION_LIMITS = {
  rowsPerCollection: 1_200,
  totalSourceRows: 4_000,
  serializedSourceBytes: 4 * 1024 * 1024,
  serializedDocumentBytes: 64 * 1024,
  projectedWriteRows: 2_000,
  projectedWriteBytes: 4 * 1024 * 1024,
  missingReferenceLookups: 256,
} as const;
type Context = QueryCtx | MutationCtx;
type SourceBudget = { rows: number; bytes: number };
const encoder = new TextEncoder();
function serializedBytes(value: unknown) {
  return encoder.encode(JSON.stringify(value)).byteLength;
}
async function assertTransactionHeadroom(ctx: Context) {
  const metrics = await ctx.meta.getTransactionMetrics();
  if (
    metrics.bytesRead.used > 8 * 1024 * 1024 ||
    metrics.bytesWritten.used > 8 * 1024 * 1024 ||
    metrics.documentsRead.used > 8_000 ||
    metrics.documentsWritten.used > 2_000 ||
    metrics.databaseQueries.used > 1_024
  )
    return fail(
      'CONFLICT',
      'Membership cutover exceeds its reviewed transaction headroom',
    );
}
async function bounded<T>(
  ctx: Context,
  source: AsyncIterable<T>,
  name: string,
  budget: SourceBudget,
): Promise<T[]> {
  const rows: T[] = [];
  // Stream one indexed result at a time: byte checking does not wait for a
  // potentially huge take() to finish. A rejected row is never persisted.
  for await (const row of source) {
    const bytes = serializedBytes(row);
    if (bytes > MEMBERSHIP_MIGRATION_LIMITS.serializedDocumentBytes)
      return fail(
        'CONFLICT',
        `${name} document exceeds the reviewed serialized-byte bound`,
      );
    budget.rows += 1;
    budget.bytes += bytes;
    if (
      rows.length >= MEMBERSHIP_MIGRATION_LIMITS.rowsPerCollection ||
      budget.rows > MEMBERSHIP_MIGRATION_LIMITS.totalSourceRows
    )
      return fail(
        'CONFLICT',
        `${name} exceeds the reviewed membership row bound`,
      );
    if (budget.bytes > MEMBERSHIP_MIGRATION_LIMITS.serializedSourceBytes)
      return fail(
        'CONFLICT',
        'Membership scope exceeds the reviewed serialized-byte bound',
      );
    rows.push(row);
    if (rows.length % 128 === 0) await assertTransactionHeadroom(ctx);
  }
  await assertTransactionHeadroom(ctx);
  return rows;
}
async function environmentForMigration(ctx: Context, key: string) {
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) => q.eq('key', key))
    .unique();
  if (!environment)
    return fail('NOT_FOUND', 'Business environment was not found');
  if (
    process.env.BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED !== 'enabled' ||
    !environment.key.endsWith('-development')
  )
    return fail('FORBIDDEN', 'Membership cutover is development-only');
  return environment;
}
async function inventory(
  ctx: Context,
  environment: Doc<'businessEnvironments'>,
) {
  const environmentId = environment._id;
  const budget: SourceBudget = { rows: 0, bytes: 0 };
  const members = await bounded(
    ctx,
    ctx.db
      .query('memberships')
      .withIndex('by_environment_account_user', (q) =>
        q.eq('environmentId', environmentId),
      ),
    'Memberships',
    budget,
  );
  const accounts = await bounded(
    ctx,
    ctx.db
      .query('accounts')
      .withIndex('by_environment', (q) => q.eq('environmentId', environmentId)),
    'Accounts',
    budget,
  );
  const users = await bounded(
    ctx,
    ctx.db
      .query('businessUsers')
      .withIndex('by_environment', (q) => q.eq('environmentId', environmentId)),
    'Users',
    budget,
  );
  const invitations = await bounded(
    ctx,
    ctx.db
      .query('accountInvitations')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environmentId),
      ),
    'Invitations',
    budget,
  );
  const logins = await bounded(
    ctx,
    ctx.db
      .query('loginTransactions')
      .withIndex('by_environment_purpose_created_at', (q) =>
        q
          .eq('environmentId', environmentId)
          .eq('purpose', 'ownership_transfer'),
      ),
    'Ownership logins',
    budget,
  );
  const proofs = await bounded(
    ctx,
    ctx.db
      .query('ownershipTransferProofs')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environmentId),
      ),
    'Transfer proofs',
    budget,
  );
  const audits = await bounded(
    ctx,
    ctx.db
      .query('ownershipTransferAudits')
      .withIndex('by_environment_account_occurred_at', (q) =>
        q.eq('environmentId', environmentId),
      ),
    'Transfer audits',
    budget,
  );
  const byId = new Map(members.map((member) => [member._id, member]));
  const accountById = new Map(
    accounts.map((account) => [account._id, account]),
  );
  const userById = new Map(users.map((user) => [user._id, user]));
  const publicIds = new Set<string>();
  const pairs = new Set<string>();
  for (const member of members) {
    const pair = `${member.accountId}:${member.userId}`;
    if (
      !accountById.has(member.accountId) ||
      !userById.has(member.userId) ||
      publicIds.has(member.publicId) ||
      pairs.has(pair)
    )
      return fail(
        'CONFLICT',
        'Membership scope or uniqueness does not match the retained account and user',
      );
    publicIds.add(member.publicId);
    pairs.add(pair);
  }
  const accountCounts = new Map<
    Id<'accounts'>,
    { count: number; owners: number; ownerId?: Id<'businessUsers'> }
  >();
  const userCounts = new Map<
    Id<'businessUsers'>,
    { count: number; owners: number }
  >();
  for (const member of members) {
    const accountCount = accountCounts.get(member.accountId) ?? {
      count: 0,
      owners: 0,
    };
    accountCount.count += 1;
    if (member.role === 'owner') {
      accountCount.owners += 1;
      accountCount.ownerId = member.userId;
    }
    accountCounts.set(member.accountId, accountCount);
    const userCount = userCounts.get(member.userId) ?? { count: 0, owners: 0 };
    userCount.count += 1;
    userCount.owners += member.role === 'owner' ? 1 : 0;
    userCounts.set(member.userId, userCount);
  }
  for (const account of accounts) {
    const count = accountCounts.get(account._id);
    if (
      count?.count !== account.activeMembershipCount ||
      count.owners !== 1 ||
      count.ownerId !== account.ownerUserId
    )
      return fail(
        'CONFLICT',
        'Account owner or membership counters need reconciliation',
      );
  }
  for (const user of users) {
    const count = userCounts.get(user._id) ?? { count: 0, owners: 0 };
    if (
      count.count !== user.activeMembershipCount ||
      count.owners !== user.ownedAccountCount
    )
      return fail('CONFLICT', 'User membership counters need reconciliation');
  }
  const missingReferences = new Set<Id<'memberships'>>();
  let unresolvedHistoricalReferences = 0;
  const reference = async (
    id: MembershipId,
    accountId: Id<'accounts'>,
    live: boolean,
    userId?: Id<'businessUsers'>,
  ) => {
    if (!accountById.has(accountId) || (userId && !userById.has(userId)))
      return fail(
        'CONFLICT',
        'Membership history account or user is outside its environment',
      );
    const legacyId = ctx.db.normalizeId('memberships', id);
    if (!legacyId)
      return fail(
        'CONFLICT',
        'A legacy scope already contains a target membership reference',
      );
    const member = byId.get(legacyId);
    if (!member) {
      if (!missingReferences.has(legacyId)) {
        if (
          missingReferences.size >=
          MEMBERSHIP_MIGRATION_LIMITS.missingReferenceLookups
        )
          return fail(
            'CONFLICT',
            'Missing membership history exceeds the reviewed lookup bound',
          );
        if (await ctx.db.get(legacyId))
          return fail(
            'CONFLICT',
            'Membership history points outside its environment',
          );
        missingReferences.add(legacyId);
      }
      if (live)
        return fail(
          'CONFLICT',
          'A live ownership reference has no membership; drain or expire it before cutover',
        );
      unresolvedHistoricalReferences += 1;
    } else if (
      member.accountId !== accountId ||
      (userId && member.userId !== userId)
    )
      return fail(
        'CONFLICT',
        'Membership history points outside its exact account or user',
      );
  };
  for (const invitation of invitations)
    if (invitation.acceptedMembershipId)
      await reference(
        invitation.acceptedMembershipId,
        invitation.accountId,
        false,
        invitation.acceptedUserId,
      );
  for (const login of logins)
    if (login.transferBinding)
      await reference(
        login.transferBinding.targetMembershipId,
        login.transferBinding.accountId,
        login.status !== 'exchanged' && login.expiresAt > Date.now(),
      );
  for (const proof of proofs) {
    const live = proof.consumedAt === undefined && proof.expiresAt > Date.now();
    await reference(proof.currentOwnerMembershipId, proof.accountId, live);
    await reference(proof.targetMembershipId, proof.accountId, live);
  }
  for (const audit of audits) {
    await reference(
      audit.previousOwnerMembershipId,
      audit.accountId,
      false,
      audit.previousOwnerUserId,
    );
    await reference(
      audit.newOwnerMembershipId,
      audit.accountId,
      false,
      audit.newOwnerUserId,
    );
  }
  const writeDocuments = [
    ...members,
    ...invitations.filter((row) => row.acceptedMembershipId),
    ...logins.filter((row) => row.transferBinding),
    ...proofs,
    ...audits,
    environment,
  ];
  const projectedWriteRows = writeDocuments.length;
  // 512 bytes per document conservatively covers added native IDs, provenance,
  // timestamps and the small environment marker, including system fields.
  const projectedWriteBytes = writeDocuments.reduce(
    (sum, row) => sum + serializedBytes(row) + 512,
    0,
  );
  if (
    projectedWriteRows > MEMBERSHIP_MIGRATION_LIMITS.projectedWriteRows ||
    projectedWriteBytes > MEMBERSHIP_MIGRATION_LIMITS.projectedWriteBytes
  )
    return fail(
      'CONFLICT',
      'Membership cutover exceeds the reviewed projected-write bound',
    );
  await assertTransactionHeadroom(ctx);
  const resources = {
    sourceRows: budget.rows,
    serializedSourceBytes: budget.bytes,
    projectedWriteRows,
    projectedWriteBytes,
  };
  const fingerprint = await sha256Base64Url(
    JSON.stringify({
      members,
      accounts: accounts.map((account) => [
        account._id,
        account.ownerUserId,
        account.activeMembershipCount,
      ]),
      users: users.map((user) => [
        user._id,
        user.activeMembershipCount,
        user.ownedAccountCount,
      ]),
      invitations: invitations.map((row) => [
        row._id,
        row.accountId,
        row.acceptedUserId,
        row.acceptedMembershipId,
      ]),
      logins: logins.map((row) => [row._id, row.transferBinding]),
      proofs: proofs.map((row) => [
        row._id,
        row.accountId,
        row.currentOwnerMembershipId,
        row.targetMembershipId,
      ]),
      audits: audits.map((row) => [
        row._id,
        row.accountId,
        row.previousOwnerMembershipId,
        row.newOwnerMembershipId,
      ]),
    }),
  );
  return {
    members,
    invitations,
    logins,
    proofs,
    audits,
    fingerprint,
    unresolvedHistoricalReferences,
    resources,
  };
}
const args = { environmentKey: v.string() };
const reportValidator = v.object({
  phase: v.union(
    v.literal('legacy'),
    v.literal('staging'),
    v.literal('active'),
  ),
  fingerprint: v.string(),
  memberCount: v.number(),
  unresolvedHistoricalReferences: v.number(),
  resources: v.optional(
    v.object({
      sourceRows: v.number(),
      serializedSourceBytes: v.number(),
      projectedWriteRows: v.number(),
      projectedWriteBytes: v.number(),
    }),
  ),
});
export const inspect = internalQuery({
  args,
  returns: reportValidator,
  handler: async (ctx, { environmentKey }) => {
    const environment = await environmentForMigration(ctx, environmentKey);
    if (environment.membershipStorage?.phase === 'active')
      return {
        phase: 'active' as const,
        fingerprint: environment.membershipStorage.fingerprint,
        memberCount: environment.membershipStorage.memberCount,
        unresolvedHistoricalReferences:
          environment.membershipStorage.unresolvedHistoricalReferences,
      };
    const state = await inventory(ctx, environment);
    return {
      phase: environment.membershipStorage?.phase ?? ('legacy' as const),
      fingerprint: state.fingerprint,
      memberCount: state.members.length,
      unresolvedHistoricalReferences: state.unresolvedHistoricalReferences,
      resources: state.resources,
    };
  },
});
export const stage = internalMutation({
  args,
  returns: reportValidator,
  handler: async (ctx, { environmentKey }) => {
    const environment = await environmentForMigration(ctx, environmentKey);
    if (environment.membershipStorage?.phase === 'active')
      return fail('CONFLICT', 'Membership storage is already active');
    const target = await ctx.db
      .query('accountMemberships')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id),
      )
      .first();
    if (target)
      return fail(
        'CONFLICT',
        'Unexpected target rows require review before cutover',
      );
    const state = await inventory(ctx, environment);
    const report = {
      phase: 'staging' as const,
      fingerprint: state.fingerprint,
      memberCount: state.members.length,
      unresolvedHistoricalReferences: state.unresolvedHistoricalReferences,
      resources: state.resources,
    };
    await ctx.db.patch(environment._id, {
      membershipStorage: {
        phase: report.phase,
        fingerprint: report.fingerprint,
        memberCount: report.memberCount,
        unresolvedHistoricalReferences: report.unresolvedHistoricalReferences,
        stagedAt: environment.membershipStorage?.stagedAt ?? Date.now(),
      },
    });
    return report;
  },
});
export const activate = internalMutation({
  args: { ...args, expectedFingerprint: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { environmentKey, expectedFingerprint }) => {
    const environment = await environmentForMigration(ctx, environmentKey);
    const staged = environment.membershipStorage;
    if (staged?.phase === 'active') {
      if (staged.fingerprint !== expectedFingerprint)
        return fail(
          'CONFLICT',
          'The reviewed membership snapshot does not match',
        );
      return false;
    }
    if (
      staged?.phase !== 'staging' ||
      staged.fingerprint !== expectedFingerprint
    )
      return fail(
        'CONFLICT',
        'Stage and review the exact membership snapshot before activation',
      );
    const state = await inventory(ctx, environment);
    if (state.fingerprint !== expectedFingerprint)
      return fail(
        'CONFLICT',
        'Membership references changed; restage and review before activation',
      );
    const target = await ctx.db
      .query('accountMemberships')
      .withIndex('by_environment_public_id', (q) =>
        q.eq('environmentId', environment._id),
      )
      .first();
    if (target)
      return fail(
        'CONFLICT',
        'Unexpected target rows require review before cutover',
      );
    const map = new Map<Id<'memberships'>, Id<'accountMemberships'>>();
    for (const member of state.members) {
      const id = await ctx.db.insert('accountMemberships', {
        environmentId: member.environmentId,
        accountId: member.accountId,
        userId: member.userId,
        publicId: member.publicId,
        role: member.role,
        createdAt: member.createdAt,
        updatedAt: member.updatedAt,
        legacyMembershipId: member._id,
      });
      map.set(member._id, id);
      if (map.size % 128 === 0) await assertTransactionHeadroom(ctx);
    }
    const remap = (id: MembershipId): MembershipId => {
      const legacyId = ctx.db.normalizeId('memberships', id);
      return legacyId ? (map.get(legacyId) ?? legacyId) : id;
    };
    for (const invitation of state.invitations)
      if (invitation.acceptedMembershipId)
        await ctx.db.patch(invitation._id, {
          acceptedMembershipId: remap(invitation.acceptedMembershipId),
          legacyAcceptedMembershipId:
            ctx.db.normalizeId(
              'memberships',
              invitation.acceptedMembershipId,
            ) ?? undefined,
        });
    for (const login of state.logins)
      if (login.transferBinding)
        await ctx.db.patch(login._id, {
          transferBinding: {
            ...login.transferBinding,
            targetMembershipId: remap(login.transferBinding.targetMembershipId),
            legacyTargetMembershipId:
              ctx.db.normalizeId(
                'memberships',
                login.transferBinding.targetMembershipId,
              ) ?? undefined,
          },
        });
    for (const proof of state.proofs)
      await ctx.db.patch(proof._id, {
        currentOwnerMembershipId: remap(proof.currentOwnerMembershipId),
        legacyCurrentOwnerMembershipId:
          ctx.db.normalizeId('memberships', proof.currentOwnerMembershipId) ??
          undefined,
        targetMembershipId: remap(proof.targetMembershipId),
        legacyTargetMembershipId:
          ctx.db.normalizeId('memberships', proof.targetMembershipId) ??
          undefined,
      });
    for (const audit of state.audits)
      await ctx.db.patch(audit._id, {
        previousOwnerMembershipId: remap(audit.previousOwnerMembershipId),
        legacyPreviousOwnerMembershipId:
          ctx.db.normalizeId('memberships', audit.previousOwnerMembershipId) ??
          undefined,
        newOwnerMembershipId: remap(audit.newOwnerMembershipId),
        legacyNewOwnerMembershipId:
          ctx.db.normalizeId('memberships', audit.newOwnerMembershipId) ??
          undefined,
      });
    await ctx.db.patch(environment._id, {
      membershipStorage: {
        ...staged,
        phase: 'active',
        activatedAt: Date.now(),
      },
    });
    await assertTransactionHeadroom(ctx);
    return true;
  },
});
export const rollbackStaging = internalMutation({
  args,
  returns: v.boolean(),
  handler: async (ctx, { environmentKey }) => {
    const environment = await environmentForMigration(ctx, environmentKey);
    if (environment.membershipStorage?.phase === 'active')
      return fail(
        'CONFLICT',
        'Activated membership storage requires forward repair; legacy rows are frozen',
      );
    if (!environment.membershipStorage) return false;
    await ctx.db.patch(environment._id, { membershipStorage: undefined });
    return true;
  },
});
