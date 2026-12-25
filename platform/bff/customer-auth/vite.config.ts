import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

import { paddleCheckoutHeaders } from './checkout-headers.ts';
import { isPaddleClientToken, type PaddleMode } from './src/paddleCheckout.ts';

// Vite bundles its configuration before browser aliases exist.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { publicTelemetryConfig } from '../libs/sdk/typescript/public-telemetry-config.ts';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(projectRoot, '../../..');

export function customerAuthConfig(mode: string, development: boolean) {
  const token = loadEnv(mode, projectRoot, 'VITE_').VITE_PADDLE_CLIENT_TOKEN;
  const expectedMode: PaddleMode = development ? 'sandbox' : 'live';
  if (token && !isPaddleClientToken(expectedMode, token)) {
    throw new Error(
      `VITE_PADDLE_CLIENT_TOKEN must be a Paddle ${expectedMode} client-side token.`,
    );
  }
  const paddleMode = development || token ? expectedMode : null;
  const outDir = resolve(
    workspaceRoot,
    development
      ? 'dist/platform/bff/customer-auth-development'
      : 'dist/platform/bff/customer-auth',
  );
  return defineConfig({
    root: projectRoot,
    define: {
      __BFF_PADDLE_MODE__: JSON.stringify(paddleMode),
      __BFF_PUBLIC_TELEMETRY__: JSON.stringify(
        publicTelemetryConfig('auth', development) ?? null,
      ),
    },
    plugins: [
      react(),
      {
        name: 'customer-auth-public-sitemaps',
        apply: 'build',
        generateBundle() {
          // Serve real files before the SPA fallback. Only the public root
          // belongs in the map, never a transaction or billing route.
          const origin = development
            ? 'https://auth-dev.tofler.app'
            : 'https://auth.tofler.app';
          this.emitFile({
            type: 'asset',
            fileName: 'sitemap.xml',
            source: `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc></url>
</urlset>
`,
          });
          this.emitFile({
            type: 'asset',
            fileName: 'sitemap-index.xml',
            source: `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${origin}/sitemap.xml</loc></sitemap>
</sitemapindex>
`,
          });
        },
      },
      ...(paddleMode
        ? [paddleCheckoutHeaders(projectRoot, outDir, paddleMode)]
        : []),
    ],
    resolve: {
      alias: {
        '@tofler/bff-auth/analytics/public-surface': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/analytics/public-surface.ts',
        ),
        '@tofler/bff-auth/analytics': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/analytics/index.ts',
        ),
        '@bff/contracts': resolve(
          workspaceRoot,
          'platform/bff/libs/contracts/src/index.ts',
        ),
        '@bff/static-config': resolve(
          workspaceRoot,
          'platform/bff/libs/config/src/index.ts',
        ),
      },
    },
    build: {
      emptyOutDir: true,
      outDir,
      ...(development
        ? {
            rollupOptions: {
              input: {
                main: resolve(projectRoot, 'index.html'),
                developmentAuth: resolve(
                  projectRoot,
                  'index.development-auth.html',
                ),
              },
            },
          }
        : {}),
    },
    server: {
      host: '127.0.0.1',
      port: 4201,
    },
  });
}

export default defineConfig(({ mode }) => customerAuthConfig(mode, false));
