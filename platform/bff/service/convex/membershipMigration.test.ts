import { convexTest, type TestConvex } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CUSTOMER_AUTH_CONFIGURATION_VERSION,
  DEFAULT_ACCOUNT_POLICY,
  DEFAULT_BUSINESS_ACCOUNT_POLICY,
  DEFAULT_SESSION_POLICY,
} from '@bff/contracts';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { MEMBERSHIP_MIGRATION_LIMITS } from './membershipMigration';
import { pkceS256Challenge, sha256Base64Url } from './lib/customerCrypto';
import { queryMemberships, patchMembership } from './lib/membershipStorage';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
type Backend = TestConvex<typeof schema>;
const environmentKey = 'migration-development';
const now = 1_800_000_000_000;
const callbackUrl = 'https://example-backend.convex.site/_tofler/auth/callback';
const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
async function bootstrap(t: Backend, name: string) {
  const userPublicId = `user_migration_${name}`;
  await t.mutation(internal.customerAuth.bootstrapCustomer, {
    environmentKey,
    provider: 'google',
    issuer: 'https://accounts.google.com',
    subject: `google-${name}`,
    profile: { verifiedEmail: `${name}@example.invalid`, displayName: name },
    candidates: {
      userPublicId,
      accountPublicId: `account_unused_${name}`,
      membershipPublicId: `membership_unused_${name}`,
    },
    now,
  });
  return userPublicId;
}
async function invite(
  t: Backend,
  name: string,
  owner = 'user_migration_owner',
) {
  const tokenHash = await sha256Base64Url(`synthetic-invitation-${name}`);
  await t.mutation(internal.invitations.create, {
    environmentKey,
    accountPublicId: 'account_migration_team',
    actorUserPublicId: owner,
    recipientEmail: `${name}@example.invalid`,
    publicId: `invitation_migration_${name}`,
    tokenHash,
    now,
  });
  return await t.mutation(internal.invitations.accept, {
    environmentKey,
    userPublicId: `user_migration_${name}`,
    tokenHash,
    membershipPublicId: `membership_migration_${name}`,
    now,
  });
}
async function fixture() {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
  const t = convexTest({ schema, modules, transactionLimits: true });
  const environment = await t.mutation(internal.businessEnvironments.create, {
    key: environmentKey,
    businessName: 'Migration',
    environmentName: 'Development',
  });
  await t.mutation(internal.businessEnvironments.configureCustomerAuth, {
    key: environmentKey,
    expectedRevision: 0,
    configuration: {
      version: CUSTOMER_AUTH_CONFIGURATION_VERSION,
      definitionRevision: 1,
      definitionFingerprint: 'fnv1a64:0000000000000000',
      presentation: {
        productName: 'Migration',
        theme: 'system',
        accentColor: '#314EC6',
      },
      enabledProviders: ['google'],
      developmentAutomationEnabled: true,
      transport: {
        webOrigins: ['https://example.tofler.app'],
        sessionAdapterBaseUrl: 'https://example-backend.convex.site',
        defaultPostLoginPath: '/',
      },
      sessionPolicy: DEFAULT_SESSION_POLICY,
      accountPolicy: {
        ...DEFAULT_BUSINESS_ACCOUNT_POLICY,
        createAccountOnFirstSignIn: false,
        userAccountCreationEnabled: true,
        maxAccountMembershipsPerUser: 4,
        maxOwnedAccountsPerUser: 2,
        ownershipTransferEnabled: true,
      },
      accountDefaults: {
        ...DEFAULT_ACCOUNT_POLICY,
        seatLimit: 5,
        adminRoleEnabled: true,
        memberInvitationsEnabled: true,
      },
    },
  });
  await bootstrap(t, 'owner');
  await bootstrap(t, 'target');
  await t.mutation(internal.accounts.createForUser, {
    environmentKey,
    userPublicId: 'user_migration_owner',
    accountPublicId: 'account_migration_team',
    membershipPublicId: 'membership_migration_owner',
    now,
  });
  await invite(t, 'target');
  const handleHash = await sha256Base64Url('synthetic-existing-session-handle');
  const records = await t.run(async (ctx) => {
    const user = await ctx.db
      .query('businessUsers')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environment.id)
          .eq('publicId', 'user_migration_owner'),
      )
      .unique();
    const account = await ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environment.id)
          .eq('publicId', 'account_migration_team'),
      )
      .unique();
    if (!user || !account) throw new Error('Missing fixture');
    const sessionId = await ctx.db.insert('businessSessions', {
      environmentId: environment.id,
      userId: user._id,
      publicId: 'session_migration_existing',
      handleHash,
      provider: 'google',
      providerAuthenticatedAt: Math.floor(now / 1000),
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now + 3_600_000,
      absoluteExpiresAt: now + 86_400_000,
      cleanupAt: now + 100_000_000,
    });
    return { sessionId, accountId: account._id, userId: user._id };
  });
  return { t, environmentId: environment.id, handleHash, ...records };
}
async function startTransfer(t: Backend, handleHash: string) {
  const pkceChallenge = await pkceS256Challenge(verifier);
  await t.mutation(internal.ownershipTransfers.start, {
    environmentKey,
    handleHash,
    accountPublicId: 'account_migration_team',
    targetMembershipPublicId: 'membership_migration_target',
    reference: 'transfer_migration_reference',
    state: 'state_abcdefghijklmnopqrstuvwxyz012345',
    providerNonce: 'nonce_abcdefghijklmnopqrstuvwxyz012345',
    pkceChallenge,
    callbackUrl,
    webOrigin: 'https://example.tofler.app',
    returnPath: '/settings/members',
    now,
  });
  return pkceChallenge;
}
async function finishProof(t: Backend, pkceChallenge: string) {
  const handoffCodeHash = await sha256Base64Url('synthetic-migration-handoff');
  await t.mutation(internal.ownershipTransfers.completeProvider, {
    environmentKey,
    reference: 'transfer_migration_reference',
    providerNonce: 'nonce_abcdefghijklmnopqrstuvwxyz012345',
    provider: 'google',
    issuer: 'https://accounts.google.com',
    subject: 'google-owner',
    authenticatedAt: Math.floor(now / 1000),
    handoffCodeHash,
    now,
  });
  const proofHash = await sha256Base64Url('synthetic-migration-proof');
  await t.mutation(internal.ownershipTransfers.exchangeProof, {
    environmentKey,
    handoffCodeHash,
    pkceChallenge,
    callbackUrl,
    proofHash,
    proofPublicId: 'proof_migration_existing',
    now,
  });
  return proofHash;
}
async function activate(t: Backend) {
  const staged = await t.mutation(internal.membershipMigration.stage, {
    environmentKey,
  });
  await t.mutation(internal.membershipMigration.activate, {
    environmentKey,
    expectedFingerprint: staged.fingerprint,
  });
  return staged;
}

async function largeFixture() {
  const state = await fixture();
  await state.t.run(async (ctx) => {
    const users: Id<'businessUsers'>[] = [];
    const accounts: Id<'accounts'>[] = [];
    for (let index = 0; index < 900; index++) {
      const principalId = await ctx.db.insert('authPrincipals', {
        createdAt: now,
      });
      const userId = await ctx.db.insert('businessUsers', {
        environmentId: state.environmentId,
        principalId,
        publicId: `user_volume_${index}`,
        verifiedEmail: `volume${index}@example.invalid`,
        displayName: `Synthetic volume user ${index}`,
        pictureUrl: `https://example.invalid/avatar/${'x'.repeat(180)}/${index}`,
        isTestUser: true,
        firstSignInProvisioningCompletedAt: now,
        activeMembershipCount: 1,
        ownedAccountCount: 1,
        createdAt: now,
        updatedAt: now,
      });
      const accountId = await ctx.db.insert('accounts', {
        environmentId: state.environmentId,
        publicId: `account_volume_${index}`,
        ownerUserId: userId,
        displayName: `Synthetic volume workspace ${index}`,
        activeMembershipCount: 1,
        pendingInvitationCount: 0,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert('memberships', {
        environmentId: state.environmentId,
        accountId,
        userId,
        publicId: `membership_volume_owner_${index}`,
        role: 'owner',
        createdAt: now,
        updatedAt: now,
      });
      users.push(userId);
      accounts.push(accountId);
    }
    for (let index = 0; index < 150; index++) {
      await ctx.db.insert('memberships', {
        environmentId: state.environmentId,
        accountId: accounts[index + 1]!,
        userId: users[index]!,
        publicId: `membership_volume_member_${index}`,
        role: 'member',
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.patch(users[index]!, { activeMembershipCount: 2 });
      await ctx.db.patch(accounts[index + 1]!, { activeMembershipCount: 2 });
    }
    const owner = await ctx.db
      .query('memberships')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', state.environmentId)
          .eq('publicId', 'membership_migration_owner'),
      )
      .unique();
    const target = await ctx.db
      .query('memberships')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', state.environmentId)
          .eq('publicId', 'membership_migration_target'),
      )
      .unique();
    if (!owner || !target) throw new Error('Missing volume reference fixture');
    for (let index = 0; index < 200; index++)
      await ctx.db.insert('accountInvitations', {
        environmentId: state.environmentId,
        accountId: state.accountId,
        inviterUserId: state.userId,
        publicId: `invitation_volume_${index}`,
        tokenHash: `synthetic-volume-hash-${index}`,
        recipientEmail: 'target@example.invalid',
        state: 'accepted',
        acceptedUserId: target.userId,
        acceptedMembershipId: target._id,
        expiresAt: now + 100_000,
        createdAt: now,
        updatedAt: now,
        cleanupAt: now + 200_000,
      });
    const proofs: Id<'ownershipTransferProofs'>[] = [];
    for (let index = 0; index < 5; index++) {
      await ctx.db.insert('loginTransactions', {
        environmentId: state.environmentId,
        publicReference: `login_volume_${index}`,
        purpose: 'ownership_transfer',
        status: 'exchanged',
        callbackUrl,
        returnPath: '/',
        state: `synthetic-state-${index}`,
        providerNonce: `synthetic-nonce-${index}`,
        pkceChallenge: 'synthetic-volume-pkce',
        transferBinding: {
          sessionId: state.sessionId,
          accountId: state.accountId,
          targetMembershipId: target._id,
        },
        createdAt: now,
        expiresAt: now + 100_000,
        cleanupAt: now + 200_000,
      });
      proofs.push(
        await ctx.db.insert('ownershipTransferProofs', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          sessionId: state.sessionId,
          currentOwnerMembershipId: owner._id,
          targetMembershipId: target._id,
          publicId: `proof_volume_${index}`,
          proofHash: `synthetic-volume-proof-${index}`,
          expiresAt: now + 100_000,
          consumedAt: now,
          createdAt: now,
          cleanupAt: now + 200_000,
        }),
      );
    }
    for (let index = 0; index < 50; index++)
      await ctx.db.insert('ownershipTransferAudits', {
        environmentId: state.environmentId,
        accountId: state.accountId,
        sessionId: state.sessionId,
        proofId: proofs[index % 5]!,
        previousOwnerUserId: owner.userId,
        newOwnerUserId: target.userId,
        previousOwnerMembershipId: owner._id,
        newOwnerMembershipId: target._id,
        accountPublicId: 'account_migration_team',
        sessionPublicId: 'session_migration_existing',
        proofPublicId: `proof_volume_${index % 5}`,
        previousOwnerUserPublicId: 'user_migration_owner',
        newOwnerUserPublicId: 'user_migration_target',
        previousOwnerMembershipPublicId: owner.publicId,
        newOwnerMembershipPublicId: target.publicId,
        occurredAt: now,
      });
  });
  return state;
}

describe('accountMemberships staged development cutover', () => {
  it('stages and atomically activates the larger measured shape under real transaction accounting', async () => {
    const state = await largeFixture();
    const { t } = state;
    const preflight = await t.query(internal.membershipMigration.inspect, {
      environmentKey,
    });
    expect(preflight.memberCount).toBe(1052);
    expect(preflight.resources?.sourceRows).toBe(3116);
    expect(preflight.resources!.serializedSourceBytes).toBeGreaterThan(
      1_150_000,
    );
    const staged = await t.run(async (ctx) => {
      const report = await ctx.runMutation(internal.membershipMigration.stage, {
        environmentKey,
      });
      return { report, metrics: await ctx.meta.getTransactionMetrics() };
    });
    const activated = await t.run(async (ctx) => {
      const result = await ctx.runMutation(
        internal.membershipMigration.activate,
        { environmentKey, expectedFingerprint: staged.report.fingerprint },
      );
      return { result, metrics: await ctx.meta.getTransactionMetrics() };
    });
    expect(activated.result).toBe(true);
    expect(activated.metrics.bytesRead.used).toBeLessThan(8 * 1024 * 1024);
    expect(activated.metrics.bytesWritten.used).toBeLessThan(4 * 1024 * 1024);
    expect(activated.metrics.documentsRead.used).toBeLessThan(8_000);
    expect(activated.metrics.documentsWritten.used).toBe(1314);
    expect(activated.metrics.databaseQueries.used).toBeLessThan(1_024);
    const parity = await t.run(async (ctx) => ({
      old: await ctx.db
        .query('memberships')
        .withIndex('by_environment_public_id', (q) =>
          q.eq('environmentId', state.environmentId),
        )
        .take(1200),
      current: await ctx.db
        .query('accountMemberships')
        .withIndex('by_environment_public_id', (q) =>
          q.eq('environmentId', state.environmentId),
        )
        .take(1200),
      invitations: await ctx.db
        .query('accountInvitations')
        .withIndex('by_environment_public_id', (q) =>
          q.eq('environmentId', state.environmentId),
        )
        .take(300),
    }));
    expect(parity.current).toHaveLength(1052);
    expect(
      parity.current.map((row) => [
        row.publicId,
        row.accountId,
        row.userId,
        row.role,
      ]),
    ).toEqual(
      parity.old.map((row) => [
        row.publicId,
        row.accountId,
        row.userId,
        row.role,
      ]),
    );
    expect(
      parity.invitations.every(
        (row) =>
          row.legacyAcceptedMembershipId &&
          row.acceptedMembershipId !== row.legacyAcceptedMembershipId,
      ),
    ).toBe(true);
    expect(
      await t.mutation(internal.membershipMigration.activate, {
        environmentKey,
        expectedFingerprint: staged.report.fingerprint,
      }),
    ).toBe(false);
    console.info(
      'MEMBERSHIP_VOLUME_REHEARSAL',
      JSON.stringify({
        resources: preflight.resources,
        stage: staged.metrics,
        activate: activated.metrics,
      }),
    );
  }, 60_000);

  it('refuses total source-row growth below the individual collection caps', async () => {
    const state = await largeFixture();
    await state.t.run(async (ctx) => {
      for (let index = 0; index < 900; index++)
        await ctx.db.insert('accountInvitations', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          inviterUserId: state.userId,
          publicId: `invitation_total_bound_${index}`,
          tokenHash: `synthetic-total-${index}`,
          recipientEmail: 'target@example.invalid',
          state: 'expired',
          expiresAt: now - 1,
          createdAt: now,
          updatedAt: now,
          cleanupAt: now + 1,
        });
    });
    await expect(
      state.t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('row bound');
    expect(
      await state.t.run((ctx) => ctx.db.query('accountMemberships').take(1)),
    ).toEqual([]);
    expect(
      (await state.t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  }, 60_000);

  it('refuses projected writes beyond the reviewed document cap before staging', async () => {
    const state = await largeFixture();
    await state.t.run(async (ctx) => {
      const target = await ctx.db
        .query('memberships')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', state.environmentId)
            .eq('publicId', 'membership_migration_target'),
        )
        .unique();
      if (!target) throw new Error('Missing target fixture');
      for (let index = 0; index < 750; index++)
        await ctx.db.insert('accountInvitations', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          inviterUserId: state.userId,
          publicId: `invitation_write_bound_${index}`,
          tokenHash: `synthetic-write-${index}`,
          recipientEmail: 'target@example.invalid',
          state: 'accepted',
          acceptedMembershipId: target._id,
          expiresAt: now - 1,
          createdAt: now,
          updatedAt: now,
          cleanupAt: now + 1,
        });
    });
    await expect(
      state.t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('projected-write bound');
    expect(
      (await state.t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  }, 60_000);

  it('refuses projected write bytes even when source bytes fit', async () => {
    const state = await fixture();
    await state.t.run(async (ctx) => {
      const target = await ctx.db
        .query('memberships')
        .withIndex('by_environment_public_id', (q) =>
          q
            .eq('environmentId', state.environmentId)
            .eq('publicId', 'membership_migration_target'),
        )
        .unique();
      if (!target) throw new Error('Missing target fixture');
      for (let index = 0; index < 1000; index++)
        await ctx.db.insert('accountInvitations', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          inviterUserId: state.userId,
          publicId: `invitation_write_bytes_${index}`,
          tokenHash: 'x'.repeat(3500),
          recipientEmail: 'target@example.invalid',
          state: 'accepted',
          acceptedMembershipId: target._id,
          expiresAt: now - 1,
          createdAt: now,
          updatedAt: now,
          cleanupAt: now + 1,
        });
    });
    await expect(
      state.t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('projected-write bound');
    expect(
      (await state.t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  }, 60_000);

  it('refuses single-document UTF-8 bytes and aggregate serialized bytes before copying', async () => {
    const state = await fixture();
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.userId, { displayName: '😀'.repeat(17_000) });
    });
    await expect(
      state.t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('document exceeds');
    await state.t.run(async (ctx) => {
      await ctx.db.patch(state.userId, { displayName: 'owner' });
      for (let index = 0; index < 80; index++)
        await ctx.db.insert('accountInvitations', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          inviterUserId: state.userId,
          publicId: `invitation_byte_bound_${index}`,
          tokenHash: 'x'.repeat(60_000),
          recipientEmail: 'target@example.invalid',
          state: 'expired',
          expiresAt: now - 1,
          createdAt: now,
          updatedAt: now,
          cleanupAt: now + 1,
        });
    });
    await expect(
      state.t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('serialized-byte bound');
    expect(
      await state.t.run((ctx) => ctx.db.query('accountMemberships').take(1)),
    ).toEqual([]);
    expect(
      (await state.t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  });

  it('preserves session authority, fences writes, rolls staging back without shadow rows, then switches one writer', async () => {
    const state = await fixture();
    const { t } = state;
    const contextArgs = {
      environmentKey,
      handleHash: state.handleHash,
      accountPublicId: 'account_migration_team',
      tokenPublicId: 'token_migration_existing',
      now,
    };
    const before = await t.mutation(
      internal.sessions.issueContext,
      contextArgs,
    );
    const legacy = await t.run((ctx) => ctx.db.query('memberships').take(20));
    const initialEnvironment = await t.run((ctx) =>
      ctx.db.get(state.environmentId),
    );
    const staged = await t.mutation(internal.membershipMigration.stage, {
      environmentKey,
    });
    expect(
      await t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).toMatchObject({
      phase: staged.phase,
      fingerprint: staged.fingerprint,
      memberCount: staged.memberCount,
    });
    expect(
      await t.mutation(internal.sessions.issueContext, contextArgs),
    ).toEqual(before);
    const roleArgs = {
      environmentKey,
      accountPublicId: 'account_migration_team',
      actorUserPublicId: 'user_migration_owner',
      targetMembershipPublicId: 'membership_migration_target',
      role: 'admin' as const,
      now,
    };
    await expect(
      t.mutation(internal.memberships.changeRole, roleArgs),
    ).rejects.toThrow('paused');
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(1)),
    ).toEqual([]);
    expect(
      await t.mutation(internal.membershipMigration.rollbackStaging, {
        environmentKey,
      }),
    ).toBe(true);
    await t.mutation(internal.memberships.changeRole, roleArgs);
    const reviewed = await activate(t);
    expect(
      await t.mutation(internal.membershipMigration.activate, {
        environmentKey,
        expectedFingerprint: reviewed.fingerprint,
      }),
    ).toBe(false);
    expect(
      await t.mutation(internal.sessions.issueContext, contextArgs),
    ).toEqual(before);
    const currentEnvironment = await t.run((ctx) =>
      ctx.db.get(state.environmentId),
    );
    expect(currentEnvironment?.customerAuth).toEqual(
      initialEnvironment?.customerAuth,
    );
    expect(await t.run((ctx) => ctx.db.get(state.sessionId))).toMatchObject({
      handleHash: state.handleHash,
      publicId: 'session_migration_existing',
      userId: state.userId,
    });
    const selected = await t.run(async (ctx) =>
      (await queryMemberships(ctx, state.environmentId))
        .withIndex('by_environment_public_id', (q) =>
          q.eq('environmentId', state.environmentId),
        )
        .take(20),
    );
    expect(selected).toHaveLength(2);
    expect(selected.map((member) => member.publicId).sort()).toEqual(
      legacy.map((member) => member.publicId).sort(),
    );
    await expect(
      t.run((ctx) =>
        patchMembership(ctx, legacy[0]!._id, {
          role: 'member',
          updatedAt: now,
        }),
      ),
    ).rejects.toThrow('retired');
    await bootstrap(t, 'newmember');
    await invite(t, 'newmember');
    expect(
      await t.run((ctx) => ctx.db.query('memberships').take(20)),
    ).toHaveLength(2);
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(20)),
    ).toHaveLength(3);
    await t.mutation(internal.memberships.changeRole, {
      ...roleArgs,
      targetMembershipPublicId: 'membership_migration_newmember',
    });
    await t.mutation(internal.memberships.remove, {
      environmentKey,
      accountPublicId: 'account_migration_team',
      actorUserPublicId: 'user_migration_owner',
      targetMembershipPublicId: 'membership_migration_newmember',
      now,
    });
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(20)),
    ).toHaveLength(2);
    await expect(
      t.mutation(internal.membershipMigration.rollbackStaging, {
        environmentKey,
      }),
    ).rejects.toThrow('forward repair');
  });

  it.each(['pending_provider', 'proof_ready'] as const)(
    'rewrites exact invitation/login/proof history and continues ownership confirmation from %s',
    async (phase) => {
      const state = await fixture();
      const { t } = state;
      const challenge = await startTransfer(t, state.handleHash);
      let proofHash =
        phase === 'proof_ready' ? await finishProof(t, challenge) : undefined;
      const before = await t.run(async (ctx) => ({
        members: await ctx.db.query('memberships').take(20),
        invitations: await ctx.db.query('accountInvitations').take(20),
        logins: await ctx.db.query('loginTransactions').take(20),
        proofs: await ctx.db.query('ownershipTransferProofs').take(20),
      }));
      await activate(t);
      const after = await t.run(async (ctx) => ({
        members: await ctx.db.query('accountMemberships').take(20),
        invitations: await ctx.db.query('accountInvitations').take(20),
        logins: await ctx.db.query('loginTransactions').take(20),
        proofs: await ctx.db.query('ownershipTransferProofs').take(20),
      }));
      const target = after.members.find(
        (member) => member.publicId === 'membership_migration_target',
      )!;
      expect(after.invitations[0]?.acceptedMembershipId).toBe(target._id);
      expect(after.logins[0]?._id).toBe(before.logins[0]?._id);
      expect(after.logins[0]?.transferBinding?.targetMembershipId).toBe(
        target._id,
      );
      if (phase === 'proof_ready') {
        expect(after.proofs[0]?._id).toBe(before.proofs[0]?._id);
        expect(after.proofs[0]?.targetMembershipId).toBe(target._id);
      }
      proofHash ??= await finishProof(t, challenge);
      await t.mutation(internal.ownershipTransfers.transfer, {
        environmentKey,
        proofHash,
        now,
      });
      const transferred = await t.run(async (ctx) => ({
        account: await ctx.db.get(state.accountId),
        newOwner: await ctx.db.get(target._id),
        audit: await ctx.db.query('ownershipTransferAudits').first(),
        old: await ctx.db.query('memberships').take(20),
      }));
      expect(transferred.account?.ownerUserId).toBe(target.userId);
      expect(transferred.newOwner?.role).toBe('owner');
      expect(transferred.audit?.newOwnerMembershipId).toBe(target._id);
      expect(transferred.old).toEqual(before.members);
      await t.mutation(internal.ownershipTransfers.transfer, {
        environmentKey,
        proofHash,
        now,
      });
      expect(
        await t.run((ctx) => ctx.db.query('ownershipTransferAudits').take(20)),
      ).toHaveLength(1);
    },
  );

  it('remaps existing ownership audit evidence and preserves completed-transfer replay', async () => {
    const state = await fixture();
    const { t } = state;
    const proofHash = await finishProof(
      t,
      await startTransfer(t, state.handleHash),
    );
    const originalResult = await t.mutation(
      internal.ownershipTransfers.transfer,
      { environmentKey, proofHash, now },
    );
    const before = await t.run((ctx) =>
      ctx.db.query('ownershipTransferAudits').first(),
    );
    await activate(t);
    const after = await t.run(async (ctx) => ({
      audit: await ctx.db.get(before!._id),
      members: await ctx.db.query('accountMemberships').take(20),
    }));
    expect(after.audit?.previousOwnerMembershipId).toBe(
      after.members.find(
        (member) =>
          member.legacyMembershipId === before!.previousOwnerMembershipId,
      )?._id,
    );
    expect(after.audit?.newOwnerMembershipId).toBe(
      after.members.find(
        (member) => member.legacyMembershipId === before!.newOwnerMembershipId,
      )?._id,
    );
    expect(after.audit?.legacyPreviousOwnerMembershipId).toBe(
      before?.previousOwnerMembershipId,
    );
    expect(after.audit?.legacyNewOwnerMembershipId).toBe(
      before?.newOwnerMembershipId,
    );
    expect(after.audit?.previousOwnerMembershipPublicId).toBe(
      before?.previousOwnerMembershipPublicId,
    );
    expect(after.audit?.newOwnerMembershipPublicId).toBe(
      before?.newOwnerMembershipPublicId,
    );
    expect(
      await t.mutation(internal.ownershipTransfers.transfer, {
        environmentKey,
        proofHash,
        now,
      }),
    ).toEqual({ ...originalResult, replayed: true });
    await t.mutation(internal.memberships.remove, {
      environmentKey,
      accountPublicId: 'account_migration_team',
      actorUserPublicId: 'user_migration_target',
      targetMembershipPublicId: 'membership_migration_owner',
      now,
    });
    const retained = await t.run((ctx) => ctx.db.get(before!._id));
    expect(retained?.legacyPreviousOwnerMembershipId).toBe(
      before?.previousOwnerMembershipId,
    );
    expect(
      await t.run((ctx) => ctx.db.get(before!.previousOwnerMembershipId)),
    ).not.toBe(null);
  });

  it('refuses a history reference belonging to another environment', async () => {
    const state = await fixture();
    const { t } = state;
    await t.run(async (ctx) => {
      const other = await ctx.db.insert('businessEnvironments', {
        key: 'foreign-development',
        businessName: 'Foreign',
        environmentName: 'Development',
        updatedAt: now,
      });
      const foreign = await ctx.db.insert('memberships', {
        environmentId: other,
        accountId: state.accountId,
        userId: state.userId,
        publicId: 'membership_foreign_fixture',
        role: 'member',
        createdAt: now,
        updatedAt: now,
      });
      const invitation = await ctx.db.query('accountInvitations').first();
      await ctx.db.patch(invitation!._id, { acceptedMembershipId: foreign });
    });
    await expect(
      t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('outside its environment');
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(1)),
    ).toEqual([]);
    expect(
      (await t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  });

  it('rejects counter drift and oversized scopes before creating target data', async () => {
    const state = await fixture();
    const { t } = state;
    await t.run(async (ctx) => {
      await ctx.db.patch(state.accountId, { activeMembershipCount: 3 });
    });
    await expect(
      t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('counters');
    await t.run(async (ctx) => {
      await ctx.db.patch(state.accountId, { activeMembershipCount: 2 });
      for (
        let index = 0;
        index < MEMBERSHIP_MIGRATION_LIMITS.rowsPerCollection + 1;
        index++
      )
        await ctx.db.insert('accountInvitations', {
          environmentId: state.environmentId,
          accountId: state.accountId,
          inviterUserId: state.userId,
          publicId: `invitation_bound_${index}`,
          tokenHash: `synthetic_hash_${index}`,
          recipientEmail: `recipient${index}@example.invalid`,
          state: 'expired',
          expiresAt: now - 1,
          createdAt: now - 2,
          updatedAt: now - 1,
          cleanupAt: now + 1000,
        });
    });
    await expect(
      t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('bound');
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(1)),
    ).toEqual([]);
    expect(
      (await t.run((ctx) => ctx.db.get(state.environmentId)))
        ?.membershipStorage,
    ).toBeUndefined();
  });

  it('preserves already-deleted historical references without resurrecting membership, but blocks a live missing proof', async () => {
    const state = await fixture();
    const { t } = state;
    await finishProof(t, await startTransfer(t, state.handleHash));
    const before = await t.run((ctx) =>
      ctx.db.query('accountInvitations').first(),
    );
    await t.mutation(internal.memberships.remove, {
      environmentKey,
      accountPublicId: 'account_migration_team',
      actorUserPublicId: 'user_migration_owner',
      targetMembershipPublicId: 'membership_migration_target',
      now,
    });
    await expect(
      t.mutation(internal.membershipMigration.stage, { environmentKey }),
    ).rejects.toThrow('live ownership reference');
    vi.setSystemTime(now + 3_600_000);
    const staged = await activate(t);
    expect(staged.unresolvedHistoricalReferences).toBe(3);
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(20)),
    ).toHaveLength(1);
    const after = await t.run((ctx) =>
      ctx.db.query('accountInvitations').first(),
    );
    expect(after?.acceptedMembershipId).toBe(before?.acceptedMembershipId);
    expect(
      await t.run((ctx) => ctx.db.get(before!.acceptedMembershipId!)),
    ).toBe(null);
  });

  it('requires exact parity/review and leaves other environments and production untouched', async () => {
    const state = await fixture();
    const { t } = state;
    const other = await t.mutation(internal.businessEnvironments.create, {
      key: 'other-development',
      businessName: 'Other',
      environmentName: 'Development',
    });
    const staged = await t.mutation(internal.membershipMigration.stage, {
      environmentKey,
    });
    await startTransfer(t, state.handleHash);
    await expect(
      t.mutation(internal.membershipMigration.activate, {
        environmentKey,
        expectedFingerprint: staged.fingerprint,
      }),
    ).rejects.toThrow('references changed');
    expect(
      await t.run((ctx) => ctx.db.query('accountMemberships').take(20)),
    ).toEqual([]);
    const restaged = await activate(t);
    expect(restaged.fingerprint).not.toBe(staged.fingerprint);
    expect(
      (await t.run((ctx) => ctx.db.get(other.id)))?.membershipStorage,
    ).toBeUndefined();
    vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'disabled');
    await expect(
      t.query(internal.membershipMigration.inspect, { environmentKey }),
    ).rejects.toThrow('development-only');
    vi.stubEnv('BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED', 'enabled');
    await t.mutation(internal.businessEnvironments.create, {
      key: 'example-production',
      businessName: 'Production',
      environmentName: 'Production',
    });
    await expect(
      t.mutation(internal.membershipMigration.stage, {
        environmentKey: 'example-production',
      }),
    ).rejects.toThrow('development-only');
  });
});
