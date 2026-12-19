import { createHash } from 'node:crypto';

// Build-time fingerprints of the approved public project tokens. No secret
// or other project's ingestion token is bundled with the web client.
const projects = {
  development:
    '114b23b2d0706ffd48956ba39e27a3c6da6cb73eef4db3b51f62aa9f95865103',
  production:
    'cc7c3a22f1ac325b0ce98605f12f5413cb9d513ec92c163400f5db830e1ba72e',
};
export function verifiedAnalyticsConfiguration(
  env: Record<string, unknown>,
  fingerprints = projects,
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
