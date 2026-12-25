import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPublicTelemetry } from '@tofler/bff-auth/analytics/public-surface';

const calls = vi.hoisted(() => ({
  page: vi.fn(),
  error: vi.fn(),
  pageConfig: vi.fn(),
  errorConfig: vi.fn(),
}));
vi.mock('@tofler/bff-auth/analytics', () => ({
  createPublicPageviewAnalytics: (options: unknown) => {
    calls.page(options);
    return { configure: calls.pageConfig, pageview: vi.fn() };
  },
  createOperationalErrorAnalytics: (options: unknown) => {
    calls.error(options);
    return { configure: calls.errorConfig };
  },
}));
const auth = {
  environment: 'production',
  origin: 'https://auth.tofler.app',
  host: 'https://eu.i.posthog.com',
  token: 'synthetic',
} as const;

function enter(url: string) {
  vi.stubGlobal('window', { location: new URL(url) });
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('public surface telemetry boundary', () => {
  it('initializes both clients for the exact clean public root', () => {
    enter(auth.origin);
    startPublicTelemetry('tofler_auth', ['/'], auth);
    expect(calls.pageConfig).toHaveBeenCalledExactlyOnceWith(auth);
    expect(calls.errorConfig).toHaveBeenCalledExactlyOnceWith(auth);
  });
  it.each([
    '/?state=synthetic',
    '/#synthetic',
    '/billing',
    '/checkout',
    '/billing/recovery',
    '/account',
    '/unknown',
  ])('does not initialize clients for %s', (path) => {
    enter(auth.origin + path);
    startPublicTelemetry('tofler_auth', ['/'], auth);
    expect(calls.page).not.toHaveBeenCalled();
    expect(calls.error).not.toHaveBeenCalled();
  });
  it('does not send auth-dev to production', () => {
    enter('https://auth-dev.tofler.app');
    startPublicTelemetry('tofler_auth', ['/'], auth);
    expect(calls.page).not.toHaveBeenCalled();
    expect(calls.error).not.toHaveBeenCalled();
  });
  it('retains the exact Studio www hostname without enabling other hosts', () => {
    const studio = { ...auth, origin: 'https://tofler.app' };
    enter('https://www.tofler.app');
    startPublicTelemetry('tofler_studio', ['/'], studio);
    expect(calls.pageConfig).toHaveBeenCalledExactlyOnceWith({
      ...studio,
      origin: 'https://www.tofler.app',
    });
    enter('https://www.tofler.app.invalid');
    startPublicTelemetry('tofler_studio', ['/'], studio);
    expect(calls.pageConfig).toHaveBeenCalledTimes(1);
  });
  it('enables only sanitized operational error reporting on an explicitly permitted checkout route without collecting the handoff URL', () => {
    enter(auth.origin + '/checkout#synthetic-private-handoff');
    startPublicTelemetry('tofler_auth', ['/'], auth, ['/', '/checkout']);
    expect(calls.errorConfig).toHaveBeenCalledExactlyOnceWith(auth);
    expect(calls.pageConfig).not.toHaveBeenCalled();
  });
});
