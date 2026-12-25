import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const projectRoot = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(projectRoot, '../../..');

export default defineConfig({
  plugins: [react()],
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
  test: {
    environment: 'node',
    include: ['platform/bff/customer-auth/src/**/*.test.{ts,tsx}'],
  },
});
