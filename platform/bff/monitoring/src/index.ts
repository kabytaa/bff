import {
  authorization,
  date,
  day,
  digest,
  ok,
  request,
  snapshot,
  summary,
  type Secrets,
  type Settings,
} from './report';

export interface Bindings extends Secrets {
  LANE: Settings['lane'];
  UPTIME_ONLY?: 'true' | 'false';
  CONFIG: string;
  DELIVERY: 'capture' | 'telegram';
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  STATE: {
    get: (key: string) => Promise<string | null>;
    put: (
      key: string,
      value: string,
      options: { expirationTtl: number },
    ) => Promise<void>;
  };
}
interface Incident {
  since: number;
  sent: boolean;
}
interface State {
  at: number;
  incidents: Record<string, Incident>;
  daily?: string;
  // Until a private recipient is paired, keep one report without re-reading
  // both days from the application on every scheduled tick.
  storedOnly?: string;
  deliveryFailed: boolean;
  missingSources: string[];
  gaps?: Record<string, string[]>;
}

export function parseSettings(raw: string, lane: Settings['lane']): Settings {
  const c = JSON.parse(raw) as Settings;
  const origin = (value: string) => /^https:\/\/[a-z0-9.-]+$/u.test(value);
  if (
    !['development', 'production'].includes(lane) ||
    lane !== c.lane ||
    !origin(c.bff) ||
    !origin(c.auth) ||
    !origin(c.ops) ||
    !c.products.length ||
    c.products.length > 5 ||
    new Set(c.products.map((p) => p.key)).size !== c.products.length ||
    c.products.some(
      (p) =>
        !origin(p.backend) ||
        !origin(p.web) ||
        !origin(p.gateway) ||
        !Number.isSafeInteger(p.project) ||
        !p.key.endsWith('-' + lane) ||
        !p.funnel.every((name) => /^[a-z][a-z0-9_]{1,63}$/u.test(name)) ||
        !/^[a-z0-9-]{1,72}$/u.test(p.key) ||
        (p.traffic !== undefined &&
          (!/^[a-f0-9]{32}$/u.test(p.traffic.zoneTag) ||
            !Array.isArray(p.traffic.paths) ||
            !p.traffic.paths.length ||
            p.traffic.paths.length > 20 ||
            new Set(p.traffic.paths).size !== p.traffic.paths.length ||
            !p.traffic.paths.every((path) =>
              /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/u.test(path),
            ))),
    )
  )
    throw Error('Invalid monitoring configuration');
  return c;
}

async function notify(env: Bindings, id: string, text: string) {
  const payload = '[' + env.LANE + '] ' + text;
  if (env.DELIVERY === 'capture' && env.LANE === 'development') {
    await env.STATE.put('test/' + id, payload, { expirationTtl: 7 * 86400 });
    return;
  }
  if (
    env.DELIVERY !== 'telegram' ||
    !env.TELEGRAM_BOT_TOKEN ||
    !env.TELEGRAM_CHAT_ID ||
    payload.length > 4096
  )
    throw Error('Invalid delivery settings');
  const response = await request(
    'https://api.telegram.org/bot' + env.TELEGRAM_BOT_TOKEN + '/sendMessage',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text: payload,
        link_preview_options: { is_disabled: true },
      }),
    },
  );
  if (!response.ok || ((await response.json()) as { ok?: boolean }).ok !== true)
    throw Error('Delivery rejected');
}

async function health(response: Response) {
  const body = (await response.json()) as { status?: string; version?: string };
  return body.status === 'ok' && !!body.version;
}
async function html(response: Response) {
  return (
    response.headers.get('content-type')?.includes('text/html') === true &&
    (await response.text()).includes('id="root"')
  );
}

export async function run(env: Bindings, now: number) {
  const c = parseSettings(env.CONFIG, env.LANE);
  const last = await env.STATE.get('heartbeat');
  const state: State = last
    ? JSON.parse(last)
    : { at: 0, incidents: {}, deliveryFailed: false, missingSources: [] };
  if (now <= state.at) return;
  const failures = new Set<string>();
  const unknown = new Set<string>();
  const missing = new Set<string>();
  const releases = new Map<string, string>();
  const check = async (id: string, p: Promise<boolean>) => {
    if (!(await p)) failures.add(id);
  };
  const reporting = new Map<string, boolean>();
  const uptimeOnly = env.UPTIME_ONLY === 'true';
  // An unobserved incident must not appear recovered during a quota pause.
  if (uptimeOnly) {
    for (const id of Object.keys(state.incidents)) {
      if (
        id !== 'shared sign-in' &&
        !id.endsWith(' homepage') &&
        !id.endsWith(' gateway')
      )
        unknown.add(id);
    }
  }
  await Promise.all([
    check('shared sign-in', ok(c.auth + '/', 200, {}, html)),
    !uptimeOnly &&
      check('shared service', ok(c.bff + '/v1/health', 200, {}, health)),
    ...c.products.map((p) => {
      const k = p.key;
      return Promise.all([
        check(k + ' homepage', ok(p.web + '/', 200, {}, html)),
        check(
          k + ' gateway',
          ok(p.gateway + '/_tofler/session-gateway/health', 200, {}, health),
        ),
      ]);
    }),
    ...c.products.map(async (p) => {
      const k = p.key;
      if (uptimeOnly) {
        missing.add(k);
        return;
      }
      const [data, source] = await Promise.all([
        summary(c, p, env, now, 'recent'),
        ok(p.backend + '/v1/monitoring/source', 204, {
          headers: authorization(p, env),
        }),
        check(k + ' backend', ok(p.backend + '/v1/health', 200, {}, health)),
        check(
          k + ' session',
          ok(p.gateway + '/_tofler/auth/context', 401, {
            method: 'POST',
            headers: {
              origin: p.web,
              'content-type': 'application/json',
              'x-tofler-csrf': '1',
            },
            body: '{}',
          }),
        ),
      ]);
      if (data) releases.set(k, data.release);
      reporting.set(k, source && !!data?.complete);
      if (!reporting.get(k)) {
        failures.add(k + ' reporting');
        missing.add(k);
        for (const condition of [
          ' repeated errors',
          ' support delivery',
          ' payment review',
        ])
          unknown.add(k + condition);
      }
      if (data) {
        if (data.errors >= 3) failures.add(k + ' repeated errors');
        if (data.supportReview) failures.add(k + ' support delivery');
        if (data.paymentReview || data.accessPending)
          failures.add(k + ' payment review');
      }
    }),
  ]);
  // A later healthy poll cannot reconstruct an event lost during an outage.
  // Include the previous UTC date when the recent window straddles midnight.
  const gaps = state.gaps ?? {};
  for (const d of Object.keys(gaps))
    if (d < date(now - 2 * day)) delete gaps[d];
  for (const d of [date(now), date(now - 900000)]) {
    if (missing.size) gaps[d] = [...new Set([...(gaps[d] ?? []), ...missing])];
  }
  state.gaps = gaps;
  state.at = now;
  state.deliveryFailed = false;
  state.missingSources = [...missing];
  const changes: string[] = [];
  for (const id of failures) {
    const incident = state.incidents[id];
    if (!incident) state.incidents[id] = { since: now, sent: false };
    else if (!incident.sent && now - incident.since >= 240000)
      changes.push(
        'Check ' + id + ' since ' + new Date(incident.since).toISOString(),
      );
  }
  for (const [id, incident] of Object.entries(state.incidents)) {
    if (failures.has(id) || unknown.has(id)) continue;
    if (incident.sent) changes.push('Recovered ' + id);
    else delete state.incidents[id];
  }
  if (changes.length) {
    try {
      await notify(
        env,
        'alerts-' + now,
        [
          ...changes,
          ...[...releases].map(([key, v]) => key + ' ' + v),
          new Date(now).toISOString(),
          c.ops,
        ].join('\n'),
      );
      for (const [id, incident] of Object.entries(state.incidents)) {
        if (!failures.has(id) && !unknown.has(id)) delete state.incidents[id];
        else if (now - incident.since >= 240000 && failures.has(id))
          incident.sent = true;
      }
    } catch {
      state.deliveryFailed = true;
    }
  }
  const reportingDay = date(now - day);
  const awaitingChat =
    env.LANE === 'production' &&
    env.DELIVERY === 'telegram' &&
    !!env.TELEGRAM_BOT_TOKEN &&
    !env.TELEGRAM_CHAT_ID;
  if (
    !uptimeOnly &&
    now % day >= 7 * 3600000 &&
    state.daily !== reportingDay &&
    !(awaitingChat && state.storedOnly === reportingDay)
  ) {
    try {
      const reports = await Promise.all(
        c.products.map(async (p) => {
          // Reuse only the aggregate already recorded for this day on delivery
          // retry; don't query Cloudflare every five minutes while unpaired.
          const saved =
            p.traffic &&
            (await env.STATE.get('daily/' + p.key + '/' + reportingDay));
          const cached = saved
            ? (
                JSON.parse(saved) as {
                  traffic?: Awaited<ReturnType<typeof snapshot>>['traffic'];
                }
              ).traffic
            : undefined;
          return snapshot(c, p, env, now, !!reporting.get(p.key), gaps, cached);
        }),
      );
      for (const report of reports)
        await env.STATE.put(
          'daily/' + report.business + '/' + report.date,
          JSON.stringify(report),
          { expirationTtl: 14 * 86400 },
        );
      if (awaitingChat) {
        state.storedOnly = reportingDay;
      } else {
        const title = 'Daily report · ' + reportingDay + ' UTC';
        await notify(
          env,
          'daily-' + reportingDay,
          [
            title,
            ...reports.map(digest),
            ...[...failures].map((f) => 'Check ' + f),
          ].join('\n\n'),
        );
        state.daily = reportingDay;
        delete state.storedOnly;
      }
    } catch {
      state.deliveryFailed = true;
    }
  }
  await env.STATE.put('heartbeat', JSON.stringify(state), {
    expirationTtl: 2 * 86400,
  });
  if (state.deliveryFailed) throw Error('Monitoring delivery failed');
}

export default {
  async scheduled(controller: { scheduledTime: number }, env: Bindings) {
    await run(env, controller.scheduledTime);
  },
};
