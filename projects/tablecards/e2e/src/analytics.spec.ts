import { expect, test } from '@playwright/test';
import { TABLECARDS_AUTH_URL, TABLECARDS_WEB_URL } from '../playwright.config';
import { completeDevelopmentLogin, uniquePersona } from './support/hosted';

test('analytics is optional, revocable and isolated from the guest list', async ({
  page,
}) => {
  let attempts = 0;
  await page.route('https://eu.i.posthog.com/**', async (route) => {
    attempts++;
    await route.abort();
  });
  const result = await page.goto('/');
  expect(result?.headers()['x-robots-tag']).toContain('noindex');
  await expect(page.locator('link[rel=canonical]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Decline analytics' }).click();
  await page.reload();
  await page.getByRole('link', { name: 'Create free PDF' }).click();
  await page.getByRole('button', { name: 'Try an example list' }).click();
  await expect(page.getByLabel(/Paste one name per line/u)).not.toHaveValue('');
  expect(attempts).toBe(0);
  await page.goto('/privacy');
  await page.getByRole('button', { name: 'Allow analytics' }).click();
  await page.goto('/');
  await expect.poll(() => attempts).toBe(1);
  await page.goto('/privacy');
  await page.getByRole('button', { name: 'Turn off analytics' }).click();
  await page.goto('/');
  await page.getByRole('link', { name: 'Create free PDF' }).click();
  await page.getByRole('button', { name: 'Try an example list' }).click();
  await expect(page.getByLabel(/Paste one name per line/u)).not.toHaveValue('');
  expect(attempts).toBe(1);
});

test('a consented visit can sign in and export even when analytics is unreachable', async ({
  page,
}, info) => {
  const persona = uniquePersona('telemetry', info.project.name);
  const allowDevIngest =
    process.env['TABLECARDS_VERIFY_DEVELOPMENT_INGEST'] === '1';
  const delivery: number[] = [];
  page.on('response', (r) => {
    if (new URL(r.url()).origin === 'https://eu.i.posthog.com')
      delivery.push(r.status());
  });
  expect(info.project.use.baseURL).toBe(TABLECARDS_WEB_URL);
  let attempts = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).origin === 'https://eu.i.posthog.com')
      attempts++;
  });
  if (!allowDevIngest)
    await page.route('https://eu.i.posthog.com/**', (route) => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Allow analytics' }).click();
  await expect.poll(() => attempts).toBe(1);
  await page.getByRole('link', { name: 'Create free PDF' }).click();
  await page.getByRole('button', { name: 'Try an example list' }).click();
  const review = page.getByRole('button', { name: 'Review', exact: true });
  if (await review.isVisible()) await review.click();
  // On phones, the actions may be on screen before the actual sheet.
  await page.getByRole('button', { name: 'Open complete preview' }).click();
  const sheet = page.getByRole('dialog').locator('.paper-preview');
  await sheet.scrollIntoViewIfNeeded();
  await expect(sheet).toBeInViewport();
  await expect.poll(() => attempts).toBe(4);
  if (allowDevIngest) await expect.poll(() => delivery.length).toBe(4);
  await page.getByRole('button', { name: 'Return to editor' }).click();
  const create = page.getByRole('button', { name: 'Create print-ready PDF' });
  await create.click();
  await page.waitForURL(`${TABLECARDS_AUTH_URL}/**`);
  await completeDevelopmentLogin(page, persona);
  await expect(page.getByText(/guest list was restored/u)).toBeVisible();
  await create.click();
  const link = page.getByRole('link', { name: 'Download PDF' });
  await expect(link).toBeVisible({ timeout: 60_000 });
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    link.click(),
  ]);
  expect(await file.failure()).toBeNull();
  await expect.poll(() => attempts).toBeGreaterThanOrEqual(8);
  if (allowDevIngest)
    await expect
      .poll(
        () => delivery.filter((status) => status >= 200 && status < 300).length,
      )
      .toBeGreaterThanOrEqual(8);
});
