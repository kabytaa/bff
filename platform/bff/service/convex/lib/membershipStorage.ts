import type { WithoutSystemFields } from 'convex/server';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './errors';

export type Membership = Doc<'memberships' | 'accountMemberships'>;
export type MembershipId = Id<'memberships' | 'accountMemberships'>;
type Context = QueryCtx | MutationCtx;

async function membershipTable(
  ctx: Context,
  environmentId: Id<'businessEnvironments'>,
  write: boolean,
) {
  const environment = await ctx.db.get(environmentId);
  if (!environment)
    return fail('NOT_FOUND', 'Membership environment was not found');
  if (write && environment.membershipStorage?.phase === 'staging')
    return fail(
      'CONFLICT',
      'Membership changes are paused for the reviewed cutover',
    );
  return environment.membershipStorage?.phase === 'active'
    ? ('accountMemberships' as const)
    : ('memberships' as const);
}

/** One physical authority per environment; staging continues legacy reads. */
export async function queryMemberships(
  ctx: Context,
  environmentId: Id<'businessEnvironments'>,
) {
  return ctx.db.query(await membershipTable(ctx, environmentId, false));
}

export async function insertMembership(
  ctx: MutationCtx,
  value: WithoutSystemFields<Doc<'memberships'>>,
) {
  const table = await membershipTable(ctx, value.environmentId, true);
  return await ctx.db.insert(table, value);
}

async function writableMembership(ctx: MutationCtx, id: MembershipId) {
  const membership = await ctx.db.get(id);
  if (!membership) return fail('NOT_FOUND', 'Membership was not found');
  const table = await membershipTable(ctx, membership.environmentId, true);
  if (!ctx.db.normalizeId(table, id))
    return fail(
      'CONFLICT',
      'Membership belongs to the retired storage generation',
    );
  return membership;
}

export async function patchMembership(
  ctx: MutationCtx,
  id: MembershipId,
  patch: Pick<Partial<Membership>, 'role' | 'updatedAt'>,
) {
  await writableMembership(ctx, id);
  await ctx.db.patch(id, patch);
}

/** Existing member-removal behavior; migration never deletes legacy records. */
export async function removeMembership(ctx: MutationCtx, id: MembershipId) {
  await writableMembership(ctx, id);
  await ctx.db.delete(id);
}
