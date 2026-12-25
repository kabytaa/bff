import { createHash } from 'node:crypto';

// Vite bundles configuration before browser aliases are available.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { posthogProjectFingerprints } from '../../../../../platform/bff/libs/sdk/typescript/public-telemetry-config.ts';

export function verifiedAnalyticsConfiguration(
  env: Record<string, unknown>,
  fingerprints = posthogProjectFingerprints,
) {
  const settings = analyticsConfiguration(env);
  if (!settings) return;
  if (
    createHash('sha256').update(settings.token).digest('hex') !==
    fingerprints[settings.environment]
  )
    throw new Error(
      'PostHog project does not match the TableCards environment',
    );
  return settings;
}

// Validated at build time for the SDK and the public content security policy.
export function analyticsConfiguration(env: Record<string, unknown>) {
  const environment = env.VITE_TABLECARDS_POSTHOG_ENVIRONMENT;
  const host = env.VITE_TABLECARDS_POSTHOG_HOST;
  const token = env.VITE_TABLECARDS_POSTHOG_TOKEN;
  if (
    (environment !== 'development' && environment !== 'production') ||
    host !== 'https://eu.i.posthog.com' ||
    typeof token !== 'string' ||
    !/^phc_[a-zA-Z0-9_-]{16,128}$/u.test(token) ||
    env.VITE_BFF_CUSTOMER_ENVIRONMENT_KEY !== `tablecards-${environment}` ||
    (environment === 'production' &&
      env.VITE_TABLECARDS_DEV_CONTROLS === 'true')
  )
    return;
  const origin =
    environment === 'production'
      ? 'https://tablecards.tofler.app'
      : 'https://tablecards-dev.tofler.app';
  if (env.VITE_TABLECARDS_WEB_ORIGIN === origin)
    return { environment, host, token, origin } as const;
}

export type AnalyticsConfiguration = NonNullable<
  ReturnType<typeof analyticsConfiguration>
>;
