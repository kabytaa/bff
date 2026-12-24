import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

import type { SmokeConfig } from './config';
import { checkProductionOnce, runProductionSmoke } from './smoke';

const config: SmokeConfig = {
  backofficeUrl: 'https://ops.tofler.tech',
  bffConvexSiteUrl: 'https://calm-otter-123.convex.site',
  bffConvexUrl: 'https://calm-otter-123.convex.cloud',
  commitSha: '0123456789abcdef0123456789abcdef01234567',
  customerAuthUrl: 'https://auth.tofler.app',
  customerEnvironmentKey: 'example-production',
  exampleConvexSiteUrl: 'https://kind-fox-456.convex.site',
  exampleConvexUrl: 'https://kind-fox-456.convex.cloud',
  exampleSessionAdapterUrl: 'https://api.example.tofler.app',
  exampleWebUrl: 'https://example.tofler.app',
};

const tablecards: NonNullable<SmokeConfig['tablecards']> = {
  convexSiteUrl: 'https://clean-gerbil-451.convex.site',
  convexUrl: 'https://clean-gerbil-451.convex.cloud',
  environmentKey: 'tablecards-production',
  sessionAdapterUrl: 'https://api.tablecards.tofler.app',
  webUrl: 'https://tablecards.tofler.app',
  aiUrl: 'https://business-factory-tablecards-ai.kabytaa.workers.dev/generate',
  dailyAiBudgetUsd: '1',
};
const operatorRuntime: NonNullable<SmokeConfig['operatorRuntime']> = {
  providerBaseUrl: 'https://business-factory-ai-provider.kabytaa.workers.dev',
};

const baseHeaders = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex, nofollow',
};

function staticHeaders(connectSources: string): HeadersInit {
  return {
    ...baseHeaders,
    'content-security-policy': `default-src 'self'; connect-src 'self' ${connectSources}; frame-ancestors 'none'`,
  };
}

function page(connectSources: string, asset: string): Response {
  return new Response(
    `<!doctype html><script type="module" src="${asset}"></script>`,
    { headers: staticHeaders(connectSources) },
  );
}

function metadata(surface: string, commitSha = config.commitSha): Response {
  return Response.json({ commitSha, surface }, { headers: baseHeaders });
}

function healthy(version = config.commitSha): Response {
  return Response.json({
    status: 'ok',
    service: 'business-factory-bff',
    version,
  });
}

function exampleHealthy(version = config.commitSha): Response {
  return Response.json({
    status: 'ok',
    service: 'business-factory-example',
    version,
  });
}

type RouteResponder = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Response;

function corsHeaders(credentials = false): HeadersInit {
  return {
    'access-control-allow-origin': config.exampleWebUrl,
    ...(credentials ? { 'access-control-allow-credentials': 'true' } : {}),
    vary: 'Origin',
  };
}

function routes(): Map<string, RouteResponder> {
  return new Map([
    [
      `${tablecards.convexSiteUrl}/v1/health`,
      () =>
        Response.json({
          status: 'ok',
          service: 'tablecards-backend',
          version: config.commitSha,
        }),
    ],
    [
      `${tablecards.sessionAdapterUrl}/_tofler/session-gateway/health`,
      () =>
        Response.json({
          status: 'ok',
          service: 'business-factory-tablecards-session-gateway',
          version: config.commitSha,
        }),
    ],
    [
      `${tablecards.sessionAdapterUrl}/_tofler/auth/context`,
      (_input, init) =>
        new Response(null, {
          status: init?.method === 'OPTIONS' ? 204 : 401,
          headers: {
            'access-control-allow-origin': tablecards.webUrl,
            'access-control-allow-credentials': 'true',
            vary: 'Origin',
          },
        }),
    ],
    [
      `${tablecards.sessionAdapterUrl}/v1/health`,
      () => new Response(null, { status: 404 }),
    ],
    [
      `${tablecards.convexSiteUrl}/v1/files/assets/asset_smoke`,
      () => new Response(null, { status: 403 }),
    ],
    [tablecards.aiUrl, () => new Response(null, { status: 401 })],
    [
      `${tablecards.webUrl}/build-metadata.json`,
      () => metadata('business-factory-tablecards'),
    ],
    [
      `${tablecards.webUrl}/`,
      () => {
        const response = page(
          'https://*.tofler.app https://*.convex.cloud https://*.convex.site',
          '/assets/tablecards.js',
        );
        response.headers.delete('x-robots-tag');
        return response;
      },
    ],
    [
      tablecards.webUrl + '/print-place-cards-from-excel',
      () =>
        new Response(
          '<link rel="canonical" href="' +
            tablecards.webUrl +
            '/print-place-cards-from-excel"><h1>How to print place cards from Excel</h1><a href="/sample-guest-list.csv">CSV</a><a href="/sample-place-cards.pdf">PDF</a>',
        ),
    ],
    ...[
      '/create',
      '/settings',
      '/projects/check',
      '/invite/check',
      '/support/feedback',
      '/unknown',
    ].map((path): [string, RouteResponder] => [
      tablecards.webUrl + path,
      () => new Response(null, { headers: baseHeaders }),
    ]),
    ...['robots.txt', 'sitemap.xml'].map((file): [string, RouteResponder] => [
      `${tablecards.webUrl}/${file}`,
      () =>
        new Response(
          readFileSync(
            'projects/tablecards/workloads/web/public/' + file,
            'utf8',
          ),
          {
            headers: {
              'content-type':
                file === 'robots.txt'
                  ? 'text/plain; charset=utf-8'
                  : 'application/xml',
            },
          },
        ),
    ]),
    [
      `${tablecards.webUrl}/assets/tablecards.js`,
      () =>
        new Response(
          [
            config.bffConvexSiteUrl,
            tablecards.environmentKey,
            tablecards.convexUrl,
            tablecards.convexSiteUrl,
            tablecards.sessionAdapterUrl,
            'VITE_TABLECARDS_DEV_CONTROLS:"false"',
          ].join(' '),
        ),
    ],
    [`${config.bffConvexSiteUrl}/v1/health`, () => healthy()],
    [
      `${config.bffConvexSiteUrl}/v1/product-access/default`,
      () => new Response(null, { status: 401 }),
    ],
    [
      `${config.bffConvexSiteUrl}/v1/auth/jwks`,
      () =>
        Response.json({
          keys: [
            {
              kty: 'EC',
              crv: 'P-256',
              kid: 'customer-production-key',
              x: 'public-x',
              y: 'public-y',
            },
          ],
        }),
    ],
    [
      `${config.bffConvexSiteUrl}/v1/auth/transactions/development`,
      () => new Response('not found', { status: 404 }),
    ],
    [`${config.exampleConvexSiteUrl}/v1/health`, () => exampleHealthy()],
    [
      `${config.exampleConvexSiteUrl}/v1/context`,
      (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'OPTIONS'
          ? new Response(null, {
              status: 204,
              headers: {
                ...corsHeaders(),
                'access-control-allow-headers': 'Authorization',
                'access-control-allow-methods': 'GET, OPTIONS',
              },
            })
          : new Response('unauthenticated', {
              status: 401,
              headers: corsHeaders(),
            }),
    ],
    [
      `${config.exampleSessionAdapterUrl}/_tofler/auth/context`,
      (_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'OPTIONS'
          ? new Response(null, {
              status: 204,
              headers: {
                ...corsHeaders(true),
                'access-control-allow-headers': 'Content-Type, X-Tofler-CSRF',
                'access-control-allow-methods': 'POST, OPTIONS',
              },
            })
          : new Response('unauthenticated', {
              status: 401,
              headers: corsHeaders(true),
            }),
    ],
    [
      `${config.exampleSessionAdapterUrl}/v1/context`,
      () => new Response('not found', { status: 404 }),
    ],
    [
      `${config.exampleSessionAdapterUrl}/_tofler/session-gateway/health`,
      () =>
        Response.json({
          status: 'ok',
          service: 'business-factory-example-session-gateway',
          version: config.commitSha,
        }),
    ],
    [
      `${config.backofficeUrl}/build-metadata.json`,
      () => metadata('business-factory-backoffice'),
    ],
    [
      `${config.backofficeUrl}/`,
      () =>
        page(
          'https://*.convex.cloud https://*.convex.site',
          '/assets/backoffice.js',
        ),
    ],
    [
      `${config.backofficeUrl}/assets/backoffice.js`,
      () => new Response(`${config.bffConvexUrl} ${config.bffConvexSiteUrl}`),
    ],
    [
      `${config.customerAuthUrl}/build-metadata.json`,
      () => metadata('business-factory-customer-auth'),
    ],
    [
      `${config.customerAuthUrl}/`,
      () =>
        new Response(
          readFileSync('platform/bff/customer-auth/index.html', 'utf8').replace(
            '/src/main.tsx',
            '/assets/customer-auth.js',
          ),
          {
            headers: staticHeaders(
              'https://accounts.google.com https://*.convex.site',
            ),
          },
        ),
    ],
    [
      `${config.customerAuthUrl}/billing`,
      () => new Response(null, { headers: baseHeaders }),
    ],
    ...[
      ['sitemap.xml', 'urlset', 'url', '/'],
      ['sitemap-index.xml', 'sitemapindex', 'sitemap', '/sitemap.xml'],
    ].map(([file, root, entry, path]): [string, RouteResponder] => [
      `${config.customerAuthUrl}/${file}`,
      () =>
        new Response(
          `<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><${entry}><loc>${config.customerAuthUrl}${path}</loc></${entry}></${root}>`,
          { headers: { ...baseHeaders, 'content-type': 'application/xml' } },
        ),
    ]),
    [
      `${config.customerAuthUrl}/assets/customer-auth.js`,
      () => new Response(config.bffConvexSiteUrl),
    ],
    [
      `${config.exampleWebUrl}/build-metadata.json`,
      () => metadata('business-factory-example'),
    ],
    [
      `${config.exampleWebUrl}/`,
      () =>
        page(
          'https://*.tofler.app https://*.convex.cloud https://*.convex.site',
          '/assets/example.js',
        ),
    ],
    [
      `${config.exampleWebUrl}/assets/example.js`,
      () =>
        new Response(
          [
            config.bffConvexSiteUrl,
            config.customerEnvironmentKey,
            config.exampleConvexSiteUrl,
            config.exampleConvexUrl,
            config.exampleSessionAdapterUrl,
          ].join(' '),
        ),
    ],
    [
      `${operatorRuntime.providerBaseUrl}/v1/runtime/chat/completions`,
      () => new Response(null, { status: 401 }),
    ],
    [
      `${operatorRuntime.providerBaseUrl}/v1/runtime/knowledge-selection`,
      () => new Response(null, { status: 401 }),
    ],
    [
      `${operatorRuntime.providerBaseUrl}/raster-preview`,
      () => new Response(null, { status: 401 }),
    ],
    ...[
      '/v1/chat/completions',
      '/v1/judge/chat/completions',
      '/v1/experiments/chat/completions',
      '/v1/knowledge-selection',
    ].map((path): [string, RouteResponder] => [
      `${operatorRuntime.providerBaseUrl}${path}`,
      () => new Response(null, { status: 404 }),
    ]),
  ]);
}

function createFetcher(
  overrides: ReadonlyMap<string, RouteResponder> = new Map(),
): ReturnType<typeof vi.fn<Fetcher>> {
  const available = new Map([...routes(), ...overrides]);
  return vi.fn<Fetcher>(async (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const route = available.get(new URL(url).href);
    if (!route) return new Response('missing test route', { status: 500 });
    return route(input, init);
  });
}

describe('production smoke', () => {
  it('checks TableCards production versions, exact bundle, private-file and AI denials', async () => {
    await expect(
      checkProductionOnce({ ...config, tablecards }, createFetcher()),
    ).resolves.toBeUndefined();
  });

  it('rejects a blank auth homepage even if its script and headers are valid', async () => {
    const empty = () =>
      page(
        'https://accounts.google.com https://*.convex.site',
        '/assets/customer-auth.js',
      );
    const fetcher = createFetcher(
      new Map([[config.customerAuthUrl + '/', empty]]),
    );
    await expect(checkProductionOnce(config, fetcher)).rejects.toThrow(
      'Public sign-in and checkout information is missing.',
    );
  });

  it.each([
    ['sitemap.xml', '<html>Sign-in</html>', 'text/html'],
    ['sitemap-index.xml', '<html>Sign-in</html>', 'text/html'],
    [
      'sitemap.xml',
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${config.customerAuthUrl}/billing</loc></url></urlset>`,
      'application/xml',
    ],
  ])(
    'rejects a fallback page or a private route in auth %s',
    async (file, body, type) => {
      const invalid = () =>
        new Response(body, {
          headers: { ...baseHeaders, 'content-type': type },
        });
      const fetcher = createFetcher(
        new Map([[`${config.customerAuthUrl}/${file}`, invalid]]),
      );
      await expect(checkProductionOnce(config, fetcher)).rejects.toThrow(
        `Invalid customer auth ${file}.`,
      );
    },
  );

  it.each([
    config.customerAuthUrl + '/',
    config.customerAuthUrl + '/sitemap.xml',
    config.customerAuthUrl + '/sitemap-index.xml',
    config.customerAuthUrl + '/billing',
    config.backofficeUrl + '/',
    config.exampleWebUrl + '/',
  ])('continues to require noindex on %s', async (url) => {
    const original = routes().get(url);
    if (!original) throw new Error('Missing fixture for ' + url);
    const unprotected: RouteResponder = (input, init) => {
      const response = original(input, init);
      response.headers.delete('x-robots-tag');
      return response;
    };
    await expect(
      checkProductionOnce(config, createFetcher(new Map([[url, unprotected]]))),
    ).rejects.toThrow('X-Robots-Tag is missing noindex');
  });

  it('checks the optional operator provider stays private and runtime-only', async () => {
    const fetcher = createFetcher();
    await expect(
      checkProductionOnce({ ...config, operatorRuntime }, fetcher),
    ).resolves.toBeUndefined();
    for (const path of [
      '/v1/runtime/chat/completions',
      '/v1/runtime/knowledge-selection',
      '/raster-preview',
      '/v1/chat/completions',
      '/v1/judge/chat/completions',
      '/v1/experiments/chat/completions',
      '/v1/knowledge-selection',
    ]) {
      expect(fetcher).toHaveBeenCalledWith(
        `${operatorRuntime.providerBaseUrl}${path}`,
        expect.objectContaining({ method: 'POST', body: '{}' }),
      );
    }
  });

  it('rejects an enabled operator comparison route', async () => {
    const url = `${operatorRuntime.providerBaseUrl}/v1/chat/completions`;
    await expect(
      checkProductionOnce(
        { ...config, operatorRuntime },
        createFetcher(
          new Map([[url, () => new Response(null, { status: 401 })]]),
        ),
      ),
    ).rejects.toThrow(/expected 404/u);
  });

  it.each([
    [
      'homepage still requesting noindex',
      tablecards.webUrl + '/',
      () =>
        page(
          'https://*.tofler.app https://*.convex.cloud https://*.convex.site',
          '/assets/tablecards.js',
        ),
    ],
    [
      'print guide served as an empty SPA',
      tablecards.webUrl + '/print-place-cards-from-excel',
      () => new Response('<html></html>'),
    ],
    [
      'project eligible for indexing',
      tablecards.webUrl + '/projects/check',
      () => new Response(null),
    ],
    [
      'robots.txt served as SPA',
      tablecards.webUrl + '/robots.txt',
      () =>
        new Response('<html></html>', {
          headers: { 'content-type': 'text/html' },
        }),
    ],
    [
      'robots.txt disallows crawling',
      tablecards.webUrl + '/robots.txt',
      () => new Response('User-agent: *\nDisallow: /'),
    ],
    [
      'sitemap lists a private project',
      tablecards.webUrl + '/sitemap.xml',
      () =>
        new Response(
          '<urlset><url><loc>https://tablecards.tofler.app/projects/check</loc></url></urlset>',
          { headers: { 'content-type': 'application/xml' } },
        ),
    ],
    [
      'stale product version',
      `${tablecards.convexSiteUrl}/v1/health`,
      () =>
        Response.json({
          status: 'ok',
          service: 'tablecards-backend',
          version: 'old',
        }),
    ],
    [
      'unprotected artwork',
      `${tablecards.convexSiteUrl}/v1/files/assets/asset_smoke`,
      () => Response.json({ private: 'leaked' }),
    ],
    [
      'unprotected provider',
      tablecards.aiUrl,
      () => Response.json({ image: 'leaked' }),
    ],
    [
      'cross-environment gateway CORS',
      `${tablecards.sessionAdapterUrl}/_tofler/auth/context`,
      () => new Response(null, { status: 401, headers: corsHeaders(true) }),
    ],
  ])('rejects TableCards %s', async (_label, url, responder) => {
    await expect(
      checkProductionOnce(
        { ...config, tablecards },
        createFetcher(new Map([[url, responder]])),
      ),
    ).rejects.toThrow();
  });
  it('proves both backends, public JWKS, negative auth and all asset SHAs', async () => {
    const fetcher = createFetcher();

    await expect(checkProductionOnce(config, fetcher)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith(
      `${config.bffConvexSiteUrl}/v1/auth/transactions/development`,
      expect.objectContaining({ method: 'POST' }),
    );
    expect(fetcher).toHaveBeenCalledWith(
      `${config.exampleConvexSiteUrl}/v1/context`,
      expect.objectContaining({
        headers: { origin: config.exampleWebUrl },
      }),
    );
    expect(fetcher).toHaveBeenCalledWith(
      `${config.exampleSessionAdapterUrl}/_tofler/auth/context`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          origin: config.exampleWebUrl,
          'x-tofler-csrf': '1',
        }),
      }),
    );
    expect(fetcher).toHaveBeenCalledWith(
      `${config.exampleSessionAdapterUrl}/_tofler/auth/context`,
      expect.objectContaining({ method: 'OPTIONS' }),
    );
    expect(fetcher).toHaveBeenCalledWith(
      `${config.exampleSessionAdapterUrl}/v1/context`,
      expect.anything(),
    );
  });

  it.each([
    [
      'wrong BFF health version',
      `${config.bffConvexSiteUrl}/v1/health`,
      () => healthy('old-version'),
    ],
    [
      'unprotected default grant initialization',
      `${config.bffConvexSiteUrl}/v1/product-access/default`,
      () => Response.json({ source: 'default' }),
    ],
    [
      'private signing key in JWKS',
      `${config.bffConvexSiteUrl}/v1/auth/jwks`,
      () =>
        Response.json({
          keys: [
            {
              kty: 'EC',
              crv: 'P-256',
              kid: 'bad',
              d: 'private',
            },
          ],
        }),
    ],
    [
      'enabled production dummy route',
      `${config.bffConvexSiteUrl}/v1/auth/transactions/development`,
      () => new Response('enabled', { status: 400 }),
    ],
    [
      'unprotected example API',
      `${config.exampleConvexSiteUrl}/v1/context`,
      () => Response.json({ accountId: 'leaked' }),
    ],
    [
      'unprotected session gateway',
      `${config.exampleSessionAdapterUrl}/_tofler/auth/context`,
      () => Response.json({ token: 'leaked' }),
    ],
    [
      'stale session gateway',
      `${config.exampleSessionAdapterUrl}/_tofler/session-gateway/health`,
      () =>
        Response.json({
          status: 'ok',
          service: 'business-factory-example-session-gateway',
          version: 'old-version',
        }),
    ],
    [
      'stale example asset metadata',
      `${config.exampleWebUrl}/build-metadata.json`,
      () => metadata('business-factory-example', 'old-version'),
    ],
  ])('rejects %s', async (_name, url, responder) => {
    const fetcher = createFetcher(new Map([[url, responder]]));
    await expect(checkProductionOnce(config, fetcher)).rejects.toThrow();
  });

  it('retries a propagating deployment and then succeeds', async () => {
    const healthyFetcher = createFetcher();
    let first = true;
    const fetcher = vi.fn<Fetcher>(async (input, init) => {
      if (first) {
        first = false;
        return new Response('pending', { status: 503 });
      }
      return await healthyFetcher(input, init);
    });
    const sleeper = vi.fn(async () => undefined);

    await expect(
      runProductionSmoke(config, {
        attempts: 2,
        delayMs: 0,
        fetcher,
        sleeper,
      }),
    ).resolves.toBeUndefined();
    expect(sleeper).toHaveBeenCalledOnce();
  });

  it('fails after bounded retry exhaustion', async () => {
    const fetcher = vi.fn<Fetcher>().mockRejectedValue(new Error('offline'));
    const sleeper = vi.fn(async () => undefined);

    await expect(
      runProductionSmoke(config, {
        attempts: 2,
        delayMs: 0,
        fetcher,
        sleeper,
      }),
    ).rejects.toThrow(/failed after 2 attempts/u);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(sleeper).toHaveBeenCalledOnce();
  });
});

type Fetcher = typeof fetch;
