import { fail } from './errors';
import {
  paddleSetting,
  paymentConnection,
  sandboxEnvironmentKey,
} from './paymentConfiguration';

const encode = new TextEncoder();
const handoffLifetime = 60 * 60 * 1000;

export function billingHandoffExpiration(issuedAt: number) {
  return issuedAt + handoffLifetime;
}

export function requireFreshBillingHandoff(expiresAt: number, now: number) {
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now)
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
}

function message(
  environmentKey: string,
  order: string,
  session: string,
  expiresAt: number,
) {
  return encode.encode(
    JSON.stringify([
      environmentKey === sandboxEnvironmentKey
        ? 'sandbox-billing-handoff/v1'
        : 'live-billing-handoff/v1',
      environmentKey,
      order,
      session,
      expiresAt,
    ]),
  );
}

async function handoffKey(environmentKey: string) {
  const { mode } = paymentConnection(environmentKey);
  const secret = paddleSetting(mode, 'HANDOFF_SECRET');
  if (!secret || !/^[A-Za-z0-9_-]{43,120}$/u.test(secret)) {
    return fail('CONFIGURATION_ERROR', 'The payment handoff is unavailable');
  }
  return crypto.subtle.importKey(
    'raw',
    encode.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function makeBillingHandoff(
  environmentKey: string,
  order: string,
  session: string,
  now: number,
) {
  const expiresAt = billingHandoffExpiration(now);
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      await handoffKey(environmentKey),
      message(environmentKey, order, session, expiresAt),
    ),
  );
  const mac = btoa(String.fromCharCode(...signature))
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
    .replace(/=+$/u, '');
  return `${session}.${expiresAt}.${mac}`;
}

export function readUnverifiedBillingHandoffScope(proof: string, now: number) {
  const match = /^([\w-]{12,128})\.(\d{13})\.([\w-]{43})$/u.exec(proof);
  if (!match)
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  const [, session, expiry, mac] = match;
  const expiresAt = Number(expiry);
  requireFreshBillingHandoff(expiresAt, now);
  if (!session || !mac || expiresAt - now > handoffLifetime) {
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  }
  return {
    session: session,
    expiresAt,
    issuedAt: expiresAt - handoffLifetime,
    mac,
  };
}

export async function verifyBillingHandoffDetails(
  environmentKey: string,
  order: string,
  proof: string,
  now: number,
) {
  const { session, expiresAt, issuedAt, mac } =
    readUnverifiedBillingHandoffScope(proof, now);
  const bytes = Uint8Array.from(
    atob(mac.replace(/-/gu, '+').replace(/_/gu, '/') + '='),
    (character) => character.charCodeAt(0),
  );
  try {
    paymentConnection(environmentKey);
  } catch {
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  }
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      await handoffKey(environmentKey),
      bytes,
      message(environmentKey, order, session, expiresAt),
    ))
  )
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  return { session, issuedAt, expiresAt };
}

export async function verifyBillingHandoff(
  environmentKey: string,
  order: string,
  proof: string,
  now: number,
) {
  return (await verifyBillingHandoffDetails(environmentKey, order, proof, now))
    .session;
}
