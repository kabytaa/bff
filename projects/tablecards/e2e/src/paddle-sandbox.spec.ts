import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, sep } from 'node:path';

import {
  BILLING_ORDER_ACCEPT_PATH,
  BILLING_ORDER_STATUS_PATH,
  billingOrderStatusSchema,
  customerSessionContextResponseSchema,
  publicIdentifierSchema,
  type BillingOrderStatus,
} from '@bff/contracts';
import { expect, test, type Page, type Response } from '@playwright/test';
import { z } from 'zod';

import { TABLECARDS_AUTH_URL, TABLECARDS_WEB_URL } from '../playwright.config';
import { expectNoHorizontalPageOverflow } from './support/hosted';

const BFF_DEV_ORIGIN = 'https://compassionate-buffalo-689.convex.site';
const SESSION_DEV_ORIGIN = 'https://api.tablecards-dev.tofler.app';
const PADDLE_SANDBOX_CHECKOUT = 'https://sandbox-buy.paddle.com';
const ENVIRONMENT_KEY = 'tablecards-development';
const publicProjectId = publicIdentifierSchema.refine((value) =>
  value.startsWith('project_'),
);
const fixtureIdentity = {
  environmentKey: z.literal(ENVIRONMENT_KEY),
  storageStatePath: z.string().min(1),
  accountId: publicIdentifierSchema,
  userId: publicIdentifierSchema,
  promotion: z
    .discriminatedUnion('kind', [
      z
        .object({
          kind: z.literal('code'),
          code: z.string().regex(/^[A-Za-z0-9_-]{3,48}$/u),
          discountMinor: z.number().int().positive(),
        })
        .strict(),
      z
        .object({
          kind: z.literal('personal'),
          discountMinor: z.number().int().positive(),
        })
        .strict(),
    ])
    .optional(),
};
const fixtureSchema = z.discriminatedUnion('offer', [
  z
    .object({
      ...fixtureIdentity,
      offer: z.literal('event_pass'),
      projectId: publicProjectId,
      otherProjectId: publicProjectId,
      cardScenario: z.enum(['decline_then_pay', 'authenticate']).optional(),
    })
    .strict(),
  z
    .object({
      ...fixtureIdentity,
      offer: z.literal('planner_pro'),
      projectId: publicProjectId,
      // Explicitly inventoried before purchase by the operator who owns its cleanup.
      retainSubscriptionForLifecycle: z.literal(true),
    })
    .strict(),
  z
    .object({
      ...fixtureIdentity,
      offer: z.literal('ai_credit_pack'),
      openingBatches: z.number().int().nonnegative(),
      purchasedBatches: z.number().int().positive(),
    })
    .strict(),
]);

async function privateFixturePath(path: string | undefined, label: string) {
  if (!path || !isAbsolute(path))
    throw new Error(
      `Sandbox preflight blocked. Supply an absolute ${label} path outside the repository.`,
    );
  const resolved = await realpath(path).catch(() => undefined);
  if (!resolved)
    throw new Error(
      `Sandbox preflight blocked. The designated ${label} is unavailable.`,
    );
  const fromWorkspace = relative(await realpath(process.cwd()), resolved);
  const metadata = await stat(resolved);
  if (
    !fromWorkspace.startsWith(`..${sep}`) ||
    !metadata.isFile() ||
    (metadata.mode & 0o077) !== 0 ||
    metadata.uid !== process.getuid?.()
  ) {
    throw new Error(
      `Sandbox preflight blocked. The ${label} must be a private, owner-only file outside the repository.`,
    );
  }
  return resolved;
}

async function checkoutFixture() {
  if (process.env.TABLECARDS_PADDLE_E2E_ENABLED !== 'true') {
    throw new Error(
      'Sandbox preflight blocked. Explicitly enable TABLECARDS_PADDLE_E2E_ENABLED after validating the development Paddle connection and designating the fixture.',
    );
  }
  const path = await privateFixturePath(
    process.env.TABLECARDS_PADDLE_E2E_FIXTURE,
    'fixture manifest',
  );
  const data = await readFile(path, 'utf8')
    .then((value): unknown => JSON.parse(value))
    .catch(() => null);
  const fixture = fixtureSchema.safeParse(data);
  if (
    !fixture.success ||
    (fixture.data.offer === 'event_pass' &&
      fixture.data.projectId === fixture.data.otherProjectId)
  ) {
    throw new Error(
      'Sandbox preflight blocked. The fixture identity, supported purchase scenario, and project references must be explicit.',
    );
  }
  return {
    ...fixture.data,
    storageStatePath: await privateFixturePath(
      fixture.data.storageStatePath,
      'browser session',
    ),
  };
}

function fromBff(response: Response, path: string, method: 'GET' | 'POST') {
  const url = new URL(response.url());
  return (
    url.origin === BFF_DEV_ORIGIN &&
    url.pathname === path &&
    response.request().method() === method
  );
}

async function orderStatus(response: Response) {
  if (!response.ok())
    throw new Error(
      'The development billing service did not return an authorized order.',
    );
  const order = billingOrderStatusSchema.safeParse(await response.json());
  if (!order.success)
    throw new Error(
      'The development billing service returned an invalid order.',
    );
  return order.data;
}

const sandboxCardNumbers = {
  valid: '4242424242424242',
  decline: '4000000000000002',
  authenticate: '4000003800000446',
};

function sandboxCheckoutFrame(page: Page) {
  return page.frameLocator(`iframe[src^="${PADDLE_SANDBOX_CHECKOUT}/"]`);
}

async function submitSandboxCard(
  page: Page,
  card: keyof typeof sandboxCardNumbers,
) {
  const sandboxFrame = sandboxCheckoutFrame(page);
  await expect(sandboxFrame.getByText(/\btest mode\b/iu).first()).toBeVisible();
  // Only public Paddle test-card fixtures and the pre-bound Sandbox customer
  // and address are used here. Take no artifacts of the provider form.
  await sandboxFrame.getByLabel(/card number/iu).fill(sandboxCardNumbers[card]);
  const holder = sandboxFrame.getByLabel(
    /name on card|card\s*holder(?: name)?/iu,
  );
  if (await holder.isVisible()) await holder.fill('TableCards Sandbox');
  const expiryYear = String(new Date().getUTCFullYear() + 2).slice(-2);
  const expiry = sandboxFrame.getByLabel(
    /expiry|expiration|expiration date|mm\s*\/\s*yy/iu,
  );
  await expiry.fill('');
  await expiry.pressSequentially(`12${expiryYear}`);
  await sandboxFrame.getByLabel(/security code|cvv|cvc/iu).fill('100');
  await sandboxFrame
    .getByRole('button', { name: /^(?:pay|subscribe|buy now)/iu })
    .click();
}

async function approveSandboxChallenge(page: Page) {
  const approvalLabel =
    /^(?:Complete|Authorize|Approve|Authenticate|Confirm)(?: the| test| authentication| payment| challenge)*$/iu;
  await expect
    .poll(
      async () => {
        for (const frame of page.frames()) {
          if (!frame.url().startsWith('https:')) continue;
          const { hostname } = new URL(frame.url());
          if (
            !/(?:^|\.)(?:paddle\.com|stripe\.com|stripe\.network)$/u.test(
              hostname,
            )
          )
            continue;
          const approval = frame
            .getByRole('button', { name: approvalLabel })
            .first();
          if (await approval.isVisible().catch(() => false)) {
            await approval.click();
            return true;
          }
        }
        return false;
      },
      { message: 'A supported provider Sandbox challenge must open.' },
    )
    .toBe(true);
}

async function selectPremiumDesign(page: Page, projectId: string) {
  await page.goto(`/projects/${projectId}`);
  await expect(
    page.getByRole('heading', { name: 'Edit your sheet' }),
  ).toBeVisible();
  const designStep = page.getByRole('button', { name: 'Design', exact: true });
  if (await designStep.isVisible()) await designStep.click();
  await page.getByRole('button', { name: /Rosewater Frame/u }).click();
}

async function verifyProjectHasNoPremiumAccess(page: Page, projectId: string) {
  const project = await page.context().newPage();
  try {
    await selectPremiumDesign(project, projectId);
    await expect(
      project.getByText(/Choose one of the three included designs/u),
    ).toBeVisible();
  } finally {
    await project.close();
  }
}

test('collects a genuine Paddle Sandbox payment and verifies the TableCards grant', async ({
  browser,
}, testInfo) => {
  const fixture = await checkoutFixture();
  const context = await browser.newContext({
    baseURL: TABLECARDS_WEB_URL,
    serviceWorkers: 'block',
    storageState: fixture.storageStatePath,
    viewport: testInfo.project.use.viewport,
  });
  try {
    await context.route(
      (url) =>
        ['buy.paddle.com', 'api.paddle.com', 'checkout.paddle.com'].includes(
          url.hostname,
        ),
      (route) => route.abort(),
    );
    const page = await context.newPage();
    const sessionResponse = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.origin === SESSION_DEV_ORIGIN &&
        url.pathname === '/_tofler/auth/context' &&
        response.request().method() === 'POST'
      );
    });
    await page.goto('/settings');
    await expect(page).toHaveURL(`${TABLECARDS_WEB_URL}/settings`);
    const session = customerSessionContextResponseSchema.safeParse(
      await (await sessionResponse).json(),
    );
    if (
      !session.success ||
      session.data.status !== 'authenticated' ||
      session.data.accountId !== fixture.accountId ||
      session.data.customer.user.id !== fixture.userId ||
      session.data.customer.user.environmentKey !== ENVIRONMENT_KEY ||
      !session.data.customer.user.verifiedEmail.endsWith('@example.invalid') ||
      session.data.customer.accounts.find(
        (account) => account.id === fixture.accountId,
      )?.membership.role !== 'owner'
    )
      throw new Error(
        'Sandbox preflight blocked. The browser session must match the designated synthetic development Owner and workspace.',
      );

    const currentOffer = page
      .getByRole('article')
      .filter({ hasText: 'Current offer' });
    const openingOffer =
      fixture.offer === 'ai_credit_pack' ? 'Planner Pro' : 'Free';
    await expect(
      currentOffer.getByText(openingOffer, { exact: true }),
    ).toBeVisible();
    const balance = page
      .getByRole('article')
      .filter({ hasText: 'AI background batches' });
    if (fixture.offer === 'ai_credit_pack')
      await expect(
        balance.getByText(`${fixture.openingBatches} remaining`, {
          exact: true,
        }),
      ).toBeVisible();
    const sandbox = page.getByRole('region', {
      name: 'Checkout',
    });
    await expect(
      sandbox,
      'Sandbox preflight blocked until BFF enables the designated development workspace and the provider connection',
    ).toBeVisible();
    await expectNoHorizontalPageOverflow(page);
    if (fixture.offer !== 'ai_credit_pack')
      await verifyProjectHasNoPremiumAccess(page, fixture.projectId);
    if (fixture.promotion?.kind === 'personal')
      await sandbox.getByRole('button', { name: 'Use personal offer' }).click();
    if (fixture.promotion?.kind === 'code')
      await sandbox
        .getByLabel('Promo code (optional)')
        .fill(fixture.promotion.code);
    const offerSelect = sandbox.getByLabel('Offer', { exact: true });
    if (await offerSelect.isVisible())
      await offerSelect.selectOption(fixture.offer);
    if (fixture.offer === 'event_pass')
      await sandbox
        .getByLabel('Event Pass project')
        .selectOption(fixture.projectId);
    const offerName =
      fixture.offer === 'event_pass'
        ? 'Event Pass'
        : fixture.offer === 'planner_pro'
          ? 'Planner Pro'
          : 'AI credit pack';

    const quoteResponse = page.waitForResponse((response) =>
      fromBff(response, BILLING_ORDER_STATUS_PATH, 'GET'),
    );
    await sandbox.getByRole('button', { name: `Review ${offerName}` }).click();
    // Match the exact development path without printing a URL containing a proof.
    await page
      .waitForURL(
        (url) =>
          url.origin === TABLECARDS_AUTH_URL &&
          url.pathname === '/billing' &&
          !url.search &&
          !url.hash,
      )
      .catch(() => {
        throw new Error(
          'The approved shared development checkout did not open.',
        );
      });
    const quote = await orderStatus(await quoteResponse);
    expect(quote.offerName.toLowerCase()).toBe(offerName.toLowerCase());
    expect(quote.cadence).toBe(
      fixture.offer === 'planner_pro' ? 'monthly' : 'one_time',
    );
    expect(quote.status).toBe('quoted');
    expect(quote.money.discountMinor).toBe(
      fixture.promotion?.discountMinor ?? 0,
    );
    if (fixture.promotion)
      expect(quote.promotion?.appliesTo).toBe(
        fixture.offer === 'planner_pro' ? 'first_bill' : 'this_order',
      );
    expect(new URL(quote.returnUrl).origin).toBe(TABLECARDS_WEB_URL);
    await expect(
      page.getByText(
        'Test mode. Use a Paddle test card. No real money is charged.',
      ),
    ).toBeVisible();

    const acceptanceResponse = page.waitForResponse((response) =>
      fromBff(response, BILLING_ORDER_ACCEPT_PATH, 'POST'),
    );
    await page
      .getByRole('button', { name: 'Accept terms and open Paddle checkout' })
      .click();
    const accepted = await orderStatus(await acceptanceResponse);
    expect(accepted.orderId).toBe(quote.orderId);
    expect(accepted.checkout?.mode).toBe('sandbox');

    const cardScenario =
      fixture.offer === 'event_pass' ? fixture.cardScenario : undefined;
    if (fixture.offer === 'event_pass' && cardScenario === 'decline_then_pay') {
      await submitSandboxCard(page, 'decline');
      await expect(
        sandboxCheckoutFrame(page)
          .getByText(
            /card (?:was |has been )?declined|payment (?:was |has been )?declined|unable to process your payment|payment failed/iu,
          )
          .first(),
      ).toBeVisible();
      await verifyProjectHasNoPremiumAccess(page, fixture.projectId);
    }

    let verifiedOrder: BillingOrderStatus | undefined;
    const verifiedResponse = page.waitForResponse(
      async (response) => {
        if (
          !fromBff(response, BILLING_ORDER_STATUS_PATH, 'GET') ||
          !response.ok()
        )
          return false;
        const observed = await orderStatus(response);
        if (
          observed.orderId !== quote.orderId ||
          observed.status !== 'fulfilled'
        )
          return false;
        verifiedOrder = observed;
        return true;
      },
      { timeout: 60_000 },
    );
    await submitSandboxCard(
      page,
      cardScenario === 'authenticate' ? 'authenticate' : 'valid',
    ).catch(() => {
      throw new Error(
        'The Paddle Sandbox test-card form could not be completed.',
      );
    });
    if (cardScenario === 'authenticate') await approveSandboxChallenge(page);
    await verifiedResponse;
    if (!verifiedOrder)
      throw new Error(
        'The authoritative BFF payment verification was unavailable.',
      );
    expect(verifiedOrder.fundingState).toBe('collected');
    expect(verifiedOrder.money).toEqual(quote.money);
    await page.evaluate(() => {
      (
        window as Window & { Paddle?: { Checkout: { close(): void } } }
      ).Paddle?.Checkout.close();
    });
    await expect(
      page.getByText('Payment verified. Your access is ready.'),
    ).toBeVisible();

    await page.getByRole('link', { name: 'Return to your account' }).click();
    await expect(page).toHaveURL(`${TABLECARDS_WEB_URL}/settings`);
    if (fixture.offer === 'planner_pro' || fixture.offer === 'ai_credit_pack') {
      await expect(
        currentOffer.getByText('Planner Pro', { exact: true }),
      ).toBeVisible();
    } else {
      await expect(
        currentOffer.getByText('Free', { exact: true }),
      ).toBeVisible();
      await verifyProjectHasNoPremiumAccess(page, fixture.otherProjectId);
    }
    if (fixture.offer === 'ai_credit_pack') {
      await expect(
        balance.getByText(
          `${fixture.openingBatches + fixture.purchasedBatches} remaining`,
          { exact: true },
        ),
      ).toBeVisible();
    } else {
      await selectPremiumDesign(page, fixture.projectId);
      if (fixture.offer === 'event_pass')
        await expect(
          page.getByText('2 AI batches remaining', { exact: true }).first(),
        ).toBeVisible();
      const review = page.getByRole('button', { name: 'Review', exact: true });
      if (await review.isVisible()) await review.click();
      await page
        .getByRole('button', { name: 'Save project', exact: true })
        .click();
      await expect(
        page.getByText('Project saved securely to your account.'),
      ).toBeVisible();
    }

    await testInfo.attach('verified-sandbox-order', {
      contentType: 'application/json',
      body: JSON.stringify({
        scenario: fixture.offer,
        orderId: verifiedOrder.orderId,
        status: verifiedOrder.status,
        fundingState: verifiedOrder.fundingState,
        promotion: fixture.promotion?.kind,
        cardScenario,
        discountMinor: verifiedOrder.money.discountMinor,
      }),
    });
  } finally {
    await Promise.all(context.pages().map((page) => page.close()));
    await context.close();
  }
});
