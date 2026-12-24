import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { PUBLIC_WEBSITE_ORIGIN } from '@tablecards/core/catalog';
import { PublicLayout } from '../src/layouts/public-layout';
import { Component as LandingPage } from '../src/pages/landing-page';
import { Component as ExcelGuide } from '../src/pages/excel-guide';
import { excelPath, SearchMetadata } from '../src/search-metadata';

// Workers rewrites / to /home. Other public HTML assets resolve by filename.
// Keep index.html free of public content and canonicals for SPA fallbacks.
const dist = process.argv[2];
if (!dist) throw new Error('Provide the TableCards build directory');
const template = await readFile(join(dist, 'index.html'), 'utf8');
const root = '<div id="root"></div>';
const title = '<title>TableCards</title>';
if (!template.includes(root) || !template.includes(title))
  throw new Error('TableCards HTML template changed');
const production =
  process.env['VITE_TABLECARDS_WEB_ORIGIN'] === PUBLIC_WEBSITE_ORIGIN;

for (const [path, page] of [
  ['/', LandingPage],
  [excelPath, ExcelGuide],
] as const) {
  const router = { initialEntries: [path] };
  const head = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      router,
      createElement(SearchMetadata, { production }),
    ),
  );
  const html = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      router,
      createElement(
        PublicLayout,
        null,
        createElement(page, { prerender: true }),
      ),
    ),
  );
  await writeFile(
    join(dist, path === '/' ? 'home.html' : path.slice(1) + '.html'),
    template
      .replace(title, () => head)
      .replace(root, () => '<div id="root">' + html + '</div>'),
  );
}
