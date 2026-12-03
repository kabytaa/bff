import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';

import baseConfig from './vite.config.ts';
import { PADDLE_JS_URL } from './src/paddleSandbox.ts';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const workspaceRoot = resolve(projectRoot, '../../..');
const outDir = resolve(
  workspaceRoot,
  'dist/platform/bff/customer-auth-development',
);

export default mergeConfig(baseConfig, {
  define: { __BFF_SANDBOX_BILLING__: 'true' },
  plugins: [
    {
      name: 'bff-development-sandbox-headers',
      apply: 'build',
      async closeBundle() {
        const source = await readFile(
          resolve(projectRoot, 'public/_headers'),
          'utf8',
        );
        const currentPolicy = /^\s*Content-Security-Policy: (.+)$/mu.exec(
          source,
        )?.[1];
        if (!currentPolicy)
          throw new Error('Customer auth Content-Security-Policy is missing');

        // Cloudflare applies each matching rule in order. Remove the baseline CSP
        // on these paths before attaching the checkout allowlist.
        const policy = currentPolicy
          .replace(
            'connect-src ',
            'connect-src https://sandbox-api.paddle.com https://sandbox-buy.paddle.com https://cdn.paddle.com ',
          )
          .replace(
            'frame-src ',
            'frame-src https://sandbox-buy.paddle.com https://sandbox-cdn.paddle.com/paddle/v2/error.html ',
          )
          .replace('script-src ', `script-src ${PADDLE_JS_URL} `)
          .replace(
            'style-src ',
            'style-src https://sandbox-cdn.paddle.com/paddle/v2/assets/css/ ',
          )
          .replace(
            'img-src ',
            'img-src https://sandbox-cdn.paddle.com/paddle/v2/assets/images/ ',
          );
        await writeFile(
          resolve(outDir, '_headers'),
          [
            source.trimEnd(),
            '',
            '/billing',
            '  ! Content-Security-Policy',
            `  Content-Security-Policy: ${policy}`,
            '',
            '/billing/recovery',
            '  ! Content-Security-Policy',
            `  Content-Security-Policy: ${policy}`,
            '',
            '/billing/payment-method',
            '  ! Content-Security-Policy',
            `  Content-Security-Policy: ${policy}`,
            '',
          ].join('\n'),
        );
      },
    },
  ],
  build: {
    outDir,
    rollupOptions: {
      input: {
        main: resolve(projectRoot, 'index.html'),
        developmentAuth: resolve(projectRoot, 'index.development-auth.html'),
      },
    },
  },
});
