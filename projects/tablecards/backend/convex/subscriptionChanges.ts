import { v } from 'convex/values';

import { withBffAccountAction } from '@tofler/bff-auth/convex/server';
import {
  BffBillingError,
  createBffBillingClient,
} from '@tofler/bff-auth/server';
import { action } from './_generated/server';
import {
  tablecardsCheckoutServiceToken,
  tablecardsCustomerAuth,
  tablecardsCustomerSession,
} from './environment';
import { fail } from './lib/productErrors';
import { activeProjectUsageReference } from './paymentUsage';

const client = createBffBillingClient({
  bffBaseUrl: tablecardsCustomerSession.bffBaseUrl,
  environmentKey: tablecardsCustomerAuth.environmentKey,
  serviceToken: tablecardsCheckoutServiceToken,
  timeoutMilliseconds: 60_000,
});

const selectedItem = v.object({ itemKey: v.string(), quantity: v.number() });
const quoteView = v.object({
  orderId: v.string(),
  offerKey: v.string(),
  revision: v.number(),
  termsVersion: v.string(),
  termsDigest: v.string(),
  mode: v.union(
    v.literal('immediate'),
    v.literal('deferred'),
    v.literal('at_renewal'),
  ),
  currency: v.string(),
  dueNowMinor: v.number(),
  providerCreditMinor: v.number(),
  deferredMinor: v.number(),
  nextTotalMinor: v.number(),
  recurringTotalMinor: v.number(),
  renewalAt: v.number(),
  effectiveAt: v.number(),
  expiresAt: v.number(),
  replacesScheduledChange: v.boolean(),
  items: v.array(selectedItem),
  state: v.union(
    v.literal('quoted'),
    v.literal('scheduled'),
    v.literal('processing'),
    v.literal('applied'),
    v.literal('declined'),
    v.literal('review'),
  ),
});

function requireOwner(role: string) {
  if (role !== 'owner')
    fail('FORBIDDEN', 'Only the workspace owner can manage subscriptions');
}

async function subscriptionRequest<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    if (error instanceof BffBillingError) {
      if (error.code === 'CONFLICT')
        fail(
          'CONFLICT',
          'The quote or workspace changed. Review the current plan and limits before trying again.',
        );
      if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHENTICATED')
        fail('FORBIDDEN', 'This account cannot manage the subscription');
    }
    fail(
      'PROVIDER_UNAVAILABLE',
      'Subscription updates are temporarily unavailable',
    );
  }
}

export const options = action({
  args: { accessToken: v.string() },
  returns: v.object({
    current: v.union(
      v.null(),
      v.object({
        offerKey: v.string(),
        paidThroughAt: v.number(),
        cancellationAt: v.optional(v.number()),
        cancellation: v.optional(
          v.object({
            subscriptionId: v.string(),
            state: v.union(v.literal('available'), v.literal('pending')),
          }),
        ),
        failure: v.boolean(),
        recoveryUntil: v.optional(v.number()),
        scheduled: v.boolean(),
        processing: v.boolean(),
        quantities: v.array(selectedItem),
      }),
    ),
    offers: v.array(
      v.object({
        offerKey: v.string(),
        label: v.string(),
        items: v.array(
          v.object({
            itemKey: v.string(),
            label: v.string(),
            min: v.number(),
            max: v.number(),
          }),
        ),
      }),
    ),
  }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (_ctx, args: { accessToken: string }, auth) => {
      if (auth.role !== 'owner') return { current: null, offers: [] };
      return await client
        .subscriptionOptions({ contextToken: args.accessToken }, auth.accountId)
        .catch((error: unknown) => {
          if (error instanceof BffBillingError && error.code === 'FORBIDDEN')
            return { current: null, offers: [] };
          throw error;
        });
    },
  ),
});

export const preview = action({
  args: {
    accessToken: v.string(),
    offerKey: v.string(),
    quantities: v.array(selectedItem),
  },
  returns: v.union(
    v.object({ kind: v.literal('unchanged') }),
    v.object({ kind: v.literal('quote'), quote: quoteView }),
  ),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: {
        accessToken: string;
        offerKey: string;
        quantities: { itemKey: string; quantity: number }[];
      },
      auth,
    ) => {
      requireOwner(auth.role);
      const activeProjectCount = await ctx.runQuery(
        activeProjectUsageReference,
        { accountId: auth.accountId },
      );
      return await subscriptionRequest(() =>
        client.previewSubscriptionChange(
          { contextToken: args.accessToken },
          {
            expectedAccountId: auth.accountId,
            offerKey: args.offerKey,
            quantities: args.quantities,
            activeProjectCount,
          },
        ),
      );
    },
  ),
});

export const accept = action({
  args: {
    accessToken: v.string(),
    orderId: v.string(),
    revision: v.number(),
    termsVersion: v.string(),
    termsDigest: v.string(),
    acceptanceKey: v.string(),
  },
  returns: quoteView,
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: {
        accessToken: string;
        orderId: string;
        revision: number;
        termsVersion: string;
        termsDigest: string;
        acceptanceKey: string;
      },
      auth,
    ) => {
      requireOwner(auth.role);
      const activeProjectCount = await ctx.runQuery(
        activeProjectUsageReference,
        { accountId: auth.accountId },
      );
      const { accessToken, ...consent } = args;
      return await subscriptionRequest(() =>
        client.acceptSubscriptionChange(
          { contextToken: accessToken },
          {
            ...consent,
            expectedAccountId: auth.accountId,
            activeProjectCount,
          },
        ),
      );
    },
  ),
});

export const status = action({
  args: { accessToken: v.string(), orderId: v.string() },
  returns: quoteView,
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (_ctx, args: { accessToken: string; orderId: string }, auth) => {
      requireOwner(auth.role);
      return await subscriptionRequest(() =>
        client.subscriptionChangeStatus(
          { contextToken: args.accessToken },
          auth.accountId,
          args.orderId,
        ),
      );
    },
  ),
});

export const recovery = action({
  args: { accessToken: v.string() },
  returns: v.union(
    v.object({ available: v.literal(false) }),
    v.object({
      available: v.literal(true),
      checkoutUrl: v.string(),
      dueMinor: v.number(),
      currency: v.string(),
      paidThroughAt: v.number(),
    }),
  ),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (_ctx, args: { accessToken: string }, auth) => {
      requireOwner(auth.role);
      return await subscriptionRequest(() =>
        client.renewalRecovery(
          { contextToken: args.accessToken },
          auth.accountId,
        ),
      );
    },
  ),
});

export const stopRenewal = action({
  args: {
    accessToken: v.string(),
    subscriptionId: v.string(),
    expectedPaidThroughAt: v.number(),
    requestKey: v.string(),
  },
  returns: v.union(
    v.object({ state: v.literal('confirmed'), cancellationAt: v.number() }),
    v.object({ state: v.literal('pending') }),
    v.object({ state: v.literal('rejected') }),
  ),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      _ctx,
      args: {
        accessToken: string;
        subscriptionId: string;
        expectedPaidThroughAt: number;
        requestKey: string;
      },
      auth,
    ) => {
      requireOwner(auth.role);
      const { accessToken, ...consent } = args;
      return await subscriptionRequest(() =>
        client.stopSubscriptionRenewal(
          { contextToken: accessToken },
          { ...consent, expectedAccountId: auth.accountId },
        ),
      );
    },
  ),
});

export const resumePaymentLink = action({
  args: { accessToken: v.string(), reference: v.string() },
  returns: v.object({ checkoutUrl: v.string() }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (_ctx, args: { accessToken: string; reference: string }, auth) => {
      requireOwner(auth.role);
      const result = await subscriptionRequest(() =>
        client.resumePaymentLink(
          { contextToken: args.accessToken },
          auth.accountId,
          args.reference,
        ),
      );
      if (new URL(result.checkoutUrl).origin !== tablecardsCustomerAuth.issuer)
        fail('PROVIDER_UNAVAILABLE', 'Payment link unavailable');
      return result;
    },
  ),
});

export const paymentMethodReplacement = action({
  args: { accessToken: v.string() },
  returns: v.object({ checkoutUrl: v.string() }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (_ctx, args: { accessToken: string }, auth) => {
      if (auth.role !== 'owner' && auth.role !== 'admin')
        fail(
          'FORBIDDEN',
          'Only a workspace Owner or Admin can replace a payment method',
        );
      return await subscriptionRequest(() =>
        client.paymentMethodReplacement(
          { contextToken: args.accessToken },
          auth.accountId,
        ),
      );
    },
  ),
});
