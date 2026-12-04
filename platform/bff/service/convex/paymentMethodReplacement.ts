import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { fail } from './lib/errors';
import { queryMemberships } from './lib/membershipStorage';
import { cancellationPending } from './lib/paymentGrace';
import {
  samePaymentProvider,
  paymentConnection,
} from './lib/paymentConfiguration';
import {
  billingHandoffExpiration,
  requireFreshBillingHandoff,
} from './lib/paymentHandoff';
import { paymentProvider, paymentTables } from './lib/paymentSchema';
import { requireSandboxBillingActor, verifySession } from './paymentOrders';
import {
  accountContextArgs,
  resolveAccountContext,
  type ResolvedAccountContext,
} from './productAccess';

const subscriptionDoc = v.object({
  ...paymentTables.accountSubscriptions.validator.fields,
  _id: v.id('accountSubscriptions'),
  _creationTime: v.number(),
});
const observationFields = {
  transactionId: v.string(),
  subscriptionId: v.string(),
  customerId: v.string(),
  addressId: v.string(),
  status: v.union(
    v.literal('ready'),
    v.literal('completed'),
    v.literal('canceled'),
  ),
  currency: v.string(),
  createdAt: v.number(),
};
const proofScope = {
  environmentKey: v.string(),
  accountPublicId: v.string(),
  sessionPublicId: v.string(),
  issuedAt: v.number(),
  expiresAt: v.number(),
  now: v.number(),
};
type Context = QueryCtx | MutationCtx;
type Scope = {
  environmentKey: string;
  accountPublicId: string;
  sessionPublicId: string;
  issuedAt: number;
  expiresAt: number;
  now: number;
};
const renewalGuard = 5 * 60 * 1000;

async function target(
  ctx: Context,
  actor: ResolvedAccountContext,
  now: number,
) {
  const binding = await requireSandboxBillingActor(ctx, actor, true, true);
  const subscription = await ctx.db
    .query('accountSubscriptions')
    .withIndex('by_environment_account_context_state', (q) =>
      q
        .eq('environmentId', actor.environment._id)
        .eq('accountId', actor.account._id)
        .eq('contextKey', binding.provider.mode)
        .eq('state', 'active'),
    )
    .unique();
  if (
    !subscription ||
    !samePaymentProvider(subscription.binding.provider, binding.provider) ||
    subscription.binding.customerId !== binding.customerId ||
    subscription.binding.addressId !== binding.addressId ||
    subscription.renewalFailure ||
    cancellationPending(subscription) ||
    subscription.activeChangeOrderId ||
    subscription.cancellationAt !== undefined ||
    subscription.nextBillingAt !== subscription.paidThroughAt ||
    subscription.paidThroughAt <= now + renewalGuard
  ) {
    return fail(
      'FORBIDDEN',
      'A no-charge payment-method replacement is unavailable',
    );
  }
  return subscription;
}

async function currentActor(ctx: Context, scope: Scope) {
  requireFreshBillingHandoff(scope.expiresAt, Math.max(scope.now, Date.now()));
  if (
    scope.issuedAt > scope.now ||
    billingHandoffExpiration(scope.issuedAt) !== scope.expiresAt
  )
    return fail('UNAUTHENTICATED', 'Payment link is invalid or expired');
  paymentConnection(scope.environmentKey);
  const environment = await ctx.db
    .query('businessEnvironments')
    .withIndex('by_key', (q) => q.eq('key', scope.environmentKey))
    .unique();
  if (!environment?.customerAuth)
    return fail('FORBIDDEN', 'The payment-method link is unavailable');
  const [account, session] = await Promise.all([
    ctx.db
      .query('accounts')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('publicId', scope.accountPublicId),
      )
      .unique(),
    ctx.db
      .query('businessSessions')
      .withIndex('by_environment_public_id', (q) =>
        q
          .eq('environmentId', environment._id)
          .eq('publicId', scope.sessionPublicId),
      )
      .unique(),
  ]);
  if (!account || !session)
    return fail('FORBIDDEN', 'The payment-method link is unavailable');
  const [user, membership] = await Promise.all([
    ctx.db.get(session.userId),
    queryMemberships(ctx, environment._id).then((query) =>
      query
        .withIndex('by_environment_account_user', (q) =>
          q
            .eq('environmentId', environment._id)
            .eq('accountId', account._id)
            .eq('userId', session.userId),
        )
        .unique(),
    ),
  ]);
  if (
    !user ||
    !membership ||
    user.environmentId !== environment._id ||
    membership.createdAt > scope.issuedAt
  )
    return fail('FORBIDDEN', 'The payment-method link is unavailable');
  const actor = { account, environment, user, membership };
  await verifySession(ctx, actor, scope.sessionPublicId, scope.now);
  return actor;
}

export const authorizeLaunch = internalQuery({
  args: { ...accountContextArgs, sessionPublicId: v.string(), now: v.number() },
  returns: subscriptionDoc,
  handler: async (ctx, args) => {
    const actor = await resolveAccountContext(ctx, args);
    await verifySession(ctx, actor, args.sessionPublicId, args.now);
    return await target(ctx, actor, args.now);
  },
});

export const authorizedTarget = internalQuery({
  args: proofScope,
  returns: v.object({
    subscription: subscriptionDoc,
    userId: v.id('businessUsers'),
    membershipPublicId: v.string(),
    currency: v.string(),
  }),
  handler: async (ctx, scope) => {
    const actor = await currentActor(ctx, scope);
    const subscription = await target(ctx, actor, scope.now);
    const offer = await ctx.db.get(subscription.effectiveOfferConfigId);
    if (offer?.environmentId !== subscription.environmentId)
      return fail('FORBIDDEN', 'The subscription currency is unavailable');
    return {
      subscription,
      userId: actor.user._id,
      membershipPublicId: actor.membership.publicId,
      currency: offer.currency,
    };
  },
});

export const claimReplacement = internalMutation({
  args: {
    ...proofScope,
    claimKey: v.string(),
    expectedSubscriptionId: v.id('accountSubscriptions'),
    expectedRevision: v.number(),
  },
  returns: v.union(v.null(), subscriptionDoc),
  handler: async (ctx, args) => {
    const actor = await currentActor(ctx, args);
    const subscription = await target(ctx, actor, args.now);
    if (
      subscription._id !== args.expectedSubscriptionId ||
      subscription.revision !== args.expectedRevision ||
      !/^[\w-]{43}$/u.test(args.claimKey)
    ) {
      return fail('CONFLICT', 'The subscription changed before confirmation');
    }
    const prior = subscription.paymentMethodReplacement;
    if (
      prior &&
      (prior.claimKey === args.claimKey ||
        prior.resolvedAt === undefined ||
        args.issuedAt <= prior.resolvedAt)
    )
      return null;
    await ctx.db.patch(subscription._id, {
      paymentMethodReplacement: {
        claimKey: args.claimKey,
        userId: actor.user._id,
        membershipPublicId: actor.membership.publicId,
        sessionPublicId: args.sessionPublicId,
        consentIssuedAt: args.issuedAt,
        subscriptionRevision: subscription.revision,
        claimedAt: args.now,
        state: 'dispatching',
      },
    });
    return subscription;
  },
});

function exactObservation(
  subscription: Doc<'accountSubscriptions'>,
  observation: {
    subscriptionId: string;
    customerId: string;
    addressId: string;
    createdAt: number;
  },
  claimedAt: number,
  now: number,
) {
  return (
    observation.subscriptionId === subscription.providerSubscriptionId &&
    observation.customerId === subscription.binding.customerId &&
    observation.addressId === subscription.binding.addressId &&
    observation.createdAt >= claimedAt - 5_000 &&
    observation.createdAt <= now + 5_000
  );
}

export const rebindReplacement = internalMutation({
  args: {
    ...proofScope,
    previousClaimKey: v.string(),
    claimKey: v.string(),
    expectedSubscriptionId: v.id('accountSubscriptions'),
    observation: v.object(observationFields),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const actor = await currentActor(ctx, args);
    const subscription = await target(ctx, actor, args.now);
    const claim = subscription.paymentMethodReplacement;
    if (
      subscription._id !== args.expectedSubscriptionId ||
      claim?.state !== 'bound' ||
      claim.claimKey !== args.previousClaimKey ||
      claim.claimKey === args.claimKey ||
      !/^[\w-]{43}$/u.test(args.claimKey) ||
      claim.transactionId !== args.observation.transactionId ||
      claim.userId !== actor.user._id ||
      claim.membershipPublicId !== actor.membership.publicId ||
      claim.sessionPublicId !== args.sessionPublicId ||
      claim.subscriptionRevision !== subscription.revision ||
      args.issuedAt < billingHandoffExpiration(claim.consentIssuedAt) ||
      args.observation.status !== 'ready' ||
      !exactObservation(
        subscription,
        args.observation,
        claim.claimedAt,
        args.now,
      )
    )
      return false;
    const offer = await ctx.db.get(subscription.effectiveOfferConfigId);
    if (
      offer?.environmentId !== subscription.environmentId ||
      offer.currency !== args.observation.currency
    )
      return false;
    await ctx.db.patch(subscription._id, {
      paymentMethodReplacement: {
        ...claim,
        claimKey: args.claimKey,
        consentIssuedAt: args.issuedAt,
      },
    });
    return true;
  },
});

export const bindReplacement = internalMutation({
  args: {
    subscriptionId: v.id('accountSubscriptions'),
    claimKey: v.string(),
    now: v.number(),
    observation: v.optional(v.object(observationFields)),
    abandonedBeforeDispatch: v.optional(v.literal(true)),
  },
  returns: v.null(),
  handler: async (
    ctx,
    { subscriptionId, claimKey, now, observation, abandonedBeforeDispatch },
  ) => {
    const subscription = await ctx.db.get(subscriptionId);
    const claim = subscription?.paymentMethodReplacement;
    if (
      !subscription ||
      !claim ||
      claim.state !== 'dispatching' ||
      claim.claimKey !== claimKey
    )
      return null;
    if (
      abandonedBeforeDispatch &&
      observation === undefined &&
      now >= billingHandoffExpiration(claim.consentIssuedAt)
    ) {
      await ctx.db.patch(subscription._id, {
        paymentMethodReplacement: {
          ...claim,
          state: 'cancelled',
          resolvedAt: now,
        },
      });
      return null;
    }
    const offer = await ctx.db.get(subscription.effectiveOfferConfigId);
    const canBind =
      observation?.status === 'ready' &&
      subscription.state === 'active' &&
      subscription.revision === claim.subscriptionRevision &&
      offer?.environmentId === subscription.environmentId &&
      offer.currency === observation.currency &&
      exactObservation(subscription, observation, claim.claimedAt, now);
    await ctx.db.patch(subscription._id, {
      paymentMethodReplacement: canBind
        ? { ...claim, state: 'bound', transactionId: observation.transactionId }
        : { ...claim, state: 'unknown' },
    });
    return null;
  },
});

export const noteReplacementObservation = internalMutation({
  args: {
    provider: paymentProvider,
    observation: v.object(observationFields),
    now: v.number(),
    eventId: v.optional(v.id('paymentProviderEvents')),
  },
  returns: v.boolean(),
  handler: async (ctx, { provider, observation, now, eventId }) => {
    const subscription = await ctx.db
      .query('accountSubscriptions')
      .withIndex('by_provider_connection_mode_subscription', (q) =>
        q
          .eq('binding.provider.connectionKey', provider.connectionKey)
          .eq('binding.provider.mode', provider.mode)
          .eq('providerSubscriptionId', observation.subscriptionId),
      )
      .unique();
    const claim = subscription?.paymentMethodReplacement;
    if (
      !subscription ||
      !claim ||
      !samePaymentProvider(subscription.binding.provider, provider) ||
      claim.transactionId !== observation.transactionId ||
      !exactObservation(subscription, observation, claim.claimedAt, now)
    )
      return false;
    const offer = await ctx.db.get(subscription.effectiveOfferConfigId);
    if (
      offer?.environmentId !== subscription.environmentId ||
      offer.currency !== observation.currency
    )
      return false;
    const event = eventId ? await ctx.db.get(eventId) : null;
    if (
      eventId &&
      (!event ||
        event.traffic !== 'platform' ||
        event.environmentId !== subscription.environmentId ||
        !samePaymentProvider(event.provider, provider) ||
        event.providerObjectId !== observation.transactionId ||
        !(
          (event.kind === 'transaction.completed' &&
            observation.status === 'completed') ||
          (event.kind === 'transaction.canceled' &&
            observation.status === 'canceled')
        ))
    )
      return false;
    if (claim.state === 'bound' && observation.status !== 'ready') {
      await ctx.db.patch(subscription._id, {
        paymentMethodReplacement: {
          ...claim,
          state: observation.status === 'completed' ? 'completed' : 'cancelled',
          resolvedAt: now,
        },
      });
    }
    if (event && event.state !== 'processed') {
      await ctx.db.patch(event._id, {
        state: 'processed',
        nextAttemptAt: undefined,
        updatedAt: now,
      });
    }
    return true;
  },
});
