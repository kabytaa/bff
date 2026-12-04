import { z } from 'zod';

import {
  createPaddleRequest,
  paddleApiSettings,
  type PaddleMode,
  type PaddleResult,
} from './paddleTransport';
export {
  PADDLE_LIVE_API_KEY,
  PADDLE_SANDBOX_API_KEY,
  PaddleConfigurationError,
  PaddleSandboxConfigurationError,
} from './paddleTransport';
export type { PaddleMode, PaddleResult } from './paddleTransport';
const maxItems = 8;

const priceId = z.string().regex(/^pri_[a-z\d]{26}$/);
const transactionId = z.string().regex(/^txn_[a-z\d]{26}$/);
const subscriptionId = z.string().regex(/^sub_[a-z\d]{26}$/);
const customerId = z.string().regex(/^ctm_[a-z\d]{26}$/);
const addressId = z.string().regex(/^add_[a-z\d]{26}$/);
const discountId = z.string().regex(/^dsc_[a-z\d]{26}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const quantity = z.number().int().positive().max(999_999);
const minor = z
  .string()
  .regex(/^\d{1,16}$/)
  .transform(Number)
  .refine(Number.isSafeInteger);
const dateTime = z
  .string()
  .max(48)
  .datetime({ offset: true })
  .transform(Date.parse)
  .refine(Number.isSafeInteger);

const providerDiscount = z.object({
  id: discountId,
  status: z.enum(['active', 'archived']),
  type: z.enum(['flat', 'percentage', 'flat_per_seat']),
  amount: z.string().regex(/^\d{1,9}(?:\.\d{1,2})?$/u),
  currency_code: currency.nullable(),
  recur: z.boolean(),
  maximum_recurring_intervals: z.number().int().positive().nullable(),
  enabled_for_checkout: z.boolean(),
  restrict_to: z
    .array(z.string().regex(/^(?:pro|pri)_[a-z\d]{26}$/u))
    .max(32)
    .nullable(),
  expires_at: dateTime.nullable(),
});

export type PaddleDiscountObservation = z.output<typeof providerDiscount>;

const period = z
  .object({ starts_at: dateTime, ends_at: dateTime })
  .refine(({ starts_at, ends_at }) => ends_at > starts_at)
  .transform(({ starts_at, ends_at }) => ({
    startsAt: starts_at,
    endsAt: ends_at,
  }));

const cycle = z.object({
  interval: z.enum(['day', 'week', 'month', 'year']),
  frequency: z.number().int().positive(),
});

const itemSchema = z.object({
  quantity,
  price: z.object({
    id: priceId,
    unit_price: z.object({ amount: minor, currency_code: currency }),
    tax_mode: z.enum(['external', 'internal', 'account_setting', 'location']),
    billing_cycle: cycle.nullable(),
    trial_period: cycle.nullable(),
  }),
});

const collectionMode = z.enum(['automatic', 'manual']);
const transactionStatus = z.enum([
  'draft',
  'ready',
  'billed',
  'paid',
  'completed',
  'canceled',
  'past_due',
]);

const totals = z.object({
  subtotal: minor,
  discount: minor,
  tax: minor,
  total: minor,
  credit: minor,
  grand_total: minor,
  balance: minor,
  currency_code: currency,
});

const previewSchema = z.object({
  customer_id: customerId.nullable(),
  address_id: addressId.nullable(),
  discount_id: discountId.nullable(),
  currency_code: currency,
  items: z.array(itemSchema).min(1).max(maxItems),
  details: z.object({
    totals,
    line_items: z
      .array(
        z.object({
          price_id: priceId,
          quantity,
          proration: z
            .object({ rate: z.string().regex(/^\d(?:\.\d{1,12})?$/u) })
            .nullable()
            .optional(),
        }),
      )
      .min(1)
      .max(maxItems),
  }),
});

const transactionSchema = previewSchema.extend({
  id: transactionId,
  status: transactionStatus,
  origin: z.string().regex(/^[a-z_]{1,48}$/),
  collection_mode: collectionMode,
  subscription_id: subscriptionId.nullable(),
  billing_period: period.nullable(),
  updated_at: dateTime,
  created_at: dateTime.optional(),
  custom_data: z.unknown().optional(),
  payments: z
    .array(
      z.object({
        payment_attempt_id: z.string().uuid(),
        status: z.string().regex(/^[a-z_]{1,48}$/),
        amount: minor,
        captured_at: dateTime.nullable(),
      }),
    )
    .max(100),
});

const subscriptionSchema = z.object({
  id: subscriptionId,
  customer_id: customerId,
  address_id: addressId,
  status: z.enum(['active', 'trialing', 'past_due', 'paused', 'canceled']),
  collection_mode: collectionMode,
  currency_code: currency,
  billing_cycle: cycle,
  current_billing_period: period.nullable(),
  scheduled_change: z
    .object({
      action: z.enum(['cancel', 'pause', 'resume']),
      effective_at: dateTime,
    })
    .nullable()
    .optional(),
  next_billed_at: dateTime.nullable(),
  updated_at: dateTime,
  items: z
    .array(
      itemSchema.extend({
        status: z.enum(['active', 'inactive', 'trialing']),
        recurring: z.boolean(),
      }),
    )
    .min(1)
    .max(maxItems),
});

const transactionInput = z
  .object({
    items: z
      .array(z.object({ priceId, quantity }).strict())
      .min(1)
      .max(maxItems),
    currency,
    customerId: customerId.optional(),
    addressId: addressId.optional(),
    discountId: discountId.optional(),
  })
  .strict();

const reconciliationKey = z.string().regex(/^[a-zA-Z\d_:-]{1,128}$/);
const emailAddress = z.email().max(320);
const activeCustomer = z.object({
  id: customerId,
  email: emailAddress,
  status: z.literal('active'),
});
const addressInput = z.object({
  customerId,
  countryCode: z.string().regex(/^[A-Z]{2}$/u),
  postalCode: z
    .string()
    .trim()
    .max(200)
    .regex(/^[\p{Letter}\p{Number}][\p{Letter}\p{Number} -]*$/u)
    .optional(),
  reference: reconciliationKey.optional(),
});
const activeAddress = z.object({
  id: addressId,
  customer_id: customerId,
  country_code: addressInput.shape.countryCode,
  postal_code: z.string().max(200).nullable(),
  status: z.literal('active'),
  custom_data: z.unknown().optional(),
});
const listPagination = z.object({
  pagination: z.object({ has_more: z.boolean() }),
});

function matchesAddress(
  address: z.output<typeof activeAddress>,
  input: z.output<typeof addressInput>,
) {
  if (
    address.customer_id !== input.customerId ||
    address.country_code !== input.countryCode ||
    address.postal_code?.trim().toUpperCase() !==
      input.postalCode?.toUpperCase()
  )
    return false;
  if (!input.reference) return true;
  const marker = z
    .object({ bff_address_ref: reconciliationKey })
    .safeParse(address.custom_data);
  return marker.success && marker.data.bff_address_ref === input.reference;
}

const createInput = transactionInput.extend({
  reconciliationKey: reconciliationKey.optional(),
});

export type PaddleTransactionInput = z.input<typeof transactionInput>;
export type PaddleCreateTransactionInput = z.input<typeof createInput>;

function normalizedItem(item: z.output<typeof itemSchema>) {
  return {
    priceId: item.price.id,
    quantity: item.quantity,
    unitAmountMinor: item.price.unit_price.amount,
    currency: item.price.unit_price.currency_code,
    taxMode: item.price.tax_mode,
    billingCycle: item.price.billing_cycle,
    trialPeriod: item.price.trial_period,
  };
}

function uniquePriceIds(items: readonly { priceId: string }[]) {
  return new Set(items.map((item) => item.priceId)).size === items.length;
}

function byPriceId<T extends { priceId: string }>(a: T, b: T) {
  return a.priceId.localeCompare(b.priceId);
}

function explicitTaxBasis(items: readonly ReturnType<typeof normalizedItem>[]) {
  if (items.every((item) => item.taxMode === 'internal'))
    return 'inclusive' as const;
  if (items.every((item) => item.taxMode === 'external'))
    return 'exclusive' as const;
  return null;
}

function normalizePreview(value: z.output<typeof previewSchema>) {
  const items = value.items.map(normalizedItem).sort(byPriceId);
  const calculated = value.details.line_items
    .map((item) => ({ priceId: item.price_id, quantity: item.quantity }))
    .sort(byPriceId);
  const money = value.details.totals;
  if (
    !uniquePriceIds(items) ||
    items.length !== calculated.length ||
    money.currency_code !== value.currency_code ||
    items.some(
      (item, index) =>
        item.currency !== value.currency_code ||
        item.priceId !== calculated[index]?.priceId ||
        item.quantity !== calculated[index]?.quantity,
    )
  )
    return null;
  return {
    customerId: value.customer_id,
    addressId: value.address_id,
    discountId: value.discount_id,
    items,
    money: {
      currency: money.currency_code,
      subtotalMinor: money.subtotal,
      discountMinor: money.discount,
      taxMinor: money.tax,
      totalMinor: money.total,
      creditMinor: money.credit,
      grandTotalMinor: money.grand_total,
      balanceMinor: money.balance,
      taxBasis: explicitTaxBasis(items),
    },
  };
}

function normalizeTransaction(value: z.output<typeof transactionSchema>) {
  const preview = normalizePreview(value);
  if (!preview) return null;
  const seen = new Set<string>();
  let capturedAt: number | null = null;
  let capturedMinor = 0;
  for (const payment of value.payments) {
    if (seen.has(payment.payment_attempt_id)) return null;
    seen.add(payment.payment_attempt_id);
    if (payment.status !== 'captured') continue;
    if (payment.captured_at === null) return null;
    capturedAt = Math.max(capturedAt ?? 0, payment.captured_at);
    capturedMinor += payment.amount;
    if (!Number.isSafeInteger(capturedMinor)) return null;
  }
  return {
    ...preview,
    transactionId: value.id,
    subscriptionId: value.subscription_id,
    status: value.status,
    origin: value.origin,
    ...(value.origin === 'subscription_recurring'
      ? {
          recurringLinesFull: value.details.line_items.every(
            (line) =>
              line.proration === null ||
              (line.proration !== undefined &&
                Number(line.proration.rate) === 1),
          ),
        }
      : {}),
    collectionMode: value.collection_mode,
    billingPeriod: value.billing_period,
    updatedAt: value.updated_at,
    createdAt: value.created_at ?? null,
    capturedAt,
    capturedMinor,
  };
}

function normalizeSubscription(value: z.output<typeof subscriptionSchema>) {
  const items = value.items
    .map((item) => ({
      ...normalizedItem(item),
      status: item.status,
      recurring: item.recurring,
    }))
    .sort(byPriceId);
  if (
    !uniquePriceIds(items) ||
    items.some((item) => item.currency !== value.currency_code)
  )
    return null;
  return {
    subscriptionId: value.id,
    customerId: value.customer_id,
    addressId: value.address_id,
    status: value.status,
    collectionMode: value.collection_mode,
    currency: value.currency_code,
    items,
    billingCycle: value.billing_cycle,
    currentBillingPeriod: value.current_billing_period,
    scheduledChange: value.scheduled_change ?? null,
    nextBilledAt: value.next_billed_at,
    updatedAt: value.updated_at,
  };
}

export type PaddlePreviewObservation = NonNullable<
  ReturnType<typeof normalizePreview>
>;
export type PaddleTransactionObservation = NonNullable<
  ReturnType<typeof normalizeTransaction>
>;
export type PaddleSubscriptionObservation = NonNullable<
  ReturnType<typeof normalizeSubscription>
>;

function transactionBody(input: PaddleTransactionInput) {
  return {
    items: input.items.map((item) => ({
      price_id: item.priceId,
      quantity: item.quantity,
    })),
    currency_code: input.currency,
    ...(input.customerId ? { customer_id: input.customerId } : {}),
    ...(input.addressId ? { address_id: input.addressId } : {}),
    ...(input.discountId ? { discount_id: input.discountId } : {}),
  };
}

/** Use the modern key format and a pinned origin. All calls are server-side. */
export function createPaddleClient({
  mode,
  apiKey,
  apiOrigin,
  fetcher,
}: {
  mode: PaddleMode;
  apiKey: string | undefined;
  apiOrigin?: string;
  fetcher?: typeof fetch;
}) {
  const request = createPaddleRequest({ mode, apiKey, apiOrigin, fetcher });

  return {
    /** Search only by the authenticated buyer's verified email. */
    async findCustomerByEmail(
      email: string,
    ): Promise<PaddleResult<{ customerId: string } | null>> {
      if (!emailAddress.safeParse(email).success)
        return { ok: false, code: 'invalid_input' };
      const params = new URLSearchParams({
        email,
        status: 'active',
        per_page: '2',
      });
      const result = await request(
        `/customers?${params}`,
        z.array(activeCustomer).max(1),
        (customers, meta) => {
          const pagination = listPagination.safeParse(meta);
          if (!pagination.success || pagination.data.pagination.has_more)
            return null;
          const customer = customers[0];
          if (customer && customer.email !== email) return null;
          return { customer: customer ? { customerId: customer.id } : null };
        },
      );
      return result.ok ? { ok: true, data: result.data.customer } : result;
    },
    async createCustomer(
      email: string,
    ): Promise<PaddleResult<{ customerId: string }>> {
      if (!emailAddress.safeParse(email).success)
        return { ok: false, code: 'invalid_input' };
      return request(
        '/customers',
        activeCustomer,
        (value) => (value.email === email ? { customerId: value.id } : null),
        { body: { email }, createsTransaction: true, conflictRejects: true },
      );
    },
    async listAddresses(
      id: string,
      countryCode: string,
      postalCode?: string,
      reference?: string,
    ): Promise<PaddleResult<{ addressId: string }[]>> {
      const parsed = addressInput.safeParse({
        customerId: id,
        countryCode,
        postalCode,
        reference,
      });
      if (!parsed.success) return { ok: false, code: 'invalid_input' };
      const params = new URLSearchParams({ status: 'active', per_page: '50' });
      const matches: { addressId: string }[] = [];
      const seen = new Set<string>();
      for (let page = 0; page < 6; page++) {
        const result = await request(
          `/customers/${id}/addresses?${params}`,
          z.array(activeAddress).max(50),
          (addresses, meta) => {
            const pagination = listPagination.safeParse(meta);
            return pagination.success &&
              addresses.every((address) => address.customer_id === id)
              ? { addresses, hasMore: pagination.data.pagination.has_more }
              : null;
          },
        );
        if (!result.ok) return result;
        for (const address of result.data.addresses) {
          if (seen.has(address.id))
            return { ok: false, code: 'provider_response_invalid' };
          seen.add(address.id);
          if (matchesAddress(address, parsed.data))
            matches.push({ addressId: address.id });
        }
        if (!result.data.hasMore) return { ok: true, data: matches };
        const cursor = result.data.addresses.at(-1)?.id;
        if (!cursor) break;
        params.set('after', cursor);
      }
      return { ok: false, code: 'provider_response_invalid' };
    },
    async createAddress(
      id: string,
      countryCode: string,
      postalCode?: string,
      reference?: string,
    ): Promise<PaddleResult<{ addressId: string }>> {
      const parsed = addressInput.safeParse({
        customerId: id,
        countryCode,
        postalCode,
        reference,
      });
      if (!parsed.success) return { ok: false, code: 'invalid_input' };
      return request(
        `/customers/${id}/addresses`,
        activeAddress,
        (address) =>
          matchesAddress(address, parsed.data)
            ? { addressId: address.id }
            : null,
        {
          createsTransaction: true,
          body: {
            country_code: parsed.data.countryCode,
            ...(parsed.data.postalCode
              ? { postal_code: parsed.data.postalCode }
              : {}),
            ...(parsed.data.reference
              ? { custom_data: { bff_address_ref: parsed.data.reference } }
              : {}),
          },
        },
      );
    },
    async previewTransaction(
      input: PaddleTransactionInput,
    ): Promise<PaddleResult<PaddlePreviewObservation>> {
      const parsed = transactionInput.safeParse(input);
      if (!parsed.success || !uniquePriceIds(parsed.data.items))
        return { ok: false, code: 'invalid_input' };
      return request('/transactions/preview', previewSchema, normalizePreview, {
        body: transactionBody(parsed.data),
      });
    },
    async createTransaction(
      input: PaddleCreateTransactionInput,
    ): Promise<PaddleResult<PaddleTransactionObservation>> {
      const parsed = createInput.safeParse(input);
      if (!parsed.success || !uniquePriceIds(parsed.data.items))
        return { ok: false, code: 'invalid_input' };
      return request('/transactions', transactionSchema, normalizeTransaction, {
        createsTransaction: true,
        body: {
          ...transactionBody(parsed.data),
          collection_mode: 'automatic',
          ...(parsed.data.reconciliationKey
            ? { custom_data: { bff_order_ref: parsed.data.reconciliationKey } }
            : {}),
        },
      });
    },
    async getTransaction(
      id: string,
      expectedDispatchKey?: string,
    ): Promise<
      PaddleResult<
        PaddleTransactionObservation & { dispatchKeyMatches?: boolean }
      >
    > {
      if (!transactionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' };
      return request(`/transactions/${id}`, transactionSchema, (value) => {
        const transaction =
          value.id === id ? normalizeTransaction(value) : null;
        if (!transaction || !expectedDispatchKey) return transaction;
        const marker = z
          .object({ bff_order_ref: reconciliationKey })
          .safeParse(value.custom_data);
        return {
          ...transaction,
          dispatchKeyMatches:
            marker.success && marker.data.bff_order_ref === expectedDispatchKey,
        };
      });
    },
    async getSubscription(
      id: string,
    ): Promise<PaddleResult<PaddleSubscriptionObservation>> {
      if (!subscriptionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' };
      return request(`/subscriptions/${id}`, subscriptionSchema, (value) =>
        value.id === id ? normalizeSubscription(value) : null,
      );
    },
    async getDiscount(
      id: string,
    ): Promise<PaddleResult<PaddleDiscountObservation>> {
      if (!discountId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' };
      return request(`/discounts/${id}`, providerDiscount, (value) =>
        value.id === id ? value : null,
      );
    },
  };
}

export function createPaddleSandboxClient(input: {
  apiKey: string | undefined;
  fetcher?: typeof fetch;
}) {
  return createPaddleClient({ ...input, mode: 'sandbox' });
}

/** Callers authorize the environment and connection before selecting its managed credentials. */
export function paddleClientFromEnvironment(
  mode: PaddleMode,
  environment: Readonly<Record<string, string | undefined>>,
  fetcher?: typeof fetch,
) {
  return createPaddleClient({
    ...paddleApiSettings(mode, environment),
    fetcher,
  });
}

export function paddleSandboxClientFromEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
  fetcher?: typeof fetch,
) {
  return paddleClientFromEnvironment('sandbox', environment, fetcher);
}
