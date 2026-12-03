import type { BillingPromotionInput } from '@bff/contracts';
import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import {
  TABLECARDS_OFFERS,
  getOfferDefinition,
  type OfferDefinition,
  type OfferId,
} from '@tablecards/core';
import { withBffAccountAction } from '@tofler/bff-auth/convex/server';
import {
  BffBillingError,
  createBffBillingClient,
  createBffCheckoutClient,
  createBffProductAccessClient,
} from '@tofler/bff-auth/server';
import { action, type ActionCtx } from './_generated/server';
import {
  tablecardsCustomerAuth,
  tablecardsCheckoutServiceToken,
  tablecardsCustomerSession,
} from './environment';
import { fail } from './lib/productErrors';
import {
  benefitEnabled,
  getAuthorizedProductAccess,
  productAccessContext,
  projectRights,
  requireProductWrites,
  resolveProjectResource,
} from './lib/productRights';

const client = createBffProductAccessClient({
  bffBaseUrl: tablecardsCustomerSession.bffBaseUrl,
  environmentKey: tablecardsCustomerAuth.environmentKey,
});
const checkoutClient = createBffCheckoutClient({
  bffBaseUrl: tablecardsCustomerSession.bffBaseUrl,
  environmentKey: tablecardsCustomerAuth.environmentKey,
  serviceToken: tablecardsCheckoutServiceToken,
});
const billingClient = createBffBillingClient({
  bffBaseUrl: tablecardsCustomerSession.bffBaseUrl,
  environmentKey: tablecardsCustomerAuth.environmentKey,
  serviceToken: tablecardsCheckoutServiceToken,
});

function isSandboxDevelopmentEnvironment(): boolean {
  return tablecardsCustomerAuth.environmentKey === 'tablecards-development';
}

const offerId = v.union(
  v.literal('free'),
  v.literal('event_pass'),
  v.literal('planner_pro'),
  v.literal('studio'),
);
const offerView = v.object({
  id: offerId,
  name: v.string(),
  billing: v.union(
    v.literal('free'),
    v.literal('one_time'),
    v.literal('monthly'),
  ),
  priceUsd: v.number(),
  maximumCardsPerProject: v.number(),
  maximumActiveProjects: v.number(),
  customArtwork: v.boolean(),
  premiumDesigns: v.boolean(),
  aiBackgrounds: v.boolean(),
  reusablePresets: v.boolean(),
  teamAccess: v.boolean(),
  collaborationSeats: v.number(),
  aiAllowance: v.number(),
  aiBatchesRemaining: v.number(),
  aiAllocationLabel: v.union(
    v.literal('lifetime'),
    v.literal('event'),
    v.literal('current_billing_cycle'),
  ),
  source: v.union(
    v.literal('default'),
    v.literal('development_mock'),
    v.literal('test_mock'),
    v.literal('provider'),
  ),
  mockCheckoutAvailable: v.boolean(),
});

function isOfferId(value: string): value is OfferId {
  return Object.hasOwn(TABLECARDS_OFFERS, value);
}

function fixedAllocationKey(offer: OfferDefinition): string {
  if (offer.aiUnitPolicy.period === 'event') return 'event-pass-v1';
  return 'welcome-lifetime-v1';
}

function accessDefinition(offer: OfferDefinition) {
  return {
    offerKey: offer.id,
    offerRevision: offer.offerRevision,
    featureFlags: Object.entries(offer.featureFlags).map(([key, enabled]) => ({
      key,
      enabled,
    })),
    numericLimits: Object.entries(offer.numericLimits).map(([key, value]) => ({
      key,
      value,
    })),
  };
}

function developmentGrant(offer: OfferDefinition) {
  return {
    ...accessDefinition(offer),
    unitGrants: [
      {
        unitType: offer.aiUnitPolicy.unitType,
        allowance: offer.aiUnitPolicy.allowance,
        allocation:
          offer.aiUnitPolicy.period === 'monthly'
            ? ({ kind: 'monthly' } as const)
            : ({
                kind: 'fixed',
                key: fixedAllocationKey(offer),
              } as const),
      },
    ],
  };
}

function view(
  offer: OfferDefinition,
  access: Awaited<ReturnType<typeof client.getAccess>>,
  balance: Awaited<ReturnType<typeof client.getUnitBalance>>,
) {
  const rights = projectRights(access, offer);
  const sandbox = access.sandbox !== undefined;
  return {
    id: offer.id,
    name: offer.name,
    billing: offer.billing,
    priceUsd: offer.priceUsd,
    maximumCardsPerProject: rights.maximumCards,
    maximumActiveProjects: rights.maximumActiveProjects,
    customArtwork: rights.allowUploadedDesigns,
    premiumDesigns: rights.allowPremiumDesigns,
    aiBackgrounds: rights.allowAiDesigns,
    reusablePresets: sandbox
      ? benefitEnabled(access, 'reusable_presets')
      : offer.featureFlags.reusable_presets,
    teamAccess: sandbox
      ? benefitEnabled(access, 'team_access')
      : offer.featureFlags.team_access,
    collaborationSeats: sandbox
      ? (access.numericLimits.find(
          (limit) => limit.key === 'collaboration_seats',
        )?.value ?? 1)
      : offer.collaborationSeats,
    aiAllowance: sandbox ? balance.allowance : offer.aiUnitPolicy.allowance,
    aiBatchesRemaining: balance.available,
    aiAllocationLabel:
      offer.aiUnitPolicy.period === 'monthly'
        ? ('current_billing_cycle' as const)
        : offer.aiUnitPolicy.period,
    source: access.source,
  };
}

async function effectiveOffer(
  ctx: ActionCtx,
  accessToken: string,
  accountId: string,
  projectId?: string,
  allowArchived = false,
) {
  const resource = await resolveProjectResource(
    ctx,
    accountId,
    projectId,
    allowArchived,
  );
  let access = await getAuthorizedProductAccess(
    client,
    accessToken,
    accountId,
    resource,
  );
  if (
    !access.sandbox &&
    access.source === 'default' &&
    access.unitGrants.length === 0
  ) {
    const free = getOfferDefinition('free');
    access = await client.ensureDefaultAccess(
      {
        contextToken: accessToken,
        serviceToken: tablecardsCheckoutServiceToken,
      },
      {
        ...accessDefinition(free),
        unitGrants: [
          {
            unitType: free.aiUnitPolicy.unitType,
            allowance: free.aiUnitPolicy.allowance,
            periodKey: fixedAllocationKey(free),
          },
        ],
      },
    );
    if (resource || access.sandbox)
      access = await getAuthorizedProductAccess(
        client,
        accessToken,
        accountId,
        resource,
      );
  }
  // An upgrade can win the initialization race. Use the returned current offer.
  if (access.accountId !== accountId) {
    fail('FORBIDDEN', 'The account context does not match');
  }
  if (!isOfferId(access.offerKey)) {
    fail('ENTITLEMENT_REQUIRED', 'The account offer is not supported');
  }
  return { access, offer: getOfferDefinition(access.offerKey), resource };
}

const saveAuthorizedReference = makeFunctionReference<
  'mutation',
  {
    accountId: string;
    userId: string;
    projectId?: string;
    title: string;
    guests: { name: string; table?: string; marker?: string }[];
    design: {
      kind: 'predefined' | 'uploaded' | 'ai';
      reference: string;
      nameStyle?: ProjectNameStyle;
    };
    maximumActiveProjects: number;
    enforceActiveProjectLimitOnEdit?: boolean;
    maximumCards: number;
    allowUploadedDesigns: boolean;
    allowAiDesigns: boolean;
    allowPremiumDesigns: boolean;
  },
  {
    publicId: string;
    title: string;
    state: 'active' | 'archived';
    designKind: 'predefined' | 'uploaded' | 'ai';
    designReference: string;
    nameStyle?: ProjectNameStyle;
    guestCount: number;
    revision: number;
    createdAt: number;
    updatedAt: number;
  }
>('projects:saveAuthorized');

const loadForDuplicateReference = makeFunctionReference<
  'query',
  { accountId: string; projectId: string },
  {
    title: string;
    guests: { name: string; table?: string; marker?: string }[];
    design: {
      kind: 'predefined' | 'uploaded' | 'ai';
      reference: string;
      nameStyle?: ProjectNameStyle;
    };
  } | null
>('projects:loadForDuplicate');

const restoreAuthorizedReference = makeFunctionReference<
  'mutation',
  {
    accountId: string;
    projectId: string;
    maximumActiveProjects: number;
    maximumCards: number;
    allowPremiumDesigns: boolean;
    allowUploadedDesigns: boolean;
    allowAiDesigns: boolean;
  },
  {
    publicId: string;
    title: string;
    state: 'active' | 'archived';
    designKind: 'predefined' | 'uploaded' | 'ai';
    designReference: string;
    nameStyle?: ProjectNameStyle;
    guestCount: number;
    revision: number;
    createdAt: number;
    updatedAt: number;
  }
>('projects:restoreAuthorized');

type PresetStyle = {
  displayName: string;
  nameColor: string;
  namePosition: 'top' | 'center' | 'bottom';
  nameFont: 'sans' | 'serif';
  nameSize: 'small' | 'medium' | 'large';
};

type ProjectNameStyle = {
  color: string;
  position: 'top' | 'center' | 'bottom';
  font: 'sans' | 'serif';
  size: 'small' | 'medium' | 'large';
};

const projectNameStyle = v.object({
  color: v.string(),
  position: v.union(v.literal('top'), v.literal('center'), v.literal('bottom')),
  font: v.union(v.literal('sans'), v.literal('serif')),
  size: v.union(v.literal('small'), v.literal('medium'), v.literal('large')),
});

const createPresetAuthorizedReference = makeFunctionReference<
  'mutation',
  PresetStyle & {
    accountId: string;
    userId: string;
    assetPublicId: string;
  },
  string
>('designPresets:createAuthorized');
const updatePresetAuthorizedReference = makeFunctionReference<
  'mutation',
  PresetStyle & { accountId: string; presetId: string },
  null
>('designPresets:updateAuthorized');
const deletePresetAuthorizedReference = makeFunctionReference<
  'mutation',
  { accountId: string; presetId: string },
  null
>('designPresets:deleteAuthorized');

const presetStyleArgs = {
  displayName: v.string(),
  nameColor: v.string(),
  namePosition: v.union(
    v.literal('top'),
    v.literal('center'),
    v.literal('bottom'),
  ),
  nameFont: v.union(v.literal('sans'), v.literal('serif')),
  nameSize: v.union(
    v.literal('small'),
    v.literal('medium'),
    v.literal('large'),
  ),
};

export const current = action({
  args: { accessToken: v.string(), projectId: v.optional(v.string()) },
  returns: offerView,
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (ctx, args: { accessToken: string; projectId?: string }, auth) => {
      const { access, offer, resource } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
        args.projectId,
        true,
      );
      const balance = await client.getUnitBalance(
        productAccessContext(args.accessToken, access.sandbox !== undefined),
        {
          unitType: offer.aiUnitPolicy.unitType,
          ...(resource && access.sandbox ? { resource } : {}),
        },
      );
      if (access.sandbox && balance.accountId !== auth.accountId)
        fail('FORBIDDEN', 'The account context does not match');
      const availability = await checkoutClient
        .getAvailability({ contextToken: args.accessToken })
        .catch(() => ({ available: false }));
      return {
        ...view(offer, access, balance),
        mockCheckoutAvailable: availability.available,
      };
    },
  ),
});

export const startCheckout = action({
  args: {
    accessToken: v.string(),
    offerKey: offerId,
    idempotencyKey: v.string(),
  },
  returns: v.object({
    provider: v.union(v.literal('mock'), v.literal('paddle')),
    checkoutUrl: v.string(),
    expiresAt: v.number(),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      _ctx,
      args: {
        accessToken: string;
        offerKey: OfferId;
        idempotencyKey: string;
      },
    ) => {
      const offer = getOfferDefinition(args.offerKey);
      if (offer.billing === 'free') {
        fail('INVALID_INPUT', 'Free access does not require checkout');
      }
      const webOrigin = tablecardsCustomerSession.transport.webOrigins[0];
      if (!webOrigin) fail('PROVIDER_UNAVAILABLE', 'Web origin is unavailable');
      return await checkoutClient.createCheckout(
        { contextToken: args.accessToken },
        {
          idempotencyKey: args.idempotencyKey,
          offer: {
            key: offer.id,
            revision: offer.offerRevision,
            displayName: offer.name,
            priceUsdCents: Math.round(offer.priceUsd * 100),
            billing: offer.billing,
          },
          grant: developmentGrant(offer),
          accountPolicy: {
            seatLimit: offer.collaborationSeats,
            adminRoleEnabled: offer.featureFlags.team_access,
            memberInvitationsEnabled: offer.featureFlags.team_access,
          },
          returnUrl: new URL('/settings', `${webOrigin}/`).href,
        },
      );
    },
  ),
});

export const getSandboxCheckoutAvailability = action({
  args: { accessToken: v.string(), optOutPromotionKey: v.optional(v.string()) },
  returns: v.object({
    available: v.boolean(),
    offers: v.optional(v.array(v.string())),
    personalOffer: v.optional(
      v.object({
        key: v.string(),
        label: v.string(),
        validBefore: v.number(),
        offers: v.array(v.string()),
        reminder: v.optional(
          v.union(v.literal('scheduled'), v.literal('opted_out')),
        ),
      }),
    ),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      _ctx,
      {
        accessToken,
        optOutPromotionKey,
      }: { accessToken: string; optOutPromotionKey?: string },
      auth,
    ) => {
      if (!isSandboxDevelopmentEnvironment() || auth.role !== 'owner') {
        return { available: false };
      }
      return await billingClient
        .recordAccountReturn(
          { contextToken: accessToken },
          {
            expectedAccountId: auth.accountId,
            ...(optOutPromotionKey ? { optOutPromotionKey } : {}),
          },
        )
        .catch(() => ({ available: false }));
    },
  ),
});

const sandboxOfferKey = v.union(
  v.literal('event_pass'),
  v.literal('planner_pro'),
  v.literal('studio'),
  v.literal('ai_credit_pack'),
);

export const previewSandboxCheckout = action({
  args: {
    accessToken: v.string(),
    offerKey: sandboxOfferKey,
    projectId: v.optional(v.string()),
    promotion: v.optional(
      v.union(
        v.object({ kind: v.literal('code'), value: v.string() }),
        v.object({ kind: v.literal('link'), value: v.string() }),
        v.object({ kind: v.literal('personal'), value: v.string() }),
      ),
    ),
  },
  returns: v.object({ checkoutUrl: v.string(), expiresAt: v.number() }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: {
        accessToken: string;
        offerKey: typeof sandboxOfferKey.type;
        projectId?: string;
        promotion?: BillingPromotionInput;
      },
      auth,
    ) => {
      if (!isSandboxDevelopmentEnvironment() || auth.role !== 'owner') {
        fail('FORBIDDEN', 'Sandbox checkout is unavailable for this workspace');
      }
      let resource: { kind: 'project'; publicId: string } | undefined;
      if (args.offerKey === 'event_pass') {
        if (
          !args.projectId ||
          !/^[A-Za-z0-9_-]{16,128}$/u.test(args.projectId)
        ) {
          fail('INVALID_INPUT', 'Select a saved project for Event Pass');
        }
        const selected = await resolveProjectResource(
          ctx,
          auth.accountId,
          args.projectId,
        );
        if (!selected)
          fail('NOT_FOUND', 'Select an active project in this workspace');
        resource = { kind: 'project', publicId: selected.resourceKey };
      } else if (args.projectId !== undefined) {
        fail('INVALID_INPUT', 'This offer applies to the whole workspace');
      }
      const webOrigin = tablecardsCustomerSession.transport.webOrigins[0];
      if (!webOrigin) fail('PROVIDER_UNAVAILABLE', 'Web origin is unavailable');
      try {
        const preview = await billingClient.preview(
          { contextToken: args.accessToken },
          {
            offerKey: args.offerKey,
            expectedAccountId: auth.accountId,
            returnUrl: new URL('/settings', `${webOrigin}/`).href,
            ...(resource ? { resource } : {}),
            ...(args.promotion ? { promotion: args.promotion } : {}),
          },
        );
        if (
          new URL(preview.checkoutUrl).origin !== tablecardsCustomerAuth.issuer
        ) {
          fail('PROVIDER_UNAVAILABLE', 'Sandbox checkout is unavailable');
        }
        return preview;
      } catch (error) {
        if (
          error instanceof BffBillingError &&
          error.code === 'INVALID_INPUT' &&
          args.promotion
        ) {
          fail(
            'INVALID_INPUT',
            'This promotion is unavailable for the selected offer or workspace.',
          );
        }
        if (error instanceof BffBillingError && error.code === 'FORBIDDEN') {
          fail(
            'FORBIDDEN',
            'Sandbox checkout is unavailable for this workspace',
          );
        }
        fail('PROVIDER_UNAVAILABLE', 'Sandbox checkout could not be started');
      }
    },
  ),
});

export const saveProject = action({
  args: {
    accessToken: v.string(),
    projectId: v.optional(v.string()),
    title: v.string(),
    guests: v.array(
      v.object({
        name: v.string(),
        table: v.optional(v.string()),
        marker: v.optional(v.string()),
      }),
    ),
    design: v.object({
      kind: v.union(
        v.literal('predefined'),
        v.literal('uploaded'),
        v.literal('ai'),
      ),
      reference: v.string(),
      nameStyle: v.optional(projectNameStyle),
    }),
  },
  returns: v.object({
    publicId: v.string(),
    title: v.string(),
    state: v.union(v.literal('active'), v.literal('archived')),
    designKind: v.union(
      v.literal('predefined'),
      v.literal('uploaded'),
      v.literal('ai'),
    ),
    designReference: v.string(),
    nameStyle: v.optional(projectNameStyle),
    guestCount: v.number(),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: {
        accessToken: string;
        projectId?: string;
        title: string;
        guests: { name: string; table?: string; marker?: string }[];
        design: {
          kind: 'predefined' | 'uploaded' | 'ai';
          reference: string;
          nameStyle?: ProjectNameStyle;
        };
      },
      auth,
    ) => {
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
        args.projectId,
        true,
      );
      requireProductWrites(access);
      return await ctx.runMutation(saveAuthorizedReference, {
        accountId: auth.accountId,
        userId: auth.userId,
        projectId: args.projectId,
        title: args.title,
        guests: args.guests,
        design: args.design,
        ...projectRights(access, offer),
        // A valid Event Pass grants edits to this exact project independently
        // of the account-wide subscription's active-project limit.
        enforceActiveProjectLimitOnEdit:
          access.sandbox !== undefined && offer.id !== 'event_pass',
      });
    },
  ),
});

export const duplicateProject = action({
  args: { accessToken: v.string(), projectId: v.string() },
  returns: v.object({
    publicId: v.string(),
    title: v.string(),
    state: v.union(v.literal('active'), v.literal('archived')),
    designKind: v.union(
      v.literal('predefined'),
      v.literal('uploaded'),
      v.literal('ai'),
    ),
    designReference: v.string(),
    nameStyle: v.optional(projectNameStyle),
    guestCount: v.number(),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (ctx, args: { accessToken: string; projectId: string }, auth) => {
      // The copy has a new project ID and therefore needs account-wide rights.
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
      );
      const source = await ctx.runQuery(loadForDuplicateReference, {
        accountId: auth.accountId,
        projectId: args.projectId,
      });
      if (!source) fail('NOT_FOUND', 'The project was not found');
      requireProductWrites(access);
      return await ctx.runMutation(saveAuthorizedReference, {
        accountId: auth.accountId,
        userId: auth.userId,
        title: `${source.title} copy`.slice(0, 120),
        guests: source.guests,
        design: source.design,
        ...projectRights(access, offer),
      });
    },
  ),
});

export const restoreProject = action({
  args: { accessToken: v.string(), projectId: v.string() },
  returns: v.object({
    publicId: v.string(),
    title: v.string(),
    state: v.union(v.literal('active'), v.literal('archived')),
    designKind: v.union(
      v.literal('predefined'),
      v.literal('uploaded'),
      v.literal('ai'),
    ),
    designReference: v.string(),
    nameStyle: v.optional(projectNameStyle),
    guestCount: v.number(),
    revision: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (ctx, args: { accessToken: string; projectId: string }, auth) => {
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
        args.projectId,
        true,
      );
      requireProductWrites(access);
      return await ctx.runMutation(restoreAuthorizedReference, {
        accountId: auth.accountId,
        projectId: args.projectId,
        ...projectRights(access, offer),
      });
    },
  ),
});

export const createPreset = action({
  args: {
    accessToken: v.string(),
    assetPublicId: v.string(),
    ...presetStyleArgs,
  },
  returns: v.string(),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: { accessToken: string; assetPublicId: string } & PresetStyle,
      auth,
    ) => {
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
      );
      requireProductWrites(access);
      if (
        !(access.sandbox
          ? benefitEnabled(access, 'reusable_presets')
          : offer.featureFlags.reusable_presets)
      ) {
        fail('ENTITLEMENT_REQUIRED', 'Reusable presets require Planner Pro');
      }
      return await ctx.runMutation(createPresetAuthorizedReference, {
        accountId: auth.accountId,
        userId: auth.userId,
        assetPublicId: args.assetPublicId,
        displayName: args.displayName,
        nameColor: args.nameColor,
        namePosition: args.namePosition,
        nameFont: args.nameFont,
        nameSize: args.nameSize,
      });
    },
  ),
});

export const updatePreset = action({
  args: {
    accessToken: v.string(),
    presetId: v.string(),
    ...presetStyleArgs,
  },
  returns: v.null(),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: { accessToken: string; presetId: string } & PresetStyle,
      auth,
    ) => {
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
      );
      requireProductWrites(access);
      if (
        !(access.sandbox
          ? benefitEnabled(access, 'reusable_presets')
          : offer.featureFlags.reusable_presets)
      ) {
        fail('ENTITLEMENT_REQUIRED', 'Reusable presets require Planner Pro');
      }
      return await ctx.runMutation(updatePresetAuthorizedReference, {
        accountId: auth.accountId,
        presetId: args.presetId,
        displayName: args.displayName,
        nameColor: args.nameColor,
        namePosition: args.namePosition,
        nameFont: args.nameFont,
        nameSize: args.nameSize,
      });
    },
  ),
});

export const deletePreset = action({
  args: { accessToken: v.string(), presetId: v.string() },
  returns: v.null(),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (ctx, args: { accessToken: string; presetId: string }, auth) => {
      const { access, offer } = await effectiveOffer(
        ctx,
        args.accessToken,
        auth.accountId,
      );
      requireProductWrites(access);
      if (
        !(access.sandbox
          ? benefitEnabled(access, 'reusable_presets')
          : offer.featureFlags.reusable_presets)
      ) {
        fail('ENTITLEMENT_REQUIRED', 'Reusable presets require Planner Pro');
      }
      return await ctx.runMutation(deletePresetAuthorizedReference, {
        accountId: auth.accountId,
        presetId: args.presetId,
      });
    },
  ),
});
