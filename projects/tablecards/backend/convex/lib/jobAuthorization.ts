import { providerProductAccess } from '@bff/contracts';
import { v, type Infer } from 'convex/values';

import { fail } from './productErrors';
import type { getAuthorizedProductAccess } from './productRights';
import { createPublicId } from './publicIds';

export const sandboxJobAuthorization = v.object({
  contextKey: v.union(v.literal('sandbox'), v.literal('live')),
  authorizationId: v.string(),
  accessRevision: v.number(),
  projectPublicId: v.optional(v.string()),
  authorizedAt: v.number(),
  validBefore: v.number(),
});

export type SandboxJobAuthorization = Infer<typeof sandboxJobAuthorization>;

export function pinSandboxJobAuthorization(
  access: Awaited<ReturnType<typeof getAuthorizedProductAccess>>,
  projectPublicId?: string,
): SandboxJobAuthorization | undefined {
  const billing = providerProductAccess(access);
  if (!billing) return undefined;
  const authorization: SandboxJobAuthorization = {
    contextKey: billing.contextKey,
    authorizationId: createPublicId('job_access'),
    accessRevision: billing.accessRevision,
    ...(projectPublicId === undefined ? {} : { projectPublicId }),
    authorizedAt: Date.now(),
    validBefore: billing.validBefore,
  };
  requireSandboxJobAuthorization(authorization, projectPublicId);
  return authorization;
}

export function requireSandboxJobAuthorization(
  authorization: SandboxJobAuthorization | undefined,
  projectPublicId?: string,
): void {
  if (
    authorization &&
    !sandboxJobAuthorizationIsCurrent(authorization, projectPublicId)
  )
    fail('FORBIDDEN', 'The product access authorization expired or changed');
}

export function sandboxJobAuthorizationIsCurrent(
  authorization: SandboxJobAuthorization,
  projectPublicId: string | undefined,
  now = Date.now(),
): boolean {
  return (
    authorization.projectPublicId === projectPublicId &&
    Number.isSafeInteger(authorization.authorizedAt) &&
    Number.isSafeInteger(authorization.validBefore) &&
    authorization.authorizedAt <= now &&
    now < authorization.validBefore
  );
}

export function sameJobScope(
  a: SandboxJobAuthorization | undefined,
  b: SandboxJobAuthorization | undefined,
): boolean {
  return (
    a?.contextKey === b?.contextKey && a?.projectPublicId === b?.projectPublicId
  );
}
