import {
  billingPromotionInputSchema,
  type BillingPromotionInput,
} from '@bff/contracts';

const storageKey = 'tablecards:private-offer-sign-in';
const signInWindow = 15 * 60 * 1000;

export function privatePromotionFromHash(hash: string) {
  if (!hash.startsWith('#') || hash.length > 100) return undefined;
  const search = new URLSearchParams(hash.slice(1));
  if (search.size !== 1) return undefined;
  const parsed = billingPromotionInputSchema.safeParse({
    kind: 'link',
    value: search.get('promotion'),
  });
  return parsed.success && parsed.data.kind === 'link'
    ? parsed.data
    : undefined;
}

export function holdPrivatePromotionDuringSignIn(
  link: BillingPromotionInput & { kind: 'link' },
) {
  try {
    window.sessionStorage.setItem(storageKey, `${Date.now()}:${link.value}`);
  } catch {
    // The original link can be opened again when tab storage is unavailable.
  }
}

export function readHeldPrivatePromotion() {
  let held: string | null;
  try {
    held = window.sessionStorage.getItem(storageKey);
  } catch {
    return undefined;
  }
  const parsed = held?.match(/^(\d+):([A-Za-z0-9_-]{32,64})$/u);
  if (!parsed || Date.now() - Number(parsed[1]) >= signInWindow)
    return undefined;
  return privatePromotionFromHash(`#promotion=${parsed[2]}`);
}

export function forgetHeldPrivatePromotion() {
  try {
    window.sessionStorage.removeItem(storageKey);
  } catch {
    // Storage was already unavailable for this tab.
  }
}
