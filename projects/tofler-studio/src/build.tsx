import { copyFile, cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';

import { loadProducts } from './listings';
import { makePages, SitePage } from './site';

const output = 'dist/projects/tofler-studio';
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
      '<!doctype html>' + renderToStaticMarkup(<SitePage page={page} />) + '\n',
    ),
  ),
]);
