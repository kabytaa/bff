import { z } from 'zod';

import { boundedBytes } from './operationsTransport';

const MAXIMUM_WEBHOOK_BYTES = 256 * 1024;
const SIGNATURE_TOLERANCE_MS = 5_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const envelopeSchema = z.object({
  event_id: z.string().regex(/^evt_[a-z\d]{26}$/),
  event_type: z.string().regex(/^[a-z_]{1,48}\.[a-z_]{1,48}$/),
  occurred_at: z.string().max(48).datetime({ offset: true }),
  data: z.object({ id: z.string().min(1).max(64) }),
});

const supportedEvent = z.enum([
  'transaction.completed',
  'transaction.payment_failed',
  'transaction.canceled',
  'subscription.created',
  'subscription.updated',
  'subscription.canceled',
  'adjustment.created',
  'adjustment.updated',
]);

export interface PaddleWebhookObservation {
  eventId: string;
  eventType: z.infer<typeof supportedEvent>;
  objectId: string;
  occurredAt: number;
  payloadDigest: string;
}

export type PaddleWebhookResult =
  | { ok: true; data: PaddleWebhookObservation }
  | {
      ok: false;
      code: 'invalid_signature' | 'invalid_payload' | 'unsupported_event';
    };

/** Read the exact signed bytes and enforce the cap even without Content-Length. */
export async function readBoundedPaddleWebhookBody(request: Request) {
  const contentType = request.headers
    .get('content-type')
    ?.split(';')[0]
    ?.trim();
  if (contentType?.toLowerCase() !== 'application/json')
    return { ok: false, status: 415 } as const;
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null && Number(contentLength) > MAXIMUM_WEBHOOK_BYTES)
    return { ok: false, status: 413 } as const;
  try {
    const body = await boundedBytes(request.body, MAXIMUM_WEBHOOK_BYTES);
    return { ok: true, body } as const;
  } catch (error) {
    if (error instanceof Error && 'status' in error && error.status === 413)
      return { ok: false, status: 413 } as const;
    return { ok: false, status: 400 } as const;
  }
}

function parseSignature(header: string | null) {
  if (!header || header.length > 512) return null;
  let timestamp: string | undefined;
  const signatures: Uint8Array<ArrayBuffer>[] = [];
  for (const rawPart of header.split(';')) {
    const part = rawPart.trim();
    if (/^ts=\d{1,12}$/.test(part)) {
      if (timestamp !== undefined) return null;
      timestamp = part.slice(3);
    } else if (/^h1=[0-9a-f]{64}$/i.test(part) && part.startsWith('h1=')) {
      const signature = new Uint8Array(32);
      for (let index = 0; index < signature.length; index += 1)
        signature[index] = Number.parseInt(
          part.slice(3 + 2 * index, 5 + 2 * index),
          16,
        );
      signatures.push(signature);
    } else {
      return null;
    }
  }
  return timestamp && signatures.length > 0 && signatures.length <= 4
    ? { timestamp, signatures }
    : null;
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

/** Use the secret for the already-authorized platform or simulation destination. */
export async function verifyPaddleWebhook({
  body,
  signature,
  secret,
  now,
}: {
  body: Uint8Array;
  signature: string | null;
  secret: string;
  now: number;
}): Promise<PaddleWebhookResult> {
  const signed = parseSignature(signature);
  if (
    !signed ||
    !Number.isSafeInteger(now) ||
    Math.abs(now - Number(signed.timestamp) * 1_000) > SIGNATURE_TOLERANCE_MS ||
    typeof secret !== 'string' ||
    secret.length < 16 ||
    secret.length > 256 ||
    body.byteLength === 0 ||
    body.byteLength > MAXIMUM_WEBHOOK_BYTES
  )
    return { ok: false, code: 'invalid_signature' };

  // Signed payload is the exact decimal timestamp, a colon and the unmodified body.
  // An owned buffer also prevents caller mutation during async verification/digest.
  const prefix = encoder.encode(`${signed.timestamp}:`);
  const signedBytes = new Uint8Array(prefix.length + body.byteLength);
  signedBytes.set(prefix);
  signedBytes.set(body, prefix.length);
  const copiedBody = signedBytes.subarray(prefix.length);
  try {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const results = await Promise.all(
      signed.signatures.map((value) =>
        crypto.subtle.verify('HMAC', key, value, signedBytes),
      ),
    );
    if (!results.includes(true))
      return { ok: false, code: 'invalid_signature' };
  } catch {
    return { ok: false, code: 'invalid_signature' };
  }

  try {
    const envelope = envelopeSchema.safeParse(
      JSON.parse(decoder.decode(copiedBody)),
    );
    if (!envelope.success) return { ok: false, code: 'invalid_payload' };
    const { event_id, event_type, occurred_at, data } = envelope.data;
    const eventType = supportedEvent.safeParse(event_type);
    if (!eventType.success) return { ok: false, code: 'unsupported_event' };
    const idPattern = eventType.data.startsWith('subscription.')
      ? /^sub_[a-z\d]{26}$/
      : eventType.data.startsWith('adjustment.')
        ? /^adj_[a-z\d]{26}$/
        : /^txn_[a-z\d]{26}$/;
    const occurredAt = Date.parse(occurred_at);
    if (!idPattern.test(data.id) || !Number.isSafeInteger(occurredAt))
      return { ok: false, code: 'invalid_payload' };
    const payloadDigest = hex(
      new Uint8Array(await crypto.subtle.digest('SHA-256', copiedBody)),
    );
    return {
      ok: true,
      data: {
        eventId: event_id,
        eventType: eventType.data,
        objectId: data.id,
        occurredAt,
        payloadDigest,
      },
    };
  } catch {
    return { ok: false, code: 'invalid_payload' };
  }
}
