import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseSettings } from './index';
import { authorization, ok, snapshot, type Settings } from './report';

// An operator exports exactly one Business. Only give the reader its directory.
export async function exportDaily(
  config: string,
  lane: Settings['lane'],
  key: string,
  token: string,
  now = Date.now(),
  root = join(homedir(), '.tofler', 'daily'),
  analyticsKey?: string,
  edgeAnalyticsToken?: string,
) {
  const c = parseSettings(config, lane);
  const p = c.products.find((product) => product.key === key);
  if (!p) throw Error('Unknown business');
  const env = {
    REPORT_KEYS: JSON.stringify({ [key]: token }),
    POSTHOG_READ_KEY: analyticsKey,
    CLOUDFLARE_ANALYTICS_READ_TOKEN: edgeAnalyticsToken,
  };
  const source = await ok(p.backend + '/v1/monitoring/source', 204, {
    headers: authorization(p, env),
  });
  const data = await snapshot(c, p, env, now, source);
  const runId = key + '-' + data.date;
  const dir = join(root, key);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const journal = {
    runId,
    observation:
      data.status === 'reported' ? '' : 'Check missing service data first',
    hypothesis: '',
    action: '',
    result: '',
    nextReview: '',
  };
  const save = async (suffix: string, record: unknown) => {
    try {
      await writeFile(
        join(dir, data.date + suffix),
        JSON.stringify(record, null, 2) + '\n',
        { flag: 'wx', mode: 0o600 },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  };
  await save('.json', { runId, ...data });
  await save('.journal.json', journal);
  return runId;
}
