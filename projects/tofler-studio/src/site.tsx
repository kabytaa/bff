import type { ReactNode } from 'react';

import { OFFER_CATALOG } from '@tablecards/core/catalog';

const studioOrigin = 'https://tofler.app';
const tableCards = 'https://tablecards.tofler.app';
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

const planDescriptions = {
  free: 'One active project and three predefined designs.',
  event_pass: 'One event with premium designs and your own artwork.',
  planner_pro: '25 active projects and reusable custom designs.',
  studio: '100 shared projects and up to five team members.',
} satisfies Record<keyof typeof OFFER_CATALOG, string>;

function Home() {
  return (
    <>
      <section className="hero">
        <h1>Digital tools by Tofler Studio</h1>
        <p>
          Tofler Studio is a KooMasha Solutions brand that builds web software
          and mobile apps.
        </p>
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
        <article className="product-card" id="tablecards">
          <div className="product-copy">
            <h3>TableCards</h3>
            <p>
              Turn your guest list into printable place cards for weddings,
              dinners, and client events. Choose a design, check the names, and
              download a PDF to print.
            </p>
            <a className="button" href={tableCards}>
              Open TableCards <span aria-hidden="true">↗</span>
            </a>
          </div>
          <div className="product-art" aria-hidden="true">
            <div className="place-card">
              <span>Julia Bennett</span>
              <small>Table 04</small>
            </div>
          </div>
        </article>
      </section>
      <section
        className="section"
        id="pricing"
        aria-labelledby="pricing-heading"
      >
        <div className="section-heading">
          <h2 id="pricing-heading">TableCards pricing</h2>
          <a href={tableCards + '/#pricing'}>
            Compare plans on TableCards <span aria-hidden="true">↗</span>
          </a>
        </div>
        <p className="pricing-note">
          TableCards is a no-charge preview. Prices are in USD. Paid checkout is
          currently unavailable.
        </p>
        <ul className="plan-list">
          {Object.values(OFFER_CATALOG).map((offer) => (
            <li key={offer.id} className="plan" id={offer.id}>
              <h3>{offer.name}</h3>
              <p className="price">
                <strong>{money.format(offer.priceUsd)}</strong>
                {offer.billing === 'monthly'
                  ? ' / month'
                  : offer.billing === 'one_time'
                    ? ' / event'
                    : ''}
              </p>
              <p>{planDescriptions[offer.id]}</p>
              <p>
                Up to {offer.numericLimits.maximum_cards_per_project} cards per
                project.
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Terms() {
  return (
    <>
      <p>
        KooMasha Solutions operates the digital products listed under the Tofler
        Studio brand. These terms apply to your use of those products. Each
        product provides its own details about access, limits and delivery.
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
        Paddle, its buyer terms apply to the transaction. KooMasha Solutions
        provides the product and product support. Your mandatory rights under
        applicable law continue to apply.
      </p>
      <p>
        <a href="https://www.paddle.com/legal/buyer-terms">
          Paddle buyer terms
        </a>{' '}
        · <a href="/refunds">Refunds</a>
      </p>
      <h2 id="tablecards">TableCards</h2>
      <p>
        TableCards creates downloadable place-card PDFs. You arrange printing
        and can keep copies of the files you download. The current preview takes
        no payment. Read the product terms for printing, uploads and preview
        access.
      </p>
      <p>
        <a href={tableCards + '/terms'}>TableCards terms</a> ·{' '}
        <a href={tableCards + '/contact'}>TableCards support</a>
      </p>
    </>
  );
}

function Privacy() {
  return (
    <>
      <p>
        KooMasha Solutions operates Tofler Studio and the products listed here.
        This site displays our products and policies. Cloudflare receives
        connection information, including your IP address, to deliver and
        protect these pages. This site does not set application cookies or load
        analytics scripts.
      </p>
      <h2>When you use a product</h2>
      <p>
        Each product's notice explains the information used for sign-in, saved
        content, support, and optional features. For purchases sold by Paddle,
        Paddle processes checkout and billing information under its own privacy
        notice. We use order and payment status information to provide paid
        access and answer billing questions.
      </p>
      <p>
        <a href="https://www.paddle.com/legal/privacy">Paddle privacy notice</a>
      </p>
      <h2 id="tablecards">TableCards</h2>
      <p>
        Read the TableCards privacy notice for its guest lists, saved projects,
        account data, AI backgrounds and support. Use TableCards Contact for
        privacy questions or requests, including on behalf of a guest. We may
        need to verify identity before disclosing or changing information.
      </p>
      <p>
        <a href={tableCards + '/privacy'}>TableCards privacy notice</a> ·{' '}
        <a href={tableCards + '/contact'}>Contact TableCards</a>
      </p>
    </>
  );
}

function Refunds() {
  return (
    <>
      <p>
        KooMasha Solutions provides the products listed by Tofler Studio. Your
        receipt identifies the seller that handled the payment.
      </p>
      <h2 id="tablecards">TableCards preview</h2>
      <p>
        TableCards is currently a no-charge preview. Preview access and
        authorized test checkout create no real charge or paid subscription. If
        you see a charge you think relates to TableCards, contact product
        support so we can investigate. Leave card numbers and payment details
        out of your message.
      </p>
      <p>
        <a href={tableCards + '/contact'}>Contact TableCards</a>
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
        cancellation and refund process.
      </p>
    </>
  );
}

const policies = [
  { path: '/terms', title: 'Terms' },
  { path: '/privacy', title: 'Privacy' },
  { path: '/refunds', title: 'Refunds' },
];

interface PageDefinition {
  filename: string;
  path?: string;
  title: string;
  content: ReactNode;
}

export const pages: readonly PageDefinition[] = [
  {
    filename: 'index.html',
    path: '/',
    title: 'Tofler Studio',
    content: <Home />,
  },
  {
    filename: 'terms.html',
    path: '/terms',
    title: 'Terms of use',
    content: <Terms />,
  },
  {
    filename: 'privacy.html',
    path: '/privacy',
    title: 'Privacy',
    content: <Privacy />,
  },
  {
    filename: 'refunds.html',
    path: '/refunds',
    title: 'Refunds',
    content: <Refunds />,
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

export function SitePage({ page }: { page: PageDefinition }) {
  const home = page.path === '/';
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta
          name="description"
          content="Explore digital products from Tofler Studio, including TableCards, and find their pricing and policies."
        />
        <title>{home ? page.title : page.title + ' · Tofler Studio'}</title>
        {page.path && <link rel="canonical" href={studioOrigin + page.path} />}
        {!page.path && <meta name="robots" content="noindex" />}
        <link rel="stylesheet" href="/studio.css" />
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
                <p className="policy-date">Preview notice · 5 December 2026</p>
              )}
              {page.content}
            </>
          )}
        </main>
        <footer className="site-footer frame">
          <p>Tofler Studio is a brand of KooMasha Solutions.</p>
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
