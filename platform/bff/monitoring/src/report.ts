export interface Product {
  key: string;
  label: string;
  outcome: string;
  goal: string;
  web: string;
  gateway: string;
  backend: string;
  project: number;
  dashboard?: number;
  funnel: string[];
  available: string[];
}
export interface Settings {
  lane: 'production' | 'development';
  bff: string;
  auth: string;
  ops: string;
  products: Product[];
}
export interface Secrets {
  REPORT_KEYS: string;
  POSTHOG_READ_KEY?: string;
}
export async function request(url: string, options: RequestInit = {}) {
  // The Workers runtime accepts manual or follow. Never forward a bearer
  // credential across a redirect, and count any 3xx as a failed check.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      redirect: 'manual',
    });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      throw Error('Unexpected redirect');
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}
export async function ok(
  url: string,
  code = 200,
  options: RequestInit = {},
  check?: (r: Response) => Promise<boolean>,
) {
  try {
    const response = await request(url, options);
    if (check && response.status === code) return await check(response);
    await response.body?.cancel();
    return response.status === code;
  } catch {
    return false;
  }
}
const countKeys = [
  'signups',
  'active',
  'outcomes',
  'customersWithOutcome',
  'errors',
  'payments',
  'refunds',
  'purchases',
  'changes',
  'renewals',
  'accessPending',
] as const;
function count(n: unknown): n is number {
  return Number.isSafeInteger(n) && Number(n) >= 0;
}
export const day = 86400000;
export function parseSummary(
  raw: unknown,
  product: Product,
  start: number,
  end: number,
) {
  const row = raw as Record<string, unknown>;
  if (
    !row ||
    row.environmentKey !== product.key ||
    typeof row.release !== 'string' ||
    !/^[a-zA-Z0-9._-]{1,80}$/u.test(row.release) ||
    typeof row.complete !== 'boolean' ||
    typeof row.supportReview !== 'boolean' ||
    typeof row.paymentReview !== 'boolean' ||
    !count(row.start) ||
    !count(row.end) ||
    Math.abs(row.start - start) > 60000 ||
    Math.abs(row.end - end) > 60000 ||
    (row.lastEvent !== null && !count(row.lastEvent)) ||
    (row.firstOutcomes !== null && !count(row.firstOutcomes)) ||
    !countKeys.every((k) => count(row[k]))
  )
    return null;
  const counts = Object.fromEntries(
    countKeys.map((k) => [k, row[k]]),
  ) as Record<(typeof countKeys)[number], number>;
  return {
    ...counts,
    firstOutcomes: row.firstOutcomes,
    complete: row.complete,
    release: row.release,
    lastEvent: row.lastEvent,
    start: row.start,
    end: row.end,
    paymentReview: row.paymentReview,
    supportReview: row.supportReview,
  };
}
export function authorization(product: Product, env: Secrets) {
  const token = JSON.parse(env.REPORT_KEYS)[product.key];
  if (typeof token !== 'string' || token.length < 32)
    throw Error('Missing report authorization');
  return { authorization: 'Bearer ' + token };
}
export async function summary(
  config: Settings,
  product: Product,
  env: Secrets,
  now: number,
  period: 'yesterday' | 'previous' | 'recent',
) {
  try {
    const end =
      period === 'recent'
        ? now
        : Math.floor(now / day) * day - (period === 'previous' ? day : 0);
    const start = end - (period === 'recent' ? 900000 : day);
    const url = new URL('/v1/monitoring/report', config.bff);
    url.searchParams.set('environment', product.key);
    url.searchParams.set('period', period);
    const response = await request(url.href, {
      headers: authorization(product, env),
    });
    if (response.ok)
      return parseSummary(await response.json(), product, start, end);
  } catch {
    /* Keep the source unknown, without exposing request data. */
  }
  return null;
}
export const date = (at: number) => new Date(at).toISOString().slice(0, 10);

// Query aggregate visits only. The client ingestion token cannot read analytics.
async function visits(
  config: Settings,
  product: Product,
  key: string | undefined,
  start: number,
) {
  if (!key) return null;
  try {
    const events = product.funnel.map((name) => "'" + name + "'").join(',');
    const query =
      'SELECT event, uniqExact(distinct_id) FROM events WHERE timestamp >= toDateTime(' +
      start / 1000 +
      ", 'UTC') AND timestamp < toDateTime(" +
      (start + day) / 1000 +
      ", 'UTC') AND properties.environment = '" +
      config.lane +
      "' AND event IN (" +
      events +
      ') GROUP BY event';
    const response = await request(
      'https://eu.posthog.com/api/projects/' + product.project + '/query/',
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + key,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { results: unknown[][] };
    if (!Array.isArray(data.results)) return null;
    const totals: Record<string, number> = Object.fromEntries(
      product.funnel.map((k) => [k, 0]),
    );
    for (const [name, n] of data.results) {
      if (
        typeof name !== 'string' ||
        !product.funnel.includes(name) ||
        !count(n)
      )
        return null;
      totals[name] = n;
    }
    return totals;
  } catch {
    return null;
  }
}

export async function snapshot(
  config: Settings,
  p: Product,
  env: Secrets,
  now: number,
  reporting: boolean,
  gaps: Record<string, string[]> = {},
) {
  const start = Math.floor(now / day) * day - day;
  const [current, previous, observed, priorObserved] = await Promise.all([
    summary(config, p, env, now, 'yesterday'),
    summary(config, p, env, now, 'previous'),
    visits(config, p, env.POSTHOG_READ_KEY, start),
    visits(config, p, env.POSTHOG_READ_KEY, start - day),
  ]);
  if (current && gaps[date(start)]?.includes(p.key)) current.complete = false;
  if (previous && gaps[date(start - day)]?.includes(p.key))
    previous.complete = false;
  return {
    business: p.key,
    date: date(start),
    generatedAt: new Date(now).toISOString(),
    lane: config.lane,
    goal: p.goal,
    available: p.available,
    outcome: p.outcome,
    reporting,
    status:
      !reporting || !current
        ? 'unavailable'
        : current.complete
          ? 'reported'
          : 'incomplete',
    current,
    previous,
    observed,
    priorObserved,
    analytics:
      'https://eu.posthog.com/project/' +
      p.project +
      (p.dashboard ? '/dashboard/' + p.dashboard : ''),
    search: null,
    leads: null,
    priorDate: date(start - day),
  };
}
export type Snapshot = Awaited<ReturnType<typeof snapshot>>;

export function digest(s: Snapshot) {
  const row = s.current;
  const lines = [s.business];
  if (s.status === 'reported' && row) {
    lines.push(
      'Signups ' +
        row.signups +
        ' · Active ' +
        row.active +
        ' · ' +
        s.outcome +
        ' ' +
        row.outcomes +
        ' · Errors ' +
        row.errors,
      (s.lane === 'development' ? 'Sandbox payments ' : 'Payments ') +
        row.payments +
        ' · New orders fulfilled ' +
        row.purchases +
        ' · Access pending ' +
        row.accessPending +
        ' · Refunds ' +
        row.refunds,
    );
  } else lines.push('Business data ' + s.status);
  if (s.observed)
    lines.push(
      ...Object.entries(s.observed).map(([name, value]) => name + ' ' + value),
    );
  else lines.push('Browser data unavailable · ' + s.analytics);
  return lines.join('\n');
}
