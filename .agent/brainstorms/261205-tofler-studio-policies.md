# Brainstorm: Tofler Studio product overview and shared policies

> **Status**: Accepted for implementation and production preview on 2026-12-05.
> **Created**: 2026-12-05
> **Last updated**: 2026-12-05
> **Repository baseline**: BFF working branch `fc9f995` and production `0234b1eeb64ce5079054f0ae2bcd86b125682443`.
> **Related decision**: [One Paddle setup for future Tofler products](261015-paddle-payments.md#december-5-follow-up--one-paddle-setup-for-future-tofler-products).
> **Copy for review**: [Studio homepage, pricing and policy drafts](261205-tofler-studio-public-copy-draft.md).

> **Implementation**: [Studio site release plan](../plans/261205-tofler-studio-site.md).

## Context snapshot

Andrew wants a neutral Tofler Studio page with real products, a pricing
overview and reusable legal links. Customers continue to see the offer and
purchase it on the product site. The potential products discussed illustrate
the studio's software business. They have no approved build order or prices.

At this checkpoint, TableCards serves a no-charge preview. Its landing page
reads the accepted $0, $5 one-time, $9 monthly and $19 monthly offer figures
from its [public catalog](../../projects/tablecards/libs/core/src/catalog.ts).
The authenticated checkout verifies an actual order separately. The current
TableCards Terms and Privacy cover preview behavior. A standalone refunds route
is missing. `tofler.app` and `www.tofler.app` did not resolve during the public
check. Paddle Live onboarding is in progress with zero checkout domains and
no default payment link recorded. [Current handoff](../../STATUS.md),
[TableCards product](../../projects/tablecards/docs/product.md#offers-and-working-prices).

## December 5 directory follow-up

Andrew wants Studio to have a single set of pages driven by product-owned
data. Each participating product supplies its own public description, image,
offer data and policy/contact links. A product listing is explicit opt-in.
Studio discovers the listings at build time and uses a generic template.
TableCards shares its catalog with its listing. An enabled BFF offer is not
necessarily public, so it must be selected for publication before its price
can feed the directory. Pricing shows availability from each listing. The
Studio and TableCards legal pages use ordinary product and purchase terms
without staging or test-checkout labels. This follow-up replaces the original
preview-specific website wording below.

## Business and brand

Andrew identifies **KooMasha Solutions** as the legal business and **Tofler
Studio** as its brand for digital products. The studio covers a product line
within the wider business, including web software, mobile apps and other
digitally delivered tools. The public overview introduces the brand and its
available products. The shared legal pages identify KooMasha Solutions as the
business behind the brand. For purchases through Paddle, explain Paddle's role
in the applicable purchase and refund wording.

A future mobile product's appendix describes its distribution and purchase
channel. App store rules for billing and purchase links depend on platform,
market and app type. Review those for the actual app before promising the
shared web checkout or refund path inside it.
[Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/#payments),
[Google Play payments policy](https://support.google.com/googleplay/android-developer/answer/9858738).

## The public page

Use **Products** as the customer-facing name, with one studio page containing
the product overview and a stable `#pricing` section. Give each product a
deep link and show its name, what it delivers, price, currency, billing interval,
and availability. Link directly to the product's own plan details and applicable
policies. TableCards is the current launch candidate. Label its production
offer figures as preview prices until the paid product is actually open.

Use one public pricing snapshot for the studio overview and the product site.
During preview, both can use the existing TableCards catalog and label the
prices as preview. When Live offers are published, take the base price,
currency and billing interval for each publicly listed paid offer from BFF's
versioned `offerConfigs` in the product's production environment. Keep Free,
plan descriptions and benefit copy in the product catalog. Select publicly
listed offers explicitly so that Sandbox offers, private offers and unlisted
add-ons stay out of public pricing. Keep the existing authenticated quote as
the record of what a buyer will pay after quantities, discounts and tax. A
browser check should compare the prices and availability shown on both sites.
[BFF offer configuration](../../platform/bff/service/convex/lib/paymentSchema.ts),
[TableCards catalog](../../projects/tablecards/libs/core/src/catalog.ts).

Use stable, publicly visible studio links for Terms, Privacy and Refunds, with
product-specific sections or routes. Paddle's review needs a page with the
relevant product details, pricing, supplier identity and accessible policy
links. The overview helps the reviewer find them. Branded selling sites still
follow the existing Paddle selling-URL guidance. [Paddle domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification).

Small, readable HTML with a studio introduction, the product and pricing
sections, and legal links matches the requested scope. Supported routes should
open directly on mobile and desktop. Keep the product-site buying journey and
offer wording coherent with the overview.

### Pages and layout

| Proposed address | What the visitor sees |
| --- | --- |
| `tofler.app/` | A short studio introduction, a product description and actual offer figures next to it, and links to the product site and legal pages. The pricing section has a `#pricing` anchor and each product has its own anchor, beginning with `#tablecards`. |
| `tofler.app/pricing` | Stable entry point to the pricing section of the same overview. Use the same content and links when people arrive through this address. |
| `tofler.app/terms`, `/privacy`, `/refunds` | Readable, effective-dated common documents, with links to the applicable product details. The Refunds page links to the real request and support paths. |
| Product-site policy and pricing pages | Product-specific terms and privacy facts with links to the shared documents, public offer details and the product's purchase actions. |

A plain studio identity, clear product names and direct access to pricing and
policies are sufficient. Start with TableCards and a compact list of its current
offer figures. Avoid making a sparse product list look like a collection of
unbuilt offerings. Keep desktop alignment and mobile reading order consistent,
with billing interval adjacent to each price and clear focus for pricing and
legal links. The home page doubles as the public review landing page. Product
sites own the buying calls to action and signed-in journeys. The studio's
TableCards link can open its existing public `/#pricing` section.

### Hosting and pricing ownership options

| Option | Approach and reuse | Effort and risk |
| --- | --- | --- |
| Static studio site on `tofler.app` | A separately deployable public web surface in the repository reuses the established Cloudflare static-site approach. Build with only public product metadata and offer data. | Low to medium. Needs domain setup, a production target and a parity check when the product and studio deploy separately. |
| Live pricing feed for the studio site | Each product publishes a public offer feed. The studio renders the feed as the visitor arrives. | Medium. Updates appear sooner, with a new public contract, cache/failure behavior and runtime dependency. Useful if releases become too frequent for build-time updates. |
| Directory that links to product pricing | Show a product summary and send the reviewer to its pricing page on the product site. | Low. A useful fallback if the shared pricing data is unavailable, with less visibility into plans on the studio page. |

Prefer the static overview with a shared public pricing snapshot generated at
build time. Refresh the snapshot and publish it to both sites when a public
price or its availability changes. Publish studio-only changes through the
chosen studio target. Use a
compatibility check that reports inconsistent prices, billing intervals or offer
availability on the hosted product and studio pages. The studio's public data
is independent of customer-specific quotes. The approved checkout host, backend
verification and Live Paddle setup retain their own delivery evidence.

A new site is outside the currently configured delivery targets. Choose in
planning whether to extend the main production workflow or introduce scoped
studio delivery with equivalent checks. Account for product catalog changes
and any legally operative Markdown used as site source, since Markdown-only
documentation commits currently skip deployment. Keep product catalogs in
Business-owned code and use a public projection that respects Nx boundaries.
Serve the studio pages and deliberate 404s over HTTPS on the chosen host.
[Current delivery scope](../../tools/production-delivery/README.md#ci-scope),
[Cloudflare custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

## Policy options

| Option | Approach and reuse | Effort and risk |
| --- | --- | --- |
| One undifferentiated policy | Publish the same text for every app. | Low initial effort. Different inputs, output rights, billing and privacy facts quickly make a generic document inaccurate. |
| Shared policies with product appendices | Use one baseline for the same supplier. Give every product a clear, versioned section for its actual features, use rights, data handling and offer rules where they differ. | Medium. Keeps common language consistent. Requires a reliable link from the product and purchase to the applicable versions. |
| Separate complete policy sets | Each product publishes its own documents, using shared drafting references where relevant. | Higher maintenance. Appropriate where the supplier or legal/data obligations are genuinely different. |

## Recommended policy structure

- **Studio Terms** identify the legal supplier and support contact. They cover
  common account and acceptable-use rules, user inputs, Tofler materials,
  third-party rights, and the scope of any permission Tofler can grant.
- **A product appendix** names the product and states its actual offer,
  delivery, limits, subscriptions, cancellation, refund exceptions and output
  permissions. It can address particular inputs or users when relevant. For
  TableCards, include digital PDF delivery, event scope, AI batch behavior
  and client-event use consistent with the accepted product. Bedtime stories,
  finance and school photos would each need their own review if pursued.
- **Privacy** presents the common supplier/contact information and the actual
  product's data, purposes, providers, retention and rights. TableCards must
  accurately describe its guest list and image-generation flow. Paddle's own
  privacy terms cover its separate role for payments. Keep any consent required
  for specific processing distinct from acceptance of the Terms.
- **Refunds** explain what the customer does, where Paddle processes the
  request, how to get help from the supplier and how any product-specific
  commitment applies. Preserve mandatory rights and keep voluntary guarantees
  in the appropriate appendix. [Paddle refund policy](https://www.paddle.com/legal/refund-policy),
  [buyer terms](https://www.paddle.com/legal/buyer-terms).

Use the product appendix for expressly identified differences from the shared
product Terms. Apply mandatory law and Paddle buyer terms to their own scope.
Provider-specific purchase disclosures should be available before payment.
Product terms and purchase acceptance should resolve to stable effective
versions. Retain the exact version that applied when an order was accepted.
The existing offer terms version and digest give BFF a starting point for paid
acceptance. For TableCards, identify the included AI batches and exactly when
they are used, renewed or expire. Check the supplier agreement's specific
disclosures for access based on usage data where applicable. Paddle's December
3 update applies immediately to new suppliers and on its stated timeline to
existing suppliers. [TableCards policy contract](../../projects/tablecards/docs/product.md),
[Paddle supplier agreement, sections 9–11](https://www.paddle.com/legal/terms).

## AI output and third-party rights

The permission to use an output, copyright protection of the output, and
permission to use a protected character, logo, input, or likeness are three
separate questions. A commercial model license does not transfer third-party
rights to the supplier or buyer. The U.S. Copyright Office's guidance on human
authorship concerns copyrightability. It does not clear an output that copies
protected material. Verify applicable law and provider terms for each feature
and market. [U.S. Copyright Office](https://www.copyright.gov/ai/),
[Israel Copyright Act and amendments](https://main.knesset.gov.il/Activity/Legislation/Laws/Pages/LawPrimary.aspx?lawitemid=2000641&t=lawlaws).

TableCards uses [Cloudflare Workers AI FLUX.2 klein 4B](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/)
for backgrounds. Its [model license](https://bfl.ai/models/flux-2-klein) is one
part of the rights review. Also check the hosting terms, uploaded references,
built-in assets and the intended use of the finished output. Preserve the
existing professional event-planner workflow. Client-event use of a finished
place-card design and resale of raw backgrounds or reusable templates are
distinct uses to specify in the product appendix.

Use a shared rule that customers may supply and use material for which they
have the required rights, and explain the permitted output uses on each product
before use or export. Let a product permit commercial use where the supplier
can support that permission. Free TableCards users can generate an AI batch and
export a PDF. Surface the notices where users provide a prompt or reference
image, where eligible users upload standalone artwork and where an export has
material restrictions. Paid acceptance covers the purchase terms. For a
future bedtime-story product, original
characters can be the default. A request involving Spider-Man or Mickey Mouse
is an example of a rights question. The product should have a way to steer users
toward original alternatives or handle a specifically authorized use. A
personal-use label alone does not clear the material. Avoid a promise of output
exclusivity or automatic rights detection.

For TableCards, distinguish a customer's own uploaded material, permissions over
studio-provided designs, and a finished output that mixes the two. A restriction
on resale of a studio-supplied asset would need to specify which asset it covers.
Cloudflare's terms address applicable rights as between the account holder and
Cloudflare and require attention to the relevant model restrictions. Check
applicable Paddle content-generation restrictions against actual prompts and
outputs before Live review. [Workers AI service terms](https://www.cloudflare.com/service-specific-terms-developer-platform/),
[Paddle acceptable use](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle).

## Ownership and review

The studio owns its public listing and common policies. Each Business owns the
accuracy of its pricing, product appendix and privacy facts. A validated
operator publishes policy and offer changes. Product pages present the terms,
and the shared checkout presents the applicable purchase disclosures. Customer
policy links remain readable with a direct URL and without signing in.

The existing `review-business-readiness` skill already owns the legal lens.
Propose one addition there if the policy model is accepted. For every new or
materially changed Business, check the shared baseline against the actual
batch/credit behavior, output rights, product providers, data and audience.
Record only applicable exceptions and link the existing product appendix.
This gives one canonical review and avoids copying a legal checklist into
each product-creation skill.

## Decisions and release evidence

- Andrew accepts the portfolio role, product-local pricing and purchase paths,
  and a shared pricing overview that shows current public offers.
- Recommended for review is shared policies with product appendices. The exact
  output permission for each asset class remains a product decision. The
  studio can keep its own current rules and approve additional commercial reuse
  only after checking the relevant assets, provider terms and operating markets.
- KooMasha Solutions is the business identity for the studio and policy drafts.
  Verify the exact registered name and the business address and contact to
  publish before making the policies effective. Resolve the TableCards asset
  rights and review the draft against the applicable selling markets. Paddle
  approval and paid activation remain independent of studio publication.
- Delivery accepted in principle includes a professional mobile and desktop
  review, pricing parity, policy-link and deep-link tests, deployment and live
  smoke verification. Implementation acceptance should cover accurate terms,
  identified supplier, supported rights, stable URLs, and honest preview status.

### How the site will be reviewed

- A reviewer can open the studio site directly and identify the supplier, find
  TableCards and its current offers, then open the pricing and policy URLs from
  the navigation. These links work without a sign-in or client-side scripting.
  Unknown paths return a genuine missing-page response.
- A product visitor can reach the policies from TableCards and return to the
  product. A buyer can identify the applicable offer and product terms before
  agreeing. Free access exposes material upload/generation/export restrictions
  in the relevant workflow.
- Desktop and phone checks cover readability, keyboard and screen-reader access
  to the pricing and legal links, reflow, price/currency/interval parity, and
  preview wording. Include a second fully synthetic product in local checks to
  prove the overview can grow. Publish only verified current product data.
- A review of the production site verifies the published version and all listed
  URLs. Live Paddle eligibility and account activation are separate from
  approving this public studio surface. Deliberately choose search indexing
  for the studio site and its preview, whose audiences differ from TableCards.

## Independent review

Astra reviewed the routes, price data ownership, publishing and verification,
and the legal model. The review confirmed the static overview and product
appendices fit the current direction. It identified the dependency boundary
around TableCards pricing, production delivery's Markdown filter, and the
need to reach free users with applicable AI and export notices. The draft now
distinguishes Free AI generation and export from eligible artwork uploads,
and separates product launch and Live Paddle evidence from studio deployment.

| Date | Direction | Context |
| --- | --- | --- |
| 2026-12-05 | Andrew requests the Tofler Studio overview with shared pricing, reusable policies, and a brainstorm and Astra review for product-specific exceptions. | Product sites own purchase journeys. AI output rights are an example of a possible appendix. |
| 2026-12-05 | Andrew asks to reuse BFF's existing prices across the studio and product sites. | Proposed source is the product's existing catalog for preview prices and BFF's published public Live offers for paid prices once enabled. Both sites consume the same public pricing snapshot. |
| 2026-12-05 | Andrew identifies KooMasha Solutions as the legal business and Tofler Studio as its digital-product brand. | The studio can publish web software, mobile apps and other digital products. The four future product examples inform policy review. TableCards is the current public listing. |
| 2026-12-05 | Andrew asks Astra to draft the site and policies from the existing documents. | The companion draft includes the homepage and pricing, Terms, Privacy, Refunds and the TableCards appendix. Exact publication details are recorded for review. |
| 2026-12-05 | Andrew corrects the name to KooMasha Solutions. | The business site confirms the KooMasha spelling. [Business site](https://koomasha.com/) |
| 2026-12-05 | Andrew requests a product-driven Studio directory and regular legal policies. | Product listings are explicit, Studio renders the shared templates, and pricing alone presents offer availability. |
