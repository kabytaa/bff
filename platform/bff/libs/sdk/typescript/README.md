# `@tofler/bff-auth`

The TypeScript implementation of the public Business authentication contract.

- `core`: runtime-neutral state and public contract helpers.
- `routes`: dependency-free fixed session-adapter route manifest.
- `browser`: tab-local session and account selection.
- `react`: React bindings and accessible authentication components.
- `server`: Web-standard `Request`/`Response` session adapter.
- `convex`: Convex HTTP and native-auth integration built on the same server
  contract.

Only the TypeScript/Convex path is currently supported. Future Node framework
glue belongs in this package; future Swift, Kotlin, Go, or Rust SDKs are sibling
technology implementations under `platform/bff/libs/sdk/`.

The server entry also exposes `createBffCheckoutClient`. A Business backend
passes its short account context plus a code-owned offer/grant/policy snapshot
and receives only a provider-neutral `checkoutUrl` and expiry. Checkout
creation additionally requires an environment-specific server credential so a
browser holding the ordinary account JWT cannot invent an entitlement payload;
the credential belongs only in the Business backend environment. The browser
then navigates to the returned URL. Build 3 returns the shared BFF mock page;
Build 4 can return Paddle without changing Business UI or the client method.
Redirecting never proves a real payment: provider access must ultimately come
from BFF's verified provider state.

## Server session adapter

`createBffAuthServer` is the portable Web `Request`/`Response` implementation.
It owns these exact routes on the Business adapter origin, which may be
cross-origin but should be same-site with the web application:

- `GET /_tofler/auth/login`
- `GET /_tofler/auth/callback`
- `POST|OPTIONS /_tofler/auth/context`
- `POST|OPTIONS /_tofler/auth/logout`
- `POST|OPTIONS /_tofler/auth/transfer/start`

The adapter stores only the opaque BFF session handle in a host-only
`Secure; HttpOnly; SameSite=None` cookie. It never creates a Business session
table. Browser JSON calls require an exact configured Origin, credentials,
`Content-Type: application/json` and `X-Tofler-CSRF: 1`.

Convex consumers call `mountConvexBffAuthRoutes` once. The SDK owns the route
table and action registration, while the Business supplies its public
environment key, BFF API origin and the same transport configuration registered
in BFF. Secrets and signing keys are not Business SDK configuration.

```ts
import { httpRouter } from 'convex/server';
import { mountConvexBffAuthRoutes } from '@tofler/bff-auth/convex/server';

const http = httpRouter();
mountConvexBffAuthRoutes(http, {
  bffBaseUrl: 'https://bff.example',
  environmentKey: 'cards-production',
  transport: {
    webOrigins: ['https://cards.example'],
    sessionAdapterBaseUrl: 'https://api.cards.example',
    defaultPostLoginPath: '/',
  },
});

export default http;
```

The adapter may be mounted directly on a generated Convex domain, a Convex
custom domain or behind a fixed same-site gateway. A gateway must remain opaque:
it forwards only these exact routes to one configured backend and never owns
cookie/session logic. Changing topology changes registered URLs, not this SDK
API.

## Browser and React bindings

Create one browser client per Business environment. It calls the registered
Business adapter origin with credentials and the BFF API with the short bearer
token. The token and active account remain in tab memory; optional local
storage contains only the last account ID and is always revalidated.

```ts
import { createBffAuthBrowserClient } from '@tofler/bff-auth/browser';

const auth = createBffAuthBrowserClient({
  environmentKey: 'cards-production',
  sessionAdapterBaseUrl: 'https://api.cards.example',
  bffBaseUrl: 'https://bff.example',
});
```

React applications place the client in `BffAuthProvider`, inspect the
discriminated session state through `useBffAuth`, and may use the minimal
accessible controls. Placement and styling remain application-owned.

```tsx
import {
  BffAccountSelector,
  BffAuthLink,
  BffAuthProvider,
  BffRequireAuth,
  BffSignOutButton,
} from '@tofler/bff-auth/react';

<BffAuthProvider client={auth}>
  <BffAuthLink intent="login">Log in</BffAuthLink>
  <BffAuthLink intent="signup">Sign up</BffAuthLink>
  <BffRequireAuth loadingFallback={<p>Checking session…</p>}>
    <ProtectedApplication />
  </BffRequireAuth>
  <BffAccountSelector />
  <BffSignOutButton />
</BffAuthProvider>;
```

`BffRequireAuth` waits for bootstrap before redirecting, preserves the full
same-app return path and marks the browser history entry so cancel/back does
not create a redirect loop. The intent controls central-page wording only;
provider selection and credential handling stay on the shared Tofler page.

Business defaults live in reviewed code, for example
`projects/example/customer-auth.defaults.ts`. They are composed at operator
preview/apply time with deployment URLs and stored as the effective BFF
snapshot. The SDK does not load that file at runtime.

The browser and React entries never import the server entry. New tabs obtain
their own context JWT; logout is broadcast across tabs, while account switches
remain tab-local.

`auth.renameAccount({ accountId, displayName })` renames the currently selected
workspace and refreshes its authoritative account summary. The shared BFF
requires live Owner membership in that account, rejects a different selected
account/environment and trims/limits names to 120 characters. This is a customer
workspace action, not a Business/operator configuration method.
The same-account refresh does not clear authentication or remount the app;
late responses cannot restore a context after switching accounts or signing out.

## Default product access

The server-only `createBffProductAccessClient().ensureDefaultAccess(context, definition)`
initializes a Business's code-owned default offer once per account. `context`
must carry the live customer `contextToken` and the environment-scoped backend
`serviceToken` already used for shared checkout. The bounded definition includes
an offer key/revision, flags, numeric limits and fixed unit grants. Do not accept
this definition or the credential from browser input.

BFF requires both credentials, derives account scope from the verified context,
and atomically returns any existing grant unchanged. Source `default` is not
payment evidence. Initialization does not write/reset usage buckets; repeated
calls cannot replenish consumption. The returned grant can reflect an upgrade
that won a race, so use its offer rather than the proposed default. Ordinary
access/balance/reservation requests do not send the service credential.

## Convex native authentication

Nest `BffConvexProvider` inside `BffAuthProvider`. It supplies the current
in-memory JWT to `ConvexProviderWithAuth`, honors Convex's forced refresh
requests, and remounts the auth boundary when the user or tab-local account
context changes. Routine renewal of the same context does not create a polling
loop or reset it.

```tsx
import { BffConvexProvider } from '@tofler/bff-auth/convex/client';

<BffAuthProvider client={auth}>
  <BffConvexProvider client={convex}>{children}</BffConvexProvider>
</BffAuthProvider>;
```

Each Business Convex deployment configures the exact BFF issuer, its own
environment audience and the public BFF JWKS endpoint:

```ts
// convex/auth.config.ts
import { createBffConvexAuthConfig } from '@tofler/bff-auth/convex/server';

export default createBffConvexAuthConfig({
  issuer: 'https://auth.example',
  environmentKey: 'cards-production',
  jwksUrl: 'https://bff-backend.example/v1/auth/jwks',
});
```

Convex verifies the JWT before functions receive an identity. Product
functions then use the account guard to validate BFF-specific claims and get a
typed account context. Browser-supplied user or account IDs must still be
matched with `requireBffConvexUserScope` or
`requireBffConvexAccountScope` before scoped data access.

```ts
export const currentContext = query({
  args: {},
  returns: contextValidator,
  handler: withBffAccountQuery(
    { issuer: 'https://auth.example', environmentKey: 'cards-production' },
    async (_ctx: QueryCtx, _args: Record<string, never>, auth) => ({
      userId: auth.userId,
      accountId: auth.accountId,
      role: auth.role,
    }),
  ),
});
```

Import `convex/client` only from React code and `convex/server` only from
Convex functions or auth configuration so React and server concerns remain in
separate bundles.

For a browser-called Convex HTTP action, pass the exact web origins and allowed
methods to `withBffAccountHttpAction`. The wrapper handles preflight and applies
the same CORS headers to success and recognized `401`/`403` responses, so each
Business does not duplicate security-sensitive CORS code.

## Shared privacy and optional product analytics

The existing public SDK exposes `@tofler/bff-auth/analytics` and
`@tofler/bff-auth/analytics/react`. Create one `createBusinessAnalytics` instance
for a Business on its own web origin; pass the stable Business key, reviewed
allowlisted event schemas, per-visit deduplication/start events if needed, and a
lazy capture adapter. `postHogPrivacyOptions` provides the standard restricted
EU PostHog client configuration. Keep each Business's environment validation,
public token fingerprint, exact origin and domain configuration local to that
Business. No optional interaction analytics SDK is loaded or detailed events sent before opt-in. Withdrawal
clears the visit and stops future events; privacy signals take precedence.
The existing per-Business choice key is preserved; old ephemeral visit formats
may start a fresh visit. Never use unbounded or raw text schemas for events.

Render `BusinessAnalyticsChoice` on public entry pages, supplying the controller
and product name, and `BusinessPolicyPage` and `BusinessAnalyticsDisclosure`
on the product's own privacy route. Import
`@tofler/bff-auth/analytics/styles.css` once; it provides common controls with
neutral defaults and overridable product theme variables. Optional purpose,
exclusions, category and detail text are reviewed product configuration, not
user content or provider metadata. Product-specific policy sections and navigation
links remain product-owned. See TableCards' thin wrappers for a real consumer
and the SDK analytics tests for a second Business fixture. Consent never crosses
product origins or storage namespaces. Neither the optional analytics pipeline
nor its visit identifier is used for basic aggregate traffic, which is a
separate existing monitoring report sourced from Cloudflare edge counts.

The optional `createPublicPageviewAnalytics` helper sends standard `$pageview` events only for explicitly allowlisted public paths, using a separate cookieless SDK client without stored client identifiers or profiles. The SDK-provided raw user agent and request IP are required hash inputs; PostHog discards them upon cookieless processing. It respects DNT/GPC and does not load without configuration. Enable stateless cookieless tracking in the matching PostHog project before using the helper; do not silently enable it in production.

`createOperationalErrorAnalytics` is a separate, optional-to-configure operational reporter independent of the product analytics consent choice. It listens for first-party uncaught runtime errors/rejections and accepts explicit allowlisted boundary codes. Only fixed categories, static bundled JavaScript frame locations, environment and Business are sent through the SDK's `captureException`. It never sends original exception text, private page URLs, user IDs, device IDs or customer data. Browser DNT/GPC remains respected; reports are deduplicated and bounded in memory. Keep the error client on a separately verified cookieless project configuration, and do not enable raw exception/console autocapture.
