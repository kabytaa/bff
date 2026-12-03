import {
  BILLING_ORDER_ACCEPT_PATH,
  BILLING_ORDER_PREVIEW_PATH,
  BILLING_ORDER_STATUS_PATH,
  billingAcceptRequestSchema,
  billingHandoffSchema,
  billingPreviewRequestSchema,
} from '@bff/contracts';
import type { AccountContextClaims } from '@bff/contracts';
import type { HttpRouter } from 'convex/server';
import { internal } from '../_generated/api';
import { httpAction, type ActionCtx } from '../_generated/server';
import { verifyCheckoutServiceAuthorization } from '../checkoutServiceAuth';
import {
  randomOpaqueSecret,
  randomPublicIdentifier,
  readCustomerSigningConfiguration,
} from './customerCrypto';
import {
  accountContext,
  authOriginHeaders,
  jsonResponse,
  mapError,
  parseInput,
  readBoundedJson,
  withAuthenticatedCustomerRequest,
} from './customerHttp';
import { fail } from './errors';
import { paddleSandboxClientFromEnvironment } from './paddle';
import {
  readBoundedPaddleWebhookBody,
  verifyPaddleWebhook,
} from './paddleWebhook';
import {
  sandboxConnection,
  sandboxEnvironmentKey,
} from './paymentConfiguration';
import {
  exactInitialOffer,
  matchesQuotedMoney,
  observedMoney,
} from './paymentEvidence';
import { makeBillingHandoff, verifyBillingHandoff } from './paymentHandoff';

async function handoffResponse(
  account: AccountContextClaims,
  orderPublicId: string,
  expiresAt: number,
  headers: HeadersInit,
  status: number,
) {
  const proof = await makeBillingHandoff(
    account.environmentKey,
    orderPublicId,
    account.sessionId,
    Date.now(),
  );
  const url = new URL('/billing', readCustomerSigningConfiguration().issuer);
  url.hash = new URLSearchParams({
    environment: account.environmentKey,
    order: orderPublicId,
    proof,
  }).toString();
  return jsonResponse({ checkoutUrl: url.href, expiresAt }, status, headers);
}

async function previewOrder(ctx: ActionCtx, request: Request) {
  return withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const account = accountContext(claims);
      sandboxConnection(account.environmentKey);
      if (
        !(await verifyCheckoutServiceAuthorization(
          account.environmentKey,
          request.headers.get('x-tofler-service-authorization'),
        ))
      )
        return fail('UNAUTHENTICATED', 'Trusted Business service is required');

      const payload = parseInput(
        billingPreviewRequestSchema,
        await readBoundedJson(request),
      );
      if (payload.expectedAccountId !== account.accountId) {
        return fail('FORBIDDEN', 'The Business account does not match');
      }
      const now = Date.now();
      const args = {
        environmentKey: account.environmentKey,
        accountPublicId: account.accountId,
        membershipPublicId: account.membershipId,
        userPublicId: account.sub,
        sessionPublicId: account.sessionId,
        offerKey: payload.offerKey,
        returnUrl: payload.returnUrl,
        ...(payload.resource
          ? { projectPublicId: payload.resource.publicId }
          : {}),
        now,
      };
      const prepared = await ctx.runQuery(
        internal.paymentOrders.prepareQuote,
        args,
      );
      if (prepared.kind === 'resume') {
        return await handoffResponse(
          account,
          prepared.orderPublicId,
          prepared.expiresAt,
          headers,
          200,
        );
      }
      const { binding, offer, items } = prepared;
      const paddle = paddleSandboxClientFromEnvironment(process.env);
      const response = await paddle.previewTransaction({
        customerId: binding.customerId,
        addressId: binding.addressId,
        items: items.map((item) => ({
          priceId: item.providerPriceId,
          quantity: item.quantity,
        })),
        currency: offer.currency,
      });
      if (
        !response.ok ||
        !exactInitialOffer(
          {
            items,
            customerId: binding.customerId,
            addressId: binding.addressId,
            currency: offer.currency,
            cadence: offer.cadence,
          },
          response.data,
        )
      )
        return fail(
          'CONFIGURATION_ERROR',
          'The Sandbox preview is unavailable',
        );
      const money = observedMoney(response.data);
      if (!money)
        return fail(
          'CONFIGURATION_ERROR',
          'The Sandbox preview is unavailable',
        );

      const orderPublicId = randomPublicIdentifier('order');
      const { expiresAt } = await ctx.runMutation(
        internal.paymentOrders.saveQuote,
        {
          ...args,
          now: Date.now(),
          orderPublicId,
          offerConfigId: offer._id,
          bindingCustomerId: binding.customerId,
          bindingAddressId: binding.addressId,
          money,
        },
      );
      return await handoffResponse(
        account,
        orderPublicId,
        expiresAt,
        headers,
        201,
      );
    },
  );
}

async function orderAvailability(ctx: ActionCtx, request: Request) {
  return withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const account = accountContext(claims);
      if (
        !(await verifyCheckoutServiceAuthorization(
          account.environmentKey,
          request.headers.get('x-tofler-service-authorization'),
        ))
      )
        return fail('UNAUTHENTICATED', 'Trusted Business service is required');
      let available = false;
      if (
        process.env.BFF_PADDLE_SANDBOX_HANDOFF_SECRET &&
        process.env.BFF_PADDLE_SANDBOX_WEBHOOK_SECRET
      ) {
        try {
          sandboxConnection(account.environmentKey);
          paddleSandboxClientFromEnvironment(process.env);
          available = await ctx.runQuery(internal.paymentOrders.available, {
            environmentKey: account.environmentKey,
            accountPublicId: account.accountId,
            membershipPublicId: account.membershipId,
            userPublicId: account.sub,
            sessionPublicId: account.sessionId,
            now: Date.now(),
          });
        } catch {
          available = false;
        }
      }
      return jsonResponse({ available }, 200, headers);
    },
  );
}

async function withBillingHandoff(
  ctx: ActionCtx,
  request: Request,
  intent: 'status' | 'accept',
) {
  let headers: HeadersInit = {};
  try {
    headers = authOriginHeaders(request);
    const payload =
      intent === 'accept'
        ? parseInput(billingAcceptRequestSchema, await readBoundedJson(request))
        : undefined;
    const { environmentKey, orderId, proof } = parseInput(
      billingHandoffSchema,
      {
        environmentKey: request.headers.get('x-tofler-environment'),
        orderId:
          payload?.orderId ?? new URL(request.url).searchParams.get('order'),
        proof: request.headers.get('authorization')?.replace(/^Bearer /u, ''),
      },
    );
    sandboxConnection(environmentKey);
    const now = Date.now();
    const sessionPublicId = await verifyBillingHandoff(
      environmentKey,
      orderId,
      proof,
      now,
    );
    const orderArgs = {
      environmentKey,
      orderPublicId: orderId,
      sessionPublicId,
      now,
    };
    if (!payload) {
      const lookup = await ctx.runMutation(
        internal.paymentOrders.claimOrderLookup,
        orderArgs,
      );
      if (lookup)
        await ctx.scheduler.runAfter(
          0,
          internal.paymentReconciliation.verifyBoundOrder,
          { orderId: lookup },
        );
    }
    if (payload) {
      const paddle = paddleSandboxClientFromEnvironment(process.env);
      const claim = await ctx.runMutation(
        internal.paymentOrders.claimAcceptance,
        {
          ...orderArgs,
          acceptanceKey: payload.acceptanceKey,
          dispatchKey: randomOpaqueSecret(32),
          revision: payload.revision,
          termsVersion: payload.termsVersion,
          termsDigest: payload.termsDigest,
        },
      );
      if (claim) {
        const result = await paddle.createTransaction({
          items: claim.items.map((item) => ({
            priceId: item.providerPriceId,
            quantity: item.quantity,
          })),
          customerId: claim.binding.customerId,
          addressId: claim.binding.addressId,
          currency: claim.money.currency,
          reconciliationKey: claim.correlationKey,
        });
        if (result.ok) {
          const transaction = result.data;
          const money = observedMoney(transaction);
          const matches =
            exactInitialOffer(
              {
                items: claim.items,
                customerId: claim.binding.customerId,
                addressId: claim.binding.addressId,
                currency: claim.money.currency,
                cadence: claim.cadence,
              },
              transaction,
            ) &&
            money !== null &&
            matchesQuotedMoney(claim.money, money) &&
            transaction.status === 'ready' &&
            transaction.capturedAt === null &&
            transaction.subscriptionId === null &&
            transaction.collectionMode === 'automatic';
          await ctx.runMutation(internal.paymentOrders.resolveDispatch, {
            orderId: claim.orderId,
            now: Date.now(),
            result: matches
              ? { kind: 'bound', transactionId: transaction.transactionId }
              : {
                  kind: 'review',
                  transactionId: transaction.transactionId,
                  code: 'checkout_facts_mismatch',
                },
          });
        } else {
          await ctx.runMutation(internal.paymentOrders.resolveDispatch, {
            orderId: claim.orderId,
            now: Date.now(),
            result:
              result.code === 'invalid_input' ||
              result.code === 'provider_rejected'
                ? { kind: 'cancelled', code: result.code }
                : { kind: 'review', code: result.code },
          });
        }
      }
    }
    return jsonResponse(
      await ctx.runQuery(internal.paymentOrders.readOrder, orderArgs),
      200,
      headers,
    );
  } catch (error) {
    return mapError(error, headers);
  }
}

async function ingestPaddleWebhook(ctx: ActionCtx, request: Request) {
  try {
    const provider = sandboxConnection(sandboxEnvironmentKey);
    const secret = process.env.BFF_PADDLE_SANDBOX_WEBHOOK_SECRET;
    if (!secret) return new Response(null, { status: 503 });
    const body = await readBoundedPaddleWebhookBody(request);
    if (!body.ok) return new Response(null, { status: body.status });
    const now = Date.now();
    const result = await verifyPaddleWebhook({
      body: body.body,
      signature: request.headers.get('paddle-signature'),
      secret,
      now,
    });
    if (!result.ok) {
      return new Response(null, {
        status:
          result.code === 'unsupported_event'
            ? 204
            : result.code === 'invalid_signature'
              ? 403
              : 400,
      });
    }
    const receipt = result.data;
    const eventId = await ctx.runMutation(internal.paymentEvents.receive, {
      provider,
      providerEventId: receipt.eventId,
      kind: receipt.eventType,
      providerObjectId: receipt.objectId,
      providerOccurredAt: receipt.occurredAt,
      payloadDigest: receipt.payloadDigest,
      now,
    });
    await ctx.scheduler.runAfter(0, internal.paymentReconciliation.run, {
      eventId,
    });
    return new Response(null, { status: 204 });
  } catch (error) {
    return mapError(error);
  }
}

export function registerPaymentRoutes(http: HttpRouter) {
  http.route({
    path: '/v1/billing/orders/availability',
    method: 'GET',
    handler: httpAction(orderAvailability),
  });
  http.route({
    path: BILLING_ORDER_PREVIEW_PATH,
    method: 'POST',
    handler: httpAction(previewOrder),
  });
  http.route({
    path: BILLING_ORDER_ACCEPT_PATH,
    method: 'POST',
    handler: httpAction((ctx, req) => withBillingHandoff(ctx, req, 'accept')),
  });
  http.route({
    path: BILLING_ORDER_STATUS_PATH,
    method: 'GET',
    handler: httpAction((ctx, req) => withBillingHandoff(ctx, req, 'status')),
  });
  for (const path of [BILLING_ORDER_STATUS_PATH, BILLING_ORDER_ACCEPT_PATH]) {
    http.route({
      path,
      method: 'OPTIONS',
      handler: httpAction(async (_ctx, req) => {
        try {
          return new Response(null, {
            status: 204,
            headers: {
              ...authOriginHeaders(req),
              'access-control-allow-headers':
                'authorization,content-type,x-tofler-environment',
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
  http.route({
    path: '/v1/billing/webhooks/paddle-sandbox',
    method: 'POST',
    handler: httpAction(ingestPaddleWebhook),
  });
}
