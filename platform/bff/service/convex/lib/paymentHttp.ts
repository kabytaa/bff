import {
  BILLING_ORDER_ACCEPT_PATH,
  BILLING_ORDER_PREVIEW_PATH,
  BILLING_ORDER_STATUS_PATH,
  billingAcceptRequestSchema,
  billingAccountReturnSchema,
  billingHandoffSchema,
  billingPreviewRequestSchema,
} from '@bff/contracts';
import type {
  AccountContextClaims,
  BillingAvailability,
  BillingLocation,
} from '@bff/contracts';
import type { HttpRouter } from 'convex/server';
import { internal } from '../_generated/api';
import { httpAction, type ActionCtx } from '../_generated/server';
import { verifyCheckoutServiceAuthorization } from '../checkoutServiceAuth';
import {
  randomOpaqueSecret,
  randomPublicIdentifier,
  readCustomerSigningConfiguration,
  sha256Base64Url,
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
import {
  paddleClientFromEnvironment,
  type PaddleDiscountObservation,
} from './paddle';
import {
  readBoundedPaddleWebhookBody,
  verifyPaddleWebhook,
} from './paddleWebhook';
import {
  paddleSetting,
  paymentConnection,
  paymentEnvironmentKey,
  type PaymentMode,
  type PaymentProvider,
} from './paymentConfiguration';
import {
  exactInitialOffer,
  matchesQuotedMoney,
  observedMoney,
} from './paymentEvidence';
import { makeBillingHandoff, verifyBillingHandoff } from './paymentHandoff';
import type { Doc } from '../_generated/dataModel';

export function exactNativeDiscount(
  promotion: NonNullable<Doc<'accountOrders'>['promotion']>,
  items: Doc<'accountOrders'>['items'],
  discount: PaddleDiscountObservation,
  now: number,
) {
  if (
    discount.id !== promotion.providerDiscountId ||
    discount.status !== 'active' ||
    discount.enabled_for_checkout ||
    discount.recur ||
    discount.maximum_recurring_intervals !== null ||
    (discount.expires_at !== null &&
      (discount.expires_at <= now ||
        discount.expires_at < promotion.claimBefore)) ||
    items.length !== 1 ||
    items[0]?.quantity !== 1 ||
    !items.every((item) => discount.restrict_to?.includes(item.providerPriceId))
  )
    return false;
  return promotion.amount.kind === 'fixed'
    ? discount.type === 'flat' &&
        discount.currency_code === promotion.amount.currency &&
        Number(discount.amount) === promotion.amount.amountMinor
    : discount.type === 'percentage' &&
        discount.currency_code === null &&
        Math.round(Number(discount.amount) * 100) ===
          promotion.amount.basisPoints;
}

async function nativePromotionValid(
  paddle: ReturnType<typeof paddleClientFromEnvironment>,
  promotion: Doc<'accountOrders'>['promotion'],
  items: Doc<'accountOrders'>['items'],
  now: number,
) {
  if (!promotion) return true;
  const discount = await paddle.getDiscount(promotion.providerDiscountId);
  return (
    discount.ok && exactNativeDiscount(promotion, items, discount.data, now)
  );
}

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

type BillingSetupScope = {
  environmentKey: string;
  accountPublicId: string;
  membershipPublicId: string;
  userPublicId: string;
  sessionPublicId: string;
  now: number;
};

async function provisionLiveBilling(
  ctx: ActionCtx,
  scope: BillingSetupScope,
  provider: PaymentProvider,
  location: BillingLocation,
) {
  const identity = await ctx.runQuery(
    internal.paymentSetup.liveBillingSetup,
    scope,
  );
  if (!identity) return;
  const paddle = paddleClientFromEnvironment(provider.mode, process.env);
  let customer = await paddle.findCustomerByEmail(identity.email);
  if (customer.ok && !customer.data) {
    const created = await paddle.createCustomer(identity.email);
    customer = created.ok
      ? created
      : await paddle.findCustomerByEmail(identity.email);
  }
  if (!customer.ok || !customer.data)
    return fail(
      'CONFIGURATION_ERROR',
      'The payment customer could not be verified',
    );
  const customerId = customer.data.customerId;
  const addressKey = await sha256Base64Url(
    JSON.stringify([
      provider.connectionKey,
      identity.accountId,
      location.country,
      location.postalCode ?? '',
    ]),
  );
  const addresses = await paddle.listAddresses(
    customerId,
    location.country,
    location.postalCode,
    addressKey,
  );
  if (!addresses.ok)
    return fail(
      'CONFIGURATION_ERROR',
      'The billing address could not be verified',
    );
  // Equal referenced addresses have the same location and are interchangeable
  // until the workspace binds one. Recovery always selects the same ID.
  let address = addresses.data.toSorted((a, b) =>
    a.addressId.localeCompare(b.addressId),
  )[0];
  if (!address) {
    const claim = { ...scope, addressKey, now: Date.now() };
    if (
      !(await ctx.runMutation(
        internal.paymentSetup.claimLiveBillingAddress,
        claim,
      ))
    )
      return fail(
        'CONFLICT',
        'Billing location verification is pending. Try again shortly.',
      );
    const created = await paddle.createAddress(
      customerId,
      location.country,
      location.postalCode,
      addressKey,
    );
    if (!created.ok) {
      if (
        created.code === 'invalid_input' ||
        created.code === 'provider_rejected'
      ) {
        await ctx.runMutation(
          internal.paymentSetup.releaseLiveBillingAddress,
          claim,
        );
        return fail(
          'VALIDATION_ERROR',
          'Check the billing country and postal code and try again',
        );
      }
      return fail(
        'CONFIGURATION_ERROR',
        'Billing location verification is pending. Try again shortly.',
      );
    }
    address = created.data;
  }
  return {
    addressKey,
    binding: { provider, customerId, addressId: address.addressId },
  };
}

async function previewOrder(ctx: ActionCtx, request: Request) {
  return withAuthenticatedCustomerRequest(
    ctx,
    request,
    async (claims, headers) => {
      const account = accountContext(claims);
      const provider = paymentConnection(account.environmentKey);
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
      const promotionSelection =
        payload.promotion?.kind === 'link'
          ? {
              kind: 'link' as const,
              value: await sha256Base64Url(payload.promotion.value),
            }
          : payload.promotion;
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
        ...(promotionSelection ? { promotionSelection } : {}),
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
      const { offer, items, promotion } = prepared;
      const paddle = paddleClientFromEnvironment(provider.mode, process.env);
      if (!(await nativePromotionValid(paddle, promotion, items, now))) {
        return fail(
          'VALIDATION_ERROR',
          'The selected promotion is unavailable',
        );
      }
      const setupScope = {
        environmentKey: args.environmentKey,
        accountPublicId: args.accountPublicId,
        membershipPublicId: args.membershipPublicId,
        userPublicId: args.userPublicId,
        sessionPublicId: args.sessionPublicId,
        now,
      };
      if (
        prepared.binding &&
        payload.billingLocation &&
        provider.mode === 'live'
      )
        return fail(
          'CONFLICT',
          'Billing details changed. Refresh checkout and try again.',
        );
      const setup =
        !prepared.binding && payload.billingLocation && provider.mode === 'live'
          ? await provisionLiveBilling(
              ctx,
              setupScope,
              provider,
              payload.billingLocation,
            )
          : undefined;
      const binding = prepared.binding ?? setup?.binding;
      if (!binding)
        return fail(
          'VALIDATION_ERROR',
          'Enter the billing country and postal code.',
        );
      const response = await paddle.previewTransaction({
        customerId: binding.customerId,
        addressId: binding.addressId,
        items: items.map((item) => ({
          priceId: item.providerPriceId,
          quantity: item.quantity,
        })),
        currency: offer.currency,
        ...(promotion ? { discountId: promotion.providerDiscountId } : {}),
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
            discountId: promotion?.providerDiscountId,
          },
          response.data,
        )
      )
        return fail(
          'CONFIGURATION_ERROR',
          'The payment preview is unavailable',
        );
      const money = observedMoney(response.data);
      if (!money)
        return fail(
          'CONFIGURATION_ERROR',
          'The payment preview is unavailable',
        );

      if (setup) {
        await ctx.runMutation(internal.paymentSetup.attachLiveBilling, {
          ...setupScope,
          ...setup,
          now: Date.now(),
        });
      }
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
          ...(promotion
            ? { discountConfigId: promotion.discountConfigId }
            : {}),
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
      const input =
        request.method === 'POST'
          ? parseInput(
              billingAccountReturnSchema,
              await readBoundedJson(request),
            )
          : undefined;
      const expected = input
        ? [input.expectedAccountId]
        : new URL(request.url).searchParams.getAll('expectedAccountId');
      if (
        expected.length > 1 ||
        (expected[0] !== undefined && expected[0] !== account.accountId)
      ) {
        return fail('FORBIDDEN', 'The Business account does not match');
      }
      let options: Pick<
        BillingAvailability,
        'offers' | 'personalOffer' | 'billingLocationRequired'
      > = {
        offers: [],
      };
      try {
        const { mode } = paymentConnection(account.environmentKey);
        if (
          paddleSetting(mode, 'HANDOFF_SECRET') &&
          paddleSetting(mode, 'WEBHOOK_SECRET')
        ) {
          paddleClientFromEnvironment(mode, process.env);
          const scope = {
            environmentKey: account.environmentKey,
            accountPublicId: account.accountId,
            membershipPublicId: account.membershipId,
            userPublicId: account.sub,
            sessionPublicId: account.sessionId,
            now: Date.now(),
          };
          options = input
            ? await ctx.runMutation(
                internal.paymentOrders.recordAuthenticatedReturn,
                {
                  ...scope,
                  ...(input.optOutPromotionKey
                    ? { optOutPromotionKey: input.optOutPromotionKey }
                    : {}),
                },
              )
            : await ctx.runQuery(internal.paymentOrders.available, {
                ...scope,
                includePersonalOffer: expected.length === 1,
              });
        }
      } catch {
        options = { offers: [] };
      }
      if (!input && options.personalOffer) {
        const { key, label, validBefore, offers } = options.personalOffer;
        options.personalOffer = { key, label, validBefore, offers };
      }
      return jsonResponse(
        { available: Boolean(options.offers?.length), ...options },
        200,
        headers,
      );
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
    const provider = paymentConnection(environmentKey);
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
      const paddle = paddleClientFromEnvironment(provider.mode, process.env);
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
      if (
        claim &&
        !(await nativePromotionValid(
          paddle,
          claim.promotion,
          claim.items,
          Date.now(),
        ))
      ) {
        await ctx.runMutation(internal.paymentOrders.resolveDispatch, {
          orderId: claim.orderId,
          now: Date.now(),
          result: { kind: 'cancelled', code: 'promotion_evidence_changed' },
        });
      } else if (claim) {
        const result = await paddle.createTransaction({
          items: claim.items.map((item) => ({
            priceId: item.providerPriceId,
            quantity: item.quantity,
          })),
          customerId: claim.binding.customerId,
          addressId: claim.binding.addressId,
          currency: claim.money.currency,
          reconciliationKey: claim.correlationKey,
          ...(claim.promotion
            ? { discountId: claim.promotion.providerDiscountId }
            : {}),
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
                discountId: claim.promotion?.providerDiscountId,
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

async function ingestPaddleWebhook(
  ctx: ActionCtx,
  request: Request,
  mode: PaymentMode,
) {
  try {
    const provider = paymentConnection(paymentEnvironmentKey(mode));
    const secret = paddleSetting(mode, 'WEBHOOK_SECRET');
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
    path: '/v1/billing/orders/availability',
    method: 'POST',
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
  for (const mode of ['sandbox', 'live'] as const) {
    http.route({
      path: `/v1/billing/webhooks/paddle-${mode}`,
      method: 'POST',
      handler: httpAction((ctx, req) => ingestPaddleWebhook(ctx, req, mode)),
    });
  }
}
