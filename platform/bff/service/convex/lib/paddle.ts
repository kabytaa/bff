import { z } from 'zod';

import { boundedBytes } from './operationsTransport';

const sandboxOrigin = 'https://sandbox-api.paddle.com';
const sandboxKey = /^pdl_sdbx_apikey_[a-z\d]{26}_[a-zA-Z\d]{22}_[a-zA-Z\d]{3}$/;
const maximumResponseBytes = 256 * 1024;
const timeoutMilliseconds = 15_000;
const maxItems = 8;

export const PADDLE_SANDBOX_API_KEY = 'BFF_PADDLE_SANDBOX_API_KEY';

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
      .array(z.object({ price_id: priceId, quantity }))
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
const createInput = transactionInput.extend({
  reconciliationKey: reconciliationKey.optional(),
});
const responseEnvelope = z.object({ data: z.unknown() });

export type PaddleTransactionInput = z.input<typeof transactionInput>;
export type PaddleCreateTransactionInput = z.input<typeof createInput>;

export type PaddleResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code:
        | 'invalid_input'
        | 'provider_rejected'
        | 'provider_unavailable'
        | 'provider_response_invalid'
        | 'dispatch_unknown';
      status?: number;
    };

export class PaddleSandboxConfigurationError extends Error {
  constructor() {
    super('A valid Paddle Sandbox API key is required.');
    this.name = 'PaddleSandboxConfigurationError';
  }
}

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

/** Use the modern Sandbox key format and a pinned origin. All calls are server-side. */
export function createPaddleSandboxClient({
  apiKey,
  fetcher = fetch,
}: {
  apiKey: string | undefined;
  fetcher?: typeof fetch;
}) {
  if (!apiKey || !sandboxKey.test(apiKey))
    throw new PaddleSandboxConfigurationError();
  const authorization = `Bearer ${apiKey}`;

  async function request<S extends z.ZodType, T>(
    path: string,
    schema: S,
    normalize: (value: z.output<S>) => T | null,
    options: { body?: object; createsTransaction?: boolean } = {},
  ): Promise<PaddleResult<T>> {
    const invalid = options.createsTransaction
      ? 'dispatch_unknown'
      : 'provider_response_invalid';
    let response: Response;
    try {
      response = await fetcher(`${sandboxOrigin}${path}`, {
        method: options.body ? 'POST' : 'GET',
        headers: {
          Authorization: authorization,
          'Paddle-Version': '1',
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMilliseconds),
      });
    } catch {
      return {
        ok: false,
        code: options.createsTransaction
          ? 'dispatch_unknown'
          : 'provider_unavailable',
      };
    }
    if (!response.ok) {
      // Unknown write outcomes require durable reconciliation before another create.
      // Provider response bodies can contain billing/contact data and are never forwarded.
      const rejected = [400, 401, 403, 404, 405, 415, 422].includes(
        response.status,
      );
      return {
        ok: false,
        code: rejected
          ? 'provider_rejected'
          : options.createsTransaction
            ? 'dispatch_unknown'
            : 'provider_unavailable',
        status: response.status,
      };
    }
    try {
      const bytes = await boundedBytes(response.body, maximumResponseBytes);
      const raw: unknown = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      );
      const envelope = responseEnvelope.safeParse(raw);
      if (!envelope.success) return { ok: false, code: invalid };
      const parsed = schema.safeParse(envelope.data.data);
      const data = parsed.success ? normalize(parsed.data) : null;
      return data === null ? { ok: false, code: invalid } : { ok: true, data };
    } catch {
      return { ok: false, code: invalid };
    }
  }

  return {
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
  };
}

/** The caller authorizes the development environment/connection before reading its managed key. */
export function paddleSandboxClientFromEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
  fetcher?: typeof fetch,
) {
  return createPaddleSandboxClient({
    apiKey: environment[PADDLE_SANDBOX_API_KEY],
    fetcher,
  });
}
