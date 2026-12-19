# Customer authentication web surface

This static application owns the shared customer-facing Google sign-in page.
Business applications start a browser-bound login through the server SDK and
redirect here with only an environment key and opaque transaction reference.
This page loads the one-time BFF challenge, binds Google Identity Services to
its nonce, gives Google's credential directly to the BFF and navigates to the
registered HTTPS Business callback returned by the BFF.

It never receives a Google client secret, durable Business session handle or
Business access token. Production uses the reviewed public customer client ID
from `@bff/static-config`; the operator client and allowlist are not bundled.

The same bundle owns `/checkout`, the Business-branded, no-charge simulation
for an authorized single-use BFF attempt. The payment pages `/billing`, `/billing/recovery` and `/billing/payment-method`
share one flow for order review, renewal retry and card replacement. The
development build uses Sandbox. A production build uses Live when
`VITE_PADDLE_CLIENT_TOKEN` is configured with a `live_` Paddle client-side token.
An unset production token keeps the no-charge preview. Development uses a
`test_` token in that variable. Pass only public Paddle.js client-side tokens
to Vite. Server API keys and webhook signing secrets belong on the backend. A validated checkout challenge or
verified billing response identifies the Business. TableCards checkout and
sign-in use the shared [paper palette](../libs/config/src/tablecards-paper.css).
The verified order supplies the amounts and terms. Paddle hosts the card form.

## Public entry point

The bare HTTPS origin serves readable Studio information, product and pricing
links and the shared policies in the initial HTML. Keep it available without
a session or JavaScript. The root also accepts tracking-only links with UTM
tags or ad click IDs. Any other parameter, a fragment or a protected route
keeps the existing handoff validation, even when tracking keys are present.
The build emits an XML sitemap listing only the public root and an XML
index pointing to that sitemap, each using its own deployment's hostname.
Both files and the favicon take precedence over the application fallback.
The host remains excluded from search. The Cloudflare redirect rule for
`auth.tofler.app` upgrades HTTP to HTTPS while preserving paths and queries.

The default referrer policy is `no-referrer`. After the BFF validates a
sign-in challenge, the Google client loader sets `strict-origin` for that
document so the Google button can verify its origin. Paths and transaction
queries stay out of the referrer. The public page and checkout do not load
the Google client. See [Google Identity Services setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

For domain review, verify the bare URL and `/?utm_source=example` with and
without JavaScript, the links to Studio, the XML files and a malformed
sign-in link. A 200 response alone can
mask a blank page or an expired-request error. Check the existing review
in [Paddle](https://vendors.paddle.com/settings/website-approval) before
requesting another review. The domain approval does not activate billing.

## Local commands

Set `VITE_BFF_SITE_URL` to the exact HTTPS Convex site origin for the intended
lane, then run:

```sh
pnpm exec nx run bff-customer-auth:serve
pnpm exec nx run bff-customer-auth:test
pnpm exec nx run bff-customer-auth:build
pnpm exec nx run bff-customer-auth:assert-production-bundle
```

`build-development` writes a separate artifact for `auth-dev.tofler.app`,
including a protected `index.development-auth.html` entry used only by browser
automation with an in-memory two-minute grant. The entry and all automation
markers are forbidden by the production bundle audit. The payment pages allow
only the configured Paddle lane in their content security policy. A provider
form opens when the BFF response confirms the same mode.

Production is published from `dist/platform/bff/customer-auth` through
`wrangler.production.jsonc` as Worker `business-factory-customer-auth` at
`https://auth.tofler.app`. Do not run that manifest against a development
artifact. The repository-level `pnpm production:build` command rebuilds this
surface with the exact production BFF origin, rejects development-provider
markers and writes the release SHA metadata consumed by production smoke.
