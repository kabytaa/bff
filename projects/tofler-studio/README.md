# Tofler Studio

Tofler Studio is KooMasha Solutions' public product directory. The Studio
build discovers an explicit public listing at `projects/*/studio-listing.ts`.
To include a product, add a default export using the
[listing contract](src/listings.ts). The listing owns its introduction, artwork,
offer data and policy links. Studio renders those listings with a shared
homepage, pricing and policies. Product sites own purchase and support flows.

Build from the repository root with `pnpm nx run tofler-studio:build`. Preview
the built assets with `pnpm exec wrangler dev --config
projects/tofler-studio/wrangler.production.jsonc`. Production CI publishes
`tofler.app` and `www.tofler.app` and verifies both. A new or changed product
listing is picked up on the next release. There are no runtime bindings or new
secrets.

Only include intended public offers and declare their actual availability.
BFF configuration can also hold private offers and credentials. If a listing
uses published BFF prices, project only the intended public offers into it.
