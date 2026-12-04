import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './errors';
import type { BillingBenefitScope } from './paymentBenefits';
import {
  paymentEnvironmentKey,
  type PaymentMode,
} from './paymentConfiguration';

const millisecondsPerDay = 86_400_000;
const defaultRenewalGraceDays = 3;

export function renewalGraceDays(
  override?: number,
  configured?: string,
  mode: PaymentMode = 'sandbox',
) {
  const configuredDays =
    configured ??
    process.env[`BFF_PADDLE_${mode.toUpperCase()}_RENEWAL_GRACE_DAYS`];
  if (
    override === undefined &&
    configuredDays !== undefined &&
    !/^\d{1,2}$/u.test(configuredDays)
  )
    return fail('CONFIGURATION_ERROR', 'The renewal grace duration is invalid');
  const days =
    override ??
    (configuredDays === undefined
      ? defaultRenewalGraceDays
      : Number(configuredDays));
  if (!Number.isSafeInteger(days) || days < 0 || days > 90)
    return fail('CONFIGURATION_ERROR', 'The renewal grace duration is invalid');
  return days;
}

export function calculateRenewalGraceEnd(paidThroughAt: number, days: number) {
  const deadline = paidThroughAt + millisecondsPerDay * days;
  if (!Number.isSafeInteger(deadline) || deadline < paidThroughAt)
    return fail('CONFIGURATION_ERROR', 'The renewal grace deadline is invalid');
  return deadline;
}

type Benefit = Doc<'accountBenefits'>;
type Subscription = Doc<'accountSubscriptions'>;

export function cancellationPending(subscription: Subscription) {
  return (
    subscription.cancellationClaim?.state === 'dispatching' ||
    subscription.cancellationClaim?.state === 'unknown'
  );
}

export function failedCurrentRenewal(subscription: Subscription) {
  const failure = subscription.renewalFailure;
  if (
    !failure ||
    subscription.state !== 'active' ||
    subscription.cancellationAt !== undefined ||
    subscription.nextBillingAt !== subscription.paidThroughAt ||
    (failure.coveredThroughAt !== undefined &&
      failure.coveredThroughAt !== subscription.paidThroughAt)
  )
    return undefined;
  return failure;
}

export function verifiedGraceDeadline(subscription: Subscription) {
  const failure = failedCurrentRenewal(subscription);
  if (
    failure?.coveredThroughAt !== subscription.paidThroughAt ||
    failure.graceEndsAt === undefined ||
    !Number.isSafeInteger(failure.graceEndsAt) ||
    failure.graceEndsAt <= failure.coveredThroughAt
  )
    return undefined;
  return failure.graceEndsAt;
}

/** Use original funded rows for history and balances; extend the permission/capacity read only. */
export async function effectiveSourcesDuringRenewalGrace(
  ctx: QueryCtx | MutationCtx,
  scope: BillingBenefitScope & { now: number },
  sources: Benefit[],
): Promise<Benefit[]> {
  if (
    !sources.some(
      (source) =>
        source.scope.kind === 'account' &&
        source.capability.behavior !== 'consumable' &&
        source.source.kind === 'order' &&
        source.expiresAt !== undefined &&
        source.expiresAt <= scope.now,
    )
  )
    return sources;
  const subscriptions = await ctx.db
    .query('accountSubscriptions')
    .withIndex('by_environment_account_context_state', (q) =>
      q
        .eq('environmentId', scope.environmentId)
        .eq('accountId', scope.accountId)
        .eq('contextKey', scope.contextKey)
        .eq('state', 'active'),
    )
    .take(2);
  if (subscriptions.length !== 1) return sources;
  const subscription = subscriptions[0]!;
  const deadline = verifiedGraceDeadline(subscription);
  if (
    deadline === undefined ||
    scope.now < subscription.paidThroughAt ||
    scope.now >= deadline
  )
    return sources;
  const environment = await ctx.db.get(scope.environmentId);
  if (
    subscription.binding.provider.mode !== scope.contextKey ||
    environment?.key !== paymentEnvironmentKey(scope.contextKey)
  )
    return sources;
  const candidates = sources.filter(
    (source) =>
      source.scope.kind === 'account' &&
      source.capability.behavior !== 'consumable' &&
      source.source.kind === 'order' &&
      source.effectiveAt >= subscription.periodStartAt &&
      source.expiresAt === subscription.paidThroughAt,
  );
  const ids = [
    ...new Set(
      candidates.flatMap((source) =>
        source.source.kind === 'order' ? [source.source.orderId] : [],
      ),
    ),
  ];
  const allowed = new Map(
    (await Promise.all(ids.map((id) => ctx.db.get(id)))).flatMap((order) =>
      order?.subscriptionId === subscription._id &&
      order.accountId === scope.accountId &&
      order.environmentId === scope.environmentId &&
      order.contextKey === scope.contextKey &&
      order.state === 'fulfilled'
        ? [[order._id, order] as const]
        : [],
    ),
  );
  const covered = new Set(
    candidates
      .filter((source) => {
        if (source.source.kind !== 'order') return false;
        const order = allowed.get(source.source.orderId);
        if (!order) return false;
        if (order.kind === 'subscription_change') return true;
        const { itemKey } = source.source;
        return order.items.some(
          (item) =>
            item.itemKey === itemKey &&
            item.benefits.some(
              (benefit) =>
                benefit.scope === 'account' &&
                benefit.interval.kind === 'funded_period' &&
                benefit.capability.key === source.capability.key &&
                benefit.capability.behavior === source.capability.behavior,
            ),
        );
      })
      .map((source) => source._id),
  );
  return sources.map((source) =>
    covered.has(source._id) ? { ...source, expiresAt: deadline } : source,
  );
}
