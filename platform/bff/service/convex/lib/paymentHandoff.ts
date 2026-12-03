import { fail } from './errors';

const encode = new TextEncoder();
const handoffLifetime = 60 * 60 * 1000;

function message(
  environmentKey: string,
  order: string,
  session: string,
  expiresAt: number,
) {
  return encode.encode(
    JSON.stringify([
      'sandbox-billing-handoff/v1',
      environmentKey,
      order,
      session,
      expiresAt,
    ]),
  );
}

async function handoffKey() {
  const secret = process.env.BFF_PADDLE_SANDBOX_HANDOFF_SECRET;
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
  const expiresAt = now + handoffLifetime;
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      await handoffKey(),
      message(environmentKey, order, session, expiresAt),
    ),
  );
  const mac = btoa(String.fromCharCode(...signature))
    .replace(/\+/gu, '-')
    .replace(/\//gu, '_')
    .replace(/=+$/u, '');
  return `${session}.${expiresAt}.${mac}`;
}

export async function verifyBillingHandoff(
  environmentKey: string,
  order: string,
  proof: string,
  now: number,
) {
  const match = /^([\w-]{12,128})\.(\d{13})\.([\w-]{43})$/u.exec(proof);
  if (!match)
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  const [, session, expiry, mac] = match;
  const expiresAt = Number(expiry);
  if (
    !session ||
    !mac ||
    expiresAt <= now ||
    expiresAt - now > handoffLifetime
  ) {
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  }
  const bytes = Uint8Array.from(
    atob(mac.replace(/-/gu, '+').replace(/_/gu, '/') + '='),
    (character) => character.charCodeAt(0),
  );
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      await handoffKey(),
      bytes,
      message(environmentKey, order, session, expiresAt),
    ))
  )
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  return session;
}
