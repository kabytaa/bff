import {
  BILLING_LINK_RESUME_PATH,
  billingLinkResumeRequestSchema,
  billingLinkResumeResponseSchema,
  BILLING_ORDER_AVAILABILITY_PATH,
  BILLING_ORDER_PREVIEW_PATH,
  SUBSCRIPTION_CHANGE_OPTIONS_PATH,
  SUBSCRIPTION_CHANGE_PREVIEW_PATH,
  SUBSCRIPTION_CHANGE_ACCEPT_PATH,
  SUBSCRIPTION_CHANGE_STATUS_PATH,
  SUBSCRIPTION_RENEWAL_RECOVERY_PATH,
  SUBSCRIPTION_STOP_RENEWAL_PATH,
  SUBSCRIPTION_METHOD_REPLACEMENT_PATH,
  billingAvailabilitySchema,
  billingAccountReturnSchema,
  billingPreviewRequestSchema,
  billingPreviewResponseSchema,
  subscriptionChangeOptionsSchema,
  subscriptionChangePreviewRequestSchema,
  subscriptionChangePreviewResponseSchema,
  subscriptionChangeAcceptRequestSchema,
  subscriptionChangeStatusRequestSchema,
  subscriptionChangeQuoteSchema,
  subscriptionRenewalRecoverySchema,
  subscriptionStopRenewalRequestSchema,
  subscriptionStopRenewalResponseSchema,
  subscriptionMethodLaunchSchema,
  productAccessErrorResponseSchema,
  type BillingAvailability,
  type BillingAccountReturn,
  type BillingPreviewRequest,
  type BillingPreviewResponse,
  type ProductAccessErrorCode,
  type SubscriptionChangeOptions,
  type SubscriptionChangePreviewRequest,
  type SubscriptionChangeAcceptRequest,
  type SubscriptionChangeQuote,
  type SubscriptionStopRenewalRequest,
  type SubscriptionStopRenewalResponse,
} from '@bff/contracts';
import type { ZodType } from 'zod';
import type { z } from 'zod';

import type {
  BffCheckoutClientOptions,
  BffCheckoutRequestContext,
} from './checkout';

const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_CONTEXT_TOKEN_BYTES = 16 * 1024;

export type BffBillingClientOptions = BffCheckoutClientOptions;
export type BffBillingRequestContext = BffCheckoutRequestContext;

export interface BffBillingClient {
  getAvailability(
    context: BffBillingRequestContext,
    expectedAccountId?: string,
  ): Promise<BillingAvailability>;
  recordAccountReturn(
    context: BffBillingRequestContext,
    input: BillingAccountReturn,
  ): Promise<BillingAvailability>;
  preview(
    context: BffBillingRequestContext,
    request: BillingPreviewRequest,
  ): Promise<BillingPreviewResponse>;
  subscriptionOptions(
    context: BffBillingRequestContext,
    expectedAccountId: string,
  ): Promise<SubscriptionChangeOptions>;
  previewSubscriptionChange(
    context: BffBillingRequestContext,
    input: SubscriptionChangePreviewRequest,
  ): Promise<z.output<typeof subscriptionChangePreviewResponseSchema>>;
  acceptSubscriptionChange(
    context: BffBillingRequestContext,
    input: SubscriptionChangeAcceptRequest,
  ): Promise<SubscriptionChangeQuote>;
  subscriptionChangeStatus(
    context: BffBillingRequestContext,
    expectedAccountId: string,
    orderId: string,
  ): Promise<SubscriptionChangeQuote>;
  renewalRecovery(
    context: BffBillingRequestContext,
    expectedAccountId: string,
  ): Promise<z.output<typeof subscriptionRenewalRecoverySchema>>;
  stopSubscriptionRenewal(
    context: BffBillingRequestContext,
    input: SubscriptionStopRenewalRequest,
  ): Promise<SubscriptionStopRenewalResponse>;
  resumePaymentLink(
    context: BffBillingRequestContext,
    expectedAccountId: string,
    reference: string,
  ): Promise<z.output<typeof billingLinkResumeResponseSchema>>;
  paymentMethodReplacement(
    context: BffBillingRequestContext,
    expectedAccountId: string,
  ): Promise<z.output<typeof subscriptionMethodLaunchSchema>>;
}

export class BffBillingError extends Error {
  public constructor(
    public readonly code: ProductAccessErrorCode,
    public readonly status: number,
    public readonly correlationId?: string,
  ) {
    super(code);
    this.name = 'BffBillingError';
  }
}

async function readBoundedJson(response: Response): Promise<unknown> {
  const declaredBytes = Number(response.headers.get('content-length'));
  if (declaredBytes > MAX_RESPONSE_BYTES || !response.body) {
    throw new Error('BFF response size is invalid');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('BFF response is too large');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(text) as unknown;
}

export function createBffBillingClient(
  options: BffBillingClientOptions,
): BffBillingClient {
  const baseUrl = new URL(options.bffBaseUrl);
  if (baseUrl.protocol !== 'https:' || baseUrl.origin !== options.bffBaseUrl) {
    throw new Error('bffBaseUrl must be a canonical HTTPS origin');
  }
  const { environmentKey, serviceToken } = options;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(environmentKey)) {
    throw new Error('environmentKey is invalid');
  }
  if (serviceToken.length < 32 || serviceToken.length > 256) {
    throw new Error('serviceToken is invalid');
  }
  const fetchImplementation = options.fetch ?? fetch;
  const timeoutMilliseconds = options.timeoutMilliseconds ?? 10_000;
  if (
    !Number.isInteger(timeoutMilliseconds) ||
    timeoutMilliseconds < 100 ||
    timeoutMilliseconds > 60_000
  ) {
    throw new Error('timeoutMilliseconds must be between 100 and 60000');
  }

  async function request<T>(
    { contextToken }: BffBillingRequestContext,
    path: string,
    responseSchema: ZodType<T>,
    body?: string,
  ): Promise<T> {
    if (
      !contextToken ||
      new TextEncoder().encode(contextToken).byteLength >
        MAX_CONTEXT_TOKEN_BYTES
    ) {
      throw new Error('contextToken is invalid');
    }
    try {
      const response = await fetchImplementation(new URL(path, baseUrl), {
        method: body === undefined ? 'GET' : 'POST',
        cache: 'no-store',
        redirect: 'error',
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${contextToken}`,
          ...(body === undefined
            ? {}
            : { 'content-type': 'application/json; charset=utf-8' }),
          'x-tofler-environment': environmentKey,
          'x-tofler-service-authorization': `Bearer ${serviceToken}`,
        },
        body,
        signal: AbortSignal.timeout(timeoutMilliseconds),
      });
      const data = await readBoundedJson(response);
      if (!response.ok) {
        const parsed = productAccessErrorResponseSchema.safeParse(data);
        throw new BffBillingError(
          parsed.success ? parsed.data.error.code : 'RETRYABLE_UNAVAILABLE',
          response.status,
          parsed.success ? parsed.data.error.correlationId : undefined,
        );
      }
      return responseSchema.parse(data);
    } catch (error) {
      if (error instanceof BffBillingError) throw error;
      throw new BffBillingError('RETRYABLE_UNAVAILABLE', 503);
    }
  }

  return {
    resumePaymentLink: (context, expectedAccountId, reference) =>
      request(
        context,
        BILLING_LINK_RESUME_PATH,
        billingLinkResumeResponseSchema,
        JSON.stringify(
          billingLinkResumeRequestSchema.parse({
            expectedAccountId,
            reference,
          }),
        ),
      ),
    getAvailability: (context, expectedAccountId) =>
      request(
        context,
        expectedAccountId
          ? `${BILLING_ORDER_AVAILABILITY_PATH}?${new URLSearchParams({ expectedAccountId })}`
          : BILLING_ORDER_AVAILABILITY_PATH,
        billingAvailabilitySchema,
      ),
    recordAccountReturn: (context, input) =>
      request(
        context,
        BILLING_ORDER_AVAILABILITY_PATH,
        billingAvailabilitySchema,
        JSON.stringify(billingAccountReturnSchema.parse(input)),
      ),
    preview: (context, input) =>
      request(
        context,
        BILLING_ORDER_PREVIEW_PATH,
        billingPreviewResponseSchema,
        JSON.stringify(billingPreviewRequestSchema.parse(input)),
      ),
    subscriptionOptions: (context, expectedAccountId) =>
      request(
        context,
        `${SUBSCRIPTION_CHANGE_OPTIONS_PATH}?${new URLSearchParams({ expectedAccountId, includeCancellation: '1', includeCancellationControls: '1' })}`,
        subscriptionChangeOptionsSchema,
      ),
    previewSubscriptionChange: (context, input) =>
      request(
        context,
        SUBSCRIPTION_CHANGE_PREVIEW_PATH,
        subscriptionChangePreviewResponseSchema,
        JSON.stringify(subscriptionChangePreviewRequestSchema.parse(input)),
      ),
    acceptSubscriptionChange: (context, input) =>
      request(
        context,
        SUBSCRIPTION_CHANGE_ACCEPT_PATH,
        subscriptionChangeQuoteSchema,
        JSON.stringify(subscriptionChangeAcceptRequestSchema.parse(input)),
      ),
    subscriptionChangeStatus: (context, expectedAccountId, orderId) =>
      request(
        context,
        `${SUBSCRIPTION_CHANGE_STATUS_PATH}?${new URLSearchParams(subscriptionChangeStatusRequestSchema.parse({ expectedAccountId, orderId }))}`,
        subscriptionChangeQuoteSchema,
      ),
    renewalRecovery: (context, expectedAccountId) =>
      request(
        context,
        `${SUBSCRIPTION_RENEWAL_RECOVERY_PATH}?${new URLSearchParams({ expectedAccountId })}`,
        subscriptionRenewalRecoverySchema,
      ),
    stopSubscriptionRenewal: (context, input) =>
      request(
        context,
        SUBSCRIPTION_STOP_RENEWAL_PATH,
        subscriptionStopRenewalResponseSchema,
        JSON.stringify(subscriptionStopRenewalRequestSchema.parse(input)),
      ),
    paymentMethodReplacement: (context, expectedAccountId) =>
      request(
        context,
        `${SUBSCRIPTION_METHOD_REPLACEMENT_PATH}?${new URLSearchParams({ expectedAccountId })}`,
        subscriptionMethodLaunchSchema,
      ),
  };
}
