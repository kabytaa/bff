import { copyFile, cp, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';

import { pages, SitePage } from './site';

const output = 'dist/projects/tofler-studio';
const source = 'projects/tofler-studio';
const artwork =
  'projects/tablecards/workloads/web/public/designs/predefined/v2/garden-sage.jpg';

await mkdir(output, { recursive: true });
await Promise.all([
  cp(join(source, 'public'), output, { recursive: true }),
  copyFile(artwork, join(output, 'garden-sage.jpg')),
  ...pages.map((page) =>
    writeFile(
      join(output, page.filename),
      '<!doctype html>' + renderToStaticMarkup(<SitePage page={page} />) + '\n',
    ),
  ),
]);
