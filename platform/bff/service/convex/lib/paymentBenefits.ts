import { accountBilling } from './paymentConfiguration';
import { queryMemberships } from './membershipStorage';
import { MAX_ACCOUNT_SEAT_LIMIT } from '@bff/contracts';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './errors';
import { effectiveSourcesDuringRenewalGrace } from './paymentGrace';
import {
  periodicBenefitIncrease,
  subscriptionCapabilities,
} from './subscriptionChanges';

type Benefit = Doc<'accountBenefits'>;
export type BenefitScope = Benefit['scope'];
export type BillingBenefitScope = Pick<
  Benefit,
  'environmentId' | 'accountId' | 'contextKey'
>;
type Reservation = Extract<
  Doc<'accountBenefitTransactions'>,
  { recordType: 'reservation' }
>;
const MAX_SOURCES = 256;
const MAX_ALLOCATIONS = 8;

function integer(value: number, name: string, positive = false): number {
  if (!Number.isSafeInteger(value) || value < (positive ? 1 : 0)) {
    fail('VALIDATION_ERROR', `Invalid ${name}`);
  }
  return value;
}

export function benefitScopeKey(scope: BenefitScope): string {
  return scope.kind === 'account'
    ? 'account'
    : JSON.stringify(['resource', scope.resourceKind, scope.resourceKey]);
}
function sameScope(
  row: BillingBenefitScope,
  scope: BillingBenefitScope,
): boolean {
  return (
    row.environmentId === scope.environmentId &&
    row.accountId === scope.accountId &&
    row.contextKey === scope.contextKey
  );
}
function applicable(row: Benefit, now: number): boolean {
  return (
    row.effectiveAt <= now &&
    (row.expiresAt === undefined || now < row.expiresAt)
  );
}
async function accountFor(
  ctx: MutationCtx | QueryCtx,
  scope: BillingBenefitScope,
) {
  const account = await ctx.db.get(scope.accountId);
  if (
    !account ||
    account.environmentId !== scope.environmentId ||
    accountBilling(account)?.contextKey !== scope.contextKey
  ) {
    return fail('FORBIDDEN', 'The billing account context is unavailable');
  }
  return account;
}
async function sourcesFor(
  ctx: MutationCtx | QueryCtx,
  scope: BillingBenefitScope,
  resource: BenefitScope,
) {
  const sources = await ctx.db
    .query('accountBenefits')
    .withIndex('by_environment_account_context_scope_effective_at', (q) =>
      q
        .eq('environmentId', scope.environmentId)
        .eq('accountId', scope.accountId)
        .eq('contextKey', scope.contextKey)
        .eq('scopeKey', benefitScopeKey(resource)),
    )
    .take(MAX_SOURCES + 1);
  if (sources.length > MAX_SOURCES)
    fail('CONFIGURATION_ERROR', 'Benefit source review is required');
  for (const source of sources) {
    if (benefitScopeKey(source.scope) !== source.scopeKey)
      fail('CONFIGURATION_ERROR', 'Benefit scope is inconsistent');
    integer(source.quantity, 'source quantity');
    if (source.capability.behavior === 'consumable') {
      if (!source.counters)
        fail('CONFIGURATION_ERROR', 'Consumable counters are missing');
      integer(source.counters.consumed, 'consumed units');
      integer(source.counters.reserved, 'reserved units');
      if (source.counters.consumed + source.counters.reserved > source.quantity)
        fail('CONFIGURATION_ERROR', 'Benefit counters exceed allocation');
    } else if (source.counters)
      fail('CONFIGURATION_ERROR', 'Only consumables may have counters');
  }
  return sources;
}
/** Free/default allocations are fallback for each capability, never an additive base. */
function effectiveSources(sources: Benefit[], now: number): Benefit[] {
  const active = sources.filter((source) => applicable(source, now));
  const fundedKeys = new Set(
    active
      .filter((source) => source.source.kind === 'order')
      .map((source) => source.capability.key),
  );
  return active.filter(
    (source) =>
      source.source.kind !== 'legacy_default' ||
      !fundedKeys.has(source.capability.key),
  );
}
/** Reads source authority for one requested scope, including account-wide coverage. */
export async function readApplicableBenefitSources(
  ctx: QueryCtx | MutationCtx,
  args: BillingBenefitScope & { scope: BenefitScope; now: number },
) {
  await accountFor(ctx, args);
  const exact = await sourcesFor(ctx, args, args.scope);
  const all =
    args.scope.kind === 'account'
      ? exact
      : [...(await sourcesFor(ctx, args, { kind: 'account' })), ...exact];
  const withGrace = await effectiveSourcesDuringRenewalGrace(ctx, args, all);
  const effective = effectiveSources(withGrace, args.now);
  // Resource-specific limits/permissions answer this resource. Composition within
  // each scope remains sum-only; an Event Pass never adds Free's card limit.
  const specific = new Set(
    effective
      .filter(
        (source) =>
          source.scope.kind === 'resource' &&
          source.capability.behavior !== 'consumable',
      )
      .map((source) => source.capability.key),
  );
  const sources = effective.filter(
    (source) =>
      source.scope.kind !== 'account' ||
      source.capability.behavior === 'consumable' ||
      !specific.has(source.capability.key),
  );
  const boundaries = withGrace
    .flatMap((source) => [
      source.effectiveAt,
      ...(source.expiresAt === undefined ? [] : [source.expiresAt]),
    ])
    .filter((time) => time > args.now);
  return { sources, validBefore: Math.min(args.now + 60_000, ...boundaries) };
}

export async function sandboxAccountPolicy(
  ctx: QueryCtx | MutationCtx,
  args: BillingBenefitScope & { now: number },
) {
  const account = await accountFor(ctx, args);
  const { sources } = await readApplicableBenefitSources(ctx, {
    ...args,
    scope: { kind: 'account' },
  });
  const seats = sources.filter(
    (source) => source.capability.key === 'collaboration_seats',
  );
  if (seats.some((source) => source.capability.behavior !== 'capacity'))
    return fail('CONFIGURATION_ERROR', 'Seat capability must be capacity');
  const seatLimit = seats.length
    ? seats.reduce((sum, source) => sum + source.quantity, 0)
    : 1;
  if (
    !Number.isSafeInteger(seatLimit) ||
    seatLimit < 1 ||
    seatLimit > MAX_ACCOUNT_SEAT_LIMIT
  )
    return fail('CONFIGURATION_ERROR', 'Invalid effective seat limit');
  const team = sources.filter(
    (source) => source.capability.key === 'team_access',
  );
  if (team.some((source) => source.capability.behavior !== 'permission'))
    return fail('CONFIGURATION_ERROR', 'Team capability must be permission');
  const teamEnabled = team.some((source) => source.quantity > 0);
  return {
    seatLimit,
    adminRoleEnabled: teamEnabled,
    memberInvitationsEnabled: teamEnabled,
    restricted: account.activeMembershipCount > seatLimit,
  };
}

export function benefitScopeFromKey(scopeKey: string): BenefitScope {
  if (scopeKey === 'account') return { kind: 'account' };
  try {
    const value: unknown = JSON.parse(scopeKey);
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      value[0] === 'resource' &&
      typeof value[1] === 'string' &&
      typeof value[2] === 'string' &&
      value[1] &&
      value[2]
    )
      return {
        kind: 'resource',
        resourceKind: value[1],
        resourceKey: value[2],
      };
  } catch {
    /* Invalid persisted scope fails closed below. */
  }
  return fail('CONFIGURATION_ERROR', 'The pinned resource scope is invalid');
}

async function advanceRevision(
  ctx: MutationCtx,
  scope: BillingBenefitScope,
  now: number,
) {
  const account = await accountFor(ctx, scope);
  const billing = accountBilling(account)!;
  const revision = {
    accessRevision: integer(billing.accessRevision + 1, 'access revision'),
    updatedAt: now,
  };
  await ctx.db.patch(
    account._id,
    billing.contextKey === 'live'
      ? { liveBilling: { ...billing, ...revision } }
      : { sandboxBilling: { ...billing, ...revision } },
  );
}

/** Rebuilds one exact scope; callers must not use this projection to spend units. */
export async function rebuildBenefitSummary(
  ctx: MutationCtx,
  args: BillingBenefitScope & { scope: BenefitScope; now: number },
) {
  integer(args.now, 'time');
  const account = await accountFor(ctx, args);
  const sources = await effectiveSourcesDuringRenewalGrace(
    ctx,
    args,
    await sourcesFor(ctx, args, args.scope),
  );
  const totals = new Map<
    string,
    { capability: Benefit['capability']; quantity: number }
  >();
  for (const source of effectiveSources(sources, args.now)) {
    const prior = totals.get(source.capability.key);
    if (prior && prior.capability.behavior !== source.capability.behavior)
      fail('CONFIGURATION_ERROR', 'Capability behavior conflicts');
    const quantity =
      source.capability.behavior === 'consumable'
        ? source.quantity -
          source.counters!.consumed -
          source.counters!.reserved
        : source.quantity;
    totals.set(source.capability.key, {
      capability: source.capability,
      quantity: integer((prior?.quantity ?? 0) + quantity, 'summary quantity'),
    });
  }
  const boundaries = sources
    .flatMap((source) => [
      source.effectiveAt,
      ...(source.expiresAt === undefined ? [] : [source.expiresAt]),
    ])
    .filter((time) => time > args.now);
  const scopeKey = benefitScopeKey(args.scope);
  const existing = await ctx.db
    .query('accountBenefitSummary')
    .withIndex('by_environment_account_context_scope', (q) =>
      q
        .eq('environmentId', args.environmentId)
        .eq('accountId', args.accountId)
        .eq('contextKey', args.contextKey)
        .eq('scopeKey', scopeKey),
    )
    .unique();
  const value = {
    environmentId: args.environmentId,
    accountId: args.accountId,
    contextKey: args.contextKey,
    scope: args.scope,
    scopeKey,
    sourceRevision: accountBilling(account)!.accessRevision,
    asOf: args.now,
    validBefore: boundaries.length ? Math.min(...boundaries) : undefined,
    totals: [...totals.values()].sort((a, b) =>
      a.capability.key.localeCompare(b.capability.key),
    ),
    updatedAt: args.now,
  };
  if (existing) {
    await ctx.db.patch(existing._id, value);
    return existing._id;
  }
  return await ctx.db.insert('accountBenefitSummary', {
    ...value,
    createdAt: args.now,
  });
}

async function recordEffect(
  ctx: MutationCtx,
  scope: BillingBenefitScope,
  args: {
    effectKey: string;
    benefitId: Id<'accountBenefits'>;
    reservationId?: Id<'accountBenefitTransactions'>;
    kind: 'grant' | 'reserve' | 'commit' | 'release';
    availableDelta: number;
    reservedDelta: number;
    consumedDelta: number;
    now: number;
    occurredAt?: number;
  },
) {
  const existing = await ctx.db
    .query('accountBenefitTransactions')
    .withIndex('by_environment_account_context_type_effect_key', (q) =>
      q
        .eq('environmentId', scope.environmentId)
        .eq('accountId', scope.accountId)
        .eq('contextKey', scope.contextKey)
        .eq('recordType', 'effect')
        .eq('effectKey', args.effectKey),
    )
    .unique();
  if (existing)
    fail(
      'CONFIGURATION_ERROR',
      'Accounting effect already exists outside its transition',
    );
  return await ctx.db.insert('accountBenefitTransactions', {
    ...scope,
    recordType: 'effect',
    effectKey: args.effectKey,
    benefitId: args.benefitId,
    ...(args.reservationId ? { reservationId: args.reservationId } : {}),
    kind: args.kind,
    availableDelta: args.availableDelta,
    reservedDelta: args.reservedDelta,
    consumedDelta: args.consumedDelta,
    occurredAt: args.occurredAt ?? args.now,
    createdAt: args.now,
    updatedAt: args.now,
  });
}

/** Call only after verified settlement, in the same mutation as order fulfillment. */
export async function grantOrderBenefits(
  ctx: MutationCtx,
  args: {
    orderId: Id<'accountOrders'>;
    occurrenceKey: string;
    effectiveAt: number;
    fundedPeriodEndAt?: number;
    now: number;
  },
) {
  integer(args.effectiveAt, 'effective time');
  integer(args.now, 'time');
  if (!args.occurrenceKey || args.occurrenceKey.length > 128)
    fail('VALIDATION_ERROR', 'Invalid funding occurrence');
  const order = await ctx.db.get(args.orderId);
  if (!order || order.funding.state !== 'collected')
    return fail('FORBIDDEN', 'Verified collected funding is required');
  const scope: BillingBenefitScope = {
    environmentId: order.environmentId,
    accountId: order.accountId,
    contextKey: order.contextKey,
  };
  await accountFor(ctx, scope);
  const payment = await ctx.db.get(order.funding.paymentId);
  if (
    !payment ||
    !sameScope(payment, scope) ||
    payment.state !== 'collected' ||
    !payment.allocations.some((allocation) => allocation.orderId === order._id)
  )
    fail('FORBIDDEN', 'Funding does not cover this order');
  const allocations = payment.allocations.filter(
    (allocation) => allocation.orderId === order._id,
  );
  if (
    allocations.length !== 1 ||
    payment.allocations.length > 8 ||
    payment.money.currency !== order.money.currency ||
    integer(allocations[0]!.allocatedMinor, 'allocated amount') !==
      integer(order.money.totalMinor, 'order total', true) ||
    payment.providerOccurredAt !== order.funding.providerOccurredAt
  )
    fail('FORBIDDEN', 'Funding does not cover this order');
  if (!order.items.length || order.items.length > 8)
    fail('VALIDATION_ERROR', 'Invalid order items');
  const ids: Id<'accountBenefits'>[] = [];
  const scopes = new Map<string, BenefitScope>();
  const itemKeys = new Set<string>();
  let changed = false;
  for (const item of order.items) {
    if (itemKeys.has(item.itemKey) || item.benefits.length > 12)
      fail('VALIDATION_ERROR', 'Invalid accepted item benefits');
    itemKeys.add(item.itemKey);
    integer(item.quantity, 'item quantity', true);
    for (const [index, spec] of item.benefits.entries()) {
      const effectiveAt =
        spec.interval.kind === 'funded_period'
          ? args.effectiveAt
          : integer(order.funding.providerOccurredAt, 'funded occurrence time');
      const quantity = integer(
        integer(spec.quantity, 'benefit quantity') * item.quantity,
        'granted quantity',
      );
      const resource: BenefitScope =
        spec.scope === 'account' ? { kind: 'account' } : item.scope;
      if (spec.scope === 'selected_resource' && resource.kind !== 'resource')
        fail('VALIDATION_ERROR', 'An exact resource is required');
      const expiresAt =
        spec.interval.kind === 'persistent'
          ? undefined
          : spec.interval.kind === 'fixed_days'
            ? integer(
                effectiveAt +
                  integer(spec.interval.days, 'days', true) * 86_400_000,
                'expiry',
              )
            : args.fundedPeriodEndAt;
      if (
        spec.interval.kind !== 'persistent' &&
        (expiresAt === undefined || integer(expiresAt, 'expiry') <= effectiveAt)
      )
        fail('VALIDATION_ERROR', 'A funded benefit interval is required');
      const effectKey = JSON.stringify([
        'initial-order',
        order._id,
        item.itemKey,
        index,
      ]);
      const existing = await ctx.db
        .query('accountBenefits')
        .withIndex('by_environment_account_context_effect_key', (q) =>
          q
            .eq('environmentId', scope.environmentId)
            .eq('accountId', scope.accountId)
            .eq('contextKey', scope.contextKey)
            .eq('effectKey', effectKey),
        )
        .unique();
      const source = {
        kind: 'order' as const,
        orderId: order._id,
        itemKey: item.itemKey,
        occurrenceKey: args.occurrenceKey,
      };
      const value = {
        ...scope,
        effectKey,
        capability: spec.capability,
        scope: resource,
        scopeKey: benefitScopeKey(resource),
        quantity,
        source,
        effectiveAt,
        ...(expiresAt === undefined ? {} : { expiresAt }),
        priority: 0,
      };
      if (existing) {
        if (
          existing.quantity !== quantity ||
          existing.effectiveAt !== effectiveAt ||
          existing.expiresAt !== expiresAt ||
          JSON.stringify(existing.capability) !==
            JSON.stringify(spec.capability) ||
          existing.scopeKey !== value.scopeKey ||
          existing.source.kind !== 'order' ||
          existing.source.orderId !== order._id ||
          existing.source.occurrenceKey !== args.occurrenceKey ||
          existing.source.itemKey !== item.itemKey
        )
          fail('CONFLICT', 'Grant replay changed its accepted inputs');
        ids.push(existing._id);
        continue;
      }
      const id = await ctx.db.insert('accountBenefits', {
        ...value,
        ...(spec.capability.behavior === 'consumable'
          ? { counters: { consumed: 0, reserved: 0 } }
          : {}),
        createdAt: args.now,
        updatedAt: args.now,
      });
      ids.push(id);
      changed = true;
      scopes.set(value.scopeKey, resource);
      await recordEffect(ctx, scope, {
        effectKey: JSON.stringify(['grant', effectKey]),
        benefitId: id,
        kind: 'grant',
        occurredAt: effectiveAt,
        availableDelta: quantity,
        reservedDelta: 0,
        consumedDelta: 0,
        now: args.now,
      });
    }
  }
  if (changed) {
    await advanceRevision(ctx, scope, args.now);
    for (const resource of scopes.values())
      await rebuildBenefitSummary(ctx, {
        ...scope,
        scope: resource,
        now: args.now,
      });
  }
  return ids;
}

/** Replace the funded subscription's reusable rights and add only verified incremental units. */
export async function grantSubscriptionChangeBenefits(
  ctx: MutationCtx,
  subscription: Doc<'accountSubscriptions'>,
  order: Doc<'accountOrders'>,
  effectiveAt: number,
  now: number,
) {
  const { environmentId, accountId, contextKey, periodStartAt, paidThroughAt } =
    subscription;
  const scope = { environmentId, accountId, contextKey };
  const resource = { kind: 'account' } as const;
  if (
    order.subscriptionId !== subscription._id ||
    !sameScope(order, scope) ||
    order.kind !== 'subscription_change' ||
    order.state !== 'fulfilled' ||
    order.subscriptionChange?.mode === 'at_renewal' ||
    !['collected', 'no_charge', 'deferred'].includes(order.funding.state) ||
    !order.fulfillmentKey ||
    effectiveAt < periodStartAt ||
    effectiveAt >= paidThroughAt
  )
    fail('CONFLICT', 'Subscription change funding or scope is invalid');

  const before = subscriptionCapabilities(subscription.effectiveItems);
  const after = subscriptionCapabilities(order.items);
  const active = (await sourcesFor(ctx, scope, resource)).filter((source) =>
    applicable(source, effectiveAt),
  );
  for (const source of active) {
    if (
      source.capability.behavior === 'consumable' ||
      source.source.kind !== 'order'
    )
      continue;
    const owner = await ctx.db.get(source.source.orderId);
    if (owner?.subscriptionId !== subscription._id || !sameScope(owner, scope))
      continue;
    await ctx.db.patch(source._id, { expiresAt: effectiveAt, updatedAt: now });
  }

  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const prior = before.get(key);
    const target = after.get(key);
    const capability = (target ?? prior)!.capability;
    const consumable = capability.behavior === 'consumable';
    const quantity = consumable
      ? periodicBenefitIncrease(
          prior?.quantity ?? 0,
          target?.quantity ?? 0,
          periodStartAt,
          paidThroughAt,
          effectiveAt,
        )
      : (target?.quantity ?? 0);
    if (consumable && quantity === 0) continue;
    const effectKey = JSON.stringify(['subscription-change', order._id, key]);
    const existing = await ctx.db
      .query('accountBenefits')
      .withIndex('by_environment_account_context_effect_key', (q) =>
        q
          .eq('environmentId', environmentId)
          .eq('accountId', accountId)
          .eq('contextKey', contextKey)
          .eq('effectKey', effectKey),
      )
      .unique();
    if (existing)
      fail('CONFLICT', 'Subscription change was previously applied');
    const item = order.items.find((candidate) =>
      candidate.benefits.some((spec) => spec.capability.key === key),
    );
    const benefitId = await ctx.db.insert('accountBenefits', {
      ...scope,
      effectKey,
      capability,
      scope: resource,
      scopeKey: benefitScopeKey(resource),
      quantity,
      source: {
        kind: 'order',
        orderId: order._id,
        itemKey: item?.itemKey ?? 'removed',
        occurrenceKey: order.fulfillmentKey,
      },
      effectiveAt,
      expiresAt: paidThroughAt,
      priority: 0,
      ...(consumable ? { counters: { consumed: 0, reserved: 0 } } : {}),
      createdAt: now,
      updatedAt: now,
    });
    await recordEffect(ctx, scope, {
      effectKey: JSON.stringify(['grant', effectKey]),
      benefitId,
      kind: 'grant',
      availableDelta: quantity,
      reservedDelta: 0,
      consumedDelta: 0,
      occurredAt: effectiveAt,
      now,
    });
  }
  await advanceRevision(ctx, scope, now);
  await rebuildBenefitSummary(ctx, { ...scope, scope: resource, now });
}

export async function reserveBenefitUnits(
  ctx: MutationCtx,
  args: BillingBenefitScope & {
    userId: Id<'businessUsers'>;
    scope: BenefitScope;
    capabilityKey: string;
    amount: number;
    workKey: string;
    publicId: string;
    expiresAt: number;
    now: number;
  },
): Promise<Reservation> {
  integer(args.amount, 'reservation amount', true);
  integer(args.now, 'time');
  integer(args.expiresAt, 'hold expiry');
  if (!args.workKey || !args.publicId)
    fail('VALIDATION_ERROR', 'Invalid reservation request');
  const billing: BillingBenefitScope = {
    environmentId: args.environmentId,
    accountId: args.accountId,
    contextKey: args.contextKey,
  };
  await accountFor(ctx, billing);
  const scopeKey = benefitScopeKey(args.scope);
  const fingerprint = JSON.stringify([
    args.userId,
    scopeKey,
    args.capabilityKey,
    args.amount,
  ]);
  const existing = await ctx.db
    .query('accountBenefitTransactions')
    .withIndex('by_environment_account_context_type_work_key', (q) =>
      q
        .eq('environmentId', args.environmentId)
        .eq('accountId', args.accountId)
        .eq('contextKey', args.contextKey)
        .eq('recordType', 'reservation')
        .eq('workKey', args.workKey),
    )
    .unique();
  if (existing) {
    if (
      existing.recordType !== 'reservation' ||
      existing.fingerprint !== fingerprint
    )
      return fail('CONFLICT', 'Work identity was reused with changed inputs');
    if (existing.state === 'reserved' && existing.expiresAt <= args.now)
      return await transitionReservation(ctx, existing, 'expired', args.now);
    return existing;
  }
  if (args.expiresAt <= args.now)
    fail('VALIDATION_ERROR', 'The hold must expire in the future');
  const user = await ctx.db.get(args.userId);
  const membership = await (
    await queryMemberships(ctx, args.environmentId)
  )
    .withIndex('by_environment_account_user', (q) =>
      q
        .eq('environmentId', args.environmentId)
        .eq('accountId', args.accountId)
        .eq('userId', args.userId),
    )
    .unique();
  if (!user || user.environmentId !== args.environmentId || !membership)
    fail('FORBIDDEN', 'Current account membership is required');
  const collision = await ctx.db
    .query('accountBenefitTransactions')
    .withIndex('by_environment_type_public_id', (q) =>
      q
        .eq('environmentId', args.environmentId)
        .eq('recordType', 'reservation')
        .eq('publicId', args.publicId),
    )
    .unique();
  if (collision) fail('CONFLICT', 'Reservation identity already exists');
  const sources = (
    await readApplicableBenefitSources(ctx, {
      ...billing,
      scope: args.scope,
      now: args.now,
    })
  ).sources
    .filter(
      (source) =>
        source.capability.key === args.capabilityKey &&
        source.capability.behavior === 'consumable',
    )
    .sort(
      (a, b) =>
        (a.expiresAt ?? Infinity) - (b.expiresAt ?? Infinity) ||
        a.priority - b.priority ||
        a._id.localeCompare(b._id),
    );
  let remaining = args.amount;
  let expiresAt = args.expiresAt;
  const allocations: Reservation['allocations'] = [];
  for (const source of sources) {
    const amount = Math.min(
      remaining,
      source.quantity - source.counters!.consumed - source.counters!.reserved,
    );
    if (amount <= 0) continue;
    allocations.push({ benefitId: source._id, amount });
    remaining -= amount;
    expiresAt = Math.min(expiresAt, source.expiresAt ?? Infinity);
    if (!remaining) break;
  }
  if (remaining)
    fail('UNIT_EXHAUSTED', 'The scoped unit allowance is exhausted');
  if (allocations.length > MAX_ALLOCATIONS)
    fail('CONFIGURATION_ERROR', 'Too many sources for one reservation');
  const id = await ctx.db.insert('accountBenefitTransactions', {
    ...billing,
    recordType: 'reservation',
    publicId: args.publicId,
    userId: args.userId,
    workKey: args.workKey,
    fingerprint,
    scopeKey,
    capabilityKey: args.capabilityKey,
    state: 'reserved',
    allocations,
    expiresAt,
    createdAt: args.now,
    updatedAt: args.now,
  });
  for (const allocation of allocations) {
    const source = sources.find(
      (source) => source._id === allocation.benefitId,
    )!;
    await ctx.db.patch(source._id, {
      counters: {
        ...source.counters!,
        reserved: source.counters!.reserved + allocation.amount,
      },
      updatedAt: args.now,
    });
    await recordEffect(ctx, billing, {
      effectKey: JSON.stringify(['reserve', id, source._id]),
      benefitId: source._id,
      reservationId: id,
      kind: 'reserve',
      availableDelta: -allocation.amount,
      reservedDelta: allocation.amount,
      consumedDelta: 0,
      now: args.now,
    });
  }
  await advanceRevision(ctx, billing, args.now);
  for (const resource of new Map(
    sources
      .filter((source) =>
        allocations.some((allocation) => allocation.benefitId === source._id),
      )
      .map((source) => [source.scopeKey, source.scope]),
  ).values())
    await rebuildBenefitSummary(ctx, {
      ...billing,
      scope: resource,
      now: args.now,
    });
  const saved = await ctx.db.get(id);
  if (!saved || saved.recordType !== 'reservation')
    return fail('CONFIGURATION_ERROR', 'Reservation disappeared');
  return saved;
}

async function transitionReservation(
  ctx: MutationCtx,
  reservation: Reservation,
  target: 'committed' | 'released' | 'expired',
  now: number,
): Promise<Reservation> {
  if (reservation.state !== 'reserved') return reservation;
  if (
    !reservation.allocations.length ||
    reservation.allocations.length > MAX_ALLOCATIONS
  )
    fail('CONFIGURATION_ERROR', 'Invalid pinned allocations');
  const sources: Benefit[] = [];
  const seen = new Set<string>();
  for (const allocation of reservation.allocations) {
    const source = await ctx.db.get(allocation.benefitId);
    if (
      !source ||
      seen.has(source._id) ||
      !sameScope(source, reservation) ||
      (source.scopeKey !== reservation.scopeKey &&
        source.scopeKey !== 'account') ||
      benefitScopeKey(source.scope) !== source.scopeKey ||
      source.capability.key !== reservation.capabilityKey ||
      source.capability.behavior !== 'consumable' ||
      !source.counters ||
      source.counters.reserved <
        integer(allocation.amount, 'pinned amount', true)
    )
      fail('CONFIGURATION_ERROR', 'Pinned benefit allocation is inconsistent');
    seen.add(source._id);
    sources.push(source);
  }
  const state =
    target === 'committed' &&
    (reservation.expiresAt <= now ||
      sources.some((source) => !applicable(source, now)))
      ? 'expired'
      : target;
  for (const [index, source] of sources.entries()) {
    const amount = reservation.allocations[index]!.amount;
    const committed = state === 'committed';
    await ctx.db.patch(source._id, {
      counters: {
        reserved: source.counters!.reserved - amount,
        consumed: source.counters!.consumed + (committed ? amount : 0),
      },
      updatedAt: now,
    });
    await recordEffect(
      ctx,
      {
        environmentId: reservation.environmentId,
        accountId: reservation.accountId,
        contextKey: reservation.contextKey,
      },
      {
        effectKey: JSON.stringify(['settle', reservation._id, source._id]),
        benefitId: source._id,
        reservationId: reservation._id,
        kind: committed ? 'commit' : 'release',
        availableDelta: !committed && applicable(source, now) ? amount : 0,
        reservedDelta: -amount,
        consumedDelta: committed ? amount : 0,
        now,
      },
    );
  }
  await ctx.db.patch(reservation._id, { state, updatedAt: now });
  await advanceRevision(ctx, reservation, now);
  for (const resource of new Map(
    sources.map((source) => [source.scopeKey, source.scope]),
  ).values())
    await rebuildBenefitSummary(ctx, {
      environmentId: reservation.environmentId,
      accountId: reservation.accountId,
      contextKey: reservation.contextKey,
      scope: resource,
      now,
    });
  return { ...reservation, state, updatedAt: now };
}

export async function settleBenefitReservation(
  ctx: MutationCtx,
  args: BillingBenefitScope & {
    userId: Id<'businessUsers'>;
    reservationId: Id<'accountBenefitTransactions'>;
    workKey: string;
    action: 'commit' | 'release';
    now: number;
  },
): Promise<Reservation> {
  integer(args.now, 'time');
  await accountFor(ctx, args);
  const reservation = await ctx.db.get(args.reservationId);
  if (
    !reservation ||
    reservation.recordType !== 'reservation' ||
    !sameScope(reservation, args) ||
    reservation.userId !== args.userId ||
    reservation.workKey !== args.workKey
  )
    return fail('FORBIDDEN', 'The reservation context does not match');
  return await transitionReservation(
    ctx,
    reservation,
    reservation.expiresAt <= args.now
      ? 'expired'
      : args.action === 'commit'
        ? 'committed'
        : 'released',
    args.now,
  );
}

/** Bounded internal recovery; no browser-selected context or user is trusted here. */
export async function expireBenefitReservations(
  ctx: MutationCtx,
  args: { now: number; limit?: number },
) {
  integer(args.now, 'time');
  const limit = args.limit ?? 64;
  if (!Number.isInteger(limit) || limit < 1 || limit > 256)
    fail('VALIDATION_ERROR', 'Invalid expiry batch size');
  const rows = await ctx.db
    .query('accountBenefitTransactions')
    .withIndex('by_type_state_expiry', (q) =>
      q
        .eq('recordType', 'reservation')
        .eq('state', 'reserved')
        .lte('expiresAt', args.now),
    )
    .take(limit);
  for (const row of rows) {
    if (row.recordType !== 'reservation')
      fail('CONFIGURATION_ERROR', 'Invalid expiry row');
    await transitionReservation(ctx, row, 'expired', args.now);
  }
  return rows.length;
}
