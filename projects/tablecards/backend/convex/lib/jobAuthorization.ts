import { v, type Infer } from 'convex/values';

import { fail } from './productErrors';
import type { getAuthorizedProductAccess } from './productRights';
import { createPublicId } from './publicIds';

export const sandboxJobAuthorization = v.object({
  contextKey: v.literal('sandbox'),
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
  if (!access.sandbox) return undefined;
  const authorization: SandboxJobAuthorization = {
    contextKey: access.sandbox.contextKey,
    authorizationId: createPublicId('job_access'),
    accessRevision: access.sandbox.accessRevision,
    ...(projectPublicId === undefined ? {} : { projectPublicId }),
    authorizedAt: Date.now(),
    validBefore: access.sandbox.validBefore,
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
    fail(
      'FORBIDDEN',
      'The development action authorization expired or changed',
    );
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
