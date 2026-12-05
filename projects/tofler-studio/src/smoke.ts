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

async function verify() {
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(
    page.headers.get('content-security-policy') ?? '',
    /frame-ancestors 'none'/u,
  );
  const html = await page.text();
  assert.match(html, /KooMasha Solutions/u);
  assert.doesNotMatch(html, /<script[\s>]/iu);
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
  assert.match(await missing.text(), /Page not found/u);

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
