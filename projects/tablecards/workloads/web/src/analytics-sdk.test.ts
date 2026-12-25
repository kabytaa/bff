// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tablecards-dev.tofler.app/"}
import { describe, expect, it, vi } from 'vitest';
import posthog from 'posthog-js/no-external';
import {
  createPublicPageviewAnalytics,
  createOperationalErrorAnalytics,
  postHogCookielessPageviewOptions,
} from '@tofler/bff-auth/analytics';

// Test the actual installed SDK contract without sending anything to a provider.
// Fake token and reserved invalid hostname; before_send always stops transport.
describe('native Web Analytics SDK integration', () => {
  it('preserves the SDK cookieless processing marker and sentinel without client IDs', async () => {
    const delivered = vi.fn();
    const configuration = {
      environment: 'development',
      origin: 'https://tablecards-dev.tofler.app',
      host: 'https://example.invalid',
      token: 'phc_fixture_not_a_real_token',
    } as const;
    const analytics = createPublicPageviewAnalytics({
      publicPaths: ['/'],
      async loadCapture(config, beforeSend) {
        const sdk = posthog.init(
          config.token,
          postHogCookielessPageviewOptions(config, (payload) => {
            const sanitized = beforeSend(payload);
            if (sanitized) delivered(sanitized);
            return null;
          }),
          'cookieless_contract_fixture',
        );
        return (event, properties) =>
          sdk.capture(event, properties, { send_instantly: true });
      },
    });
    analytics.configure(configuration);
    analytics.pageview('/');
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledTimes(1));
    const event = delivered.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      event: '$pageview',
      properties: {
        $cookieless_mode: true,
        $raw_user_agent: navigator.userAgent,
        distinct_id: '$posthog_cookieless',
        $current_url: configuration.origin + '/',
        $lib: 'web',
        $process_person_profile: false,
      },
    });
    expect(event.properties).not.toHaveProperty('$session_id');
    expect(event.properties).not.toHaveProperty('$window_id');
    expect(event.properties).not.toHaveProperty('$device_id');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });
});

describe('consent-independent operational errors', () => {
  it('uses actual captureException but emits no original message, private URL, client ID or guest content', async () => {
    const delivered = vi.fn();
    const configuration = {
      environment: 'development',
      origin: 'https://tablecards-dev.tofler.app',
      host: 'https://example.invalid',
      token: 'phc_fixture_not_a_real_token',
    } as const;
    localStorage.setItem('tablecards:analytics-choice:v1', 'declined');
    const errors = createOperationalErrorAnalytics({
      business: 'tablecards',
      async loadCapture(config, beforeSend) {
        const sdk = posthog.init(
          config.token,
          postHogCookielessPageviewOptions(config, (payload) => {
            const safe = beforeSend(payload);
            if (safe) delivered(safe);
            return null;
          }),
          'operational_error_contract_fixture',
        );
        return (error, properties) => sdk.captureException(error, properties);
      },
    });
    errors.configure(configuration);
    const privateError = new Error(
      'Guest name: PRIVATE_GUEST; https://tablecards-dev.tofler.app/projects/PRIVATE_ID',
    );
    privateError.stack =
      'Error: PRIVATE_GUEST\n    at privateFunction (https://tablecards-dev.tofler.app/assets/app-abc.js:10:20)\n    at privateFunction (https://tablecards-dev.tofler.app/projects/PRIVATE_ID:15:16)';
    errors.report('route_error', privateError);
    errors.report('route_error', privateError);
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledTimes(1));
    const event = delivered.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      event: '$exception',
      properties: {
        $cookieless_mode: true,
        $raw_user_agent: navigator.userAgent,
        distinct_id: '$posthog_cookieless',
        $exception_fingerprint: 'tablecards:route_error',
        bff_error_code: 'route_error',
        $exception_list: [
          {
            type: 'BffOperationalError',
            value: 'route_error',
            stacktrace: {
              frames: [
                {
                  filename:
                    'https://tablecards-dev.tofler.app/assets/app-abc.js',
                  lineno: 10,
                  colno: 20,
                },
              ],
            },
          },
        ],
        $current_url: configuration.origin,
      },
    });
    expect(JSON.stringify(event)).not.toContain('PRIVATE');
    expect(JSON.stringify(event)).not.toContain('privateFunction');
    expect(event.properties).not.toHaveProperty('$session_id');
    expect(event.properties).not.toHaveProperty('$device_id');
    expect(localStorage.getItem('tablecards:analytics-choice:v1')).toBe(
      'declined',
    );
    expect(sessionStorage.length).toBe(0);
    errors.configure(undefined);
  });
});
