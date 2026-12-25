import { readFile } from 'node:fs/promises';
import { exportDaily } from './workspace';

async function main() {
  const [config, lane, business] = process.argv.slice(2);
  if (!config || !business || (lane !== 'development' && lane !== 'production'))
    throw Error('Expected configuration path, lane and business key');
  const id = await exportDaily(
    await readFile(config, 'utf8'),
    lane,
    business,
    process.env.MONITOR_REPORT_TOKEN ?? '',
    Date.now(),
    undefined,
    process.env.POSTHOG_READ_KEY,
    process.env.CLOUDFLARE_ANALYTICS_READ_TOKEN,
  );
  console.info(id);
}
void main().catch(() => {
  console.error(
    'Could not export the scoped daily summary. Check the environment, settings and local directory.',
  );
  process.exitCode = 1;
});
