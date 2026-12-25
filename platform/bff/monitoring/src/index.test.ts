import { afterEach, expect, it, vi } from 'vitest';
import { parseSettings, run, type Bindings } from './index';
import { day, snapshot, type Product } from './report';

const now = Date.UTC(2026, 9, 10, 7);
function fixture() {
  const state = new Map<string, string>();
  const p: Product = {
    key: 'example-development',
    label: 'Example',
    outcome: 'Ready',
    goal: 'Complete',
    web: 'https://demo.invalid',
    gateway: 'https://gateway.invalid',
    backend: 'https://service.invalid',
    project: 12,
    funnel: ['example_open'],
    available: ['free'],
  };
  const c = {
    lane: 'development' as const,
    auth: 'https://auth.invalid',
    ops: 'https://ops.invalid',
    bff: 'https://bff.invalid',
    products: [p],
  };
  const env: Bindings = {
    LANE: 'development',
    DELIVERY: 'capture',
    STATE: {
      get: async (k) => state.get(k) ?? null,
      put: async (k, v) => {
        state.set(k, v);
      },
    },
    CONFIG: JSON.stringify(c),
    REPORT_KEYS: JSON.stringify({ [p.key]: 'a'.repeat(48) }),
  };
  const scenario = {
    now,
    errors: 0,
    delivery: true,
    web: true,
    source: true,
    posthog: true,
    telegram: true,
    edge: true,
  };
  const mock = vi.fn(async (url: string, options: RequestInit = {}) => {
    expect(options.redirect).toBe('manual');
    if (url === 'https://api.cloudflare.com/client/v4/graphql') {
      expect(options.headers).toEqual({
        authorization: 'Bearer edge-fixture',
        'content-type': 'application/json',
      });
      const { variables } = JSON.parse(String(options.body));
      expect(variables).toEqual({
        zoneTag: 'a'.repeat(32),
        filter: {
          datetime_geq: '2026-10-09T00:00:00.000Z',
          datetime_lt: '2026-10-10T00:00:00.000Z',
          clientRequestHttpHost: 'demo.invalid',
          requestSource: 'eyeball',
          clientRequestHttpMethodName: 'GET',
          edgeResponseStatus: 200,
          clientRequestPath_in: ['/', '/guide'],
        },
      });
      return Response.json(
        scenario.edge
          ? {
              data: {
                viewer: {
                  zones: [
                    {
                      httpRequestsAdaptiveGroups: [
                        {
                          count: 68,
                          sum: { visits: 63 },
                          dimensions: { clientRequestPath: '/' },
                        },
                        {
                          count: 25,
                          sum: { visits: 14 },
                          dimensions: { clientRequestPath: '/guide' },
                        },
                      ],
                    },
                  ],
                },
              },
            }
          : { errors: [{ message: 'private-provider-error' }] },
      );
    }
    if (url.includes('telegram.org'))
      return Response.json({ ok: scenario.telegram });
    if (url.includes('posthog.com'))
      return Response.json({
        results: scenario.posthog ? [['example_open', 4]] : undefined,
      });
    if (url.includes('report?')) {
      expect(options.headers).toEqual({
        authorization: 'Bearer ' + 'a'.repeat(48),
      });
      const period = new URL(url).searchParams.get('period');
      const end =
        period === 'recent'
          ? scenario.now
          : Math.floor(scenario.now / day) * day -
            (period === 'previous' ? day : 0);
      return Response.json({
        environmentKey: p.key,
        release: 'v2',
        complete: true,
        start: end - (period === 'recent' ? 900000 : day),
        end,
        signups: 0,
        active: 0,
        outcomes: 0,
        customersWithOutcome: 0,
        firstOutcomes: 0,
        errors: scenario.errors,
        payments: 0,
        refunds: 0,
        renewals: 0,
        purchases: 0,
        changes: 0,
        accessPending: 0,
        paymentReview: false,
        supportReview: !scenario.delivery,
        lastEvent: null,
        other: 'raw-leak',
      });
    }
    if (url.endsWith('/source'))
      return new Response(null, { status: scenario.source ? 204 : 503 });
    if (url.endsWith('/health'))
      return Response.json({ status: 'ok', version: 'dev' });
    if (url.endsWith('/context')) return new Response(null, { status: 401 });
    if (!scenario.web && url.startsWith(p.web)) throw Error('raw-leak');
    return new Response('<div id="root"></div>', {
      headers: { 'content-type': 'text/html' },
    });
  });
  vi.stubGlobal('fetch', mock);
  const tick = async (n: number) => {
    scenario.now = now + n * 300000;
    await run(env, scenario.now);
  };
  return {
    env,
    state,
    tick,
    scenario,
    p,
    c,
    mock,
    alerts: () =>
      [...state].filter(([k]) => k.startsWith('test/alerts')).map(([, v]) => v),
  };
}
afterEach(() => vi.unstubAllGlobals());
it('keeps uptime alerts and recovery without any backend reads or false recoveries during the quota pause', async () => {
  const { env, tick, scenario, state, alerts, mock, c, p } = fixture();
  env.UPTIME_ONLY = 'true';
  env.REPORT_KEYS = '';
  state.set(
    'heartbeat',
    JSON.stringify({
      at: now - 300000,
      incidents: { 'shared service': { sent: true, since: now - 600000 } },
      deliveryFailed: false,
      missingSources: [],
    }),
  );
  scenario.web = false;
  await tick(0);
  await tick(1);
  await tick(2);
  scenario.web = true;
  await tick(3);
  expect(alerts()).toHaveLength(2);
  expect(alerts()[0]).toContain('Check example-development homepage');
  expect(alerts()[1]).toContain('Recovered example-development homepage');
  expect(alerts().join('')).not.toContain('Recovered shared service');
  expect([...state.keys()].some((k) => k.includes('daily'))).toBe(false);
  expect(new Set(mock.mock.calls.map(([url]) => url))).toEqual(
    new Set([
      c.auth + '/',
      p.web + '/',
      p.gateway + '/_tofler/session-gateway/health',
    ]),
  );
  expect(JSON.parse(state.get('heartbeat')!).gaps['2026-10-10']).toEqual([
    p.key,
  ]);
});
it('captures one grouped daily report, omitting raw evidence and labeling missing metrics', async () => {
  const { tick, state, mock, alerts } = fixture();
  await tick(0);
  const n = mock.mock.calls.length;
  await tick(0);
  expect(mock.mock.calls).toHaveLength(n);
  await tick(1);
  expect(alerts()).toHaveLength(0);
  expect(state.get('test/daily-2026-10-09')).toContain('Ready 0');
  expect(state.get('test/daily-2026-10-09')).toContain(
    'Browser data unavailable',
  );
  expect(JSON.stringify([...state])).not.toContain('raw-leak');
  expect(state.has('daily/example-development/2026-10-09')).toBe(true);
});
it('alerts once per incident, suppresses repeats and recovers after service returns', async () => {
  const { scenario, tick, alerts } = fixture();
  scenario.web = false;
  scenario.errors = 3;
  scenario.delivery = false;
  await tick(0);
  expect(alerts()).toHaveLength(0);
  await tick(1);
  await tick(2);
  expect(alerts()).toHaveLength(1);
  expect(alerts()[0]).toContain('homepage');
  expect(alerts()[0]).toContain('support delivery');
  expect(alerts()[0]).toContain('repeated errors');
  scenario.delivery = true;
  scenario.web = true;
  scenario.errors = 0;
  await tick(3);
  await tick(4);
  expect(alerts()).toHaveLength(2);
  expect(alerts()[1]).toContain('Recovered');
});
it('stores a daily report once while pairing, keeps alerts visible and delivers once after pairing', async () => {
  const { env, c, p, tick, mock, state, scenario } = fixture();
  env.LANE = 'production';
  env.DELIVERY = 'telegram';
  env.TELEGRAM_BOT_TOKEN = 'fake';
  p.key = 'example-production';
  env.REPORT_KEYS = JSON.stringify({ [p.key]: 'a'.repeat(48) });
  env.CONFIG = JSON.stringify({ ...c, lane: env.LANE });
  const calls = (part: string) =>
    mock.mock.calls.filter(([url]) => url.includes(part));
  const heartbeat = () => JSON.parse(state.get('heartbeat')!);
  await tick(0);
  await tick(1);
  expect(state.has('daily/example-production/2026-10-09')).toBe(true);
  expect(heartbeat().storedOnly).toBe('2026-10-09');
  expect(heartbeat().daily).toBeUndefined();
  expect(calls('period=yesterday')).toHaveLength(1);
  expect(calls('telegram.org')).toHaveLength(0);
  scenario.web = false;
  await tick(2);
  await expect(tick(3)).rejects.toThrow('delivery failed');
  expect(heartbeat().deliveryFailed).toBe(true);
  env.TELEGRAM_CHAT_ID = 'mock';
  await tick(4);
  await tick(5);
  expect(heartbeat().daily).toBe('2026-10-09');
  expect(heartbeat().storedOnly).toBeUndefined();
  expect(calls('telegram.org')).toHaveLength(2);
});
it('distinguishes a missing source and a quiet day and makes unsuccessful Telegram deliveries retryable', async () => {
  const { env, scenario, tick, state } = fixture();
  scenario.source = false;
  env.DELIVERY = 'telegram';
  env.TELEGRAM_BOT_TOKEN = 'fake';
  env.TELEGRAM_CHAT_ID = 'mock';
  scenario.telegram = false;
  await expect(tick(0)).rejects.toThrow('delivery failed');
  expect(JSON.parse(state.get('heartbeat')!)).toMatchObject({
    deliveryFailed: true,
  });
  expect(
    JSON.parse(state.get('daily/example-development/2026-10-09')!),
  ).toMatchObject({ status: 'unavailable' });
  scenario.telegram = true;
  await tick(1);
  expect(JSON.parse(state.get('heartbeat')!)).toMatchObject({
    daily: '2026-10-09',
    deliveryFailed: false,
  });
});
it('restricts analytics counts and rejects mismatched configuration', async () => {
  const { c, p, env, scenario } = fixture();
  const read = () => snapshot(c, p, env, now, true);
  expect(() => parseSettings(env.CONFIG, 'production')).toThrow();
  expect(() =>
    parseSettings(env.CONFIG.replace('example_open', "x'"), 'development'),
  ).toThrow();
  env.POSTHOG_READ_KEY = 'mock';
  expect((await read()).observed).toEqual({ example_open: 4 });
  scenario.posthog = false;
  expect((await read()).observed).toBeNull();
});

it('exports one private daily summary without changing a previous experiment or exposing credentials', async () => {
  const { mkdtemp, readFile, readdir, writeFile } =
    await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { exportDaily } = await import('./workspace');
  const { env, p } = fixture();
  const root = await mkdtemp(join(tmpdir(), 'business-report-'));
  const save = (key: string) =>
    exportDaily(env.CONFIG, 'development', key, 'a'.repeat(48), now, root);
  await expect(save('other-development')).rejects.toThrow('Unknown business');
  await save(p.key);
  const dir = join(root, p.key);
  const journal = join(dir, '2026-10-09.journal.json');
  await writeFile(journal, '{"observation":"preserve me"}');
  await save(p.key);
  expect(await readdir(dir)).toHaveLength(2);
  expect(await readFile(journal, 'utf8')).toContain('preserve me');
  const report = await readFile(join(dir, '2026-10-09.json'), 'utf8');
  expect(JSON.parse(report)).toMatchObject({
    business: p.key,
    date: '2026-10-09',
    observed: null,
    search: null,
    leads: null,
  });
  expect(report).not.toContain('a'.repeat(48));
});
it('preserves gaps for a prior day even after successful recovery', async () => {
  const { tick, scenario, state } = fixture();
  scenario.source = false;
  await tick(0);
  scenario.source = true;
  await tick(1);
  await tick(288);
  expect(state.get('test/daily-2026-10-10')).toContain(
    'Business data incomplete',
  );
  await tick(576);
  const next = JSON.parse(state.get('daily/example-development/2026-10-11')!);
  expect(next.status).toBe('reported');
  expect(next.previous.complete).toBe(false);
});

it('includes independently estimated edge totals once in the daily report, even across delivery retries', async () => {
  const { env, c, p, tick, mock, state, scenario } = fixture();
  p.traffic = { zoneTag: 'a'.repeat(32), paths: ['/', '/guide'] };
  env.LANE = 'production';
  env.DELIVERY = 'telegram';
  env.TELEGRAM_BOT_TOKEN = 'fake';
  env.TELEGRAM_CHAT_ID = 'mock';
  env.CLOUDFLARE_ANALYTICS_READ_TOKEN = 'edge-fixture';
  p.key = 'example-production';
  env.REPORT_KEYS = JSON.stringify({ [p.key]: 'a'.repeat(48) });
  env.CONFIG = JSON.stringify({ ...c, lane: env.LANE });
  scenario.telegram = false;
  await expect(tick(0)).rejects.toThrow('delivery failed');
  const saved = JSON.parse(state.get('daily/example-production/2026-10-09')!);
  expect(saved.traffic).toEqual({
    pageRequests: 93,
    entryVisits: 77,
    pages: {
      '/': { pageRequests: 68, entryVisits: 63 },
      '/guide': { pageRequests: 25, entryVisits: 14 },
    },
  });
  expect(saved.observed).toBeNull();
  scenario.telegram = true;
  await tick(1);
  await tick(2);
  expect(
    mock.mock.calls.filter(([url]) => url.endsWith('/graphql')),
  ).toHaveLength(1);
  const telegram = mock.mock.calls.filter(([url]) =>
    url.includes('telegram.org'),
  );
  expect(String(telegram[0]?.[1]?.body)).toContain(
    'Estimated public page requests 93',
  );
  expect(String(telegram[0]?.[1]?.body)).toContain('not unique visitors');
  expect(JSON.stringify([...state])).not.toContain('edge-fixture');
});

it('keeps missing and errored aggregate sources null and does not query a paused lane', async () => {
  const { env, c, p, mock, scenario, tick } = fixture();
  p.traffic = { zoneTag: 'a'.repeat(32), paths: ['/', '/guide'] };
  env.CONFIG = JSON.stringify(c);
  expect((await snapshot(c, p, env, now, true)).traffic).toBeNull();
  expect(
    mock.mock.calls.filter(([url]) => url.endsWith('/graphql')),
  ).toHaveLength(0);
  env.CLOUDFLARE_ANALYTICS_READ_TOKEN = 'edge-fixture';
  scenario.edge = false;
  expect((await snapshot(c, p, env, now, true)).traffic).toBeNull();
  env.UPTIME_ONLY = 'true';
  await tick(0);
  expect(
    mock.mock.calls.filter(([url]) => url.endsWith('/graphql')),
  ).toHaveLength(1);
  expect(() =>
    parseSettings(
      JSON.stringify({
        ...c,
        products: [
          { ...p, traffic: { zoneTag: 'a'.repeat(32), paths: ['/*'] } },
        ],
      }),
      'development',
    ),
  ).toThrow();
});
