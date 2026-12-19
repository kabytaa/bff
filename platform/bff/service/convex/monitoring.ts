import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { httpAction, internalQuery, type QueryCtx } from './_generated/server';
import { constantTimeSecretEqual } from './lib/operationsTransport';
import { getServiceVersion } from './lib/serviceMetadata';
import { customerRateLimiter } from './rateLimits';

const day = 86_400_000;
const maxRows = 400;
const windowName = v.union(
  v.literal('recent'),
  v.literal('yesterday'),
  v.literal('previous'),
);
const summary = v.object({
  start: v.number(),
  end: v.number(),
  complete: v.boolean(),
  signups: v.number(),
  active: v.number(),
  outcomes: v.number(),
  customersWithOutcome: v.number(),
  firstOutcomes: v.union(v.number(), v.null()),
  errors: v.number(),
  payments: v.number(),
  refunds: v.number(),
  renewals: v.number(),
  purchases: v.number(),
  changes: v.number(),
  accessPending: v.number(),
  paymentReview: v.boolean(),
  supportReview: v.boolean(),
  lastEvent: v.union(v.number(), v.null()),
});

// Read a bounded set of payments by recording time. A renewal is not a new order conversion.
async function paymentCounts(
  ctx: QueryCtx,
  env: Id<'businessEnvironments'>,
  start: number,
  end: number,
  development: boolean,
) {
  const rows = await ctx.db
    .query('accountPayments')
    .withIndex('by_creation_time', (q) =>
      q.gte('_creationTime', start).lt('_creationTime', end),
    )
    .take(maxRows + 1);
  const counts = {
    payments: 0,
    purchases: 0,
    changes: 0,
    renewals: 0,
    accessPending: 0,
  };
  const seen = new Set<string>();
  let complete = rows.length <= maxRows;
  for (const p of rows.slice(0, maxRows)) {
    if (
      p.environmentId !== env ||
      p.contextKey !== (development ? 'sandbox' : 'live') ||
      p.binding.provider.mode !== p.contextKey ||
      p.state !== 'collected'
    )
      continue;
    if (p.providerEventId) {
      const event = await ctx.db.get(p.providerEventId);
      if (!event || event.environmentId !== env || event.traffic !== 'platform')
        continue;
    }
    const account = await ctx.db.get(p.accountId);
    const owner =
      account && account.environmentId === env
        ? await ctx.db.get(account.ownerUserId)
        : null;
    if (!owner || owner.environmentId !== env) {
      complete = false;
      continue;
    }
    if (!development && owner.isTestUser) continue;
    counts.payments++;
    if (!p.allocations.length) counts.accessPending++;
    for (const a of p.allocations) {
      if (seen.has(a.orderId)) continue;
      if (seen.size >= maxRows) {
        complete = false;
        break;
      }
      seen.add(a.orderId);
      const order = await ctx.db.get(a.orderId);
      if (
        !order ||
        order.environmentId !== env ||
        order.accountId !== p.accountId ||
        order.contextKey !== p.contextKey
      ) {
        complete = false;
        continue;
      }
      if (order.state !== 'fulfilled') counts.accessPending++;
      else if (order.kind === 'renewal') counts.renewals++;
      else if (order.kind === 'subscription_change') counts.changes++;
      else counts.purchases++;
    }
  }
  return { counts, complete };
}

// Count verified approvals by observation day, including refunds of older
// purchases. Redeliveries of the same adjustment are one observation.
async function refunds(
  ctx: QueryCtx,
  environmentId: Id<'businessEnvironments'>,
  start: number,
  end: number,
  development: boolean,
) {
  const events = await ctx.db
    .query('paymentProviderEvents')
    .withIndex('by_creation_time', (q) =>
      q.gte('_creationTime', start).lt('_creationTime', end),
    )
    .take(maxRows + 1);
  const approved = new Set<string>();
  let complete = events.length <= maxRows;
  for (const event of events.slice(0, maxRows)) {
    if (
      event.environmentId !== environmentId ||
      event.traffic !== 'platform' ||
      event.provider.mode !== (development ? 'sandbox' : 'live') ||
      !['adjustment.created', 'adjustment.updated'].includes(event.kind) ||
      !event.paymentId
    )
      continue;
    const payment = await ctx.db.get(event.paymentId);
    if (
      !payment ||
      payment.environmentId !== environmentId ||
      payment.binding.provider.connectionKey !== event.provider.connectionKey ||
      payment.contextKey !== event.provider.mode
    ) {
      complete = false;
      continue;
    }
    const evidence = payment.adjustmentEvidence?.find(
      (a) => a.providerAdjustmentId === event.providerObjectId,
    );
    if (
      evidence?.action !== 'refund' ||
      evidence.state !== 'approved' ||
      evidence.observedAt < start ||
      evidence.observedAt >= end
    )
      continue;
    const account = await ctx.db.get(payment.accountId);
    const owner =
      account?.environmentId === environmentId
        ? await ctx.db.get(account.ownerUserId)
        : null;
    if (!owner || owner.environmentId !== environmentId) {
      complete = false;
      continue;
    }
    if (development || !owner.isTestUser)
      approved.add(payment._id + ':' + evidence.providerAdjustmentId);
  }
  return { count: approved.size, complete };
}

async function overdue(
  ctx: QueryCtx,
  environmentId: Id<'businessEnvironments'>,
  now: number,
  development: boolean,
) {
  const cutoff = now - 15 * 60_000;
  const paymentChecks = await Promise.all(
    (['received', 'processing', 'unmatched', 'review'] as const).map(
      async (state) => {
        const candidates = await ctx.db
          .query('paymentProviderEvents')
          .withIndex('by_environment_traffic_state_next_attempt', (q) =>
            q
              .eq('environmentId', environmentId)
              .eq('traffic', 'platform')
              .eq('state', state)
              .lte('nextAttemptAt', now),
          )
          .take(20);
        return candidates.some(
          (p) =>
            p.provider.mode === (development ? 'sandbox' : 'live') &&
            p.updatedAt < cutoff,
        );
      },
    ),
  );
  const supportChecks = await Promise.all(
    (['queued', 'dispatching', 'failed', 'uncertain', 'bounced'] as const).map(
      async (state) => {
        const messages = await ctx.db
          .query('emailDeliveries')
          .withIndex('by_environment_state_updated_at', (q) =>
            q
              .eq('environmentId', environmentId)
              .eq('state', state)
              .lt('updatedAt', cutoff),
          )
          .take(20);
        return messages.some((m) => !m.mocked && (m.nextAttemptAt ?? 0) <= now);
      },
    ),
  );
  return {
    paymentReview: paymentChecks.some(Boolean),
    supportReview: supportChecks.some(Boolean),
  };
}

const excludedReason =
  /^(?:FORBIDDEN|UNAUTHORIZED|VALIDATION_ERROR|RATE_LIMITED|ACCESS_DENIED|LIMIT_REACHED|NOT_FOUND)$/u;
export const readSummary = internalQuery({
  args: {
    environmentKey: v.string(),
    period: windowName,
    successKey: v.string(),
    failureKey: v.string(),
  },
  returns: v.union(v.null(), summary),
  handler: async (ctx, { environmentKey, period, successKey, failureKey }) => {
    const business = await ctx.db
      .query('businessEnvironments')
      .withIndex('by_key', (q) => q.eq('key', environmentKey))
      .unique();
    if (!business?.operatorWork?.enabled) return null;
    const kpis = business.operatorWork.kpis ?? [];
    const outcomes = kpis.find(
      (k) => k.key === successKey && k.measure === 'event_count',
    )?.eventNames;
    const failures = kpis.find(
      (k) => k.key === failureKey && k.measure === 'event_count',
    )?.eventNames;
    const activity = kpis.find(
      (k) => k.measure === 'active_customers',
    )?.eventNames;
    if (!outcomes?.length || !failures?.length || !activity?.length)
      return null;
    const env = business._id;
    const development = environmentKey.endsWith('-development');
    const now = Date.now();
    const end =
      period === 'recent'
        ? now
        : Math.floor(now / day) * day - (period === 'previous' ? day : 0);
    const start = end - (period === 'recent' ? 15 * 60_000 : day);
    const [events, users, billing, delivery, latest, adjustments] =
      await Promise.all([
        ctx.db
          .query('businessEvents')
          .withIndex('by_environment_occurred_at', (q) =>
            q
              .eq('environmentId', env)
              .gte('occurredAt', start)
              .lt('occurredAt', end),
          )
          .take(maxRows + 1),
        ctx.db
          .query('businessUsers')
          .withIndex('by_environment', (q) =>
            q
              .eq('environmentId', env)
              .gte('_creationTime', start)
              .lt('_creationTime', end),
          )
          .take(maxRows + 1),
        paymentCounts(ctx, env, start, end, development),
        overdue(ctx, env, now, development),
        ctx.db
          .query('businessEvents')
          .withIndex('by_environment_occurred_at', (q) =>
            q.eq('environmentId', env).lt('occurredAt', end),
          )
          .order('desc')
          .first(),
        refunds(ctx, env, start, end, development),
      ]);
    const active = new Set<Id<'businessUsers'>>();
    const successful = new Set<Id<'businessUsers'>>();
    const people = new Map<Id<'businessUsers'>, Doc<'businessUsers'> | null>();
    let outcomeCount = 0,
      errors = 0;
    let complete =
      events.length <= maxRows &&
      users.length <= maxRows &&
      billing.complete &&
      adjustments.complete;
    for (const event of events.slice(0, maxRows)) {
      if (!event.userId) continue;
      if (!people.has(event.userId))
        people.set(event.userId, await ctx.db.get(event.userId));
      const user = people.get(event.userId);
      if (!user || user.environmentId !== env) {
        complete = false;
        continue;
      }
      if (!development && user.isTestUser) continue;
      if (activity.includes(event.name)) active.add(event.userId);
      if (outcomes.includes(event.name)) {
        outcomeCount++;
        successful.add(event.userId);
      }
      if (
        failures.includes(event.name) &&
        !excludedReason.test(String(event.properties.reason))
      )
        errors++;
    }
    // A long history is unknown, never evidence of a first conversion.
    let firstOutcomes: number | null =
      period === 'recent' || successful.size > 50 ? null : 0;
    if (firstOutcomes !== null) {
      for (const id of successful) {
        const prior = await ctx.db
          .query('businessEvents')
          .withIndex('by_environment_user_occurred_at', (q) =>
            q.eq('environmentId', env).eq('userId', id).lt('occurredAt', start),
          )
          .order('desc')
          .take(21);
        if (prior.some((e) => outcomes.includes(e.name))) continue;
        if (prior.length > 20) {
          firstOutcomes = null;
          break;
        }
        firstOutcomes++;
      }
    }
    return {
      start,
      end,
      complete,
      signups: users.filter((u) => development || !u.isTestUser).length,
      active: active.size,
      outcomes: outcomeCount,
      customersWithOutcome: successful.size,
      firstOutcomes,
      errors,
      ...billing.counts,
      refunds: adjustments.count,
      ...delivery,
      lastEvent: latest?.occurredAt ?? null,
    };
  },
});

function scope(key: string) {
  try {
    if (!/^[a-z0-9-]{1,60}-(development|production)$/u.test(key)) return;
    const entry = JSON.parse(process.env.BFF_MONITORING_SECRETS_JSON ?? '{}')[
      key
    ];
    if (
      typeof entry?.token === 'string' &&
      entry.token.length >= 32 &&
      typeof entry.successKey === 'string' &&
      typeof entry.failureKey === 'string'
    )
      return entry as { token: string; successKey: string; failureKey: string };
  } catch {
    /* Unconfigured deployments stay closed. */
  }
}

export const monitoringReport = httpAction(async (ctx, request) => {
  const params = new URL(request.url).searchParams;
  const environmentKey = params.get('environment') ?? '';
  const config = scope(environmentKey);
  const error = (status: number) =>
    new Response(null, { status, headers: { 'cache-control': 'no-store' } });
  if (
    !config ||
    !(await constantTimeSecretEqual(
      'Bearer ' + config.token,
      request.headers.get('authorization') ?? '',
    ))
  )
    return error(403);
  const period = params.get('period');
  if (
    (period !== 'yesterday' && period !== 'previous' && period !== 'recent') ||
    params.size !== 2
  )
    return error(400);
  if (
    !(
      await customerRateLimiter.limit(ctx, 'monitoringRead', {
        key: environmentKey,
      })
    ).ok
  )
    return error(429);
  const { successKey, failureKey } = config;
  const result = await ctx.runQuery(internal.monitoring.readSummary, {
    environmentKey,
    period,
    successKey,
    failureKey,
  });
  if (!result) return error(503);
  return Response.json(
    { environmentKey, release: getServiceVersion(), ...result },
    { headers: { 'cache-control': 'no-store' } },
  );
});
