import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

import { build } from 'vite';
import { publicTelemetryConfig } from '@tofler/bff-auth/analytics/build-config';
import { loadProducts } from './listings';
import { makePages, SitePage } from './site';

const output = 'dist/projects/tofler-studio';
const telemetry = publicTelemetryConfig('studio');
const products = await loadProducts();
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

await Promise.all([
  cp('projects/tofler-studio/public', output, { recursive: true }),
  ...products.flatMap(({ artwork }) =>
    artwork ? [copyFile(artwork.file, join(output, artwork.url.slice(1)))] : [],
  ),
  ...makePages(products).map((page) =>
    writeFile(
      join(output, page.filename),
      '<!doctype html>' +
        renderToStaticMarkup(
          <SitePage page={page} telemetry={Boolean(telemetry)} />,
        ) +
        '\n',
    ),
  ),
]);

if (telemetry) {
  await build({
    configFile: false,
    publicDir: false,
    define: { __BFF_PUBLIC_TELEMETRY__: JSON.stringify(telemetry) },
    resolve: {
      alias: {
        '@tofler/bff-auth/analytics/public-surface': resolve(
          'platform/bff/libs/sdk/typescript/src/analytics/public-surface.ts',
        ),
      },
    },
    build: {
      emptyOutDir: false,
      outDir: output,
      rollupOptions: {
        input: resolve('projects/tofler-studio/src/telemetry.ts'),
        output: { entryFileNames: 'assets/studio-telemetry.js' },
      },
    },
  });
}
