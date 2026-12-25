import {
  createOperationalErrorAnalytics,
  createPublicPageviewAnalytics,
  postHogCookielessPageviewOptions,
  type AnalyticsConfiguration,
} from './index';

// No behavior events or persistent identifier. Only a document entered on
// an exact public path may initialize either of the two clients.
export function startPublicTelemetry(
  business: 'tofler_studio' | 'tofler_auth',
  paths: readonly string[],
  configuration?: AnalyticsConfiguration,
  operationalPaths?: readonly string[],
) {
  const { origin, pathname, search, hash } = window.location;
  const config =
    business === 'tofler_studio' &&
    configuration?.origin === 'https://tofler.app' &&
    origin === 'https://www.tofler.app'
      ? { ...configuration, origin }
      : configuration;
  if (config?.origin !== origin) return;
  const publicPage = paths.includes(pathname) && !search && !hash;
  const operationalPage = operationalPaths
    ? operationalPaths.includes(pathname)
    : publicPage;
  if (!publicPage && !operationalPage) return;

  const pageviews = createPublicPageviewAnalytics({
    publicPaths: paths,
    async loadCapture(settings, beforeSend) {
      const { default: sdk } = await import('posthog-js/no-external');
      const client = sdk.init(
        settings.token,
        postHogCookielessPageviewOptions(settings, beforeSend),
        business + '_pageviews',
      );
      return (event, properties) =>
        client.capture(event, properties, {
          transport: 'sendBeacon',
          send_instantly: true,
        });
    },
  });
  const errors = createOperationalErrorAnalytics({
    business,
    async loadCapture(settings, beforeSend) {
      const { default: sdk } = await import('posthog-js/no-external');
      const client = sdk.init(
        settings.token,
        postHogCookielessPageviewOptions(settings, beforeSend),
        business + '_errors',
      );
      return (error, properties) => client.captureException(error, properties);
    },
  });
  if (operationalPage) errors.configure(config);
  if (publicPage) {
    pageviews.configure(config);
    pageviews.pageview(pathname);
  }
}
