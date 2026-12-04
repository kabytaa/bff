import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { withPaddleCheckoutHeaders } from '../checkout-headers';

describe('customer auth hosting headers', () => {
  it('forbids caching, framing, referrers, and unapproved script origins', async () => {
    const headers = await readFile(
      resolve('platform/bff/customer-auth/public/_headers'),
      'utf8',
    );
    expect(headers).toContain('Cache-Control: no-store');
    expect(headers).toContain("frame-ancestors 'none'");
    expect(headers).toContain(
      "script-src 'self' https://accounts.google.com/gsi/client",
    );
    expect(headers).toContain('Referrer-Policy: no-referrer');
    expect(headers).toContain('X-Frame-Options: DENY');
    expect(headers).toContain('X-Robots-Tag: noindex, nofollow');
  });
  it.each(['live', 'sandbox'] as const)(
    'scopes %s Paddle hosts to the payment routes',
    async (mode) => {
      const source = await readFile(
        resolve('platform/bff/customer-auth/public/_headers'),
        'utf8',
      );
      const [baseline, ...routes] = withPaddleCheckoutHeaders(source, mode)
        .trim()
        .split('\n\n');
      const prefix = mode === 'sandbox' ? 'sandbox-' : '';
      const conflictingPrefix = mode === 'sandbox' ? '' : 'sandbox-';
      expect(baseline).toEqual(source.trimEnd());
      expect(routes.map((rule) => rule.split('\n')[0])).toEqual([
        '/billing',
        '/billing/recovery',
        '/billing/payment-method',
      ]);
      for (const rule of routes) {
        expect(rule).toContain(
          `connect-src https://${prefix}api.paddle.com https://${prefix}buy.paddle.com `,
        );
        expect(rule).not.toContain(
          `https://${conflictingPrefix}buy.paddle.com`,
        );
        expect(rule).toContain(
          'script-src https://cdn.paddle.com/paddle/v2/paddle.js ',
        );
        expect(rule).toContain("frame-ancestors 'none'");
      }
    },
  );
});
