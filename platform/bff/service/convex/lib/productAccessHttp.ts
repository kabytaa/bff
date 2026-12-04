import {
  defaultProductAccessGrantRequestSchema,
  productAccessRequestSchema,
  reserveUnitsRequestSchema,
  transitionUnitReservationRequestSchema,
  unitBalanceRequestSchema,
} from '@bff/contracts';

import type { ActionCtx } from '../_generated/server';
import { internal } from '../_generated/api';
import { verifyCheckoutServiceAuthorization } from '../checkoutServiceAuth';
import { randomPublicIdentifier } from './customerCrypto';
import {
  accountContext,
  jsonResponse,
  mapError,
  parseInput,
  readBoundedJson,
  withAuthenticatedCustomerRequest,
} from './customerHttp';

function contextArguments(claims: ReturnType<typeof accountContext>) {
  return {
    environmentKey: claims.environmentKey,
    userPublicId: claims.sub,
    accountPublicId: claims.accountId,
    membershipPublicId: claims.membershipId,
  };
}

function requestedResource(url: URL) {
  const resourceKind = url.searchParams.get('resourceKind');
  const resourceKey = url.searchParams.get('resourceKey');
  return resourceKind === null && resourceKey === null
    ? undefined
    : { resourceKind, resourceKey };
}

async function serviceAuthorization(
  ctx: ActionCtx,
  request: Request,
  claims: ReturnType<typeof accountContext>,
) {
  const authorized = await verifyCheckoutServiceAuthorization(
    claims.environmentKey,
    request.headers.get('x-tofler-service-authorization'),
  );
  if (authorized) {
    await ctx.runQuery(internal.sessions.validateContext, {
      environmentKey: claims.environmentKey,
      userPublicId: claims.sub,
      sessionPublicId: claims.sessionId,
      now: Date.now(),
    });
  }
  return authorized;
}

export async function currentProductAccessHandler(
  ctx: ActionCtx,
  request: Request,
) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const input = parseInput(productAccessRequestSchema, {
        resource: requestedResource(new URL(request.url)),
      });
      await ctx.runQuery(internal.sessions.validateContext, {
        environmentKey: claims.environmentKey,
        userPublicId: claims.sub,
        sessionPublicId: claims.sessionId,
        now: Date.now(),
      });
      return jsonResponse(
        await ctx.runQuery(internal.productAccess.currentForAccount, {
          ...contextArguments(accountContext(claims)),
          ...input,
          now: Date.now(),
        }),
        200,
        headers,
      );
    },
  );
}

export async function currentUnitBalanceHandler(
  ctx: ActionCtx,
  request: Request,
) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const url = new URL(request.url);
      const input = parseInput(unitBalanceRequestSchema, {
        unitType: url.searchParams.get('unitType'),
        resource: requestedResource(url),
      });
      return jsonResponse(
        await ctx.runQuery(internal.unitLedger.balanceForAccount, {
          ...contextArguments(accountContext(claims)),
          ...input,
          now: Date.now(),
        }),
        200,
        headers,
      );
    },
  );
}

export async function ensureDefaultProductAccessHandler(
  ctx: ActionCtx,
  request: Request,
) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      if (
        !(await verifyCheckoutServiceAuthorization(
          claims.environmentKey,
          request.headers.get('x-tofler-service-authorization'),
        ))
      ) {
        return mapError({ data: { code: 'UNAUTHENTICATED' } }, headers);
      }
      await ctx.runQuery(internal.sessions.validateContext, {
        environmentKey: claims.environmentKey,
        userPublicId: claims.sub,
        sessionPublicId: claims.sessionId,
        now: Date.now(),
      });
      const input = parseInput(
        defaultProductAccessGrantRequestSchema,
        await readBoundedJson(request),
      );
      return jsonResponse(
        await ctx.runMutation(internal.productAccess.ensureDefaultForAccount, {
          ...contextArguments(accountContext(claims)),
          ...input,
          now: Date.now(),
        }),
        200,
        headers,
      );
    },
  );
}

export async function reserveUnitsHandler(ctx: ActionCtx, request: Request) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const input = parseInput(
        reserveUnitsRequestSchema,
        await readBoundedJson(request),
      );
      const accountClaims = accountContext(claims);
      const account = contextArguments(accountClaims);
      const serviceAuthorized = await serviceAuthorization(
        ctx,
        request,
        accountClaims,
      );
      for (let attempt = 0; attempt < 4; attempt += 1) {
        const result = await ctx.runMutation(
          internal.unitLedger.reserveForAccount,
          {
            ...account,
            ...input,
            serviceAuthorized,
            reservationPublicId: randomPublicIdentifier('unit_reservation'),
            now: Date.now(),
          },
        );
        if (result.kind === 'collision') continue;
        return jsonResponse(result.result, 201, headers);
      }
      return mapError({ data: { code: 'CONFIGURATION_ERROR' } }, headers);
    },
  );
}

async function transitionUnits(
  ctx: ActionCtx,
  request: Request,
  transition: 'commit' | 'release',
) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const input = parseInput(
        transitionUnitReservationRequestSchema,
        await readBoundedJson(request),
      );
      const accountClaims = accountContext(claims);
      const args = {
        ...contextArguments(accountClaims),
        ...input,
        serviceAuthorized: await serviceAuthorization(
          ctx,
          request,
          accountClaims,
        ),
        now: Date.now(),
      };
      const result =
        transition === 'commit'
          ? await ctx.runMutation(internal.unitLedger.commitForAccount, args)
          : await ctx.runMutation(internal.unitLedger.releaseForAccount, args);
      return jsonResponse(result, 200, headers);
    },
  );
}

export async function commitUnitsHandler(ctx: ActionCtx, request: Request) {
  return await transitionUnits(ctx, request, 'commit');
}

export async function releaseUnitsHandler(ctx: ActionCtx, request: Request) {
  return await transitionUnits(ctx, request, 'release');
}

export async function setDevelopmentProductAccessHandler(
  ctx: ActionCtx,
  request: Request,
) {
  return await withAuthenticatedCustomerRequest(
    ctx,
    request,
    // Retain a safe failure for old SDK clients; customer JWTs must never
    // authorize arbitrary mock grants, even in a development deployment.
    async (_claims, headers) =>
      mapError({ data: { code: 'FORBIDDEN' } }, headers),
  );
}
