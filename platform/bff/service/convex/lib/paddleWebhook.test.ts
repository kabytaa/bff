import { describe, expect, it } from 'vitest';

import {
  readBoundedPaddleWebhookBody,
  verifyPaddleWebhook,
} from './paddleWebhook';

const timestamp = 1_796_284_800;
const now = timestamp * 1_000;
const secret = 'synthetic-platform-signing-secret';
const simulationSecret = 'synthetic-simulation-signing-secret';
const encoder = new TextEncoder();
const eventId = `evt_${'e'.repeat(26)}`;
const transactionId = `txn_${'t'.repeat(26)}`;
const privateEvent = {
  event_id: eventId,
  event_type: 'transaction.completed',
  occurred_at: '2026-12-03T08:01:00.123456Z',
  data: {
    id: transactionId,
    email: 'redacted@example.invalid',
    custom_data: { pii: 'Customer ☕' },
  },
};

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

async function signed(body: string, keyValue = secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(keyValue),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(`${timestamp}:${body}`),
  );
  return {
    body: encoder.encode(body),
    signature: `ts=${timestamp};h1=${hex(new Uint8Array(digest))}`,
  };
}

describe('Paddle webhook boundary', () => {
  it('authenticates exact bytes, emits only qualified references, and hashes the raw payload', async () => {
    const raw = JSON.stringify(privateEvent, null, 2);
    const input = await signed(raw);
    const expectedDigest = hex(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', encoder.encode(raw)),
      ),
    );
    await expect(
      verifyPaddleWebhook({ ...input, secret, now }),
    ).resolves.toEqual({
      ok: true,
      data: {
        eventId,
        eventType: 'transaction.completed',
        objectId: transactionId,
        occurredAt: Date.parse(privateEvent.occurred_at),
        payloadDigest: expectedDigest,
      },
    });
    await expect(
      verifyPaddleWebhook({
        ...input,
        body: encoder.encode(JSON.stringify(privateEvent)),
        secret,
        now,
      }),
    ).resolves.toEqual({ ok: false, code: 'invalid_signature' });
  });

  it('rejects missing, stale, future, malformed or wrong-destination signatures', async () => {
    const input = await signed(JSON.stringify(privateEvent));
    const otherIngress = await signed(
      JSON.stringify(privateEvent),
      simulationSecret,
    );
    for (const parameters of [
      { ...input, secret, now: now + 5_001 },
      { ...input, secret, now: now - 5_001 },
      { ...input, signature: null, secret, now },
      {
        ...input,
        signature: `${input.signature};ts=${timestamp}`,
        secret,
        now,
      },
      { ...input, signature: `${input.signature};h1=invalid`, secret, now },
      { ...otherIngress, secret, now },
    ])
      await expect(verifyPaddleWebhook(parameters)).resolves.toEqual({
        ok: false,
        code: 'invalid_signature',
      });
    await expect(
      verifyPaddleWebhook({ ...otherIngress, secret: simulationSecret, now }),
    ).resolves.toMatchObject({ ok: true });
  });

  it('accepts a rotating signature while rejecting unsupported events and malformed signed envelopes', async () => {
    const input = await signed(JSON.stringify(privateEvent));
    await expect(
      verifyPaddleWebhook({
        ...input,
        signature: `${input.signature};h1=${'0'.repeat(64)}`,
        secret,
        now,
      }),
    ).resolves.toMatchObject({ ok: true });
    const unrecognized = await signed(
      JSON.stringify({ ...privateEvent, event_type: 'subscription.paused' }),
    );
    await expect(
      verifyPaddleWebhook({ ...unrecognized, secret, now }),
    ).resolves.toEqual({ ok: false, code: 'unsupported_event' });
    const adjustment = await signed(
      JSON.stringify({
        ...privateEvent,
        event_type: 'adjustment.updated',
        data: { id: `adj_${'r'.repeat(26)}` },
      }),
    );
    await expect(
      verifyPaddleWebhook({ ...adjustment, secret, now }),
    ).resolves.toMatchObject({
      ok: true,
      data: {
        eventType: 'adjustment.updated',
        objectId: `adj_${'r'.repeat(26)}`,
      },
    });
    for (const payload of [
      '{',
      JSON.stringify({
        ...privateEvent,
        data: { id: `sub_${'s'.repeat(26)}` },
      }),
      JSON.stringify({ ...privateEvent, occurred_at: 'bad-date' }),
    ]) {
      const bad = await signed(payload);
      await expect(
        verifyPaddleWebhook({ ...bad, secret, now }),
      ).resolves.toEqual({ ok: false, code: 'invalid_payload' });
    }
  });

  it('enforces stream size and JSON media type before signature verification', async () => {
    const url = 'https://sandbox-webhook.example.invalid';
    const raw = '{ "keep_whitespace": true }';
    await expect(
      readBoundedPaddleWebhookBody(
        new Request(url, { method: 'POST', body: raw }),
      ),
    ).resolves.toEqual({ ok: false, status: 415 });
    const headers = { 'content-type': 'application/json; charset=utf-8' };
    await expect(
      readBoundedPaddleWebhookBody(
        new Request(url, { method: 'POST', headers, body: raw }),
      ),
    ).resolves.toEqual({ ok: true, body: encoder.encode(raw) });
    const oversized = new Request(url, {
      method: 'POST',
      headers,
      body: 'x'.repeat(256 * 1024 + 1),
    });
    await expect(readBoundedPaddleWebhookBody(oversized)).resolves.toEqual({
      ok: false,
      status: 413,
    });
  });
});
