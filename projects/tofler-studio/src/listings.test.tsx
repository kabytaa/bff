import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { formatPrice, parseProduct } from './listings';
import { makePages, SitePage } from './site';

const info = {
  slug: 'field-notes',
  name: 'Field Notes',
  summary: 'Organize notes from field visits.',
  website: 'https://notes.example.com/',
  pricingUrl: 'https://notes.example.com/pricing',
  termsUrl: 'https://notes.example.com/terms',
  privacyUrl: 'https://notes.example.com/privacy',
  supportUrl: 'https://notes.example.com/help',
  offers: [
    {
      id: 'annual',
      name: 'Annual',
      amountMinor: 12500,
      currency: 'JPY',
      priceSuffix: ' per year',
      available: true,
    },
  ],
};

describe('public product directory', () => {
  it('renders independent products, currencies and offer availability without product-specific templates', () => {
    const products = [
      parseProduct(info, 'projects/notes/studio-listing.ts'),
      parseProduct(
        {
          ...info,
          slug: 'team-planner',
          name: 'Team Planner',
          summary: 'Schedule shifts.',
          website: 'https://planner.example.com/',
          pricingUrl: 'https://planner.example.com/options',
          termsUrl: 'https://planner.example.com/terms',
          privacyUrl: 'https://planner.example.com/privacy',
          refundsUrl: 'https://planner.example.com/refunds',
          supportUrl: 'https://planner.example.com/contact',
          artwork: { source: 'public/cover.png', alt: 'Schedule grid' },
          offers: [
            {
              id: 'pack',
              name: 'Shift pack',
              amountMinor: 1275,
              currency: 'EUR',
              available: false,
            },
          ],
        },
        'projects/planner/studio-listing.ts',
      ),
    ];
    const html = makePages(products).map((page) =>
      renderToStaticMarkup(<SitePage page={page} />),
    );
    expect(html[0]).toContain('id="field-notes"');
    expect(html[0]).toContain('id="team-planner"');
    expect(html[0]).toContain('¥12,500');
    expect(html[0]).toContain('€12.75');
    expect(html[0]?.match(/Currently unavailable/gu)).toHaveLength(1);
    expect(html[0]).toContain('/product-art-team-planner.png');
    expect(html[1]).toContain('https://notes.example.com/terms');
    expect(html[2]).toContain('https://planner.example.com/privacy');
    expect(html[3]).toContain('https://planner.example.com/contact');
    expect(html[3]).toContain('https://planner.example.com/refunds');
    expect(html.join(' ')).not.toMatch(
      /no-charge|test checkout|preview notice/iu,
    );
  });

  it('renders an empty directory and does not invent an offer', () => {
    const [page] = makePages([]);
    expect(page && renderToStaticMarkup(<SitePage page={page} />)).toContain(
      'No offers are currently listed.',
    );
  });

  it('rejects unsafe URLs, artwork outside the product and duplicate offers', () => {
    const manifest = 'projects/notes/studio-listing.ts';
    expect(() =>
      parseProduct({ ...info, website: 'javascript:alert(1)' }, manifest),
    ).toThrow();
    expect(() =>
      parseProduct(
        { ...info, artwork: { source: '../private.png', alt: 'Private' } },
        manifest,
      ),
    ).toThrow();
    expect(() =>
      parseProduct(
        { ...info, offers: [...info.offers, ...info.offers] },
        manifest,
      ),
    ).toThrow();
    expect(
      formatPrice({
        id: 'once',
        name: 'Single',
        amountMinor: 500,
        currency: 'USD',
        available: true,
      }),
    ).toBe('$5');
  });
});
