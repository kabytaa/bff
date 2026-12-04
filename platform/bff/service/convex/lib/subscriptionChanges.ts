import type { Doc } from '../_generated/dataModel';
import { fail } from './errors';
import type {
  PaddleSubscriptionChangeInput,
  PaddleSubscriptionChangePreview,
  PaddleSubscriptionChangeState,
  PaddleSubscriptionChangeTransaction,
} from './paddleSubscriptionChanges';

type Subscription = Doc<'accountSubscriptions'>;
type Item = Doc<'accountOrders'>['items'][number];
type Change = NonNullable<Doc<'accountOrders'>['subscriptionChange']>;
type Money = Doc<'accountOrders'>['money'];
type Kind = 'upgrade' | 'downgrade' | 'unchanged';
type Line = PaddleSubscriptionChangeTransaction['lines'][number];

export const providerRenewalEditLockMs = 30 * 60_000;
export const scheduledChangeLeadMs = 45 * 60_000;
export const scheduledChangeRetryMs = 60_000;
export const changeQuoteLifetimeMs = 45_000;
export const maximumDeferredChanges = 7; // Leave one allocation for the recurring invoice.

function safeMinor(value: number) {
  if (!Number.isSafeInteger(value))
    fail('VALIDATION_ERROR', 'Subscription amount is unsupported');
  return value;
}

export function nominalItemsTotal(items: readonly Item[]) {
  return items.reduce(
    (sum, item) =>
      safeMinor(sum + safeMinor(item.unitAmountMinor * item.quantity)),
    0,
  );
}

export function matchesUnproratedRenewalMoney(
  money: Omit<Money, 'currency'>,
  nominalMinor: number,
) {
  if (
    !Number.isSafeInteger(nominalMinor) ||
    nominalMinor <= 0 ||
    !Number.isSafeInteger(money.taxMinor) ||
    money.taxMinor < 0 ||
    money.discountMinor !== 0
  )
    return false;
  if (money.taxBasis === 'exclusive')
    return (
      money.subtotalMinor === nominalMinor &&
      money.totalMinor === nominalMinor + money.taxMinor
    );
  return (
    money.totalMinor === nominalMinor &&
    (money.subtotalMinor === nominalMinor ||
      money.subtotalMinor + money.taxMinor === nominalMinor)
  );
}

export function matchesUnproratedRenewalLine(
  line: Line,
  item: Item,
  taxBasis: Money['taxBasis'],
  period: { startsAt: number; endsAt: number },
) {
  return (
    line.priceId === item.providerPriceId &&
    line.quantity === item.quantity &&
    (line.rate === null || Number(line.rate) === 1) &&
    (!line.period ||
      (line.period.startsAt === period.startsAt &&
        line.period.endsAt === period.endsAt)) &&
    matchesUnproratedRenewalMoney(
      { ...line, taxBasis },
      item.unitAmountMinor * item.quantity,
    )
  );
}

export function subscriptionCapabilities(items: readonly Item[]) {
  const capabilities = new Map<
    string,
    { capability: Item['benefits'][number]['capability']; quantity: number }
  >();
  for (const item of items) {
    if (
      item.scope.kind !== 'account' ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1
    )
      fail(
        'VALIDATION_ERROR',
        'Subscription item scope or quantity is unsupported',
      );
    for (const spec of item.benefits) {
      if (
        spec.interval.kind !== 'funded_period' ||
        spec.scope !== 'account' ||
        !Number.isSafeInteger(spec.quantity) ||
        spec.quantity < 0
      )
        fail(
          'CONFIGURATION_ERROR',
          'Recurring benefits must use the funded account period',
        );
      const previous = capabilities.get(spec.capability.key);
      if (previous && previous.capability.behavior !== spec.capability.behavior)
        fail('CONFIGURATION_ERROR', 'Recurring capability behavior conflicts');
      capabilities.set(spec.capability.key, {
        capability: spec.capability,
        quantity: safeMinor(
          (previous?.quantity ?? 0) + safeMinor(item.quantity * spec.quantity),
        ),
      });
    }
  }
  return capabilities;
}

export function matchingSelection(a: readonly Item[], b: readonly Item[]) {
  return (
    a.length === b.length &&
    a.every((item) =>
      b.some(
        (other) =>
          item.providerPriceId === other.providerPriceId &&
          item.quantity === other.quantity &&
          item.unitAmountMinor === other.unitAmountMinor,
      ),
    )
  );
}

export function classifySubscriptionChange(
  current: readonly Item[],
  desired: readonly Item[],
): Kind {
  const before = subscriptionCapabilities(current);
  const after = subscriptionCapabilities(desired);
  const changes = [...new Set([...before.keys(), ...after.keys()])].map(
    (key) => {
      const a = before.get(key);
      const b = after.get(key);
      if (a && b && a.capability.behavior !== b.capability.behavior)
        fail('CONFIGURATION_ERROR', 'Recurring capability behavior conflicts');
      return (b?.quantity ?? 0) - (a?.quantity ?? 0);
    },
  );
  changes.push(nominalItemsTotal(desired) - nominalItemsTotal(current));
  if (
    changes.every((delta) => delta === 0) &&
    matchingSelection(current, desired)
  )
    return 'unchanged';
  return changes.every((delta) => delta <= 0) &&
    changes.some((delta) => delta < 0)
    ? 'downgrade'
    : 'upgrade';
}

export function periodicBenefitIncrease(
  previous: number,
  desired: number,
  periodStart: number,
  periodEnd: number,
  effectiveAt: number,
) {
  if (
    ![previous, desired, periodStart, periodEnd, effectiveAt].every(
      Number.isSafeInteger,
    ) ||
    previous < 0 ||
    desired < 0 ||
    periodEnd <= periodStart ||
    effectiveAt < periodStart ||
    effectiveAt >= periodEnd
  )
    fail('VALIDATION_ERROR', 'Invalid recurring benefit delta or period');
  const delta = Math.max(desired - previous, 0);
  const duration = BigInt(periodEnd) - BigInt(periodStart);
  const remaining = BigInt(periodEnd) - BigInt(effectiveAt);
  return safeMinor(
    Number((BigInt(delta) * remaining + duration - 1n) / duration),
  );
}

export function providerItems(items: readonly Item[]) {
  return items.map((item) => ({
    priceId: item.providerPriceId,
    quantity: item.quantity,
  }));
}

function matchesSelectedItems(
  expected: readonly Item[],
  observed: PaddleSubscriptionChangeState['items'],
) {
  return (
    new Set(expected.map((item) => item.providerPriceId)).size ===
      expected.length &&
    expected.length === observed.length &&
    expected.every((item) =>
      observed.some(
        (actual) =>
          actual.priceId === item.providerPriceId &&
          actual.quantity === item.quantity &&
          actual.unitAmountMinor === item.unitAmountMinor,
      ),
    )
  );
}

export function matchesSubscriptionState(
  local: Subscription,
  items: readonly Item[],
  remote: PaddleSubscriptionChangeState,
) {
  return (
    local.binding.customerId === remote.customerId &&
    local.binding.addressId === remote.addressId &&
    local.periodStartAt === remote.period.startsAt &&
    local.paidThroughAt === remote.period.endsAt &&
    local.nextBillingAt === remote.nextBilledAt &&
    matchesSelectedItems(items, remote.items)
  );
}

export function nativeBillingMode(
  mode: Change['mode'],
): PaddleSubscriptionChangeInput['billingMode'] {
  return mode === 'deferred'
    ? 'prorated_next_billing_period'
    : mode === 'at_renewal'
      ? 'do_not_bill'
      : 'prorated_immediately';
}

export function lineFingerprint(lines: readonly Line[]) {
  return JSON.stringify(
    lines
      .map((line) =>
        JSON.stringify([
          line.priceId,
          line.quantity,
          line.totalMinor,
          line.rate,
          line.period?.endsAt ?? null,
          line.subtotalMinor,
          line.taxMinor,
          line.discountMinor,
        ]),
      )
      .sort(),
  );
}

export function quoteDeferredLines(
  lines: readonly Line[],
  currentEndsAt: number,
) {
  return lines.filter((line) => line.period?.endsAt === currentEndsAt);
}

export function invoiceFingerprint(
  next: PaddleSubscriptionChangePreview['next'],
  recurring: PaddleSubscriptionChangePreview['recurring'],
) {
  return JSON.stringify([
    next.money,
    next.period,
    lineFingerprint(next.lines),
    recurring.money,
    lineFingerprint(recurring.lines),
  ]);
}

function linesAmount(lines: readonly Line[]) {
  return lines.reduce((sum, line) => safeMinor(sum + line.totalMinor), 0);
}

function moneySnapshot(
  money: PaddleSubscriptionChangePreview['recurring']['money'],
  taxBasis: Money['taxBasis'],
): Money {
  return {
    currency: money.currency,
    subtotalMinor: money.subtotalMinor,
    discountMinor: money.discountMinor,
    taxMinor: money.taxMinor,
    totalMinor: money.totalMinor,
    taxBasis,
  };
}

export function priceChangeTerms(args: {
  local: Subscription;
  desired: readonly Item[];
  mode: Change['mode'];
  observedBefore: PaddleSubscriptionChangeState;
  quote: PaddleSubscriptionChangePreview;
  baselineDeferredLines: readonly Line[];
  now: number;
}) {
  const {
    local,
    desired,
    mode,
    observedBefore,
    quote,
    baselineDeferredLines,
    now,
  } = args;
  const { next, immediate, recurring } = quote;
  if (
    !matchesSubscriptionState(local, local.effectiveItems, observedBefore) ||
    !matchesSubscriptionState(local, desired, quote) ||
    observedBefore.currency !== quote.currency ||
    observedBefore.discountId !== quote.discountId ||
    quote.discountId !== null ||
    quote.recurring.money.totalMinor <= 0 ||
    next.money.totalMinor <= 0 ||
    now + providerRenewalEditLockMs >= local.paidThroughAt
  )
    return null;
  const taxModes = new Set(quote.items.map((item) => item.taxMode));
  if (taxModes.size !== 1) return null;
  const taxBasis =
    quote.items[0]?.taxMode === 'internal' ? 'inclusive' : 'exclusive';
  const pending = quoteDeferredLines(next.lines, local.paidThroughAt);
  const addedLines = [...pending];
  for (const line of baselineDeferredLines) {
    const fingerprint = lineFingerprint([line]);
    const index = addedLines.findIndex(
      (other) => lineFingerprint([other]) === fingerprint,
    );
    if (index < 0) return null;
    addedLines.splice(index, 1);
  }
  const nextSubtotal = safeMinor(
    recurring.money.totalMinor + linesAmount(pending),
  );
  if (
    nextSubtotal !== next.money.totalMinor ||
    next.money.creditMinor !== 0 ||
    next.money.creditToBalanceMinor !== 0
  )
    return null;
  const dueNow = immediate?.money.balanceMinor ?? 0;
  const deferred = linesAmount(addedLines);
  if (mode === 'immediate') {
    if (
      !immediate ||
      immediate.period.endsAt !== local.paidThroughAt ||
      immediate.money.creditToBalanceMinor !== 0 ||
      dueNow < 0 ||
      deferred !== 0 ||
      addedLines.length
    )
      return null;
  } else if (
    immediate ||
    (mode === 'deferred'
      ? quote.currency !== 'USD' || deferred <= 0 || deferred >= 70
      : deferred !== 0 || addedLines.length !== 0)
  )
    return null;
  return {
    money: moneySnapshot(
      immediate?.money ?? (mode === 'deferred' ? next.money : recurring.money),
      taxBasis,
    ),
    terms: {
      sourceRevision: local.revision,
      providerVersionAt: observedBefore.updatedAt,
      periodStartAt: local.periodStartAt,
      renewalAt: local.paidThroughAt,
      nextEndsAt: next.period.endsAt,
      effectiveAt: mode === 'at_renewal' ? local.paidThroughAt : now,
      mode,
      dueNowMinor: dueNow,
      providerCreditMinor: immediate?.money.creditMinor ?? 0,
      deferredMinor: deferred,
      nextTotalMinor: next.money.balanceMinor,
      recurringTotalMinor: recurring.money.balanceMinor,
      pricingFingerprint: JSON.stringify([
        immediate?.money ?? null,
        lineFingerprint(immediate?.lines ?? []),
        invoiceFingerprint(next, recurring),
      ]),
      ...(addedLines.length
        ? { deferredLineFingerprint: lineFingerprint(addedLines) }
        : {}),
      ...(local.scheduledChangeOrderId
        ? { priorScheduledOrderId: local.scheduledChangeOrderId }
        : {}),
    } satisfies Omit<Change, 'claim' | 'providerObservedAt'>,
  };
}
