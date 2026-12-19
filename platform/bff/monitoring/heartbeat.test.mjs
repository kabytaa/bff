import { test } from 'node:test';
import { throws } from 'node:assert/strict';
import { checkHeartbeat } from './heartbeat.mjs';
test('heartbeat rejects missing, stale, future and failed delivery records', () => {
  const now = Date.now(),
    live = { at: now, deliveryFailed: false };
  checkHeartbeat(live, now);
  for (const value of [
    null,
    {},
    { ...live, at: now - 21 * 60000 },
    { ...live, at: now + 5 * 60000 },
    { ...live, deliveryFailed: true },
  ])
    throws(() => checkHeartbeat(value, now));
});
