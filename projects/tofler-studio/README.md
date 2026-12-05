# Tofler Studio

Tofler Studio is KooMasha Solutions' public product overview. It uses the
TableCards public catalog to build pricing into HTML. Shared preview notices
are in the site source. The TableCards web application owns its detailed
product terms, privacy facts, support and sign-in.

Build from the repository root with `pnpm nx run tofler-studio:build`. Preview
the built assets with `pnpm exec wrangler dev --config
projects/tofler-studio/wrangler.production.jsonc`. Production CI builds this
same target, publishes `tofler.app` and `www.tofler.app`, and verifies the
release. The site has no runtime bindings or new secrets.

The advertised paid figures are preview prices. When Live BFF offers become
public, project their approved prices for both public surfaces in one release.
Review product disclosures and store-specific purchase terms for new apps.
[Release plan](../../.agent/plans/261205-tofler-studio-site.md).
