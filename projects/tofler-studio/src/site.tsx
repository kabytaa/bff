import type { ReactNode } from 'react';

import { formatPrice, type Product } from './listings';

const studioOrigin = 'https://tofler.app';
const operator = 'KooMasha Solutions';
const policies = [
  { path: '/terms', title: 'Terms' },
  { path: '/privacy', title: 'Privacy' },
  { path: '/refunds', title: 'Refunds' },
];

function Home({ products }: { products: readonly Product[] }) {
  const withPricing = products.filter(({ listing }) => listing.offers.length);
  return (
    <>
      <section className="hero">
        <h1>Digital tools by Tofler Studio</h1>
        <p>Tofler Studio is a {operator} brand that builds digital products.</p>
        <a className="button" href="#products">
          Explore products
        </a>
      </section>
      <section
        className="products section"
        id="products"
        aria-labelledby="products-heading"
      >
        <h2 id="products-heading">Products</h2>
        {products.length === 0 && <p>No products are currently listed.</p>}
        {products.map(({ listing, artwork }) => (
          <article
            key={listing.slug}
            className={artwork ? 'product-card with-art' : 'product-card'}
            id={listing.slug}
          >
            <div className="product-copy">
              <h3>{listing.name}</h3>
              <p>{listing.summary}</p>
              <a className="button" href={listing.website}>
                Open {listing.name}
              </a>
            </div>
            {artwork && (
              <div className="product-art">
                <img src={artwork.url} alt={artwork.alt} />
              </div>
            )}
          </article>
        ))}
      </section>
      <section
        className="section"
        id="pricing"
        aria-labelledby="pricing-heading"
      >
        <h2 id="pricing-heading">Pricing</h2>
        {withPricing.length === 0 && <p>No offers are currently listed.</p>}
        {withPricing.map(({ listing }) => (
          <section
            className="product-pricing"
            key={listing.slug}
            aria-labelledby={'pricing-' + listing.slug}
          >
            <div className="section-heading">
              <h3 id={'pricing-' + listing.slug}>{listing.name}</h3>
              <a href={listing.pricingUrl}>See plans on {listing.name}</a>
            </div>
            <ul className="plan-list">
              {listing.offers.map((offer) => (
                <li
                  key={offer.id}
                  className="plan"
                  id={'offer-' + listing.slug + '-' + offer.id}
                >
                  <h4>{offer.name}</h4>
                  <p className="price">
                    <strong>{formatPrice(offer)}</strong>
                    {offer.priceSuffix}
                  </p>
                  {offer.description && <p>{offer.description}</p>}
                  {!offer.available && (
                    <p className="availability">Currently unavailable</p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    </>
  );
}

function ProductPolicies({
  products,
  kind,
}: {
  products: readonly Product[];
  kind: 'terms' | 'privacy' | 'refunds';
}) {
  if (products.length === 0) return null;
  return (
    <>
      <h2>Product information</h2>
      <ul className="policy-links">
        {products.map(({ listing }) => (
          <li key={listing.slug} id={listing.slug}>
            <h3>{listing.name}</h3>
            {kind === 'terms' && (
              <a href={listing.termsUrl}>{listing.name} terms</a>
            )}
            {kind === 'privacy' && (
              <a href={listing.privacyUrl}>{listing.name} privacy notice</a>
            )}
            {kind === 'refunds' && listing.refundsUrl && (
              <a href={listing.refundsUrl}>{listing.name} refund terms</a>
            )}{' '}
            <a href={listing.supportUrl}>Contact {listing.name}</a>
          </li>
        ))}
      </ul>
    </>
  );
}

function Terms() {
  return (
    <>
      <p>
        {operator} operates the digital products listed under the Tofler Studio
        brand. These terms apply to your use of those products. Each product
        provides its own details about access, limits and delivery.
      </p>
      <h2>Accounts and content</h2>
      <p>
        Use an account and workspace you are authorized to access. Share
        information and artwork only when you have permission to supply them for
        your chosen purpose. We process the material you provide to deliver the
        features you use, such as saving a project or rendering a file.
      </p>
      <p>
        You keep the rights you hold in the material you supply. Check the
        product's terms before using supplied or generated material. Other
        people may hold rights in images, names, logos, characters, or
        likenesses. Review finished work and obtain any permissions required for
        your intended use.
      </p>
      <h2>Purchases</h2>
      <p>
        Check the seller and terms shown at checkout. For purchases sold by
        Paddle, its buyer terms apply to the transaction. {operator} provides
        the product and product support. Your mandatory rights under applicable
        law continue to apply.
      </p>
      <p>
        <a href="https://www.paddle.com/legal/buyer-terms">
          Paddle buyer terms
        </a>{' '}
        · <a href="/refunds">Refunds</a>
      </p>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p>
        {operator} operates Tofler Studio and the products listed here.
        Cloudflare receives connection information, including your IP address,
        to deliver and protect these pages. This site does not set application
        cookies for public traffic measurement.
      </p>
      <h2>Public-page measurement</h2>
      <p>
        When enabled, we use PostHog to count visits and diagnose software
        errors on the public Studio pages and the public Tofler sign-in entry
        page. It receives the public route, basic browser information and
        limited technical error details. PostHog uses connection IP, browser
        user agent and hostname to compute a daily hash, then discards those
        inputs. It does not set tracking cookies or create person profiles. We
        do not record sessions, send query strings or URL fragments, or collect
        pageview analytics on sign-in handoffs or checkout pages. Limited
        operational error reports on those surfaces include only safe error
        categories and static application-code locations, not payment or account
        information. We respect Global Privacy Control and Do Not Track.
      </p>
      <h2>When you use a product</h2>
      <p>
        Each product's notice explains the information used for sign-in, saved
        content, support, and optional features. Where a product offers optional
        analytics, its privacy notice explains what it shares, who receives it
        and how to change your choice. For purchases sold by Paddle, Paddle
        processes checkout and billing information under its own privacy notice.
        We use order and payment status information to provide paid access and
        answer billing questions.
      </p>
      <p>
        <a href="https://www.paddle.com/legal/privacy">Paddle privacy notice</a>
      </p>
      <h2>Privacy requests</h2>
      <p>
        Use the contact link for your product to ask about your information or
        request a copy, correction, or deletion. We may need to verify your
        identity before disclosing or changing information.
      </p>
    </>
  );
}

function Refunds() {
  return (
    <>
      <p>
        {operator} provides the products listed by Tofler Studio. Your receipt
        identifies the seller that handled the payment.
      </p>
      <h2>Purchases sold by Paddle</h2>
      <p>
        If your receipt names Paddle as the seller, use its payment support to
        request a refund or ask about a charge. To request money back for an
        earlier charge, submit a refund request in addition to stopping future
        renewals. Your mandatory consumer rights still apply.
      </p>
      <p>
        <a href="https://paddle.net/contact">Paddle payment support</a> ·{' '}
        <a href="https://www.paddle.com/legal/refund-policy">
          Paddle refund policy
        </a>
      </p>
      <h2>Other purchases</h2>
      <p>
        For a purchase through another store, check your receipt for its
        cancellation and refund process. For questions about the product or an
        unfamiliar charge, use the product's contact link. Leave card numbers
        and payment details out of your message.
      </p>
    </>
  );
}

interface PageDefinition {
  filename: string;
  path?: string;
  title: string;
  content: ReactNode;
}

export function makePages(
  products: readonly Product[],
): readonly PageDefinition[] {
  return [
    {
      filename: 'index.html',
      path: '/',
      title: 'Tofler Studio',
      content: <Home products={products} />,
    },
    {
      filename: 'terms.html',
      path: '/terms',
      title: 'Terms of use',
      content: (
        <>
          <Terms />
          <ProductPolicies products={products} kind="terms" />
        </>
      ),
    },
    {
      filename: 'privacy.html',
      path: '/privacy',
      title: 'Privacy',
      content: (
        <>
          <Privacy />
          <ProductPolicies products={products} kind="privacy" />
        </>
      ),
    },
    {
      filename: 'refunds.html',
      path: '/refunds',
      title: 'Refunds',
      content: (
        <>
          <Refunds />
          <ProductPolicies products={products} kind="refunds" />
        </>
      ),
    },
    {
      filename: '404.html',
      title: 'Page not found',
      content: (
        <p>
          <a href="/">Go to Tofler Studio</a>
        </p>
      ),
    },
  ];
}

export function SitePage({
  page,
  telemetry = false,
}: {
  page: PageDefinition;
  telemetry?: boolean;
}) {
  const home = page.path === '/';
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta
          name="description"
          content="Explore digital products from Tofler Studio and find their pricing and policies."
        />
        <title>{home ? page.title : page.title + ' · Tofler Studio'}</title>
        {page.path && <link rel="canonical" href={studioOrigin + page.path} />}
        {!page.path && <meta name="robots" content="noindex" />}
        <link rel="stylesheet" href="/studio.css" />
        {telemetry && page.path && (
          <script type="module" src="/assets/studio-telemetry.js" />
        )}
      </head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="site-header frame">
          <a className="brand" href="/">
            Tofler Studio
          </a>
          <nav aria-label="Main">
            <a href="/#products">Products</a>
            <a href="/#pricing">Pricing</a>
          </nav>
        </header>
        <main
          className={home ? 'frame' : 'frame policy'}
          id="main"
          tabIndex={-1}
        >
          {home ? (
            page.content
          ) : (
            <>
              <h1>{page.title}</h1>
              {page.path && (
                <p className="policy-date">
                  Updated {page.path === '/privacy' ? 25 : 5} December 2026
                </p>
              )}
              {page.content}
            </>
          )}
        </main>
        <footer className="site-footer frame">
          <p>Tofler Studio is a brand of {operator}.</p>
          <nav aria-label="Policies">
            {policies.map(({ path, title }) => (
              <a
                key={path}
                href={path}
                aria-current={page.path === path ? 'page' : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
        </footer>
      </body>
    </html>
  );
}
