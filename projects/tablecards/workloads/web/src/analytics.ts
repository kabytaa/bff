import type PostHog from 'posthog-js/no-external';
import { z } from 'zod';
import type { AnalyticsConfiguration } from './analytics-config';

// Validate properties at the last possible boundary. Never forward a browser,
// SDK, BFF or provider object, even when it contains the fields we want.
const count = z.enum(['1-25', '26-100', '101-500']);
const method = z.enum(['csv', 'xlsx', 'pasted', 'sample', 'other']);
const offer = z.enum(['event_pass', 'planner_pro', 'studio', 'ai_credit_pack']);
const events = {
  landing_viewed: z.object({}),
  create_clicked: z.object({ entry: z.enum(['hero', 'header', 'pricing']) }),
  import_succeeded: z.object({ method, count }),
  import_failed: z.object({ method, reason: z.enum(['file', 'validation']) }),
  preview_viewed: z.object({ design: z.enum(['free', 'premium', 'custom']) }),
  sign_in_started: z.object({}),
  sign_in_returned: z.object({}),
  export_requested: z.object({ count }),
  pdf_ready: z.object({ count }),
  download_clicked: z.object({ format: z.literal('pdf') }),
  offer_selected: z.object({ offer }),
  checkout_started: z.object({ offer }),
  checkout_handed_off: z.object({ offer }),
  checkout_failed: z.object({
    offer,
    reason: z.enum(['validation', 'handoff']),
  }),
};

type Event = keyof typeof events;

export function countRange(value: number) {
  return value <= 25 ? '1-25' : value <= 100 ? '26-100' : '101-500';
}

const choiceKey = 'tablecards:analytics-choice:v1';
const visitKey = 'tablecards:analytics-visit:v1';
const visitSchema = z.object({
  id: z.uuidv4(),
  source: z.enum(['search', 'referral', 'unknown']),
  expires: z.number(),
  landing: z.boolean(),
  preview: z.boolean(),
  signingIn: z.boolean(),
});

let configuration: AnalyticsConfiguration | undefined;
let client: Promise<ReturnType<typeof initialize>> | undefined;

export function configureAnalytics(value?: AnalyticsConfiguration) {
  configuration = value?.origin === window.location.origin ? value : undefined;
  window.addEventListener('storage', forgetRevokedVisit);
}

function forgetRevokedVisit(event: StorageEvent) {
  if (
    event.key === null ||
    (event.key === choiceKey && event.newValue !== 'allowed')
  )
    endVisit();
}

export function analyticsChoice() {
  if (!configuration) return 'unavailable';
  try {
    if (
      navigator.doNotTrack === '1' ||
      ('globalPrivacyControl' in navigator &&
        navigator.globalPrivacyControl === true)
    )
      return 'blocked';
    const value = localStorage.getItem(choiceKey);
    return value === 'allowed' || value === 'declined' ? value : 'pending';
  } catch {
    return 'blocked';
  }
}

export function endVisit() {
  try {
    sessionStorage.removeItem(visitKey);
  } catch {
    // A blocked tab cannot capture analytics.
  }
}

export function setAnalyticsChoice(choice: 'allowed' | 'declined') {
  endVisit();
  try {
    localStorage.setItem(choiceKey, choice);
  } catch {
    // A storage error must never imply permission.
    configuration = undefined;
  }
}

function currentVisit() {
  const raw = sessionStorage.getItem(visitKey);
  const parsed = raw && visitSchema.safeParse(JSON.parse(raw));
  const now = Date.now();
  if (parsed && parsed.success && parsed.data.expires > now) return parsed.data;
  const host = !raw && document.referrer && new URL(document.referrer).hostname;
  return visitSchema.parse({
    id: crypto.randomUUID(),
    source:
      !host || host === location.hostname || host.endsWith('.tofler.app')
        ? 'unknown'
        : /(^|\.)(google|bing|duckduckgo)\.com$/u.test(host)
          ? 'search'
          : 'referral',
    expires: now + 30 * 60 * 1000,
    landing: false,
    preview: false,
    signingIn: false,
  });
}

function initialize(posthog: typeof PostHog, config: AnalyticsConfiguration) {
  posthog.init(config.token, {
    api_host: config.host,
    defaults: '2026-08-30',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_exceptions: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    disable_capture_url_hashes: true,
    disable_session_recording: true,
    disable_external_dependency_loading: true,
    disable_surveys: true,
    disable_product_tours: true,
    disable_conversations: true,
    disable_web_experiments: true,
    advanced_disable_flags: true,
    remote_config_refresh_interval_ms: 0,
    request_batching: false,
    // Hosted development exercises the funnel with synthetic browser journeys.
    opt_out_useragent_filter: config.environment === 'development',
    persistence: 'memory',
    disable_persistence: true,
    cross_subdomain_cookie: false,
    person_profiles: 'never',
    internal_or_test_user_hostname: null,
    save_referrer: false,
    save_campaign_params: false,
    ip: false,
    get_current_url: () => config.origin,
    before_send({ event, uuid, properties }) {
      if (analyticsChoice() !== 'allowed' || !event.startsWith('tablecards_'))
        return null;
      const name = event.slice('tablecards_'.length) as Event;
      if (!Object.hasOwn(events, name)) return null;
      const allowed = events[name].safeParse(properties);
      const visit = currentVisit();
      if (!allowed.success || properties.visit !== visit.id) return null;
      return {
        event,
        uuid,
        properties: {
          ...allowed.data,
          environment: config.environment,
          source: visit.source,
          device: window.innerWidth <= 760 ? 'mobile' : 'desktop',
          token: config.token,
          distinct_id: visit.id,
          $process_person_profile: false,
          $geoip_disable: true,
        },
      };
    },
  });
  return posthog;
}

// These are observations only. No account IDs, payment truth or download
// completion can be inferred from them. Never wait for the SDK in the UI.
export function track<T extends Event>(
  event: T,
  ...args: Record<string, never> extends z.infer<(typeof events)[T]>
    ? []
    : [details: z.infer<(typeof events)[T]>]
) {
  const config = configuration;
  if (!config || analyticsChoice() !== 'allowed') return;
  try {
    const visit = currentVisit();
    if (event === 'landing_viewed' && visit.landing) return;
    if (event === 'preview_viewed' && visit.preview) return;
    if (event === 'sign_in_returned' && !visit.signingIn) return;
    if (event === 'landing_viewed') visit.landing = true;
    if (event === 'preview_viewed') visit.preview = true;
    if (event === 'sign_in_started') visit.signingIn = true;
    if (event === 'sign_in_returned') visit.signingIn = false;
    sessionStorage.setItem(visitKey, JSON.stringify(visit));
    client ??= import('posthog-js/no-external').then(({ default: sdk }) =>
      initialize(sdk, config),
    );
    void client
      .then((sdk) => {
        if (analyticsChoice() === 'allowed') {
          sdk.capture(
            `tablecards_${event}`,
            { ...args[0], visit: visit.id },
            {
              transport: 'sendBeacon',
              send_instantly: true,
            },
          );
        }
      })
      .catch(() => undefined);
  } catch {
    // Storage restrictions and blocked tracking must not interrupt the app.
  }
}
