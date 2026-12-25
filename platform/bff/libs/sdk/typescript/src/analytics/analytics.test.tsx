// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://example.tofler.app/"}
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  createBusinessAnalytics,
  createPublicPageviewAnalytics,
  postHogCookielessPageviewOptions,
  type AnalyticsPayload,
} from './index';
import {
  BusinessAnalyticsChoice,
  BusinessAnalyticsDisclosure,
  BusinessPolicyPage,
} from './react';

const config = {
  environment: 'development',
  origin: 'https://example.tofler.app',
  host: 'https://eu.i.posthog.com',
  token: 'fixture',
} as const;

function fixture(business: string) {
  const delivered = vi.fn<(payload: AnalyticsPayload) => void>();
  const loadCapture = vi.fn(
    async (
      _config,
      beforeSend: (payload: AnalyticsPayload) => AnalyticsPayload | null,
    ) => {
      return (event: string, properties: Record<string, unknown>) => {
        const eventToSend = beforeSend({
          event,
          uuid: crypto.randomUUID(),
          properties,
        });
        if (eventToSend) delivered(eventToSend);
      };
    },
  );
  const analytics = createBusinessAnalytics({
    business,
    events: {
      visited: z.object({}),
      action_completed: z.object({ result: z.enum(['success', 'failure']) }),
    },
    oncePerVisit: ['visited'],
    ownDomain: 'tofler.app',
    loadCapture,
  });
  analytics.configure(config);
  return { analytics, loadCapture, delivered };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('shared Business analytics', () => {
  it('a second Business uses the same UI with product-specific disclosure and isolated consent', async () => {
    const first = fixture('fixture-a');
    const second = fixture('fixture-b');
    const onAllowed = () => second.analytics.track('visited');
    first.analytics.setChoice('allowed');
    expect(second.analytics.choice()).toBe('pending');
    second.analytics.track('visited');
    expect(second.loadCapture).not.toHaveBeenCalled();
    const banner = render(
      <BusinessAnalyticsChoice
        client={second.analytics}
        productName="Example Product"
        purpose="from opening to completion"
        exclusions="We leave out customer content."
        onAllowed={onAllowed}
      />,
    );
    expect(screen.getByText('Help improve Example Product')).toBeTruthy();
    expect(banner.container.textContent).toContain(
      'Basic traffic counts do not depend on your choice.',
    );
    expect(banner.container.textContent).toContain('customer content');
    fireEvent.click(screen.getByRole('button', { name: 'Allow analytics' }));
    await vi.waitFor(() => expect(second.delivered).toHaveBeenCalledTimes(1));
    expect(second.delivered.mock.calls[0]?.[0].event).toBe('fixture-b_visited');
    expect(first.delivered).not.toHaveBeenCalled();
    banner.unmount();
    render(
      <BusinessPolicyPage
        productName="Example Product"
        title="Privacy"
        updated="December 25, 2026"
        operator="Example operator"
        studio="Example studio"
        studioPolicy={<a href="/studio-privacy">Studio Privacy</a>}
        homeLink={<a href="/">Back home</a>}
      >
        <BusinessAnalyticsDisclosure
          client={second.analytics}
          productName="Example Product"
          categories="We record selected completion statuses."
          exclusions="We leave out customer content."
        />
        <h2>Custom retention policy</h2>
      </BusinessPolicyPage>,
    );
    expect(
      screen.getByRole('heading', { name: 'Privacy', level: 1 }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Custom retention policy' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn off analytics' }));
    second.analytics.track('action_completed', { result: 'success' });
    expect(first.analytics.choice()).toBe('allowed');
    expect(second.analytics.choice()).toBe('declined');
    expect(sessionStorage.getItem('fixture-b:analytics-visit:v1')).toBeNull();
    await vi.waitFor(() => expect(second.delivered).toHaveBeenCalledTimes(1));
  });

  it('keeps existing choice key, validates event properties and ignores the wrong origin or privacy signals', async () => {
    localStorage.setItem('fixture-c:analytics-choice:v1', 'allowed');
    const { analytics, delivered } = fixture('fixture-c');
    expect(analytics.choice()).toBe('allowed');
    analytics.track('action_completed', {
      result: 'success',
      ...{ email: 'private@example.invalid' },
    });
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledTimes(1));
    expect(delivered.mock.calls[0]?.[0].properties).toMatchObject({
      result: 'success',
      environment: 'development',
      $process_person_profile: false,
      $geoip_disable: true,
    });
    expect(JSON.stringify(delivered.mock.calls)).not.toContain(
      'private@example.invalid',
    );
    analytics.configure({ ...config, origin: 'https://other.tofler.app' });
    analytics.track('visited');
    expect(analytics.choice()).toBe('unavailable');
    analytics.configure(config);
    Object.defineProperty(navigator, 'globalPrivacyControl', {
      configurable: true,
      value: true,
    });
    try {
      analytics.track('visited');
      expect(analytics.choice()).toBe('blocked');
      expect(delivered).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    }
  });
});

describe('cookieless public Web Analytics', () => {
  it('counts only public route changes without consent or storage, drops private fields and respects GPC', async () => {
    const delivered = vi.fn();
    const controller = createPublicPageviewAnalytics({
      publicPaths: ['/', '/guide'],
      loadCapture: async (cfg, beforeSend) => {
        expect(postHogCookielessPageviewOptions(cfg, beforeSend)).toMatchObject(
          {
            cookieless_mode: 'always',
            autocapture: false,
            capture_pageleave: false,
            disable_session_recording: true,
            person_profiles: 'never',
            disable_persistence: true,
          },
        );
        return (event, properties) => {
          const payload = beforeSend({
            event,
            uuid: crypto.randomUUID(),
            properties: {
              ...properties,
              email: 'private@example.invalid',
              $current_url: 'https://example.tofler.app/?secret=secret',
              distinct_id: '$posthog_cookieless',
              $cookieless_mode: true,
              $raw_user_agent: navigator.userAgent,
              $lib: 'web',
              $lib_version: '1.458.9',
              $session_id: 'private-session',
            },
          });
          if (payload) delivered(payload);
        };
      },
    });
    controller.configure(config);
    controller.pageview('/');
    controller.pageview('/');
    controller.pageview('/projects/private');
    controller.pageview('/guide?secret=abc');
    controller.pageview('/guide');
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledTimes(2));
    expect(delivered.mock.calls[0]?.[0]).toMatchObject({
      event: '$pageview',
      properties: {
        distinct_id: '$posthog_cookieless',
        $cookieless_mode: true,
        $raw_user_agent: navigator.userAgent,
        $lib: 'web',
        $lib_version: '1.458.9',
        $current_url: config.origin + '/',
        $pathname: '/',
        $process_person_profile: false,
      },
    });
    expect(JSON.stringify(delivered.mock.calls)).not.toContain('private');
    expect(JSON.stringify(delivered.mock.calls)).not.toContain('secret');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    Object.defineProperty(navigator, 'globalPrivacyControl', {
      configurable: true,
      value: true,
    });
    try {
      controller.pageview('/');
      expect(delivered).toHaveBeenCalledTimes(2);
    } finally {
      Reflect.deleteProperty(navigator, 'globalPrivacyControl');
    }
    controller.configure({ ...config, origin: 'https://wrong.invalid' });
    controller.pageview('/');
    expect(delivered).toHaveBeenCalledTimes(2);
  });
});
