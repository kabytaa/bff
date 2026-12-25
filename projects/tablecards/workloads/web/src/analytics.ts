import {
  createBusinessAnalytics,
  createOperationalErrorAnalytics,
  createPublicPageviewAnalytics,
  postHogCookielessPageviewOptions,
  postHogPrivacyOptions,
} from '@tofler/bff-auth/analytics';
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

export function countRange(value: number) {
  return value <= 25 ? '1-25' : value <= 100 ? '26-100' : '101-500';
}

const analytics = createBusinessAnalytics({
  business: 'tablecards',
  ownDomain: 'tofler.app',
  events,
  oncePerVisit: ['landing_viewed', 'preview_viewed'],
  requiresStart: { sign_in_returned: 'sign_in_started' },
  async loadCapture(config, beforeSend) {
    const { default: sdk } = await import('posthog-js/no-external');
    sdk.init(config.token, postHogPrivacyOptions(config, beforeSend));
    return (event, properties) => {
      sdk.capture(event, properties, {
        transport: 'sendBeacon',
        send_instantly: true,
      });
    };
  },
});

export const configureAnalytics = (value?: AnalyticsConfiguration) =>
  analytics.configure(value);
export const analyticsChoice = analytics.choice;
export const setAnalyticsChoice = analytics.setChoice;
export const subscribeAnalytics = analytics.subscribe;
export const endVisit = analytics.endVisit;
export const track = analytics.track;

// Enabled only for the verified development project until production consent and
// provider settings have been reviewed. Never capture private application routes.
const nativeWebAnalytics = createPublicPageviewAnalytics({
  publicPaths: ['/', '/print-place-cards-from-excel'],
  async loadCapture(config, beforeSend) {
    const { default: sdk } = await import('posthog-js/no-external');
    const instance = sdk.init(
      config.token,
      postHogCookielessPageviewOptions(config, beforeSend),
      'tablecards_public_pageviews',
    );
    return (event, properties) =>
      instance.capture(event, properties, {
        transport: 'sendBeacon',
        send_instantly: true,
      });
  },
});
export const configurePublicPageviews = (config?: AnalyticsConfiguration) =>
  nativeWebAnalytics.configure(
    config?.environment === 'development' ? config : undefined,
  );
export const trackPublicPageview = nativeWebAnalytics.pageview;

const operationalErrors = createOperationalErrorAnalytics({
  business: 'tablecards',
  async loadCapture(config, beforeSend) {
    const { default: sdk } = await import('posthog-js/no-external');
    const instance = sdk.init(
      config.token,
      postHogCookielessPageviewOptions(config, beforeSend),
      'tablecards_operational_errors',
    );
    return (error, properties) => instance.captureException(error, properties);
  },
});
export const configureOperationalErrors = (config?: AnalyticsConfiguration) =>
  operationalErrors.configure(
    config?.environment === 'development' ? config : undefined,
  );
export const reportOperationalError = operationalErrors.report;
