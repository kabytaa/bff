import {
  BILLING_LINK_WINDOW_MS,
  billingLinkReferenceSchema,
} from '@bff/contracts';

const storageKey = 'tablecards:payment-link-sign-in';

export function paymentLinkFromHash(hash: string) {
  if (!hash.startsWith('#billing=') || hash.length > 128) return undefined;
  const parsed = billingLinkReferenceSchema.safeParse(hash.slice(9));
  return parsed.success ? parsed.data : undefined;
}

export function holdPaymentLink(reference: string) {
  try {
    window.sessionStorage.setItem(storageKey, Date.now() + ':' + reference);
  } catch {
    // When storage is unavailable, the email can be reopened after sign-in.
  }
}

export function heldPaymentLink() {
  try {
    const held = window.sessionStorage.getItem(storageKey);
    if (!held) return undefined;
    const [timestamp, reference] = held.split(':');
    if (!timestamp || !reference || !/^\d{13}$/u.test(timestamp))
      return undefined;
    const elapsed = Date.now() - Number(timestamp);
    return elapsed >= 0 && elapsed < BILLING_LINK_WINDOW_MS
      ? paymentLinkFromHash('#billing=' + reference)
      : undefined;
  } catch {
    return undefined;
  }
}

export function forgetPaymentLink() {
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Storage was unavailable.
  }
}
