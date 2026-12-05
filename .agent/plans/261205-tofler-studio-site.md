# Feature: Tofler Studio public site

> **Status**: Completed on 2026-12-05.
> **Created**: 2026-12-05
> **Last updated**: 2026-12-05
> **Repository baseline**: `0234b1eeb64c`, production TableCards no-charge preview.
> **Source brainstorm**: [Studio overview and policies](../brainstorms/261205-tofler-studio-policies.md), accepted for implementation and production deployment on 2026-12-05.

## Scope

New capability of medium complexity. A visitor or Paddle reviewer can identify
KooMasha Solutions, see the products under Tofler Studio, and find actual prices,
terms, privacy information and refund instructions. TableCards owns its buying
journey and is the only public product. The site's paid figures describe the
existing preview catalog. Paddle Live onboarding, merchant settings and
production payments are outside this release.

Verify exact legal registration details, asset rights and market-specific
disclosures before a paid launch. This release publishes truthful preview
policies using the confirmed business name and existing product contact route.

## Repository context and implementation

1. Build `projects/tofler-studio` as an Nx application using the existing React
   server renderer and TypeScript runner. Generate HTML and CSS at build time.
   Consume `@tablecards/core/catalog` for amounts, cadence and tier limits.
   Apply the existing Business dependency rule. Generate no public projection
   of private BFF offers at this stage. When Live BFF offers become the public
   price source, update both sites in the same release.
2. Serve `/`, `/pricing` (redirect to `/#pricing`), `/terms`, `/privacy`,
   `/refunds` and an actual 404. Adapt the
   [reviewed copy](../brainstorms/261205-tofler-studio-public-copy-draft.md).
   Shared Terms and Privacy link to detailed product notices, and the TableCards
   footer and legal pages link back. Show Paddle refund instructions only for
   charges actually sold by Paddle. Use HTML landmarks, headings, focus styles
   and visible mobile-friendly links. No customer accounts, forms, or database
   changes.
3. Reuse scoped Cloudflare static asset settings and the production CI build
   and merge gate. Publish to `tofler.app` with `www.tofler.app` as an alias and the apex as the
   canonical URL. Build and verify both sites
   together to catch public catalog or policy changes. Define no new secrets.
4. Check generated prices and preview status against the product catalog, every
   policy path and link, pricing redirect and genuine 404. Use rendered desktop
   and mobile checks including keyboard and links to the product.
   Run the repository release gate. Smoke the production hostname, the version
   and TableCards policy links after deployment.

## References

- `projects/tablecards/libs/core/src/catalog.ts` defines current public amounts
  and limits. `projects/tablecards/docs/product.md` owns product promises.
- `projects/tablecards/workloads/web/src/pages/policy-page.tsx` contains current
  product-specific notices. `projects/tablecards/workloads/web/wrangler.production.jsonc`
  and `tools/production-delivery/src/build-surfaces.ts` establish release patterns.
- [Cloudflare static asset routing](https://developers.cloudflare.com/workers/static-assets/routing/)
  and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
  explain the directory, redirects, missing-page handling and host attachment.
- [Paddle domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification)
  and [Paddle refund policy](https://www.paddle.com/legal/refund-policy) establish
  buyer-facing discovery and refund navigation. Approval is separate.

## Validation and release

- `pnpm nx run-many -t lint,typecheck,build -p tofler-studio,tablecards-web`
  and `pnpm boundaries:check`.
- Verify generated assets locally with the configured Cloudflare runtime.
  Check direct navigation, no-script use, keyboard and phone layout.
- Run pull request CI and merge only after it passes. Check production CI and
  smoke at the released version. If rollback is needed, revert only the
  Studio and TableCards policy release.


## Production evidence

- [PR #5](https://github.com/kabytaa/bff/pull/5) merged as
  `ac2f46f63682b8076b5750359f4d0fad7767d3d7`. Repository validation and
  [production delivery](https://github.com/kabytaa/bff/actions/runs/47525885302)
  passed. The release verified the exact Studio version on the apex and www.
- Studio prices, navigation, no-script use, keyboard skip, policy routes and
  the 404 passed locally. The deployed Studio and TableCards prices matched on
  desktop Chromium and iPhone WebKit. Both browsers followed the TableCards
  Refunds link to the Studio policy and then to TableCards Contact.
- All 16 public TableCards production checks passed. Paddle Live approval and
  real payments are separate from this no-charge preview.

## History

| Date | State | Detail |
| --- | --- | --- |
| 2026-12-05 | Accepted and in progress | Andrew authorized implementation and production deployment. Astra reviewed policy boundaries. |
| 2026-12-05 | Completed | Production deploy and hosted desktop and phone verification passed. |

### December 5 directory and policy revision

Andrew confirmed the KooMasha spelling and asked for product-driven data and
ordinary Terms, Privacy and Refunds pages. This revision removes product-specific
copy, artwork and catalog imports from Studio. A participating product owns a
`studio-listing.ts` record. The Studio build discovers the records, validates
their public shape and renders them into its directory and policy links.
The next normal repository release picks up record changes. The deployment
does not read private or test offers from BFF.

TableCards owns its listing and derives its amounts from the existing product
catalog. It describes current offer availability. Its product Terms and
Privacy and the shared Studio policies use ordinary legal copy. The date on
the legal pages identifies the update, independent of purchase availability.

[PR #7](https://github.com/kabytaa/bff/pull/7) deployed this revision as
`3728667caec1612e5ca4fc1d679b034b32202fdc`.
[Production CI and smoke](https://github.com/kabytaa/bff/actions/runs/47533772164)
passed for both Studio hostnames. Desktop Chromium and mobile WebKit verified
matching live prices and policy links. All 16 public TableCards checks also
passed. Synthetic listings verified multi-product rendering, independent
offer availability, discovery and removal. The private Billing Atlas glossary
spelling was republished, and anonymous access still returns HTTP 401.
