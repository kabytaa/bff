/** Optional, product-scoped behavior analytics. Aggregate server traffic is separate. */
export type AnalyticsChoice =
  'allowed' | 'declined' | 'pending' | 'blocked' | 'unavailable';
export interface AnalyticsConfiguration {
  readonly environment: 'development' | 'production';
  readonly host: string;
  readonly token: string;
  readonly origin: string;
}

type Properties = Record<string, unknown>;
type Parser = {
  safeParse(
    value: unknown,
  ): { success: true; data: Properties } | { success: false };
};
type EventSchemas = Record<string, Parser>;
type Details<T extends Parser> = Extract<
  ReturnType<T['safeParse']>,
  { success: true }
>['data'];
type EventName<T extends EventSchemas> = Extract<keyof T, string>;

export interface AnalyticsPayload {
  event: string;
  uuid: string;
  properties: Properties;
}
export type AnalyticsBeforeSend = (
  payload: AnalyticsPayload,
) => AnalyticsPayload | null;
export type AnalyticsCapture = (event: string, properties: Properties) => void;

export interface BusinessAnalyticsOptions<T extends EventSchemas> {
  /** Stable Business key; used for event names and origin-local storage. */
  business: string;
  events: T;
  ownDomain?: string;
  oncePerVisit?: readonly EventName<T>[];
  /** An ending event must follow the corresponding starting event in the visit. */
  requiresStart?: Partial<Record<EventName<T>, EventName<T>>>;
  loadCapture: (
    config: AnalyticsConfiguration,
    beforeSend: AnalyticsBeforeSend,
  ) => Promise<AnalyticsCapture>;
}

interface Visit {
  id: string;
  source: 'search' | 'referral' | 'unknown';
  expires: number;
  seen: string[];
  started: string[];
}

const visitDuration = 30 * 60 * 1000;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function readVisit(raw: string | null, now: number): Visit | undefined {
  if (!raw) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || !value) return;
    const candidate = value as Partial<Visit>;
    if (
      typeof candidate.id !== 'string' ||
      !uuid.test(candidate.id) ||
      !['search', 'referral', 'unknown'].includes(candidate.source ?? '') ||
      typeof candidate.expires !== 'number' ||
      candidate.expires <= now ||
      !Array.isArray(candidate.seen) ||
      !candidate.seen.every((item) => typeof item === 'string') ||
      !Array.isArray(candidate.started) ||
      !candidate.started.every((item) => typeof item === 'string')
    )
      return;
    const source = candidate.source;
    if (source !== 'search' && source !== 'referral' && source !== 'unknown')
      return;
    return {
      id: candidate.id,
      source,
      expires: candidate.expires,
      seen: candidate.seen,
      started: candidate.started,
    };
  } catch {
    return;
  }
}

export function createBusinessAnalytics<T extends EventSchemas>(
  options: BusinessAnalyticsOptions<T>,
) {
  const {
    business,
    events,
    ownDomain,
    oncePerVisit = [],
    loadCapture,
  } = options;
  const requiresStart: Partial<Record<EventName<T>, EventName<T>>> =
    options.requiresStart ?? {};
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(business))
    throw new Error('Invalid analytics Business key');
  const prefix = `${business}_`;
  const choiceKey = `${business}:analytics-choice:v1`;
  const visitKey = `${business}:analytics-visit:v1`;
  const startEvents = new Set(Object.values(requiresStart));
  const listeners = new Set<() => void>();
  let configuration: AnalyticsConfiguration | undefined;
  let client: Promise<AnalyticsCapture> | undefined;
  let storageListenerRegistered = false;

  function notify() {
    for (const listener of listeners) listener();
  }
  function endVisit() {
    try {
      sessionStorage.removeItem(visitKey);
    } catch {
      /* storage is optional */
    }
  }
  function configure(value?: AnalyticsConfiguration) {
    const next =
      typeof window !== 'undefined' && value?.origin === window.location.origin
        ? value
        : undefined;
    if (
      configuration?.token !== next?.token ||
      configuration?.environment !== next?.environment ||
      configuration?.origin !== next?.origin ||
      configuration?.host !== next?.host
    ) {
      client = undefined;
      configuration = next;
    }
    if (typeof window !== 'undefined' && !storageListenerRegistered) {
      window.addEventListener('storage', (event) => {
        if (event.key === null || event.key === choiceKey) {
          if (event.newValue !== 'allowed') endVisit();
          notify();
        }
      });
      storageListenerRegistered = true;
    }
    notify();
  }
  function choice(): AnalyticsChoice {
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
  function setChoice(value: 'allowed' | 'declined') {
    endVisit();
    try {
      localStorage.setItem(choiceKey, value);
    } catch {
      configuration = undefined;
      client = undefined;
    }
    notify();
  }
  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
  function currentVisit(): Visit {
    const raw = sessionStorage.getItem(visitKey);
    const now = Date.now();
    const visit = readVisit(raw, now);
    if (visit) return visit;
    const host =
      !raw && document.referrer && new URL(document.referrer).hostname;
    const source =
      !host ||
      host === location.hostname ||
      (ownDomain && (host === ownDomain || host.endsWith(`.${ownDomain}`)))
        ? 'unknown'
        : /(^|\.)(google|bing|duckduckgo)\.com$/u.test(host)
          ? 'search'
          : 'referral';
    return {
      id: crypto.randomUUID(),
      source,
      expires: now + visitDuration,
      seen: [],
      started: [],
    } satisfies Visit;
  }
  function beforeSend(config: AnalyticsConfiguration): AnalyticsBeforeSend {
    return ({ event, uuid, properties }) => {
      try {
        if (
          configuration !== config ||
          choice() !== 'allowed' ||
          !event.startsWith(prefix)
        )
          return null;
        const name = event.slice(prefix.length);
        if (!Object.hasOwn(events, name)) return null;
        const parser = events[name];
        if (!parser) return null;
        const allowed = parser.safeParse(properties);
        const visit = currentVisit();
        if (!allowed.success || properties.visit !== visit.id) return null;
        // Provider-owned fields and unvalidated browser information never escape here.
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
      } catch {
        return null;
      }
    };
  }
  function track<K extends EventName<T>>(
    event: K,
    ...args: Record<string, never> extends Details<T[K]>
      ? []
      : [details: Details<T[K]>]
  ) {
    const config = configuration;
    if (!config || choice() !== 'allowed' || !Object.hasOwn(events, event))
      return;
    try {
      const allowed = events[event]?.safeParse(args[0] ?? {});
      if (!allowed?.success) return;
      const visit = currentVisit();
      if (oncePerVisit.includes(event) && visit.seen.includes(event)) return;
      const start = requiresStart[event];
      if (start && !visit.started.includes(start)) return;
      if (oncePerVisit.includes(event)) visit.seen.push(event);
      if (startEvents.has(event) && !visit.started.includes(event))
        visit.started.push(event);
      if (start) visit.started = visit.started.filter((item) => item !== start);
      sessionStorage.setItem(visitKey, JSON.stringify(visit));
      client ??= loadCapture(config, beforeSend(config));
      void client
        .then((capture) => {
          if (
            configuration === config &&
            choice() === 'allowed' &&
            currentVisit().id === visit.id
          ) {
            capture(`${prefix}${event}`, { ...allowed.data, visit: visit.id });
          }
        })
        .catch(() => undefined);
    } catch {
      /* Analytics never blocks the customer's flow. */
    }
  }
  return { configure, choice, setChoice, subscribe, endVisit, track };
}

/** The same minimal PostHog configuration for all BFF Businesses. SDK loading stays lazy. */
export function postHogPrivacyOptions(
  config: AnalyticsConfiguration,
  beforeSend: AnalyticsBeforeSend,
) {
  return {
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
    before_send: beforeSend,
  } as const;
}

/** Count only allowlisted public pageviews using a separate cookieless SDK client.
 * No product visit ID, user identity, storage, click tracking or private URLs.
 */
export function createPublicPageviewAnalytics(options: {
  publicPaths: readonly string[];
  loadCapture: BusinessAnalyticsOptions<EventSchemas>['loadCapture'];
}) {
  const paths = new Set(options.publicPaths);
  let configuration: AnalyticsConfiguration | undefined;
  let client: Promise<AnalyticsCapture> | undefined;
  let lastPath: string | undefined;
  function blocked() {
    return (
      navigator.doNotTrack === '1' ||
      ('globalPrivacyControl' in navigator &&
        navigator.globalPrivacyControl === true)
    );
  }
  function configure(config?: AnalyticsConfiguration) {
    configuration =
      typeof window !== 'undefined' && config?.origin === window.location.origin
        ? config
        : undefined;
    client = undefined;
    lastPath = undefined;
  }
  function pageview(path: string) {
    const config = configuration;
    if (!config || blocked() || lastPath === path) return;
    lastPath = path;
    if (!paths.has(path)) return;
    const beforeSend: AnalyticsBeforeSend = ({ event, uuid, properties }) => {
      if (
        configuration !== config ||
        blocked() ||
        event !== '$pageview' ||
        properties.$cookieless_mode !== true ||
        properties.distinct_id !== '$posthog_cookieless' ||
        typeof properties.$raw_user_agent !== 'string' ||
        properties.$raw_user_agent.length === 0 ||
        properties.$raw_user_agent.length > 1024 ||
        typeof properties.$pathname !== 'string' ||
        !paths.has(properties.$pathname)
      )
        return null;
      const pathname = properties.$pathname;
      return {
        event,
        uuid,
        properties: {
          token: config.token,
          distinct_id: '$posthog_cookieless',
          // The pinned SDK uses this marker to request ingestion-side hashing
          // and session handling. Never strip it or manufacture client IDs.
          $cookieless_mode: true,
          // Mandatory server-side daily hash input; PostHog strips this
          // after computing cookieless identity. No browser ID or raw URL.
          $raw_user_agent: properties.$raw_user_agent,
          ...(properties.$lib === 'web' ? { $lib: 'web' } : {}),
          ...(typeof properties.$lib_version === 'string' &&
          /^\d+\.\d+\.\d+$/u.test(properties.$lib_version)
            ? { $lib_version: properties.$lib_version }
            : {}),
          $process_person_profile: false,
          $geoip_disable: true,
          $current_url: new URL(pathname, config.origin).href,
          $host: new URL(config.origin).hostname,
          $pathname: pathname,
          environment: config.environment,
          $device_type: window.innerWidth <= 760 ? 'Mobile' : 'Desktop',
        },
      };
    };
    try {
      client ??= options.loadCapture(config, beforeSend);
      void client
        .then((capture) => {
          if (configuration === config && !blocked())
            capture('$pageview', { $pathname: path });
        })
        .catch(() => undefined);
    } catch {
      /* Counting must never block the site. */
    }
  }
  return { configure, pageview };
}

/** Dedicated standard Web Analytics client; keep product analytics separate. */
export function postHogCookielessPageviewOptions(
  config: AnalyticsConfiguration,
  beforeSend: AnalyticsBeforeSend,
) {
  return {
    ...postHogPrivacyOptions(config, beforeSend),
    cookieless_mode: 'always',
  } as const;
}

export {
  createOperationalErrorAnalytics,
  type OperationalErrorCode,
} from './operational-errors';
