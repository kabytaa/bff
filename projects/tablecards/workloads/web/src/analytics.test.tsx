// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://tablecards-dev.tofler.app/?code=private#billing=opaque","referrer":"https://www.google.com/search?q=private"}
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analyticsChoice,
  configureAnalytics,
  countRange,
  endVisit,
  setAnalyticsChoice,
  track,
} from './analytics';
import { AnalyticsChoice } from './analytics-choice';
import { createHash } from 'node:crypto';
import {
  verifiedAnalyticsConfiguration,
  analyticsConfiguration,
} from './analytics-config';
import type { TableCardsBackend } from './backend';
import { CheckoutSection } from './pages/checkout-section';

const sdk = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }));
vi.mock('posthog-js/no-external', () => ({ default: sdk }));

const development = {
  VITE_TABLECARDS_POSTHOG_ENVIRONMENT: 'development',
  VITE_TABLECARDS_POSTHOG_HOST: 'https://eu.i.posthog.com',
  VITE_TABLECARDS_POSTHOG_TOKEN: 'phc_' + 't'.repeat(32),
  VITE_BFF_CUSTOMER_ENVIRONMENT_KEY: 'tablecards-development',
  VITE_TABLECARDS_WEB_ORIGIN: 'https://tablecards-dev.tofler.app',
};
const production = {
  ...development,
  VITE_TABLECARDS_POSTHOG_ENVIRONMENT: 'production',
  VITE_BFF_CUSTOMER_ENVIRONMENT_KEY: 'tablecards-production',
  VITE_TABLECARDS_WEB_ORIGIN: 'https://tablecards.tofler.app',
};

beforeEach(() => {
  configureAnalytics(analyticsConfiguration(development));
  sdk.capture.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function mount(settings = false) {
  return render(
    <MemoryRouter>
      <AnalyticsChoice settings={settings} />
    </MemoryRouter>,
  );
}

describe('Optional analytics', () => {
  it('rejects a swapped project token before a build can send to the wrong project', () => {
    const fingerprints = {
      development: createHash('sha256')
        .update(development.VITE_TABLECARDS_POSTHOG_TOKEN)
        .digest('hex'),
      production: 'different',
    };
    expect(
      verifiedAnalyticsConfiguration(development, fingerprints)?.environment,
    ).toBe('development');
    expect(() =>
      verifiedAnalyticsConfiguration(production, fingerprints),
    ).toThrow('does not match');
    expect(() => verifiedAnalyticsConfiguration(development)).toThrow(
      'does not match',
    );
  });
  it('requires an environment-specific build and the exact hosted origin', () => {
    expect(analyticsConfiguration(production)?.environment).toBe('production');
    for (const invalid of [
      {},
      { ...development, VITE_TABLECARDS_WEB_ORIGIN: 'http://localhost:4400' },
      {
        ...development,
        VITE_TABLECARDS_POSTHOG_HOST: 'https://eu.i.posthog.com.example',
      },
      { ...development, VITE_TABLECARDS_POSTHOG_TOKEN: 'not-a-project-token' },
      { ...development, VITE_TABLECARDS_POSTHOG_ENVIRONMENT: 'production' },
      {
        ...development,
        VITE_BFF_CUSTOMER_ENVIRONMENT_KEY: 'tablecards-production',
      },
      { ...production, VITE_TABLECARDS_DEV_CONTROLS: 'true' },
    ])
      expect(analyticsConfiguration(invalid)).toBeUndefined();
    configureAnalytics(analyticsConfiguration(production));
    expect(analyticsChoice()).toBe('unavailable');
    expect(mount().container.textContent).toBe('');
  });

  it('keeps refusal across visits and starts neither the SDK nor a visit', async () => {
    const initializations = sdk.init.mock.calls.length;
    const initial = mount();
    track('landing_viewed');
    fireEvent.click(screen.getByText('No thanks'));
    initial.unmount();
    expect(mount().container.textContent).toBe('');
    track('create_clicked', { entry: 'hero' });
    await vi.dynamicImportSettled();
    expect(sdk.init).toHaveBeenCalledTimes(initializations);
    expect(sdk.capture).not.toHaveBeenCalled();
    expect(analyticsChoice()).toBe('declined');
    expect(sessionStorage.length).toBe(0);
  });

  it('explains the benefit without a vendor pitch and leaves tracking off until saved', async () => {
    mount();
    const banner = screen.getByRole('complementary', {
      name: 'Optional analytics',
    });
    expect(banner.textContent).toMatch(
      /from adding names to getting your PDF/u,
    );
    expect(banner.textContent).toMatch(/names, emails and guest lists/u);
    expect(banner.textContent).not.toMatch(
      /PostHog|visit ID|minutes|no personal data/iu,
    );
    const toggle = screen.getByRole('checkbox', {
      hidden: true,
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    track('landing_viewed');
    await vi.dynamicImportSettled();
    expect(analyticsChoice()).toBe('pending');
    expect(sdk.capture).not.toHaveBeenCalled();
    fireEvent.submit(toggle.form!);
    expect(analyticsChoice()).toBe('allowed');
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledOnce());
  });

  it('saves an unchecked preference as declined without a visit ID', async () => {
    mount();
    const toggle = screen.getByRole('checkbox', {
      hidden: true,
    }) as HTMLInputElement;
    fireEvent.submit(toggle.form!);
    expect(analyticsChoice()).toBe('declined');
    track('create_clicked', { entry: 'hero' });
    await vi.dynamicImportSettled();
    expect(sessionStorage.length).toBe(0);
    expect(sdk.capture).not.toHaveBeenCalled();
  });

  it('deduplicates remounts and stops queued and subsequent events on withdrawal', async () => {
    const initial = mount();
    fireEvent.click(screen.getByText('Allow analytics'));
    initial.unmount();
    mount();
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(1));
    expect(sdk.capture.mock.calls[0]?.[0]).toBe('tablecards_landing_viewed');
    mount(true);
    track('preview_viewed', { design: 'premium' });
    fireEvent.click(screen.getByText('Turn off analytics'));
    track('create_clicked', { entry: 'header' });
    await vi.dynamicImportSettled();
    expect(sdk.capture).toHaveBeenCalledTimes(1);
    expect(sessionStorage.length).toBe(0);
    expect(screen.getByRole('status').textContent).toContain('off');
  });

  it('drops unknown events and properties, browser metadata, identities and raw errors at the SDK boundary', async () => {
    setAnalyticsChoice('allowed');
    track('import_succeeded', { method: 'csv', count: countRange(37) });
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(1));
    const [event, details] = sdk.capture.mock.calls[0]!;
    const options = sdk.init.mock.calls[0]![1];
    expect(options).toMatchObject({
      autocapture: false,
      capture_exceptions: false,
      capture_pageview: false,
      disable_session_recording: true,
      person_profiles: 'never',
      disable_persistence: true,
      advanced_disable_flags: true,
    });
    const unsafe = {
      uuid: crypto.randomUUID(),
      event,
      $set: { email: 'private@example.invalid' },
      properties: {
        ...details,
        error: 'private error',
        filename: 'Guest.csv',
        $current_url: location.href,
        $referrer: document.referrer,
        distinct_id: 'private-user',
        $set_once: { email: 'private@example.invalid' },
        source: 'raw text',
      },
    };
    expect(options.before_send(unsafe)).toEqual({
      uuid: unsafe.uuid,
      event: 'tablecards_import_succeeded',
      properties: {
        method: 'csv',
        count: '26-100',
        environment: 'development',
        source: 'search',
        device: 'desktop',
        token: development.VITE_TABLECARDS_POSTHOG_TOKEN,
        distinct_id: details.visit,
        $process_person_profile: false,
        $geoip_disable: true,
      },
    });
    for (const name of [
      '$pageview',
      'tablecards_purchase_completed',
      'tablecards_constructor',
    ])
      expect(options.before_send({ ...unsafe, event: name })).toBeNull();
    expect(
      options.before_send({
        ...unsafe,
        properties: { ...details, method: 'private' },
      }),
    ).toBeNull();
    setAnalyticsChoice('declined');
    expect(options.before_send(unsafe)).toBeNull();
  });

  it('requires sign-in intent, counts one preview and resets attribution at expiry or account change', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(10);
    setAnalyticsChoice('allowed');
    track('sign_in_returned');
    track('preview_viewed', { design: 'free' });
    track('preview_viewed', { design: 'custom' });
    track('sign_in_started');
    track('sign_in_returned');
    track('sign_in_returned');
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(3));
    clock.mockReturnValue(31 * 60 * 1000);
    track('preview_viewed', { design: 'premium' });
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(4));
    endVisit();
    track('landing_viewed');
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(5));
    const calls = sdk.capture.mock.calls;
    expect(calls.map(([event]) => event)).toEqual([
      'tablecards_preview_viewed',
      'tablecards_sign_in_started',
      'tablecards_sign_in_returned',
      'tablecards_preview_viewed',
      'tablecards_landing_viewed',
    ]);
    const ids = calls.map(([, properties]) => properties.visit);
    expect(new Set(ids.slice(0, 3)).size).toBe(1);
    expect(new Set(ids).size).toBe(3);
  });

  it('honors tracking protection and fails closed if storage is blocked', () => {
    setAnalyticsChoice('allowed');
    Object.defineProperty(navigator, 'doNotTrack', {
      configurable: true,
      value: '1',
    });
    try {
      expect(analyticsChoice()).toBe('blocked');
    } finally {
      Reflect.deleteProperty(navigator, 'doNotTrack');
    }
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw Error('Storage blocked');
    });
    expect(analyticsChoice()).toBe('blocked');
    expect(() => track('landing_viewed')).not.toThrow();
  });

  it('keeps retrying checkout independent of tracking, counts one intent and excludes private offer details', async () => {
    setAnalyticsChoice('allowed');
    sdk.capture.mockImplementation(() => {
      throw new Error('SDK unavailable');
    });
    const beginPurchase = vi
      .fn()
      .mockRejectedValue(new Error('private billing error'));
    render(
      <CheckoutSection
        backend={{ beginPurchase } as unknown as TableCardsBackend}
        activeProjects={[]}
        options={{
          available: true,
          offers: ['planner_pro'],
          promotionsAvailable: true,
        }}
        requestedOffer="planner_pro"
        linkedPromotion={{ kind: 'code', value: 'PRIVATE123' }}
      />,
    );
    for (let i = 0; i < 2; i++) {
      fireEvent.click(
        screen.getByRole('button', { name: 'Review Planner Pro' }),
      );
      await screen.findByRole('alert');
    }
    await vi.waitFor(() => expect(sdk.capture).toHaveBeenCalledTimes(3));
    expect(beginPurchase).toHaveBeenCalledTimes(2);
    expect(sdk.capture.mock.calls.map(([event]) => event)).toEqual([
      'tablecards_checkout_started',
      'tablecards_checkout_failed',
      'tablecards_checkout_failed',
    ]);
    expect(JSON.stringify(sdk.capture.mock.calls)).not.toMatch(
      /PRIVATE123|private billing error/,
    );
  });
});
