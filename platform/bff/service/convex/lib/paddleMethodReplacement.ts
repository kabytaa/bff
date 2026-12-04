import { z } from 'zod';
import {
  createPaddleRequest,
  paddleApiSettings,
  type PaddleMode,
} from './paddleTransport';

const subscriptionId = z.string().regex(/^sub_[a-z\d]{26}$/u);
const transactionId = z.string().regex(/^txn_[a-z\d]{26}$/u);
const currency = z.string().regex(/^[A-Z]{3}$/u);
const zero = z.literal('0');

const zeroReplacement = z.object({
  id: transactionId,
  subscription_id: subscriptionId,
  customer_id: z.string().regex(/^ctm_[a-z\d]{26}$/u),
  address_id: z.string().regex(/^add_[a-z\d]{26}$/u),
  origin: z.literal('subscription_payment_method_change'),
  collection_mode: z.literal('automatic'),
  status: z.enum(['ready', 'completed', 'canceled']),
  currency_code: currency,
  created_at: z
    .string()
    .max(48)
    .datetime({ offset: true })
    .transform(Date.parse),
  details: z.object({
    totals: z.object({
      currency_code: currency,
      total: zero,
      grand_total: zero,
      balance: zero,
      credit: zero,
      credit_to_balance: zero,
      subtotal: zero,
      tax: zero,
    }),
  }),
  payments: z.array(z.object({ amount: zero })).max(16),
});

function safeObservation(value: z.output<typeof zeroReplacement>) {
  if (
    value.details.totals.currency_code !== value.currency_code ||
    !Number.isSafeInteger(value.created_at)
  )
    return null;
  return {
    transactionId: value.id,
    subscriptionId: value.subscription_id,
    customerId: value.customer_id,
    addressId: value.address_id,
    status: value.status,
    currency: value.currency_code,
    createdAt: value.created_at,
  };
}

export type ZeroMethodReplacement = NonNullable<
  ReturnType<typeof safeObservation>
>;

export function paddleMethodReplacementFromEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
  fetcher?: typeof fetch,
  mode: PaddleMode = 'sandbox',
) {
  const request = createPaddleRequest({
    ...paddleApiSettings(mode, environment),
    fetcher,
  });
  return {
    // Despite its HTTP method, this endpoint can allocate a new transaction.
    async allocate(id: string) {
      if (!subscriptionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' } as const;
      return await request(
        `/subscriptions/${id}/update-payment-method-transaction`,
        zeroReplacement,
        (value) =>
          value.subscription_id === id && value.status === 'ready'
            ? safeObservation(value)
            : null,
        { createsTransaction: true },
      );
    },
    async lookup(id: string) {
      if (!transactionId.safeParse(id).success)
        return { ok: false, code: 'invalid_input' } as const;
      return await request(`/transactions/${id}`, zeroReplacement, (value) =>
        value.id === id ? safeObservation(value) : null,
      );
    },
  };
}
