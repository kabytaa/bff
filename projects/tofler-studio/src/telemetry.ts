import { startPublicTelemetry } from '@tofler/bff-auth/analytics/public-surface';

startPublicTelemetry(
  'tofler_studio',
  ['/', '/terms', '/privacy', '/refunds'],
  __BFF_PUBLIC_TELEMETRY__,
);
