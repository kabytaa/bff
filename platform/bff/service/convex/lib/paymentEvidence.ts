import type { Doc } from '../_generated/dataModel';
import type {
  PaddlePreviewObservation,
  PaddleSubscriptionObservation,
  PaddleTransactionObservation,
} from './paddle';

type AcceptedItems = Doc<'accountOrders'>['items'];
type Money = Doc<'accountOrders'>['money'];

export function exactProviderItems(
  expected: AcceptedItems,
  observed:
    PaddlePreviewObservation['items'] | PaddleSubscriptionObservation['items'],
  currency: string,
) {
  return (
    expected.length === observed.length &&
    expected.every((item) =>
      observed.some(
        (actual) =>
          actual.priceId === item.providerPriceId &&
          actual.quantity === item.quantity &&
          actual.unitAmountMinor === item.unitAmountMinor &&
          actual.currency === currency,
      ),
    )
  );
}

export function observedMoney(
  observation: PaddlePreviewObservation,
): Money | null {
  const {
    currency,
    subtotalMinor,
    discountMinor,
    taxMinor,
    totalMinor,
    taxBasis,
  } = observation.money;
  return taxBasis === null
    ? null
    : {
        currency,
        subtotalMinor,
        discountMinor,
        taxMinor,
        totalMinor,
        taxBasis,
      };
}

export function matchesQuotedMoney(expected: Money, observed: Money) {
  return (
    expected.currency === observed.currency &&
    expected.subtotalMinor === observed.subtotalMinor &&
    expected.discountMinor === observed.discountMinor &&
    expected.taxMinor === observed.taxMinor &&
    expected.totalMinor === observed.totalMinor &&
    expected.taxBasis === observed.taxBasis
  );
}

export function exactInitialOffer(
  offer: {
    items: AcceptedItems;
    customerId: string;
    addressId: string;
    currency: string;
    cadence: 'one_time' | 'monthly';
    discountId?: string;
  },
  preview: PaddlePreviewObservation,
) {
  const { money, items } = preview;
  const exactCadence = items.every((item) => {
    if (item.trialPeriod !== null) return false;
    return offer.cadence === 'one_time'
      ? item.billingCycle === null
      : item.billingCycle?.interval === 'month' &&
          item.billingCycle.frequency === 1;
  });
  return (
    preview.customerId === offer.customerId &&
    preview.addressId === offer.addressId &&
    preview.discountId === (offer.discountId ?? null) &&
    exactProviderItems(offer.items, items, offer.currency) &&
    exactCadence &&
    money.currency === offer.currency &&
    money.totalMinor > 0 &&
    money.creditMinor === 0 &&
    money.totalMinor === money.grandTotalMinor &&
    (offer.discountId ? money.discountMinor > 0 : money.discountMinor === 0) &&
    money.taxBasis !== null
  );
}

export function payableInitialTransaction(
  claim: {
    items: AcceptedItems;
    binding: { customerId: string; addressId: string };
    money: Money;
    cadence: 'one_time' | 'monthly';
    promotion?: { providerDiscountId: string };
  },
  transaction: PaddleTransactionObservation,
) {
  const money = observedMoney(transaction);
  return (
    exactInitialOffer(
      {
        items: claim.items,
        customerId: claim.binding.customerId,
        addressId: claim.binding.addressId,
        currency: claim.money.currency,
        cadence: claim.cadence,
        discountId: claim.promotion?.providerDiscountId,
      },
      transaction,
    ) &&
    money !== null &&
    matchesQuotedMoney(claim.money, money) &&
    transaction.status === 'ready' &&
    transaction.capturedAt === null &&
    transaction.subscriptionId === null &&
    transaction.collectionMode === 'automatic'
  );
}

export function verifiedInitialPeriod(
  order: Doc<'accountOrders'>,
  transaction: PaddleTransactionObservation,
  subscription: PaddleSubscriptionObservation,
) {
  const period = subscription.currentBillingPeriod;
  if (
    !period ||
    transaction.capturedAt === null ||
    transaction.subscriptionId !== subscription.subscriptionId ||
    subscription.customerId !== order.checkout?.binding.customerId ||
    subscription.addressId !== order.checkout?.binding.addressId ||
    subscription.status !== 'active' ||
    subscription.collectionMode !== 'automatic' ||
    subscription.billingCycle.interval !== 'month' ||
    subscription.billingCycle.frequency !== 1 ||
    subscription.nextBilledAt !== period.endsAt ||
    transaction.capturedAt < period.startsAt - 60_000 ||
    transaction.capturedAt >= period.endsAt ||
    subscription.items.some(
      (item) => item.status !== 'active' || !item.recurring,
    ) ||
    !exactProviderItems(order.items, subscription.items, order.money.currency)
  ) {
    return null;
  }
  if (
    transaction.billingPeriod &&
    (transaction.billingPeriod.startsAt !== period.startsAt ||
      transaction.billingPeriod.endsAt !== period.endsAt)
  )
    return null;
  return {
    providerSubscriptionId: subscription.subscriptionId,
    periodStartAt: period.startsAt,
    paidThroughAt: period.endsAt,
    nextBillingAt: subscription.nextBilledAt,
  };
}
