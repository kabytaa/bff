import { normalizeHttpsOrigin } from '@tofler/bff-auth/core';
import type { AnalyticsConfiguration } from './analytics-config';

declare const __TABLECARDS_ANALYTICS__: AnalyticsConfiguration | null;

export interface TableCardsWebConfiguration {
  readonly analytics?: AnalyticsConfiguration;
  readonly bffBaseUrl: string;
  readonly convexSiteUrl: string;
  readonly convexUrl: string;
  readonly developmentControlsEnabled: boolean;
  readonly environmentKey: string;
  readonly sessionAdapterUrl: string;
  readonly webOrigin?: string;
}

function required(name: string): string {
  const value = import.meta.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export function readTableCardsWebConfiguration(): TableCardsWebConfiguration {
  const environmentKey = required('VITE_BFF_CUSTOMER_ENVIRONMENT_KEY');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(environmentKey)) {
    throw new Error('VITE_BFF_CUSTOMER_ENVIRONMENT_KEY must be kebab-case');
  }
  const configuredWebOrigin =
    import.meta.env.VITE_TABLECARDS_WEB_ORIGIN?.trim();
  return {
    analytics:
      typeof __TABLECARDS_ANALYTICS__ === 'undefined'
        ? undefined
        : (__TABLECARDS_ANALYTICS__ ?? undefined),
    bffBaseUrl: normalizeHttpsOrigin(required('VITE_BFF_CUSTOMER_API_URL')),
    convexSiteUrl: normalizeHttpsOrigin(required('VITE_CONVEX_SITE_URL')),
    convexUrl: normalizeHttpsOrigin(required('VITE_CONVEX_URL')),
    developmentControlsEnabled:
      import.meta.env.VITE_TABLECARDS_DEV_CONTROLS === 'true',
    environmentKey,
    sessionAdapterUrl: normalizeHttpsOrigin(
      required('VITE_BFF_SESSION_ADAPTER_URL'),
    ),
    ...(configuredWebOrigin
      ? { webOrigin: normalizeHttpsOrigin(configuredWebOrigin) }
      : {}),
  };
}
