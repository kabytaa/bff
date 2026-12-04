import {
  SUBSCRIPTION_METHOD_HANDOFF_PATH,
  SUBSCRIPTION_METHOD_REPLACEMENT_PATH,
  billingHandoffSchema,
  type SubscriptionMethodHandoff,
} from '@bff/contracts';
import type { HttpRouter } from 'convex/server';

import { internal } from '../_generated/api';
import type { Doc } from '../_generated/dataModel';
import { httpAction } from '../_generated/server';
import {
  readCustomerSigningConfiguration,
  sha256Base64Url,
} from './customerCrypto';
import {
  authOriginHeaders,
  jsonResponse,
  mapError,
  parseInput,
} from './customerHttp';
import { fail } from './errors';
import { paddleClientFromEnvironment } from './paddle';
import { paddleMethodReplacementFromEnvironment } from './paddleMethodReplacement';
import { paymentConnection } from './paymentConfiguration';
import {
  billingHandoffExpiration,
  makeBillingHandoff,
  readUnverifiedBillingHandoffScope,
  requireFreshBillingHandoff,
  verifyBillingHandoffDetails,
} from './paymentHandoff';
import {
  confirmAccount,
  protectedSubscriptionAction,
  qualifier,
} from './paymentSubscriptionHttp';

function methodPurpose(
  accountId: string,
  membershipId: string,
  subscription: Doc<'accountSubscriptions'>,
) {
  return `payment-method:${accountId}:${membershipId}:${subscription.publicId}:${subscription.revision}`;
}

const launchMethodReplacement = protectedSubscriptionAction(
  async (ctx, request, account, headers) => {
    confirmAccount(
      account,
      new URL(request.url).searchParams.get('expectedAccountId'),
    );
    const identity = qualifier(account);
    const subscription = await ctx.runQuery(
      internal.paymentMethodReplacement.authorizeLaunch,
      identity,
    );
    const url = new URL(
      '/billing/payment-method',
      readCustomerSigningConfiguration().issuer,
    );
    const proof = await makeBillingHandoff(
      account.environmentKey,
      methodPurpose(account.accountId, account.membershipId, subscription),
      account.sessionId,
      identity.now,
    );
    url.hash = new URLSearchParams({
      environment: account.environmentKey,
      order: account.accountId,
      proof,
    }).toString();
    return jsonResponse({ checkoutUrl: url.href }, 200, headers);
  },
);

async function activeAutomaticReplacement(
  subscription: Doc<'accountSubscriptions'>,
  currency: string,
) {
  const remote = await paddleClientFromEnvironment(
    subscription.binding.provider.mode,
    process.env,
  ).getSubscription(subscription.providerSubscriptionId);
  return (
    remote.ok &&
    remote.data.status === 'active' &&
    remote.data.collectionMode === 'automatic' &&
    remote.data.subscriptionId === subscription.providerSubscriptionId &&
    remote.data.customerId === subscription.binding.customerId &&
    remote.data.addressId === subscription.binding.addressId &&
    remote.data.currency === currency &&
    remote.data.scheduledChange === null &&
    remote.data.currentBillingPeriod?.endsAt === subscription.paidThroughAt &&
    remote.data.nextBilledAt === subscription.nextBillingAt
  );
}

const methodHandoff = httpAction(async (ctx, request) => {
  let headers: HeadersInit = {};
  try {
    headers = authOriginHeaders(request);
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer '))
      return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
    const {
      environmentKey,
      orderId: accountPublicId,
      proof,
    } = parseInput(billingHandoffSchema, {
      environmentKey: request.headers.get('x-tofler-environment'),
      orderId: new URL(request.url).searchParams.get('account'),
      proof: authorization.slice('Bearer '.length),
    });
    const provider = paymentConnection(environmentKey);
    const unverified = readUnverifiedBillingHandoffScope(proof, Date.now());
    const initial = await ctx.runQuery(
      internal.paymentMethodReplacement.authorizedTarget,
      {
        environmentKey,
        accountPublicId,
        sessionPublicId: unverified.session,
        issuedAt: unverified.issuedAt,
        expiresAt: unverified.expiresAt,
        now: Date.now(),
      },
    );
    const {
      session: sessionPublicId,
      issuedAt,
      expiresAt,
    } = await verifyBillingHandoffDetails(
      environmentKey,
      methodPurpose(
        accountPublicId,
        initial.membershipPublicId,
        initial.subscription,
      ),
      proof,
      Date.now(),
    );
    const scope = () => ({
      environmentKey,
      accountPublicId,
      sessionPublicId,
      issuedAt,
      expiresAt,
      now: Date.now(),
    });
    const load = () =>
      ctx.runQuery(internal.paymentMethodReplacement.authorizedTarget, scope());
    const respond = (view: SubscriptionMethodHandoff) => {
      requireFreshBillingHandoff(expiresAt, Date.now());
      return jsonResponse(view, 200, headers);
    };
    const claimKey = await sha256Base64Url(proof);
    requireFreshBillingHandoff(expiresAt, Date.now());
    const paddle = paddleMethodReplacementFromEnvironment(
      process.env,
      undefined,
      provider.mode,
    );
    const prior = initial.subscription.paymentMethodReplacement;
    if (
      (!prior ||
        (prior.resolvedAt !== undefined && issuedAt > prior.resolvedAt)) &&
      request.method === 'POST'
    ) {
      if (
        !(await activeAutomaticReplacement(
          initial.subscription,
          initial.currency,
        ))
      )
        return respond({ state: 'review' });
      const local = await ctx.runMutation(
        internal.paymentMethodReplacement.claimReplacement,
        {
          ...scope(),
          claimKey,
          expectedSubscriptionId: initial.subscription._id,
          expectedRevision: initial.subscription.revision,
        },
      );
      if (local) {
        const dispatchAt = Date.now();
        if (dispatchAt >= expiresAt) {
          await ctx.runMutation(
            internal.paymentMethodReplacement.bindReplacement,
            {
              subscriptionId: local._id,
              claimKey,
              now: dispatchAt,
              abandonedBeforeDispatch: true,
            },
          );
          return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
        }
        const observed = await paddle.allocate(local.providerSubscriptionId);
        await ctx.runMutation(
          internal.paymentMethodReplacement.bindReplacement,
          {
            subscriptionId: local._id,
            claimKey,
            now: Date.now(),
            ...(observed.ok ? { observation: observed.data } : {}),
          },
        );
      }
    }

    const current = await load();
    const claim = current.subscription.paymentMethodReplacement;
    if (!claim) return respond({ state: 'available' });
    const sameActor =
      claim.userId === current.userId &&
      claim.membershipPublicId === current.membershipPublicId &&
      claim.sessionPublicId === sessionPublicId &&
      claim.subscriptionRevision === current.subscription.revision;
    const exactConsent = sameActor && claim.claimKey === claimKey;
    if (claim.state === 'completed' || claim.state === 'cancelled') {
      if (exactConsent) return respond({ state: claim.state });
      return respond({
        state:
          claim.resolvedAt !== undefined && issuedAt > claim.resolvedAt
            ? 'available'
            : 'review',
      });
    }
    if (claim.state === 'dispatching') return respond({ state: 'processing' });
    if (claim.state !== 'bound' || !claim.transactionId)
      return respond({ state: 'review' });
    const reconsent =
      !exactConsent &&
      sameActor &&
      issuedAt >= billingHandoffExpiration(claim.consentIssuedAt);
    if (!exactConsent && !reconsent) return respond({ state: 'review' });
    if (reconsent && request.method !== 'POST')
      return respond({ state: 'available' });
    const observed = await paddle.lookup(claim.transactionId);
    requireFreshBillingHandoff(expiresAt, Date.now());
    if (
      !observed.ok ||
      !(await ctx.runMutation(
        internal.paymentMethodReplacement.noteReplacementObservation,
        {
          provider,
          observation: observed.data,
          now: Date.now(),
        },
      ))
    )
      return respond({ state: 'review' });
    if (observed.data.status !== 'ready')
      return respond({
        state: exactConsent
          ? observed.data.status === 'completed'
            ? 'completed'
            : 'cancelled'
          : 'review',
      });
    if (
      !(await activeAutomaticReplacement(
        current.subscription,
        current.currency,
      ))
    )
      return respond({ state: 'review' });
    if (
      reconsent &&
      !(await ctx.runMutation(
        internal.paymentMethodReplacement.rebindReplacement,
        {
          ...scope(),
          previousClaimKey: claim.claimKey,
          claimKey,
          expectedSubscriptionId: current.subscription._id,
          observation: observed.data,
        },
      ))
    )
      return respond({ state: 'review' });
    const final = await load();
    const bound = final.subscription.paymentMethodReplacement;
    if (
      bound?.state !== 'bound' ||
      bound.claimKey !== claimKey ||
      bound.transactionId !== observed.data.transactionId ||
      final.subscription.revision !== current.subscription.revision ||
      final.membershipPublicId !== current.membershipPublicId ||
      final.userId !== current.userId
    )
      return respond({ state: 'review' });
    return respond({
      state: 'ready',
      mode: provider.mode,
      dueMinor: 0,
      providerTransactionId: observed.data.transactionId,
    });
  } catch (error) {
    return mapError(error, headers);
  }
});

export function registerPaymentMethodRoutes(http: HttpRouter) {
  http.route({
    path: SUBSCRIPTION_METHOD_REPLACEMENT_PATH,
    method: 'GET',
    handler: launchMethodReplacement,
  });
  http.route({
    path: SUBSCRIPTION_METHOD_HANDOFF_PATH,
    method: 'GET',
    handler: methodHandoff,
  });
  http.route({
    path: SUBSCRIPTION_METHOD_HANDOFF_PATH,
    method: 'POST',
    handler: methodHandoff,
  });
  http.route({
    path: SUBSCRIPTION_METHOD_HANDOFF_PATH,
    method: 'OPTIONS',
    handler: httpAction(async (_ctx, request) => {
      try {
        return new Response(null, {
          status: 204,
          headers: {
            ...authOriginHeaders(request),
            'access-control-allow-headers':
              'authorization,x-tofler-environment',
            'access-control-allow-methods': 'GET,POST,OPTIONS',
            'cache-control': 'no-store',
          },
        });
      } catch (error) {
        return mapError(error);
      }
    }),
  });
}
