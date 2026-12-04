import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

import { PADDLE_JS_URL, type PaddleMode } from './src/paddleCheckout.ts';

const checkoutPaths = [
  '/billing',
  '/billing/recovery',
  '/billing/payment-method',
];

export function withPaddleCheckoutHeaders(source: string, mode: PaddleMode) {
  const baseline = /^\s*Content-Security-Policy: (.+)$/mu.exec(source)?.[1];
  if (!baseline)
    throw new Error('Customer auth Content-Security-Policy is missing');

  const prefix = mode === 'sandbox' ? 'sandbox-' : '';
  const api = `https://${prefix}api.paddle.com`;
  const checkout = `https://${prefix}buy.paddle.com`;
  const assets = `https://${prefix}cdn.paddle.com/paddle/v2`;
  const policy = baseline
    .replace(
      'connect-src ',
      `connect-src ${api} ${checkout} https://cdn.paddle.com `,
    )
    .replace('frame-src ', `frame-src ${checkout} ${assets}/error.html `)
    .replace('script-src ', `script-src ${PADDLE_JS_URL} `)
    .replace('style-src ', `style-src ${assets}/assets/css/ `)
    .replace('img-src ', `img-src ${assets}/assets/images/ `);

  // Cloudflare applies matching rules in order. Replace only the policy on
  // payment pages and keep the baseline protection elsewhere.
  return [
    source.trimEnd(),
    '',
    ...checkoutPaths.flatMap((path) => [
      path,
      '  ! Content-Security-Policy',
      `  Content-Security-Policy: ${policy}`,
      '',
    ]),
  ].join('\n');
}

export function paddleCheckoutHeaders(
  projectRoot: string,
  outDir: string,
  mode: PaddleMode,
): Plugin {
  return {
    name: 'bff-paddle-checkout-headers',
    apply: 'build',
    async closeBundle() {
      const source = await readFile(
        resolve(projectRoot, 'public/_headers'),
        'utf8',
      );
      await writeFile(
        resolve(outDir, '_headers'),
        withPaddleCheckoutHeaders(source, mode),
      );
    },
  };
}
