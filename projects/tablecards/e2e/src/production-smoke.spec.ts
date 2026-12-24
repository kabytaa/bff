import { expect, test, type Page } from '@playwright/test';
import {
  OFFER_CATALOG,
  PUBLIC_OFFER_AVAILABILITY,
} from '@tablecards/core/catalog';
import {
  MIXED_EXAMPLE_NAMES,
  expectExampleNameLayout,
} from './support/name-layout';

test('public mixed-name examples use readable two-line names on both preview sheets', async ({
  page,
}, info) => {
  await page.goto('/create');
  await page.getByRole('button', { name: 'Try an example list' }).click();
  await expect(page.getByLabel(/Paste one name per line/u)).toHaveValue(
    MIXED_EXAMPLE_NAMES.join('\n'),
  );
  await openStep(page, 'Design');
  await page.getByRole('button', { name: /Garden Sage/u }).click();
  await page.getByRole('button', { name: 'Open complete preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Complete print preview' });
  await expect(preview).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await expectExampleNameLayout(preview, MIXED_EXAMPLE_NAMES.slice(0, 4));
  await page.screenshot({
    path: info.outputPath('production-mixed-first-sheet.png'),
    fullPage: true,
  });
  await preview.getByRole('button', { name: 'Next sheet' }).click();
  await expectExampleNameLayout(preview, MIXED_EXAMPLE_NAMES.slice(4));
  await page.screenshot({
    path: info.outputPath('production-mixed-second-sheet.png'),
    fullPage: true,
  });
  await preview.getByRole('button', { name: 'Return to editor' }).click();
  await expectContained(page);
});

async function expectContained(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
}

async function openStep(page: Page, name: 'Design' | 'Review') {
  const steps = page.getByRole('navigation', { name: 'Creator steps' });
  if (!(await steps.isVisible())) return;
  const button = steps.getByRole('button', { name, exact: true });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await button.tap();
  } else {
    await button.click();
  }
  await expect(button).toHaveAttribute('aria-current', 'step');
}

test('project naming is visible above every public creator step and survives draft reload', async ({
  page,
}) => {
  await page.goto('/create');
  const name = page.getByLabel('Project name');
  await expect(name).toBeVisible();
  await name.fill('Public naming smoke');
  await page.getByRole('button', { name: 'Try an example list' }).click();
  for (const currentStep of ['Design', 'Review'] as const) {
    await openStep(page, currentStep);
    await expect(name).toBeVisible();
    await expect(name).toHaveValue('Public naming smoke');
  }
  await page.reload();
  await expect(name).toHaveValue('Public naming smoke');
  await expect(name).toBeVisible();
  await expectContained(page);
});

async function prepareCards(page: Page) {
  await page.goto('/create');
  await page
    .getByLabel(/Paste one name per line/u)
    .fill(
      'Ada Lovelace\nŁukasz Dvořák\nAlexandra Catherine Montgomery\nAda Lovelace',
    );
  const next = page.getByRole('button', { name: 'Continue to design' });
  if (await next.isVisible()) await next.click();
  else await page.getByRole('button', { name: 'Preview names' }).click();
  await openStep(page, 'Design');
  await page
    .getByLabel('Project name')
    .fill('Production smoke — synthetic names');
  await openStep(page, 'Review');
}

test('site icons load as real images from landing and creator deep links', async ({
  page,
}) => {
  for (const route of ['/', '/create']) {
    await page.goto(route);
    await expect(
      page.locator('link[rel="icon"][type="image/svg+xml"]'),
    ).toHaveAttribute('href', '/favicon.svg');
    for (const [path, type] of [
      ['/favicon.svg', 'image/svg+xml'],
      ['/favicon-32.png', 'image/png'],
      ['/apple-touch-icon.png', 'image/png'],
    ] as const) {
      const response = await page.request.get(path);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain(type);
      expect((await response.body()).byteLength).toBeGreaterThan(100);
    }
    expect(
      await page.locator('link[rel="apple-touch-icon"]').getAttribute('sizes'),
    ).toBe('180x180');
  }
});

test('the Excel guide sample imports into four folded cards without signing in', async ({
  page,
}) => {
  await page.goto('/');
  const brand = page.locator('script[type="application/ld+json"]');
  await expect(brand).toHaveCount(1);
  // Playwright's visible text matcher skips scripts. Parse the data itself.
  expect(JSON.parse((await brand.textContent()) ?? '')).toMatchObject({
    '@type': 'WebSite',
    name: 'TableCards',
    url: 'https://tablecards.tofler.app/',
  });
  await page
    .getByRole('link', { name: 'How to print place cards from Excel' })
    .click();
  await expect(page).toHaveTitle(/How to Print Place Cards from Excel/u);
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://tablecards.tofler.app/print-place-cards-from-excel',
  );
  await expect(brand).toHaveCount(0);
  await expect(
    page.getByRole('table', { name: 'Sample guest list' }),
  ).toBeVisible();
  await expectContained(page);

  const csv = page.getByRole('link', { name: 'Download sample CSV' });
  await expect(csv).toHaveAttribute('download', '');
  await expect(csv).toHaveAttribute('href', '/sample-guest-list.csv');
  const response = await page.request.get('/sample-guest-list.csv');
  expect(response.ok()).toBe(true);
  await page
    .getByRole('link', { name: 'Create free — up to 25 cards' })
    .click();
  await page.getByLabel('Upload CSV or XLSX').setInputFiles({
    name: 'sample-guest-list.csv',
    mimeType: 'text/csv',
    buffer: await response.body(),
  });
  const mapping = page.getByRole('region', { name: 'Column mapping' });
  await expect(
    mapping.getByRole('checkbox', { name: 'First row contains headings' }),
  ).toBeChecked();
  await mapping.getByRole('button', { name: 'Use these columns' }).click();
  await openStep(page, 'Design');
  await page.getByRole('button', { name: /Garden Sage/u }).click();
  await page.getByRole('button', { name: 'Open complete preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Complete print preview' });
  await expect(preview).toBeVisible();
  for (const line of [
    'Olivia Bennett',
    'Sofía Elena',
    'Martínez',
    'Zoë Li',
    'André de la Cruz',
  ]) {
    await expect(
      preview.locator('svg text').filter({ hasText: line }),
    ).toHaveCount(2);
  }
  await expectContained(page);
});

test('the search landing page points to itself only until Create opens', async ({
  page,
}) => {
  await page.goto('/?utm_source=organic');
  await expect(page).toHaveTitle(/Printable Place Cards for Any Event/u);
  const canonical = page.locator('head link[rel="canonical"]');
  await expect(canonical).toHaveAttribute(
    'href',
    'https://tablecards.tofler.app/',
  );
  await expect(
    page.getByRole('table', { name: 'Example spreadsheet row' }),
  ).toBeVisible();
  const create = page.getByRole('link', {
    name: 'Create free — up to 25 cards',
  });
  await expect(create).toHaveAttribute('href', '/create');
  await expectContained(page);
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Log in', exact: true }),
  ).toBeVisible();
  await create.click();
  await expect(page).toHaveURL('/create');
  await expect(canonical).toHaveCount(0);
});

test('public pricing, creator, long names and cards-only preview work without dev controls', async ({
  page,
}, info) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Printable place cards for any event/u }),
  ).toBeVisible();
  for (const offer of Object.values(OFFER_CATALOG)) {
    const card = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: offer.name, exact: true }),
    });
    await expect(
      card.getByText('$' + offer.priceUsd, { exact: true }),
    ).toBeVisible();
    await expect(card.getByText('Currently unavailable')).toHaveCount(
      PUBLIC_OFFER_AVAILABILITY[offer.id] ? 0 : 1,
    );
  }
  await expect(page.getByText(/designated test users/u)).toHaveCount(0);
  await expectContained(page);
  expect(
    await page.evaluate(async () => {
      const url = URL.createObjectURL(new Blob(['local-download-probe']));
      try {
        return await (await fetch(url)).text();
      } finally {
        URL.revokeObjectURL(url);
      }
    }),
  ).toBe('local-download-probe');
  await prepareCards(page);
  const heading = page.getByRole('heading', { name: 'Build your first sheet' });
  await heading.focus();
  await expect(heading).toBeFocused();
  await expect(heading).toHaveCSS('outline-style', 'none');
  await expect(page.getByText(/4 cards · 1 PDF pages/u)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Save project' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Create print-ready PDF' }),
  ).toBeVisible();
  await expect(page.getByText(/including scale check/u)).toHaveCount(0);
  await expect(page.getByText(/square on page one/u)).toHaveCount(0);
  await expect(page.getByLabel('AI engine (development)')).toHaveCount(0);
  await openStep(page, 'Design');
  await expect(
    page.getByRole('group', { name: 'Print layout to test' }),
  ).toHaveCount(0);
  await expectContained(page);
  if (info.project.use.isMobile) {
    const next = page.getByRole('button', { name: 'Review and export' });
    await next.scrollIntoViewIfNeeded();
    await expect(next).toHaveCSS('position', 'static');
    const button = await next.boundingBox();
    const card = await page.locator('[data-creator-step="2"]').boundingBox();
    expect(button).not.toBeNull();
    expect(card).not.toBeNull();
    expect(button!.y + button!.height).toBeLessThanOrEqual(
      card!.y + card!.height,
    );
  }
  await page.screenshot({
    path: info.outputPath('production-design.png'),
    fullPage: true,
  });
});

test('shared Help and support entry are usable without development controls or inference', async ({
  page,
  isMobile,
}) => {
  let inferenceCalls = 0;
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/v1/operations/helper'
    )
      inferenceCalls += 1;
  });
  await page.goto('/');
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Log in', exact: true }),
  ).toBeVisible();
  const help = isMobile
    ? page
        .getByRole('banner')
        .getByRole('button', { name: 'Help with TableCards', exact: true })
    : page.getByRole('button', { name: 'Help', exact: true });
  await expect(help).toBeVisible();
  await help.click();
  const dialog = page.getByRole('dialog', { name: 'TableCards Help' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Your question')).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Contact support', exact: true }),
  ).toBeVisible();
  await expectContained(page);
  await dialog.getByRole('button', { name: 'Close help' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(help).toBeFocused();
  await page.goto('/contact');
  await expect(
    page.getByRole('heading', { name: 'Contact', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Send us an email', exact: true }),
  ).toHaveAttribute('href', /^mailto:help@tablecards\.tofler\.app\?/u);
  await expectContained(page);
  expect(inferenceCalls).toBe(0);
});

test('protected save hands off to real, business-branded Google authentication only', async ({
  page,
}) => {
  await prepareCards(page);
  await page.getByRole('button', { name: 'Save project' }).click();
  await page.waitForURL('https://auth.tofler.app/**');
  await expect(
    page.getByRole('heading', {
      name: /(?:Log in to|Continue to|Create your) TableCards/u,
    }),
  ).toBeVisible();
  await expect(page.getByText('TableCards', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Continue with Google')).toBeVisible();
  await expect(page.getByText(/development dummy|test identity/iu)).toHaveCount(
    0,
  );
  await expectContained(page);
  const popupPromise = page.waitForEvent('popup');
  await page
    .getByLabel('Continue with Google')
    .getByRole('button')
    .first()
    .click();
  const google = await popupPromise;
  await google.waitForURL((url) => url.hostname === 'accounts.google.com');
  await expect(google.getByRole('textbox').first()).toBeVisible();
  await expect(
    google.getByText(/redirect_uri_mismatch|invalid_client|Access blocked/iu),
  ).toHaveCount(0);
  // Stops at Google before personal credentials; no mock or fabricated token.
});

test('policies and contact work from public deep links on phone and desktop', async ({
  page,
}, info) => {
  for (const route of ['privacy', 'terms', 'contact']) {
    await page.goto(`/${route}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    if (route === 'contact') {
      await expect(
        page.getByText('TableCards no-charge preview', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Send us an email', exact: true }),
      ).toHaveAttribute('href', /^mailto:help@tablecards\.tofler\.app\?/u);
    } else {
      await expect(
        page.getByText(/KooMasha Solutions operates TableCards/u),
      ).toBeVisible();
    }
    await expectContained(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const back =
      route === 'contact'
        ? page
            .getByRole('banner')
            .getByRole('link', { name: 'TableCards home', exact: true })
        : page.getByRole('link', { name: 'Back to TableCards' });
    if (info.project.use.isMobile) await back.tap();
    else await back.click();
    await expect(page).toHaveURL('https://tablecards.tofler.app/');
  }
});

test('public policies identify the operator and link to Tofler Studio', async ({
  page,
}) => {
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'Policy and contact' });
  await expect(
    footer.getByRole('link', { name: 'Refunds', exact: true }),
  ).toHaveAttribute('href', 'https://tofler.app/refunds#tablecards');

  for (const [label, route, sharedPolicy] of [
    ['Privacy', '/privacy', 'Tofler Studio Privacy Policy'],
    ['Terms', '/terms', 'Tofler Studio Terms of Service'],
  ] as const) {
    await footer.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(route);
    await expect(
      page
        .getByRole('main')
        .getByText(/no-charge preview|test checkout|commercial launch/iu),
    ).toHaveCount(0);
    await expect(
      page.getByText(
        /KooMasha Solutions operates TableCards under its Tofler Studio brand/u,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: sharedPolicy, exact: true }),
    ).toHaveAttribute('href', `https://tofler.app${route}`);
    await expectContained(page);
  }
});
