import type {
  BillingAvailability,
  BillingPreviewRequest,
  CreateCheckoutRequest,
} from '@bff/contracts';

import {
  BffBillingError,
  createBffBillingClient,
  type BffBillingClientOptions,
  type BffBillingRequestContext,
} from './billing';
import { BffCheckoutError, createBffCheckoutClient } from './checkout';

export interface BffPurchaseClientOptions extends BffBillingClientOptions {
  readonly offers: readonly string[];
  readonly projectScopedOffers: readonly string[];
  readonly legacyOffers: readonly string[];
  readonly checkoutOrigin: string;
}

interface BeginPurchase {
  readonly preview: Omit<BillingPreviewRequest, 'resource'>;
  readonly projectSelected: boolean;
  resolveProject(): Promise<NonNullable<BillingPreviewRequest['resource']>>;
  legacyCheckoutRequest(): CreateCheckoutRequest;
}

export interface PurchaseOptions extends BillingAvailability {
  projectScopedOffers?: string[];
  promotionsAvailable?: boolean;
}

export function createBffPurchaseClient(options: BffPurchaseClientOptions) {
  const billing = createBffBillingClient(options);
  const checkout = createBffCheckoutClient(options);

  function checkoutHandoff(
    { checkoutUrl, expiresAt }: { checkoutUrl: string; expiresAt: number },
    path: '/billing' | '/checkout',
  ) {
    const url = new URL(checkoutUrl);
    if (
      url.origin !== options.checkoutOrigin ||
      url.pathname !== path ||
      url.username ||
      url.password
    ) {
      throw new BffBillingError('RETRYABLE_UNAVAILABLE', 503);
    }
    return { checkoutUrl, expiresAt };
  }

  return {
    async purchaseOptions(
      context: BffBillingRequestContext,
      input: Parameters<typeof billing.recordAccountReturn>[1],
    ): Promise<PurchaseOptions> {
      const { available, offers, personalOffer, billingLocationRequired } =
        await billing.recordAccountReturn(context, input);
      if (available) {
        const supportedOffers = offers?.filter((offer) =>
          options.offers.includes(offer),
        );
        if (!supportedOffers?.length) return { available: false };
        const promotionOffers = personalOffer?.offers.filter((offer) =>
          supportedOffers.includes(offer),
        );
        return {
          available: true,
          offers: supportedOffers,
          projectScopedOffers: supportedOffers.filter((offer) =>
            options.projectScopedOffers.includes(offer),
          ),
          promotionsAvailable: true,
          ...(billingLocationRequired ? { billingLocationRequired } : {}),
          ...(personalOffer && promotionOffers?.length
            ? { personalOffer: { ...personalOffer, offers: promotionOffers } }
            : {}),
        };
      }

      if (
        input.optOutPromotionKey ||
        !options.legacyOffers.length ||
        !(await checkout.getAvailability(context)).available
      ) {
        return { available: false };
      }
      return {
        available: true,
        offers: [...options.legacyOffers],
        projectScopedOffers: [],
        promotionsAvailable: false,
      };
    },

    async beginPurchase(
      context: BffBillingRequestContext,
      request: BeginPurchase,
    ) {
      const { preview, projectSelected } = request;
      const availability = await billing.getAvailability(
        context,
        preview.expectedAccountId,
      );
      if (availability.available) {
        if (
          !options.offers.includes(preview.offerKey) ||
          !availability.offers?.includes(preview.offerKey)
        )
          throw new BffBillingError('INVALID_INPUT', 400);
        const scoped = options.projectScopedOffers.includes(preview.offerKey);
        if (projectSelected && !scoped)
          throw new BffBillingError('INVALID_INPUT', 400);
        const resource = scoped ? await request.resolveProject() : undefined;
        const launch = await billing.preview(context, {
          ...preview,
          ...(resource ? { resource } : {}),
        });
        return checkoutHandoff(launch, '/billing');
      }

      if (preview.promotion || projectSelected)
        throw new BffCheckoutError('INVALID_INPUT', 400);
      if (
        !options.legacyOffers.includes(preview.offerKey) ||
        !(await checkout.getAvailability(context)).available
      ) {
        throw new BffCheckoutError('FORBIDDEN', 403);
      }
      const launch = await checkout.createCheckout(
        context,
        request.legacyCheckoutRequest(),
      );
      if (launch.provider !== 'mock')
        throw new BffCheckoutError('RETRYABLE_UNAVAILABLE', 503);
      return checkoutHandoff(launch, '/checkout');
    },
  };
}
