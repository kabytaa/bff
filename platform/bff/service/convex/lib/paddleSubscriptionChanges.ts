import { z } from 'zod';

import {
  createPaddleRequest,
  paddleApiSettings,
  type PaddleMode,
} from './paddleTransport';

const subscriptionId = z.string().regex(/^sub_[a-z\d]{26}$/u);
const priceId = z.string().regex(/^pri_[a-z\d]{26}$/u);
const transactionId = z.string().regex(/^txn_[a-z\d]{26}$/u);
const customerId = z.string().regex(/^ctm_[a-z\d]{26}$/u);
const addressId = z.string().regex(/^add_[a-z\d]{26}$/u);
const discountId = z.string().regex(/^dsc_[a-z\d]{26}$/u);
const currency = z.string().regex(/^[A-Z]{3}$/u);
const minor = z
  .string()
  .regex(/^-?\d{1,16}$/u)
  .transform(Number)
  .refine(Number.isSafeInteger);
const instant = z
  .string()
  .max(48)
  .datetime({ offset: true })
  .transform(Date.parse)
  .refine(Number.isSafeInteger);
const amount = z.number().int().positive().max(999_999);
const monthly = z.object({
  interval: z.literal('month'),
  frequency: z.literal(1),
});
const period = z
  .object({ starts_at: instant, ends_at: instant })
  .refine((value) => value.starts_at < value.ends_at)
  .transform((value) => ({ startsAt: value.starts_at, endsAt: value.ends_at }));
const totals = z
  .object({
    currency_code: currency,
    subtotal: minor,
    tax: minor,
    discount: minor,
    total: minor,
    grand_total: minor,
    credit: minor,
    credit_to_balance: minor,
    balance: minor,
  })
  .transform((value) => ({
    currency: value.currency_code,
    subtotalMinor: value.subtotal,
    taxMinor: value.tax,
    discountMinor: value.discount,
    totalMinor: value.total,
    grandTotalMinor: value.grand_total,
    creditMinor: value.credit,
    creditToBalanceMinor: value.credit_to_balance,
    balanceMinor: value.balance,
  }));
const detail = z
  .object({
    totals,
    line_items: z
      .array(
        z.object({
          price_id: priceId,
          quantity: z
            .number()
            .int()
            .min(-999_999)
            .max(999_999)
            .refine((value) => value !== 0),
          totals: z.object({
            subtotal: minor,
            tax: minor,
            discount: minor,
            total: minor,
          }),
          proration: z
            .object({
              rate: z.string().regex(/^\d(?:\.\d{1,12})?$/u),
              billing_period: period,
            })
            .nullable(),
        }),
      )
      .max(100),
  })
  .transform((value) => ({
    money: value.totals,
    lines: value.line_items.map((line) => ({
      priceId: line.price_id,
      quantity: line.quantity,
      totalMinor: line.totals.total,
      subtotalMinor: line.totals.subtotal,
      taxMinor: line.totals.tax,
      discountMinor: line.totals.discount,
      rate: line.proration?.rate ?? null,
      period: line.proration?.billing_period ?? null,
    })),
  }));
const invoice = z
  .object({ billing_period: period, details: detail })
  .transform((value) => ({
    period: value.billing_period,
    ...value.details,
  }));
const subscription = z.object({
  status: z.literal('active'),
  customer_id: customerId,
  address_id: addressId,
  collection_mode: z.literal('automatic'),
  currency_code: currency,
  current_billing_period: period,
  next_billed_at: instant,
  billing_cycle: monthly,
  updated_at: instant,
  scheduled_change: z.null(),
  discount: z.object({ id: discountId }).nullable(),
  custom_data: z
    .object({ bff_change_ref: z.string().max(128).optional() })
    .nullable(),
  items: z
    .array(
      z.object({
        quantity: amount,
        status: z.literal('active'),
        recurring: z.literal(true),
        price: z.object({
          id: priceId,
          billing_cycle: monthly,
          trial_period: z.null(),
          unit_price: z.object({ amount: minor, currency_code: currency }),
          tax_mode: z.enum(['internal', 'external']),
        }),
      }),
    )
    .min(1)
    .max(8),
});
const pricedSubscription = subscription.extend({
  next_transaction: invoice,
  recurring_transaction_details: detail,
});
const remoteSubscriptionId = subscription.extend({ id: subscriptionId });
const preview = pricedSubscription.extend({
  immediate_transaction: invoice.nullable(),
});
const nextInvoiceResponse = pricedSubscription.extend({ id: subscriptionId });
const changeTransaction = z.object({
  id: transactionId,
  subscription_id: subscriptionId,
  origin: z.enum(['subscription_update', 'subscription_recurring']),
  status: z.enum([
    'completed',
    'past_due',
    'canceled',
    'billed',
    'paid',
    'draft',
    'ready',
  ]),
  customer_id: customerId,
  address_id: addressId,
  discount_id: discountId.nullable(),
  collection_mode: z.literal('automatic'),
  currency_code: currency,
  updated_at: instant,
  created_at: instant,
  billing_period: period.nullable(),
  custom_data: z
    .object({ bff_change_ref: z.string().max(128).optional() })
    .nullable(),
  details: detail,
  payments: z
    .array(
      z.object({
        payment_attempt_id: z.string().uuid(),
        status: z.string().min(1).max(32),
        amount: minor,
        captured_at: instant.nullable(),
      }),
    )
    .max(100),
});

function normalizedSubscription(value: z.output<typeof subscription>) {
  if (
    value.current_billing_period.endsAt !== value.next_billed_at ||
    new Set(value.items.map((item) => item.price.id)).size !==
      value.items.length ||
    value.items.some(
      (item) =>
        item.price.unit_price.currency_code !== value.currency_code ||
        item.price.unit_price.amount < 0,
    )
  )
    return null;
  return {
    customerId: value.customer_id,
    addressId: value.address_id,
    currency: value.currency_code,
    discountId: value.discount?.id ?? null,
    correlationKey: value.custom_data?.bff_change_ref ?? null,
    updatedAt: value.updated_at,
    nextBilledAt: value.next_billed_at,
    period: value.current_billing_period,
    items: value.items.map(({ price, quantity }) => ({
      priceId: price.id,
      quantity,
      unitAmountMinor: price.unit_price.amount,
      currency: price.unit_price.currency_code,
      taxMode: price.tax_mode,
    })),
  };
}

function normalizedPriceQuote(value: z.output<typeof pricedSubscription>) {
  const facts = normalizedSubscription(value);
  if (
    !facts ||
    value.next_transaction.period.startsAt !== facts.nextBilledAt ||
    value.next_transaction.money.currency !== facts.currency ||
    value.recurring_transaction_details.money.currency !== facts.currency
  )
    return null;
  return {
    ...facts,
    next: value.next_transaction,
    recurring: value.recurring_transaction_details,
  };
}

function normalizedPreview(value: z.output<typeof preview>) {
  const quote = normalizedPriceQuote(value);
  if (
    !quote ||
    (value.immediate_transaction &&
      value.immediate_transaction.money.currency !== quote.currency)
  )
    return null;
  return { ...quote, immediate: value.immediate_transaction };
}

function normalizedChangeTransaction(
  value: z.output<typeof changeTransaction>,
) {
  if (
    value.details.money.currency !== value.currency_code ||
    new Set(value.payments.map((payment) => payment.payment_attempt_id))
      .size !== value.payments.length
  )
    return null;
  const captures = value.payments.filter(
    (payment) => payment.status === 'captured',
  );
  if (
    captures.some(
      (payment) => payment.amount <= 0 || payment.captured_at === null,
    )
  )
    return null;
  const capturedMinor = captures.reduce(
    (sum, payment) => sum + payment.amount,
    0,
  );
  if (!Number.isSafeInteger(capturedMinor)) return null;
  return {
    transactionId: value.id,
    subscriptionId: value.subscription_id,
    customerId: value.customer_id,
    addressId: value.address_id,
    origin: value.origin,
    status: value.status,
    discountId: value.discount_id,
    correlationKey: value.custom_data?.bff_change_ref ?? null,
    period: value.billing_period,
    createdAt: value.created_at,
    updatedAt: value.updated_at,
    ...value.details,
    capturedMinor,
    capturedAt: captures.length
      ? Math.max(...captures.map((payment) => payment.captured_at!))
      : null,
  };
}

const billingMode = z.enum([
  'prorated_immediately',
  'prorated_next_billing_period',
  'do_not_bill',
]);
const changeInput = z
  .object({
    subscriptionId,
    billingMode,
    items: z
      .array(z.object({ priceId, quantity: amount }).strict())
      .min(1)
      .max(8),
  })
  .strict();
const updateInput = changeInput.extend({
  correlationKey: z.string().regex(/^[a-zA-Z\d_:-]{1,128}$/u),
});

export type PaddleSubscriptionChangeInput = z.input<typeof changeInput>;
export type PaddleSubscriptionChangePreview = NonNullable<
  ReturnType<typeof normalizedPreview>
>;
export type PaddleSubscriptionChangeState = NonNullable<
  ReturnType<typeof normalizedSubscription>
>;
export type PaddleSubscriptionInvoiceObservation = NonNullable<
  ReturnType<typeof normalizedPriceQuote>
>;
export type PaddleSubscriptionChangeTransaction = NonNullable<
  ReturnType<typeof normalizedChangeTransaction>
>;

function changeBody(input: PaddleSubscriptionChangeInput) {
  return {
    items: input.items.map((item) => ({
      price_id: item.priceId,
      quantity: item.quantity,
    })),
    proration_billing_mode: input.billingMode,
    on_payment_failure: 'prevent_change',
  };
}

export function paddleSubscriptionChangesFromEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
  fetcher?: typeof fetch,
  mode: PaddleMode = 'sandbox',
) {
  const request = createPaddleRequest({
    ...paddleApiSettings(mode, environment),
    fetcher,
  });
  return {
    async preview(input: PaddleSubscriptionChangeInput) {
      const parsed = changeInput.safeParse(input);
      if (
        !parsed.success ||
        new Set(input.items.map((item) => item.priceId)).size !==
          input.items.length
      )
        return { ok: false, code: 'invalid_input' } as const;
      return await request(
        `/subscriptions/${parsed.data.subscriptionId}/preview`,
        preview,
        normalizedPreview,
        {
          method: 'PATCH',
          body: changeBody(parsed.data),
        },
      );
    },
    async apply(input: z.input<typeof updateInput>) {
      const parsed = updateInput.safeParse(input);
      if (
        !parsed.success ||
        new Set(input.items.map((item) => item.priceId)).size !==
          input.items.length
      )
        return { ok: false, code: 'invalid_input' } as const;
      return await request(
        `/subscriptions/${parsed.data.subscriptionId}`,
        remoteSubscriptionId,
        (value) =>
          value.id === parsed.data.subscriptionId
            ? normalizedSubscription(value)
            : null,
        {
          method: 'PATCH',
          createsTransaction: true,
          body: {
            ...changeBody(parsed.data),
            custom_data: { bff_change_ref: parsed.data.correlationKey },
          },
        },
      );
    },
    async cancelAtRenewal(id: string) {
      if (!subscriptionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' } as const;
      return await request(
        `/subscriptions/${id}/cancel`,
        z.object({ id: subscriptionId }),
        (value) => (value.id === id ? true : null),
        {
          method: 'POST',
          body: { effective_from: 'next_billing_period' },
        },
      );
    },
    async lookupNextInvoice(id: string) {
      if (!subscriptionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' } as const;
      return await request(
        `/subscriptions/${id}?include=next_transaction,recurring_transaction_details`,
        nextInvoiceResponse,
        (value) => (value.id === id ? normalizedPriceQuote(value) : null),
      );
    },
    async lookupTransaction(id: string) {
      if (!transactionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' } as const;
      return await request(`/transactions/${id}`, changeTransaction, (value) =>
        value.id === id ? normalizedChangeTransaction(value) : null,
      );
    },
  };
}
