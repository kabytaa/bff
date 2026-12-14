import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import { verifiedAnalyticsConfiguration } from './src/analytics-config.ts';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(projectRoot, '../../../..');

export default defineConfig(({ mode }) => {
  const analytics = verifiedAnalyticsConfiguration(
    loadEnv(mode, projectRoot, 'VITE_'),
  );
  return {
    // Inject only validated analytics settings. An invalid or disabled setup
    // must leave no token or other environment's host in the public build.
    envPrefix: [
      'VITE_BFF_',
      'VITE_CONVEX_',
      'VITE_TABLECARDS_WEB_',
      'VITE_TABLECARDS_DEV_',
    ],
    define: {
      __TABLECARDS_ANALYTICS__: JSON.stringify(analytics ?? null),
    },
    root: projectRoot,
    plugins: [
      react(),
      {
        name: 'tablecards-analytics-policy',
        apply: 'build',
        async writeBundle({ dir }) {
          if (!analytics || !dir) return;
          const path = resolve(dir, '_headers');
          const headers = await readFile(path, 'utf8');
          const updated = headers.replace(
            "connect-src 'self'",
            `connect-src 'self' ${analytics.host}`,
          );
          if (updated === headers)
            throw new Error('Missing TableCards connect-src policy');
          await writeFile(path, updated);
        },
      },
    ],
    resolve: {
      alias: {
        '@bff/assistant/react': resolve(
          workspaceRoot,
          'platform/bff/libs/assistant/src/react.tsx',
        ),
        '@tablecards/core/catalog': resolve(
          workspaceRoot,
          'projects/tablecards/libs/core/src/catalog.ts',
        ),
        '@bff/contracts': resolve(
          workspaceRoot,
          'platform/bff/libs/contracts/src/index.ts',
        ),
        '@tablecards/core': resolve(
          workspaceRoot,
          'projects/tablecards/libs/core/src/index.ts',
        ),
        '@tofler/bff-auth/browser': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/browser/index.ts',
        ),
        '@tofler/bff-auth/convex/client': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/adapters/convex/client.ts',
        ),
        '@tofler/bff-auth/core': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/core/index.ts',
        ),
        '@tofler/bff-auth/react': resolve(
          workspaceRoot,
          'platform/bff/libs/sdk/typescript/src/react/index.tsx',
        ),
      },
    },
    build: {
      emptyOutDir: true,
      outDir: resolve(workspaceRoot, 'dist/projects/tablecards/workloads/web'),
    },
    server: {
      host: '127.0.0.1',
      port: 4400,
    },
  };
});
