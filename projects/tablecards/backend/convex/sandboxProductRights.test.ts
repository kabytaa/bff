import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob('./**/*.ts');
const paidProject = 'project_sandbox_reception';
const otherProject = 'project_sandbox_conference';
const foreignProject = 'project_sandbox_foreign';
const accountId = 'account_sandbox_workspace';
const accessToken = 'synthetic_sandbox_account_token';
const userId = 'user_sandbox_owner_00001';
const current = makeFunctionReference<
  'action',
  { accessToken: string; projectId?: string },
  { id: string; premiumDesigns: boolean; maximumCardsPerProject: number }
>('productAccess:current');
const save = makeFunctionReference<
  'action',
  {
    accessToken: string;
    projectId: string;
    title: string;
    guests: { name: string }[];
    design: { kind: 'predefined'; reference: string };
  },
  { publicId: string; guestCount: number }
>('productAccess:saveProject');
const requestExport = makeFunctionReference<
  'action',
  {
    accessToken: string;
    projectId: string;
    layoutId: 'portrait_4' | 'landscape_6';
  },
  { exportId: string; status: string }
>('exports:request');
const getProject = makeFunctionReference<'query', { projectId: string }>(
  'projects:get',
);
const archiveProject = makeFunctionReference<'mutation', { projectId: string }>(
  'projects:archive',
);
const loadExport = makeFunctionReference<
  'mutation',
  { accountId: string; exportId: string }
>('exportState:load');
const completeExport = makeFunctionReference<
  'mutation',
  {
    accountId: string;
    exportId: string;
    storageId: Id<'_storage'>;
    pageCount: number;
  }
>('exportState:complete');
const cleanupPdf = makeFunctionReference<
  'mutation',
  { accountId: string; exportId: string; storageId: Id<'_storage'> }
>('exportState:cleanupUnattached');

function identity() {
  return {
    tokenIdentifier: `https://auth-dev.tofler.app|${userId}`,
    issuer: 'https://auth-dev.tofler.app',
    subject: userId,
    version: 1,
    environmentKey: 'tablecards-development',
    sessionId: 'session_sandbox_owner_01',
    contextType: 'account',
    accountId,
    membershipId: 'membership_sandbox_owner_01',
    role: 'owner',
    permissions: ['account:read'],
  };
}

beforeEach(() => vi.resetModules());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each(['expiry', 'archive'] as const)(
  'leaves a rendered PDF unattached after %s occurs during rendering',
  async (interruption) => {
    vi.useFakeTimers();
    const now = Date.now();
    const exportId = 'export_late_sandbox_pdf';
    const t = convexTest(schema, modules);
    const { projectId, jobId } = await t.run(async (ctx) => {
      const projectId = await ctx.db.insert('projects', {
        accountId,
        publicId: paidProject,
        state: 'active',
        createdByUserId: userId,
        title: 'Reception',
        designKind: 'predefined',
        designReference: 'minimal-ivory',
        guestCount: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
      const jobId = await ctx.db.insert('projectExports', {
        accountId,
        projectId,
        publicId: exportId,
        requestedByUserId: userId,
        projectRevision: 1,
        status: 'queued',
        createdAt: now,
        updatedAt: now,
        sandboxAuthorization: {
          contextKey: 'sandbox',
          projectPublicId: paidProject,
          authorizationId: 'job_access_pdf_test',
          accessRevision: 5,
          authorizedAt: now,
          validBefore: now + 60_000,
        },
        snapshot: {
          projectId: paidProject,
          title: 'Reception',
          designKind: 'predefined',
          designReference: 'minimal-ivory',
          guests: [{ name: 'Test guest' }],
        },
      });
      return { projectId, jobId };
    });
    await expect(
      t.mutation(loadExport, { accountId, exportId }),
    ).resolves.toMatchObject({ projectId: paidProject });
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(['%PDF-1.0 test'])),
    );
    if (interruption === 'expiry') vi.setSystemTime(now + 60_000);
    else await t.run((ctx) => ctx.db.patch(projectId, { state: 'archived' }));
    await expect(
      t.mutation(completeExport, {
        accountId,
        exportId,
        storageId,
        pageCount: 1,
      }),
    ).rejects.toThrow(interruption === 'expiry' ? 'FORBIDDEN' : 'NOT_FOUND');
    await expect(
      t.mutation(cleanupPdf, { accountId, exportId, storageId }),
    ).resolves.toBe('generating');
    expect(await t.run((ctx) => ctx.storage.get(storageId))).toBeNull();
    const job = await t.run((ctx) => ctx.db.get(jobId));
    expect(job?.status).toBe('generating');
    expect(job?.storageId).toBeUndefined();
  },
);

it('uses paid source rights only for the matching Event Pass and supports an account-wide subscription', async () => {
  vi.useFakeTimers();
  let subscribed = false;
  let restricted = false;
  let passActive = true;
  const provider = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === '/v1/checkouts/availability')
      return Response.json({ available: false });
    const resource = url.searchParams.get('resourceKey');
    if (resource !== null) {
      expect(url.searchParams.get('resourceKind')).toBe('project');
      expect(
        new Headers(init?.headers).get('x-tofler-service-authorization'),
      ).toBe('Bearer checkout_service_secret_000000000001');
    }
    const pass = passActive && resource === paidProject;
    if (url.pathname === '/v1/product-access/units') {
      const allowance = subscribed ? 10 : pass ? 2 : 1;
      return Response.json({
        accountId,
        unitType: 'ai_background_batch',
        periodKey: 'synthetic-v1',
        allowance,
        reserved: 0,
        consumed: 0,
        available: allowance,
        updatedAt: 1,
      });
    }
    if (url.pathname !== '/v1/product-access')
      throw new Error('Unexpected request');
    return Response.json({
      version: 1,
      accountId,
      offerKey: subscribed ? 'planner_pro' : pass ? 'event_pass' : 'free',
      offerRevision: 1,
      source: subscribed || pass ? 'provider' : 'default',
      featureFlags: [{ key: 'premium_designs', enabled: subscribed || pass }],
      numericLimits: [
        {
          key: 'maximum_cards_per_project',
          value: subscribed || pass ? 26 : 25,
        },
        { key: 'maximum_active_projects', value: subscribed ? 3 : 1 },
      ],
      unitGrants: [],
      effectiveAt: 1,
      updatedAt: 1,
      sandbox: {
        contextKey: 'sandbox',
        accessRevision: 5,
        validBefore: Date.now() + 60_000,
        restricted,
      },
    });
  });
  vi.stubGlobal('fetch', provider);
  const t = convexTest({ schema, modules, transactionLimits: true });
  await t.run(async (ctx) => {
    for (const [publicId, owner] of [
      [paidProject, accountId],
      [otherProject, accountId],
      [foreignProject, 'account_other_workspace'],
    ] as const) {
      await ctx.db.insert('projects', {
        accountId: owner,
        publicId,
        state: 'active',
        createdByUserId: userId,
        title: 'Reception',
        designKind: 'predefined',
        designReference: 'minimal-ivory',
        guestCount: 1,
        revision: 1,
        createdAt: 1,
        updatedAt: 1,
      });
    }
  });
  const owner = t.withIdentity(identity());
  const design = { kind: 'predefined' as const, reference: 'rosewater-frame' };
  const input = {
    accessToken,
    title: 'Reception',
    design,
    guests: Array.from({ length: 26 }, (_, index) => ({
      name: `Guest ${index}`,
    })),
  };

  await expect(
    owner.action(save, { ...input, projectId: foreignProject }),
  ).rejects.toThrow('NOT_FOUND');
  await expect(
    owner.action(requestExport, {
      accessToken,
      projectId: foreignProject,
      layoutId: 'portrait_4',
    }),
  ).rejects.toThrow('NOT_FOUND');
  expect(provider).not.toHaveBeenCalled();

  await expect(owner.action(current, { accessToken })).resolves.toMatchObject({
    id: 'free',
    premiumDesigns: false,
    maximumCardsPerProject: 25,
  });
  await expect(
    owner.action(current, { accessToken, projectId: paidProject }),
  ).resolves.toMatchObject({
    id: 'event_pass',
    premiumDesigns: true,
    maximumCardsPerProject: 26,
  });
  await expect(
    owner.action(save, { ...input, projectId: otherProject }),
  ).rejects.toThrow('LIMIT_EXCEEDED');
  await expect(
    owner.action(save, { ...input, projectId: paidProject }),
  ).resolves.toMatchObject({ guestCount: 26 });
  for (const layoutId of ['portrait_4', 'landscape_6'] as const) {
    await expect(
      owner.action(requestExport, {
        accessToken,
        projectId: paidProject,
        layoutId,
      }),
    ).resolves.toMatchObject({ status: 'queued' });
  }
  const exports = await t.run((ctx) =>
    ctx.db.query('projectExports').collect(),
  );
  expect(exports).toHaveLength(2);
  for (const job of exports) {
    expect(job.sandboxAuthorization).toMatchObject({
      contextKey: 'sandbox',
      projectPublicId: paidProject,
      accessRevision: 5,
    });
  }
  passActive = false;
  await expect(
    owner.action(current, { accessToken, projectId: paidProject }),
  ).resolves.toMatchObject({ id: 'free', premiumDesigns: false });
  await expect(
    owner.action(requestExport, {
      accessToken,
      projectId: paidProject,
      layoutId: 'landscape_6',
    }),
  ).rejects.toThrow('LIMIT_EXCEEDED');

  subscribed = true;
  await expect(owner.action(current, { accessToken })).resolves.toMatchObject({
    id: 'planner_pro',
    premiumDesigns: true,
  });
  await expect(
    owner.action(save, { ...input, projectId: otherProject }),
  ).resolves.toMatchObject({ guestCount: 26 });
  restricted = true;
  await expect(owner.action(current, { accessToken })).resolves.toMatchObject({
    id: 'planner_pro',
  });
  await expect(
    owner.action(requestExport, {
      accessToken,
      projectId: otherProject,
      layoutId: 'portrait_4',
    }),
  ).rejects.toThrow('FORBIDDEN');
  await expect(
    owner.action(save, { ...input, projectId: paidProject }),
  ).rejects.toThrow('FORBIDDEN');

  restricted = false;
  const freeDesign = {
    accessToken,
    projectId: otherProject,
    title: 'Conference',
    design: { kind: 'predefined' as const, reference: 'minimal-ivory' },
    guests: [{ name: 'Test guest' }],
  };
  await expect(owner.action(save, freeDesign)).resolves.toMatchObject({
    guestCount: 1,
  });
  subscribed = false;
  await expect(
    owner.action(save, { ...freeDesign, title: 'Update before archiving' }),
  ).rejects.toThrow('Archive a project before editing');
  await expect(
    owner.query(getProject, { projectId: otherProject }),
  ).resolves.toMatchObject({ title: 'Conference', state: 'active' });
  await expect(
    owner.action(requestExport, {
      accessToken,
      projectId: otherProject,
      layoutId: 'portrait_4',
    }),
  ).resolves.toMatchObject({ status: 'queued' });
  await owner.mutation(archiveProject, { projectId: paidProject });
  await expect(
    owner.query(getProject, { projectId: paidProject }),
  ).resolves.toMatchObject({ state: 'archived' });
  await expect(
    owner.action(save, { ...freeDesign, title: 'Update within Free limit' }),
  ).resolves.toMatchObject({ guestCount: 1 });
});
