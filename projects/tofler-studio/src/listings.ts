import { globSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/u);
const https = z.url({ protocol: /^https$/u }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
});

const listingSchema = z.strictObject({
  slug,
  name: z.string().min(1),
  summary: z.string().min(1),
  website: https,
  pricingUrl: https,
  termsUrl: https,
  privacyUrl: https,
  refundsUrl: https.optional(),
  supportUrl: https,
  artwork: z
    .strictObject({ source: z.string().min(1), alt: z.string().min(1) })
    .optional(),
  offers: z.array(
    z.strictObject({
      id: slug,
      name: z.string().min(1),
      amountMinor: z.number().int().nonnegative(),
      currency: z.string().regex(/^[A-Z]{3}$/u),
      priceSuffix: z.string().optional(),
      description: z.string().min(1).optional(),
      available: z.boolean(),
    }),
  ),
});

export type Listing = z.infer<typeof listingSchema>;
export type Offer = Listing['offers'][number];

export interface Product {
  listing: Listing;
  artwork?: { file: string; url: string; alt: string };
}

export function parseProduct(raw: unknown, manifest: string): Product {
  const listing = listingSchema.parse(raw);
  if (
    new Set(listing.offers.map((offer) => offer.id)).size !==
    listing.offers.length
  ) {
    throw new Error('Public offer IDs must be unique in ' + manifest);
  }
  if (!listing.artwork) return { listing };

  const productRoot = dirname(resolve(manifest));
  const file = resolve(productRoot, listing.artwork.source);
  const localPath = relative(productRoot, file);
  const extension = extname(file).toLowerCase();
  if (
    isAbsolute(localPath) ||
    localPath.startsWith('..') ||
    !['.jpg', '.jpeg', '.png', '.webp', '.avif'].includes(extension)
  ) {
    throw new Error(
      'Public artwork must be a product-owned image in ' + manifest,
    );
  }
  return {
    listing,
    artwork: {
      file,
      url: '/product-art-' + listing.slug + extension,
      alt: listing.artwork.alt,
    },
  };
}

export async function loadProducts(): Promise<Product[]> {
  const products = await Promise.all(
    globSync('projects/*/studio-listing.ts').map(async (manifest) => {
      const module: { default: unknown } = await import(
        pathToFileURL(resolve(manifest)).href
      );
      return parseProduct(module.default, manifest);
    }),
  );
  if (
    new Set(products.map(({ listing }) => listing.slug)).size !==
    products.length
  ) {
    throw new Error('Public product slugs must be unique.');
  }
  return products.sort((left, right) =>
    left.listing.name.localeCompare(right.listing.name, 'en'),
  );
}

export function formatPrice(offer: Offer): string {
  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: offer.currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const amount = offer.amountMinor / 10 ** digits;
  return Number.isInteger(amount)
    ? new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: offer.currency,
        minimumFractionDigits: 0,
      }).format(amount)
    : formatter.format(amount);
}
