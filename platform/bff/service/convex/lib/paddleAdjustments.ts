import { z } from 'zod';

import {
  createPaddleRequest,
  paddleApiSettings,
  type PaddleMode,
} from './paddleTransport';

const transactionId = z.string().regex(/^txn_[a-z0-9]{26}$/u);
const adjustmentId = z.string().regex(/^adj_[a-z0-9]{26}$/u);
export const providerTransactionItemId = z
  .string()
  .regex(/^txnitm_[a-z0-9]{26}$/u);
const customerId = z.string().regex(/^ctm_[a-z0-9]{26}$/u);
const currency = z.string().regex(/^[A-Z]{3}$/u);
const minor = z
  .string()
  .regex(/^\d{1,12}$/u)
  .transform(Number);
const total = z.object({ total: minor });
const transaction = z.object({
  id: transactionId,
  status: z.literal('completed'),
  customer_id: customerId,
  currency_code: currency,
  details: z.object({
    totals: total,
    line_items: z
      .array(z.object({ id: providerTransactionItemId, totals: total }))
      .max(50),
  }),
});
const adjustment = z.object({
  id: adjustmentId,
  action: z.string().min(1).max(64),
  transaction_id: transactionId,
  customer_id: customerId,
  currency_code: currency,
  reason: z.string().max(512),
  status: z.enum(['pending_approval', 'approved', 'rejected', 'reversed']),
  totals: total,
  updated_at: z.iso.datetime({ offset: true }).transform(Date.parse),
  items: z
    .array(z.object({ item_id: providerTransactionItemId, totals: total }))
    .max(50),
});
const pagination = z.object({
  pagination: z.object({ has_more: z.literal(false) }),
});
export type PaddleAdjustment = z.output<typeof adjustment>;
export type RefundTransaction = z.output<typeof transaction>;

export function paddleAdjustments(
  fetcher?: typeof fetch,
  mode: PaddleMode = 'sandbox',
) {
  const request = createPaddleRequest({
    ...paddleApiSettings(mode, process.env),
    fetcher,
  });
  return {
    getTransaction(id: string) {
      return request(
        `/transactions/${transactionId.parse(id)}`,
        transaction,
        (value) => (value.id === id ? value : null),
      );
    },
    getAdjustment(id: string) {
      return request(
        `/adjustments/${adjustmentId.parse(id)}`,
        adjustment,
        (value) => (value.id === id ? value : null),
      );
    },
    list(id: string) {
      return request(
        `/adjustments?transaction_id=${transactionId.parse(id)}&per_page=50`,
        z.array(adjustment).max(50),
        (value, meta) =>
          pagination.safeParse(meta).success &&
          value.every((item) => item.transaction_id === id) &&
          new Set(value.map((item) => item.id)).size === value.length
            ? value
            : null,
      );
    },
    createRefund(input: {
      transactionId: string;
      itemId: string;
      amountMinor: number;
      reason: string;
    }) {
      return request('/adjustments', adjustment, (value) => value, {
        createsTransaction: true,
        body: {
          transaction_id: transactionId.parse(input.transactionId),
          action: 'refund',
          type: 'partial',
          tax_mode: 'internal',
          reason: input.reason,
          items: [
            {
              item_id: providerTransactionItemId.parse(input.itemId),
              type: 'partial',
              amount: String(
                z
                  .number()
                  .int()
                  .positive()
                  .max(999_999_999_999)
                  .parse(input.amountMinor),
              ),
            },
          ],
        },
      });
    },
  };
}

export function showsDurableAdjustments(
  history: readonly PaddleAdjustment[],
  evidence: readonly {
    providerAdjustmentId: string;
    state: PaddleAdjustment['status'];
    amountMinor: number;
    observedAt: number;
  }[],
) {
  const byId = new Map(history.map((item) => [item.id, item]));
  return evidence.every((previous) => {
    const current = byId.get(previous.providerAdjustmentId);
    return (
      current !== undefined &&
      current.updated_at >= previous.observedAt &&
      current.totals.total === previous.amountMinor &&
      (current.updated_at > previous.observedAt ||
        current.status === previous.state)
    );
  });
}

/** Unknown adjustments or overlapping chargebacks require review before another refund. */
export function refundableMinor(
  transaction: RefundTransaction,
  adjustments: readonly PaddleAdjustment[],
  itemId: string,
) {
  const originalItem = transaction.details.line_items.find(
    (item) => item.id === itemId,
  );
  if (!originalItem) return 0;
  let previousTotal = 0;
  let previousItem = 0;
  for (const entry of adjustments) {
    if (
      entry.transaction_id !== transaction.id ||
      entry.customer_id !== transaction.customer_id ||
      entry.currency_code !== transaction.currency_code ||
      entry.status === 'pending_approval'
    )
      return 0;
    if (entry.status !== 'approved') continue;
    if (!['refund', 'credit'].includes(entry.action)) return 0;
    previousTotal += entry.totals.total;
    previousItem += entry.items
      .filter((item) => item.item_id === itemId)
      .reduce((sum, item) => sum + item.totals.total, 0);
  }
  return Math.max(
    0,
    Math.min(
      originalItem.totals.total - previousItem,
      transaction.details.totals.total - previousTotal,
    ),
  );
}
