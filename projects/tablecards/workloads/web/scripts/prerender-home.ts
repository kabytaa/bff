import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { PUBLIC_WEBSITE_ORIGIN } from '@tablecards/core/catalog';
import { PublicLayout } from '../src/layouts/public-layout';
import { Component as LandingPage } from '../src/pages/landing-page';

// Workers rewrites only / to /home. Keep index.html as the unmodified SPA fallback.
const dist = process.argv[2];
if (!dist) throw new Error('Provide the TableCards build directory');
const template = await readFile(join(dist, 'index.html'), 'utf8');
const root = '<div id="root"></div>';
if (!template.includes(root) || !template.includes('</head>'))
  throw new Error('TableCards HTML template changed');
const html = renderToStaticMarkup(
  createElement(
    MemoryRouter,
    null,
    createElement(
      PublicLayout,
      null,
      createElement(LandingPage, { prerender: true }),
    ),
  ),
);
await writeFile(
  join(dist, 'home.html'),
  template
    .replace(
      '</head>',
      `<link rel="canonical" data-static-home href="${PUBLIC_WEBSITE_ORIGIN}/" /></head>`,
    )
    .replace(root, () => `<div id="root">${html}</div>`),
);
