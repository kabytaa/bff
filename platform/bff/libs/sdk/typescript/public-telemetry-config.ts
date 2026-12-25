import { createHash } from 'node:crypto';

declare global {
  const __BFF_PUBLIC_TELEMETRY__: ReturnType<typeof publicTelemetryConfig>;
}

export const posthogProjectFingerprints = {
  development:
    '114b23b2d0706ffd48956ba39e27a3c6da6cb73eef4db3b51f62aa9f95865103',
  production:
    'cc7c3a22f1ac325b0ce98605f12f5413cb9d513ec92c163400f5db830e1ba72e',
};

export function publicTelemetryConfig(
  surface: 'studio' | 'auth',
  development = false,
) {
  const environment = development ? 'development' : 'production';
  const token =
    process.env[
      development
        ? 'TABLECARDS_DEVELOPMENT_POSTHOG_TOKEN'
        : 'TABLECARDS_PRODUCTION_POSTHOG_TOKEN'
    ]?.trim();
  if (!token) return undefined;
  if (
    !/^phc_[a-zA-Z0-9_-]{16,128}$/u.test(token) ||
    createHash('sha256').update(token).digest('hex') !==
      posthogProjectFingerprints[environment]
  )
    throw new Error(
      'PostHog project does not match customer surface environment',
    );
  const origin =
    surface === 'studio'
      ? 'https://tofler.app'
      : development
        ? 'https://auth-dev.tofler.app'
        : 'https://auth.tofler.app';
  return {
    environment,
    token,
    host: 'https://eu.i.posthog.com',
    origin,
  } as const;
}
