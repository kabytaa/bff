import type { AnalyticsBeforeSend, AnalyticsConfiguration } from './index';

const codes = [
  'runtime_error',
  'unhandled_rejection',
  'route_error',
  'configuration_error',
  'dev_smoke_test',
] as const;
export type OperationalErrorCode = (typeof codes)[number];
const acceptedCode = (value: unknown): value is OperationalErrorCode =>
  typeof value === 'string' && (codes as readonly string[]).includes(value);
const marker = '$posthog_cookieless';
const assetPath = /^\/assets\/[a-zA-Z0-9_.-]+\.js$/u;
function staticAsset(origin: string, filename: unknown): string | undefined {
  if (typeof filename !== 'string') return;
  try {
    const url = new URL(filename);
    if (
      url.origin === origin &&
      assetPath.test(url.pathname) &&
      !url.search &&
      !url.hash
    )
      return url.href;
  } catch {
    /* Do not retain untrusted filenames. */
  }
}
function framesFromError(origin: string, error: unknown) {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return [];
  return error.stack
    .split('\n')
    .flatMap((line) => {
      const match = line.match(/(https?:\/\/[^\s()]+\.js):(\d+):(\d+)/u);
      const filename = staticAsset(origin, match?.[1]);
      return filename && match
        ? [{ filename, lineno: Number(match[2]), colno: Number(match[3]) }]
        : [];
    })
    .slice(0, 8);
}
function privacyBlocked() {
  return (
    navigator.doNotTrack === '1' ||
    ('globalPrivacyControl' in navigator &&
      navigator.globalPrivacyControl === true)
  );
}

/** Non-behavioral, bounded error reports: never upload a customer exception verbatim. */
export function createOperationalErrorAnalytics(options: {
  business: string;
  loadCapture: (
    config: AnalyticsConfiguration,
    beforeSend: AnalyticsBeforeSend,
  ) => Promise<(error: Error, properties: Record<string, unknown>) => void>;
}) {
  if (!/^[a-z0-9][a-z0-9_-]*$/u.test(options.business))
    throw new Error('Invalid operational error Business key');
  let configuration: AnalyticsConfiguration | undefined;
  let client: ReturnType<typeof options.loadCapture> | undefined;
  const sent = new Set<string>();
  let listening = false;
  function configure(config?: AnalyticsConfiguration) {
    configuration =
      typeof window !== 'undefined' && config?.origin === window.location.origin
        ? config
        : undefined;
    if (configuration && !listening) {
      listening = true;
      window.addEventListener('error', (event) => {
        if (configuration && staticAsset(configuration.origin, event.filename))
          report('runtime_error', event.error);
      });
      window.addEventListener('unhandledrejection', (event) => {
        if (
          configuration &&
          framesFromError(configuration.origin, event.reason).length
        )
          report('unhandled_rejection', event.reason);
      });
    }
  }
  function report(code: OperationalErrorCode, error?: unknown) {
    const config = configuration;
    if (
      !config ||
      privacyBlocked() ||
      !acceptedCode(code) ||
      (code === 'dev_smoke_test' && config.environment !== 'development') ||
      sent.size >= 8
    )
      return;
    const frames = framesFromError(config.origin, error);
    const fingerprint = `${options.business}:${code}`;
    if (sent.has(fingerprint)) return;
    sent.add(fingerprint);
    const safeError = new Error(code);
    safeError.name = 'BffOperationalError';
    safeError.stack = [
      'BffOperationalError: ' + code,
      ...frames.map(
        (frame) =>
          `    at application (${frame.filename}:${frame.lineno}:${frame.colno})`,
      ),
    ].join('\n');
    const beforeSend: AnalyticsBeforeSend = ({ event, uuid, properties }) => {
      const eventCode = properties.bff_error_code;
      if (
        configuration !== config ||
        privacyBlocked() ||
        event !== '$exception' ||
        properties.$cookieless_mode !== true ||
        properties.distinct_id !== marker ||
        typeof properties.$raw_user_agent !== 'string' ||
        properties.$raw_user_agent.length === 0 ||
        properties.$raw_user_agent.length > 1024 ||
        !acceptedCode(eventCode) ||
        !Array.isArray(properties.$exception_list)
      )
        return null;
      const safeFrames = properties.$exception_list
        .flatMap((item: unknown) => {
          if (!item || typeof item !== 'object') return [];
          const stack = (item as { stacktrace?: { frames?: unknown } })
            .stacktrace;
          if (!Array.isArray(stack?.frames)) return [];
          return stack.frames.flatMap((frame: unknown) => {
            if (!frame || typeof frame !== 'object') return [];
            const value = frame as Record<string, unknown>;
            const filename = staticAsset(config.origin, value.filename);
            return filename &&
              typeof value.lineno === 'number' &&
              Number.isSafeInteger(value.lineno) &&
              typeof value.colno === 'number' &&
              Number.isSafeInteger(value.colno)
              ? [
                  {
                    platform: 'web:javascript',
                    filename,
                    function: 'application',
                    in_app: true,
                    lineno: value.lineno,
                    colno: value.colno,
                  },
                ]
              : [];
          });
        })
        .slice(0, 8);
      return {
        event,
        uuid,
        properties: {
          token: config.token,
          distinct_id: marker,
          $cookieless_mode: true,
          // Hash input only, discarded by PostHog cookieless ingestion.
          $raw_user_agent: properties.$raw_user_agent,
          $process_person_profile: false,
          $geoip_disable: true,
          ...(properties.$lib === 'web' ? { $lib: 'web' } : {}),
          ...(typeof properties.$lib_version === 'string' &&
          /^\d+\.\d+\.\d+$/u.test(properties.$lib_version)
            ? { $lib_version: properties.$lib_version }
            : {}),
          $exception_level: 'error',
          $exception_fingerprint: `${options.business}:${eventCode}`,
          $exception_list: [
            {
              type: 'BffOperationalError',
              value: eventCode,
              mechanism: {
                type: 'generic',
                handled: true,
                synthetic: true,
                exception_id: 0,
              },
              stacktrace: { type: 'raw', frames: safeFrames },
            },
          ],
          environment: config.environment,
          business: options.business,
          bff_error_code: eventCode,
          $current_url: config.origin,
          $host: new URL(config.origin).hostname,
        },
      };
    };
    try {
      client ??= options.loadCapture(config, beforeSend);
      void client
        .then((capture) => {
          if (configuration === config && !privacyBlocked())
            capture(safeError, {
              bff_error_code: code,
              $exception_fingerprint: fingerprint,
            });
        })
        .catch(() => undefined);
    } catch {
      /* Reporting must never break the application. */
    }
  }
  return { configure, report };
}
