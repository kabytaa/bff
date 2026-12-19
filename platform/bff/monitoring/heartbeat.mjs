import { pathToFileURL } from 'node:url';

export function checkHeartbeat(value, now = Date.now()) {
  const elapsed = now - value?.at;
  if (
    !Number.isSafeInteger(value?.at) ||
    elapsed < -60000 ||
    elapsed > 20 * 60000 ||
    value.deliveryFailed !== false
  )
    throw Error('Monitor is overdue or could not deliver a report.');
}

async function checkRemote() {
  const { MONITOR_ACCOUNT, MONITOR_KV, MONITOR_KV_READ_TOKEN } = process.env;
  if (
    ![MONITOR_ACCOUNT, MONITOR_KV].every((v) => /^[a-f0-9]{32}$/u.test(v)) ||
    !MONITOR_KV_READ_TOKEN
  )
    throw Error('Heartbeat reader is unconfigured.');
  const url = `https://api.cloudflare.com/client/v4/accounts/${MONITOR_ACCOUNT}/storage/kv/namespaces/${MONITOR_KV}/values/heartbeat`;
  const r = await fetch(url, {
    headers: { authorization: 'Bearer ' + MONITOR_KV_READ_TOKEN },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw Error('Missing heartbeat.');
  checkHeartbeat(await r.json());
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await checkRemote().catch(() => {
    console.error(
      'Business monitor heartbeat is missing, stale or failed delivery.',
    );
    process.exitCode = 1;
  });
