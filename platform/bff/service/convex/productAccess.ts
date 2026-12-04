import { accountBilling } from './lib/paymentConfiguration';
import { queryMemberships } from './lib/membershipStorage';
import {
  PRODUCT_ACCESS_VERSION,
  defaultProductAccessGrantRequestSchema,
  developmentProductAccessGrantRequestSchema,
  productAccessKeySchema,
  productAccessPeriodKeySchema,
  type DevelopmentProductAccessGrantRequest,
  type ProductAccessProjection,
} from '@bff/contracts';
import { v } from 'convex/values';

import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { developmentProductAccessRouteEnabled } from './developmentProductAccess';
import { fail } from './lib/errors';
import {
  readApplicableBenefitSources,
  sandboxAccountPolicy,
  type BenefitScope,
} from './lib/paymentBenefits';

export const productFeatureFlagValidator = v.object({
  key: v.string(),
  enabled: v.boolean(),
});

export const productNumericLimitValidator = v.object({
  key: v.string(),
  value: v.number(),
});

export const developmentProductUnitGrantValidator = v.object({
  unitType: v.string(),
  allowance: v.number(),
  allocation: v.union(
    v.object({ kind: v.literal('monthly') }),
    v.object({ kind: v.literal('fixed'), key: v.string() }),
  ),
});

export const productUnitGrantValidator = v.object({
  unitType: v.string(),
  periodKey: v.string(),
  allowance: v.number(),
  renewal: v.optional(
    v.object({ cadence: v.literal('monthly'), anchorAt: v.number() }),
  ),
});

export const productResourceValidator = v.object({
  resourceKind: v.string(),
  resourceKey: v.string(),
});

const billingAccessFields = {
  accessRevision: v.number(),
  validBefore: v.number(),
  restricted: v.boolean(),
};

export const productAccessProjectionValidator = v.object({
  version: v.literal(PRODUCT_ACCESS_VERSION),
  accountId: v.string(),
  offerKey: v.string(),
  offerRevision: v.number(),
  source: v.union(
    v.literal('default'),
    v.literal('development_mock'),
    v.literal('test_mock'),
    v.literal('provider'),
  ),
  featureFlags: v.array(productFeatureFlagValidator),
  numericLimits: v.array(productNumericLimitValidator),
  unitGrants: v.array(productUnitGrantValidator),
  effectiveAt: v.number(),
  updatedAt: v.number(),
  sandbox: v.optional(
    v.object({ ...billingAccessFields, contextKey: v.literal('sandbox') }),
  ),
  billing: v.optional(
    v.object({
      ...billingAccessFields,
      contextKey: v.union(v.literal('sandbox'), v.literal('live')),
    }),
  ),
});

export const accountContextArgs = {
  environmentKey: v.string(),
  userPublicId: v.string(),
  accountPublicId: v.string(),
  membershipPublicId: v.string(),
} as const;

export interface ResolvedAccountContext {
  readonly environment: Doc<'businessEnvironments'>;
  readonly account: Doc<'accounts'>;
  readonly user: Doc<'businessUsers'>;
  readonly membership: Doc<'memberships' | 'accountMemberships'>;
}

export async function resolveAccountContext(
  ctx: QueryCtx | MutationCtx,
  args: {
    readonly environmentKey: string;
    readonly userPublicId: string;
    readonly accountPublicId: string;
    readonly membershipPublicId: string;
  },
): Promise<ResolvedAccountContext> {
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (query) => query.eq('key', args.environmentKey))
    .unique();
  if (!environment?.customerAuth) {
    return fail('CONFIGURATION_ERROR', 'Business environment is unavailable');
  }
  const [account, user] = await Promise.all([
    ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (query) =>
        query
          .eq('environmentId', environment._id)
          .eq('publicId', args.accountPublicId),
      )
      .unique(),
    ctx.db
      .query('businessUsers')
      .withIndex('by_environment_public_id', (query) =>
        query
          .eq('environmentId', environment._id)
          .eq('publicId', args.userPublicId),
      )
      .unique(),
  ]);
  if (!account || !user) {
    return fail('FORBIDDEN', 'Account access is unavailable');
  }
  const membership = await (
    await queryMemberships(ctx, environment._id)
  )
    .withIndex('by_environment_account_user', (query) =>
      query
        .eq('environmentId', environment._id)
        .eq('accountId', account._id)
        .eq('userId', user._id),
    )
    .unique();
  if (!membership || membership.publicId !== args.membershipPublicId) {
    return fail('FORBIDDEN', 'Account access is unavailable');
  }
  return { environment, account, user, membership };
}

export async function findAccessGrant(
  ctx: QueryCtx | MutationCtx,
  environmentId: Id<'businessEnvironments'>,
  accountId: Id<'accounts'>,
) {
  return await ctx.db
    .query('accountAccessGrants')
    .withIndex('by_environment_account', (query) =>
      query.eq('environmentId', environmentId).eq('accountId', accountId),
    )
    .unique();
}

function utcMonthStartAtOffset(anchorAt: number, offset: number): number {
  const anchor = new Date(anchorAt);
  const targetMonth = new Date(
    Date.UTC(
      anchor.getUTCFullYear(),
      anchor.getUTCMonth() + offset,
      1,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
  const lastDay = new Date(
    Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0),
  ).getUTCDate();
  targetMonth.setUTCDate(Math.min(anchor.getUTCDate(), lastDay));
  return targetMonth.getTime();
}

function monthlyPeriodKey(anchorAt: number, now: number): string {
  const anchor = new Date(anchorAt);
  const current = new Date(Math.max(now, anchorAt));
  let offset =
    (current.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    current.getUTCMonth() -
    anchor.getUTCMonth();
  let startsAt = utcMonthStartAtOffset(anchorAt, offset);
  if (startsAt > current.getTime() && offset > 0) {
    offset -= 1;
    startsAt = utcMonthStartAtOffset(anchorAt, offset);
  }
  let endsAt = utcMonthStartAtOffset(anchorAt, offset + 1);
  while (current.getTime() >= endsAt) {
    offset += 1;
    startsAt = endsAt;
    endsAt = utcMonthStartAtOffset(anchorAt, offset + 1);
  }
  return productAccessPeriodKeySchema.parse(
    `billing-cycle:${startsAt}:${endsAt}`,
  );
}

export function resolveUnitGrantPeriod(
  grant: Doc<'accountAccessGrants'>['unitGrants'][number],
  now: number,
  legacyDevelopmentAnchorAt?: number,
) {
  const monthlyAnchorAt =
    grant.renewal?.anchorAt ??
    (grant.periodKey.startsWith('mock-month:')
      ? legacyDevelopmentAnchorAt
      : undefined);
  return {
    unitType: grant.unitType,
    periodKey:
      monthlyAnchorAt === undefined
        ? grant.periodKey
        : monthlyPeriodKey(monthlyAnchorAt, now),
    allowance: grant.allowance,
  };
}

function projection(
  context: ResolvedAccountContext,
  grant: Doc<'accountAccessGrants'> | null,
  now: number,
): ProductAccessProjection {
  if (!grant) {
    return {
      version: PRODUCT_ACCESS_VERSION,
      accountId: context.account.publicId,
      offerKey: 'free',
      offerRevision: 1,
      source: 'default' as const,
      featureFlags: [],
      numericLimits: [],
      unitGrants: [],
      effectiveAt: context.account.createdAt,
      updatedAt: context.account.updatedAt,
    };
  }
  return {
    version: PRODUCT_ACCESS_VERSION,
    accountId: context.account.publicId,
    offerKey: grant.offerKey,
    offerRevision: grant.offerRevision,
    source: grant.source,
    featureFlags: grant.featureFlags,
    numericLimits: grant.numericLimits,
    unitGrants: grant.unitGrants.map((unitGrant) =>
      resolveUnitGrantPeriod(unitGrant, now, grant.effectiveAt),
    ),
    effectiveAt: grant.effectiveAt,
    updatedAt: grant.updatedAt,
  };
}

export function requestedBenefitScope(resource?: {
  resourceKind: string;
  resourceKey: string;
}): BenefitScope {
  if (!resource) return { kind: 'account' };
  productAccessKeySchema.parse(resource.resourceKind);
  if (!resource.resourceKey || resource.resourceKey.length > 128)
    return fail('VALIDATION_ERROR', 'Invalid resource reference');
  return { kind: 'resource', ...resource };
}

/** Source-backed read; cached summaries are never grant or spending authority. */
export async function sandboxProductAccess(
  ctx: QueryCtx | MutationCtx,
  context: ResolvedAccountContext,
  now: number,
  resource?: { resourceKind: string; resourceKey: string },
): Promise<ProductAccessProjection> {
  const lane = accountBilling(context.account);
  if (!lane || lane.lane === 'preparing')
    return fail('FORBIDDEN', 'Account access is not ready');
  const policy = await sandboxAccountPolicy(ctx, {
    environmentId: context.environment._id,
    accountId: context.account._id,
    contextKey: lane.contextKey,
    now,
  });
  const { sources, validBefore } = await readApplicableBenefitSources(ctx, {
    environmentId: context.environment._id,
    accountId: context.account._id,
    contextKey: lane.contextKey,
    scope: requestedBenefitScope(resource),
    now,
  });
  const totals = new Map<
    string,
    { behavior: 'permission' | 'capacity' | 'consumable'; quantity: number }
  >();
  for (const source of sources) {
    const prior = totals.get(source.capability.key);
    if (prior && prior.behavior !== source.capability.behavior)
      return fail('CONFIGURATION_ERROR', 'Capability behavior conflicts');
    const quantity = (prior?.quantity ?? 0) + source.quantity;
    if (!Number.isSafeInteger(quantity))
      return fail(
        'CONFIGURATION_ERROR',
        'Capability quantity exceeds its bound',
      );
    totals.set(source.capability.key, {
      behavior: source.capability.behavior,
      quantity,
    });
  }
  const paid = sources
    .filter((source) => source.source.kind === 'order')
    .sort(
      (a, b) =>
        Number(b.scope.kind === 'resource') -
          Number(a.scope.kind === 'resource') ||
        b.effectiveAt - a.effectiveAt ||
        a._id.localeCompare(b._id),
    );
  let offerKey = 'free';
  let offerRevision = 1;
  let offerEffectiveAt = context.account.createdAt;
  const classifiedOrders = new Set<Doc<'accountOrders'>['_id']>();
  for (const representative of paid) {
    if (
      representative.source.kind !== 'order' ||
      classifiedOrders.has(representative.source.orderId)
    )
      continue;
    classifiedOrders.add(representative.source.orderId);
    const order = await ctx.db.get(representative.source.orderId);
    if (
      !order ||
      order.environmentId !== context.environment._id ||
      order.accountId !== context.account._id ||
      order.contextKey !== lane.contextKey
    )
      return fail('CONFIGURATION_ERROR', 'Benefit order provenance is invalid');
    const offer = await ctx.db.get(order.offerConfigId);
    if (!offer || offer.environmentId !== context.environment._id)
      return fail('CONFIGURATION_ERROR', 'Benefit offer provenance is invalid');
    const prepaidPack =
      offer.cadence === 'one_time' &&
      offer.items.every(
        (item) =>
          item.benefits.length > 0 &&
          item.benefits.every(
            (benefit) =>
              benefit.capability.behavior === 'consumable' &&
              benefit.scope === 'account',
          ),
      );
    if (prepaidPack) continue;
    offerKey = offer.offerKey;
    offerRevision = order.offerRevision;
    offerEffectiveAt = representative.effectiveAt;
    break;
  }
  const billingAccess = {
    accessRevision: lane.accessRevision,
    validBefore,
    restricted: policy.restricted,
  };
  return {
    version: PRODUCT_ACCESS_VERSION,
    accountId: context.account.publicId,
    offerKey,
    offerRevision,
    source: paid.length ? ('provider' as const) : ('default' as const),
    featureFlags: [...totals]
      .filter(([, value]) => value.behavior === 'permission')
      .map(([key, value]) => ({ key, enabled: value.quantity > 0 })),
    numericLimits: [...totals]
      .filter(([, value]) => value.behavior === 'capacity')
      .map(([key, value]) => ({ key, value: value.quantity })),
    unitGrants: [...totals]
      .filter(([, value]) => value.behavior === 'consumable')
      .map(([unitType, value]) => ({
        unitType,
        periodKey: `${lane.contextKey}-current`,
        allowance: value.quantity,
      })),
    effectiveAt: offerEffectiveAt,
    updatedAt: Math.max(
      lane.updatedAt,
      ...sources.map((source) => source.updatedAt),
    ),
    ...(lane.contextKey === 'live'
      ? { billing: { ...billingAccess, contextKey: 'live' as const } }
      : { sandbox: { ...billingAccess, contextKey: 'sandbox' as const } }),
  };
}

export const currentForAccount = internalQuery({
  args: {
    ...accountContextArgs,
    now: v.number(),
    resource: v.optional(productResourceValidator),
  },
  returns: productAccessProjectionValidator,
  handler: async (ctx, args) => {
    const context = await resolveAccountContext(ctx, args);
    if (accountBilling(context.account))
      return await sandboxProductAccess(ctx, context, args.now, args.resource);
    return projection(
      context,
      await findAccessGrant(ctx, context.environment._id, context.account._id),
      args.now,
    );
  },
});

export const ensureDefaultForAccount = internalMutation({
  args: {
    ...accountContextArgs,
    offerKey: v.string(),
    offerRevision: v.number(),
    featureFlags: v.array(productFeatureFlagValidator),
    numericLimits: v.array(productNumericLimitValidator),
    unitGrants: v.array(
      v.object({
        unitType: v.string(),
        periodKey: v.string(),
        allowance: v.number(),
      }),
    ),
    now: v.number(),
  },
  returns: productAccessProjectionValidator,
  handler: async (ctx, args) => {
    const input = defaultProductAccessGrantRequestSchema.parse({
      offerKey: args.offerKey,
      offerRevision: args.offerRevision,
      featureFlags: args.featureFlags,
      numericLimits: args.numericLimits,
      unitGrants: args.unitGrants,
    });
    const context = await resolveAccountContext(ctx, args);
    if (accountBilling(context.account))
      return await sandboxProductAccess(ctx, context, args.now);
    const existing = await findAccessGrant(
      ctx,
      context.environment._id,
      context.account._id,
    );
    // Check and insert are one transaction: concurrent reads cannot grant
    // twice, overwrite an upgrade, or reset any existing allocation counters.
    if (existing) return projection(context, existing, args.now);
    const grantId = await ctx.db.insert('accountAccessGrants', {
      ...input,
      environmentId: context.environment._id,
      accountId: context.account._id,
      source: 'default',
      updatedByUserId: context.user._id,
      effectiveAt: args.now,
      createdAt: args.now,
      updatedAt: args.now,
    });
    const grant = await ctx.db.get(grantId);
    if (!grant)
      return fail('CONFIGURATION_ERROR', 'Default access was not stored');
    // Buckets stay lazy; a pre-existing lifetime bucket retains consumption.
    return projection(context, grant, args.now);
  },
});

export const developmentGrantArgs = {
  ...accountContextArgs,
  offerKey: v.string(),
  offerRevision: v.number(),
  featureFlags: v.array(productFeatureFlagValidator),
  numericLimits: v.array(productNumericLimitValidator),
  unitGrants: v.array(developmentProductUnitGrantValidator),
  now: v.number(),
} as const;

export async function storeDevelopmentAccess(
  ctx: MutationCtx,
  args: {
    readonly environmentKey: string;
    readonly userPublicId: string;
    readonly accountPublicId: string;
    readonly membershipPublicId: string;
    readonly offerKey: string;
    readonly offerRevision: number;
    readonly featureFlags: readonly { key: string; enabled: boolean }[];
    readonly numericLimits: readonly { key: string; value: number }[];
    readonly unitGrants: readonly {
      readonly unitType: string;
      readonly allowance: number;
      readonly allocation:
        | { readonly kind: 'monthly' }
        | { readonly kind: 'fixed'; readonly key: string };
    }[];
    readonly now: number;
  },
  source: 'development_mock' | 'test_mock' = 'development_mock',
) {
  const context = await resolveAccountContext(ctx, args);
  if (accountBilling(context.account))
    return fail('FORBIDDEN', 'Provider benefits control this account access');
  const input: DevelopmentProductAccessGrantRequest =
    developmentProductAccessGrantRequestSchema.parse({
      offerKey: args.offerKey,
      offerRevision: args.offerRevision,
      featureFlags: args.featureFlags,
      numericLimits: args.numericLimits,
      unitGrants: args.unitGrants,
    });
  const existing = await findAccessGrant(
    ctx,
    context.environment._id,
    context.account._id,
  );
  if (existing?.source === 'provider')
    return fail('FORBIDDEN', 'Test access cannot replace paid provider access');
  if (existing?.source === 'test_mock' && source !== 'test_mock')
    return fail(
      'FORBIDDEN',
      'Development grants cannot remove test-workspace isolation',
    );
  const value = {
    offerKey: productAccessKeySchema.parse(input.offerKey),
    offerRevision: input.offerRevision,
    source,
    featureFlags: input.featureFlags,
    numericLimits: input.numericLimits,
    unitGrants: input.unitGrants.map((grant) => {
      const unitType = productAccessKeySchema.parse(grant.unitType);
      if (grant.allocation.kind === 'monthly') {
        // Mock checkout simulates a successful renewal every cycle. Build 4
        // must replace this with verified provider paid-through events.
        const renewal = { cadence: 'monthly' as const, anchorAt: args.now };
        return {
          unitType,
          periodKey: monthlyPeriodKey(renewal.anchorAt, args.now),
          allowance: grant.allowance,
          renewal,
        };
      }
      return {
        unitType,
        periodKey: productAccessPeriodKeySchema.parse(grant.allocation.key),
        allowance: grant.allowance,
      };
    }),
    updatedByUserId: context.user._id,
    effectiveAt: args.now,
    updatedAt: args.now,
  };
  if (existing) {
    await ctx.db.patch(existing._id, value);
  } else {
    await ctx.db.insert('accountAccessGrants', {
      environmentId: context.environment._id,
      accountId: context.account._id,
      ...value,
      createdAt: args.now,
    });
  }
  const stored = await findAccessGrant(
    ctx,
    context.environment._id,
    context.account._id,
  );
  if (!stored) {
    return fail('CONFIGURATION_ERROR', 'Product access was not stored');
  }
  return projection(context, stored, args.now);
}

export const setDevelopmentForAccount = internalMutation({
  args: developmentGrantArgs,
  returns: productAccessProjectionValidator,
  handler: async (ctx, args) => {
    if (!developmentProductAccessRouteEnabled()) {
      return fail('FORBIDDEN', 'Development product access is disabled');
    }
    const context = await resolveAccountContext(ctx, args);
    if (!context.environment.customerAuth?.developmentAutomationEnabled) {
      return fail(
        'FORBIDDEN',
        'Development product access is disabled for this environment',
      );
    }
    return await storeDevelopmentAccess(ctx, args);
  },
});
