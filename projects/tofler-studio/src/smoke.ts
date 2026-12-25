import { strict as assert } from 'node:assert';
import { setTimeout as wait } from 'node:timers/promises';

import { formatPrice, loadProducts } from './listings';

const base = new URL(process.argv[2] ?? 'https://tofler.app');
const expectedVersion = process.argv[3];
const products = await loadProducts();

async function request(path: string, redirect: RequestRedirect = 'follow') {
  return fetch(new URL(path, base), {
    redirect,
    signal: AbortSignal.timeout(10_000),
  });
}

function verifyPublicTelemetryScript(html: string) {
  // Static public pages may contain only the first-party telemetry entry.
  assert.equal((html.match(/<script[\s>]/giu) ?? []).length, 1);
  const scripts = html.match(/<script[\s>][\s\S]*?<\/script>/giu) ?? [];
  assert.deepEqual(scripts, [
    '<script type="module" src="/assets/studio-telemetry.js"></script>',
  ]);
}

async function verify() {
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(
    page.headers.get('content-security-policy') ?? '',
    /frame-ancestors 'none'/u,
  );
  const html = await page.text();
  assert.match(html, /KooMasha Solutions/u);
  verifyPublicTelemetryScript(html);
  const telemetry = await request('/assets/studio-telemetry.js', 'manual');
  assert.equal(telemetry.status, 200);
  assert.match(
    telemetry.headers.get('content-type') ?? '',
    /^(?:application|text)\/javascript\b/iu,
  );
  assert.ok((await telemetry.text()).trim().length > 0);
  for (const { listing } of products) {
    assert.ok(html.includes('id="' + listing.slug + '"'));
    for (const offer of listing.offers) {
      assert.ok(
        html.includes('id="offer-' + listing.slug + '-' + offer.id + '"'),
      );
      assert.ok(html.includes('<strong>' + formatPrice(offer) + '</strong>'));
    }
  }

  for (const [path, content] of [
    ['/terms', /Terms of use/u],
    ['/privacy', /Privacy requests/u],
    ['/refunds', /Paddle refund policy/u],
  ] as const) {
    assert.ok(html.includes('href="' + path + '"'));
    const policy = await request(path);
    assert.equal(policy.status, 200);
    const body = await policy.text();
    assert.match(body, /KooMasha Solutions/u);
    assert.match(body, content);
    verifyPublicTelemetryScript(body);
    assert.doesNotMatch(body, /no-charge|test checkout|preview notice/iu);
    for (const { listing } of products) {
      assert.ok(body.includes('id="' + listing.slug + '"'));
    }
  }

  const pricing = await request('/pricing', 'manual');
  assert.equal(pricing.status, 302);
  assert.equal(
    new URL(pricing.headers.get('location') ?? '', base).hash,
    '#pricing',
  );

  const missing = await request('/studio-route-that-does-not-exist');
  assert.equal(missing.status, 404);
  const missingBody = await missing.text();
  assert.match(missingBody, /Page not found/u);
  assert.doesNotMatch(missingBody, /<script[\s>]/iu);

  if (expectedVersion) {
    const metadata = await request('/build-metadata.json');
    assert.equal(metadata.status, 200);
    assert.deepEqual(await metadata.json(), {
      commitSha: expectedVersion,
      surface: 'business-factory-tofler-studio',
    });
  }
}

for (let remaining = expectedVersion ? 18 : 1; remaining > 0; remaining--) {
  try {
    await verify();
    console.info(
      'Verified Studio pricing, policies, redirects and 404 at ' + base.origin,
    );
    break;
  } catch (error) {
    if (remaining === 1) throw error;
    await wait(5_000);
  }
}
