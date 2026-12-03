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

The original managed key was recovered from the private server store and
validated against the Sandbox API. A development-only connection, five
synthetic price fixtures and a platform webhook destination are configured.
Amounts on those fixtures support verification and do not change TableCards'
public offers. TableCards owns offer revisions, selection, quantities and
eligibility. This implementation binds the approved lines to Paddle price
IDs. Paddle also supports inline prices and products for custom transactions
and subscription items. [Paddle non-catalog pricing](https://developer.paddle.com/build/transactions/bill-create-custom-items-prices-products/).

The browser test can load the compiled TableCards and shared billing bundles
in an isolated browser while keeping the development sign-in, Convex services,
and hosted Paddle checkout real. This verifies app and provider behavior even
while the Cloudflare deployment connection is unavailable. The published
development Workers still serve the prior build until that connection is
restored.

## Genuine Sandbox browser checks

The designated synthetic Event Pass buyer completed Paddle checkout. BFF
verified collection through its signed platform webhook and transaction
lookup. Back in the real TableCards editor, the buyer selected and saved a
premium design on the funded project.

A separate synthetic Planner Pro buyer completed the monthly checkout.
Verified lookup confirmed collection, and the same workspace showed Planner Pro
and ten funded AI batches. The initial payment and active subscription are
verified. Its automatic renewal is pending the native provider cycle.

These proofs used compiled application assets in an isolated browser. The
narrated recordings show the real app and provider screens. They cover
test-card entry during payment.

## Refund approval and payment evidence

An authorized operator proposes a partial refund against a specific Sandbox
payment and Paddle line. Approval confirms the immutable payment, line,
currency and amount before the service reserves one dispatch slot on the
payment. The approval and result live in `accountOperations`. Paddle
adjustment IDs, execution state and verified adjustment observations live on
`accountPayments`. The two records link through the same payment and
operation.

The Sandbox service refreshes Paddle's transaction and adjustment history
before a write. It requires a fully cash-funded payment and a history that
contains previously observed adjustments. Pending, ambiguous or disputed
refund capacity requires resolution. An ambiguous dispatch can be reconciled
using `billingPayments:refreshPartialRefund`, which observes provider
state without submitting another request. A signed adjustment webhook
updates evidence only after a provider lookup. Refund and dispute events do
not independently change product access.
