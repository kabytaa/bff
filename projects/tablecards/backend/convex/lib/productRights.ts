import { providerProductAccess } from '@bff/contracts';
import type { OfferDefinition } from '@tablecards/core';
import type { BffProductAccessClient } from '@tofler/bff-auth/server';
import { makeFunctionReference } from 'convex/server';

import type { ActionCtx } from '../_generated/server';
import { tablecardsCheckoutServiceToken } from '../environment';
import { fail } from './productErrors';

type Access = Awaited<ReturnType<BffProductAccessClient['getAccess']>>;
type ProjectResource = { resourceKind: 'project'; resourceKey: string };

const requireOwnedProject = makeFunctionReference<
  'query',
  { accountId: string; projectId: string; allowArchived?: boolean },
  null
>('projects:requireOwnedProject');

export async function resolveProjectResource(
  ctx: Pick<ActionCtx, 'runQuery'>,
  accountId: string,
  projectId: string | undefined,
  allowArchived = false,
): Promise<ProjectResource | undefined> {
  if (projectId === undefined) return undefined;
  if (!/^[a-z0-9_]{1,128}$/iu.test(projectId))
    fail('INVALID_INPUT', 'Invalid project');
  await ctx.runQuery(requireOwnedProject, {
    accountId,
    projectId,
    allowArchived,
  });
  return { resourceKind: 'project', resourceKey: projectId };
}

export function productAccessContext(accessToken: string, trusted = false) {
  return {
    contextToken: accessToken,
    ...(trusted ? { serviceToken: tablecardsCheckoutServiceToken } : {}),
  };
}

export async function getAuthorizedProductAccess(
  client: BffProductAccessClient,
  accessToken: string,
  accountId: string,
  resource?: ProjectResource,
) {
  const context = productAccessContext(accessToken, resource !== undefined);
  const access = resource
    ? await client.getAccess(context, { resource })
    : await client.getAccess(context);
  if (access.accountId !== accountId)
    fail('FORBIDDEN', 'The account context does not match');
  const billing = providerProductAccess(access);
  if (billing && billing.validBefore <= Date.now())
    fail('FORBIDDEN', 'The account access snapshot expired');
  return access;
}

export function benefitEnabled(access: Access, key: string) {
  return access.featureFlags.some((flag) => flag.key === key && flag.enabled);
}

export function requireProductWrites(access: Access): void {
  if (providerProductAccess(access)?.restricted)
    fail('FORBIDDEN', 'Restore the account plan or reduce seats to resume');
}

export function benefitLimit(access: Access, key: string) {
  const limit = access.numericLimits.find((entry) => entry.key === key)?.value;
  if (limit === undefined || !Number.isSafeInteger(limit) || limit < 0)
    fail('ENTITLEMENT_REQUIRED', 'The current offer is incomplete');
  return limit;
}

export function projectRights(access: Access, offer: OfferDefinition) {
  return {
    maximumActiveProjects: providerProductAccess(access)
      ? benefitLimit(access, 'maximum_active_projects')
      : offer.numericLimits.maximum_active_projects,
    maximumCards: providerProductAccess(access)
      ? benefitLimit(access, 'maximum_cards_per_project')
      : offer.numericLimits.maximum_cards_per_project,
    allowUploadedDesigns: providerProductAccess(access)
      ? benefitEnabled(access, 'custom_artwork')
      : offer.featureFlags.custom_artwork,
    allowAiDesigns: providerProductAccess(access)
      ? benefitEnabled(access, 'ai_backgrounds')
      : offer.featureFlags.ai_backgrounds,
    allowPremiumDesigns: providerProductAccess(access)
      ? benefitEnabled(access, 'premium_designs')
      : offer.designTier === 'premium',
  };
}
