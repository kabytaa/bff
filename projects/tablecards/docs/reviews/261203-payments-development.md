# TableCards payments development checkpoint

Updated: 2026-12-03.

The first development slice adds separate Sandbox checkout for a designated
test Owner. It covers one project-scoped Event Pass, an initial monthly
subscription, funded contiguous renewals, verified cancellation readback,
source-based product rights and scoped AI holds. The existing mock path remains
available to eligible accounts outside the Sandbox billing lane.

## Try the first Sandbox journey

The [TableCards development app](https://tablecards-dev.tofler.app) uses its
normal sign-in. Real Sandbox checkout requires a managed Paddle connection and
an opted-in synthetic workspace. Once those are configured:

1. As the Owner, create two active projects and open **Account settings**.
2. In **Paddle Sandbox**, select the first project and choose **Test Event Pass**.
   Review the quoted amount and terms. Accept once to hand off to Paddle.
3. Use a documented Paddle Sandbox test card in Paddle’s form. The return
   screen waits for verified funding before reporting access. Return to the app
   and confirm the selected project’s premium save and export work. The
   second project retains its previous access.
4. Verify the selected project starts with two AI batches. Exercise a
   development fixture batch and confirm one is consumed. Open the other
   project to check the balances remain independent.
5. In another fresh synthetic workspace, choose the monthly Sandbox fixture.
   Verify account-wide rights and record the next billing date. Clean up
   run-owned subscriptions in Paddle unless they are deliberate renewal fixtures.

For the ordinary regression, run `pnpm test:e2e:tablecards-hosted`.
The separate `pnpm exec nx run tablecards-e2e:e2e-paddle-sandbox` target uses
an explicit development-only opt-in and a private owner-scoped fixture manifest.
Its browser records omit provider screenshots, traces, and video. See the
[fixture preflight](../../e2e/playwright.paddle-sandbox.config.ts).

## Connection setup

Provision a separate Paddle Sandbox integration with transaction read/write,
subscription read, and only the catalog, notification and customer permissions
needed for fixture setup. The deployment needs the provider key, the exact
Sandbox connection identifier, the platform-only notification signing secret,
and an independent random handoff signing secret. The development customer-auth
Worker needs the public Sandbox client token. The defaults and live account are
independent. [Paddle API authentication](https://developer.paddle.com/api-reference/about/authentication/), [Paddle Sandbox](https://developer.paddle.com/sdks/sandbox/).

| Setting | Scope |
| --- | --- |
| `BFF_PADDLE_SANDBOX_CONNECTION` | Non-secret development connection key shared by fixture offer and customer bindings. |
| `BFF_PADDLE_SANDBOX_API_KEY` | Sandbox server API key in the BFF development secret store. |
| `BFF_PADDLE_SANDBOX_WEBHOOK_SECRET` | Signing secret for the exact development callback ending in `/v1/billing/webhooks/paddle-sandbox`. Configure the destination for **platform events**. |
| `BFF_PADDLE_SANDBOX_HANDOFF_SECRET` | Independently generated URL-safe random secret of at least 256 bits, in the BFF development secret store. |
| `VITE_PADDLE_CLIENT_TOKEN` | Sandbox publishable client token for the development customer-auth build. |

The platform destination subscribes to `transaction.completed`,
`transaction.payment_failed`, `transaction.canceled`,
`subscription.created`, `subscription.updated`, and `subscription.canceled`.
Use an approved Sandbox payment link on the development auth host. Publish
validated offer revisions through `paymentSetup:publishOffer`, and opt in the
exact synthetic account through `paymentSetup:optInSandboxAccount`.
`paymentSetup:inspectSandboxAccount` provides operator-only order, payment and
coverage readback. `paymentSetup:closeSandboxIntake` closes new checkout while
keeping already earned rights and verified reconciliation reachable.

For an interrupted dispatch, locate the existing transaction in the Sandbox
dashboard and use the operator-authorized
`paymentReconciliation:recoverInterruptedCheckout` action. It checks the
matched dispatch identity, binding, time window, exact terms and provider
status. Recovery uses the existing transaction. Leave ambiguous candidates in
review and investigate their provider evidence.

## Acceptance status

Fixture coverage includes rejected or stale consent, revoked sessions, exact
project scope, invalid signatures, repeated delivery, mismatched funds, renewal
allocation, cancellation cutoff, benefit expiry, reserve and settle, and the
export and AI publication checks. Desktop Chromium and phone WebKit exercised
the real checkout UI with local response fixtures. The deployment and hosted
verification results belong in the PR and this review.

On December 3, `pnpm check` passed and both Convex development deployments
reported release `5e358aad3b8f4292d1181abc5497477621e9977f`. Development
anonymous order availability returned 401 and the disabled Sandbox event ingress
returned 403 for an unsigned request. The checkout and TableCards development
Worker assets built and passed Wrangler's dry run.

The Cloudflare Wrangler OAuth session expired, and the connected Cloudflare app
also returned a reauthentication error. The updated frontend assets await a
renewed development deployment connection. The existing hosted TableCards
frontend can exercise its compatibility paths against the updated backends.
The [development changes](https://github.com/kabytaa/bff/pull/3) are under draft
review.

The managed Paddle Sandbox connection has not been configured. Its dedicated
browser test stopped during preflight before contacting Paddle. Actual
Paddle checkout, native provider renewal and live Sandbox timing remain
unverified. Same-subscription changes and deferred attribution, promotions and
paid add-on configuration, operator refunds/disputes, failed-renewal recovery,
isolated test purchases for an already-paid account, and the physical
conversation and naming changes remain follow-up implementation phases.
