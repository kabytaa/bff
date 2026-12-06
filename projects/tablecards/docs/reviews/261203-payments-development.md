# TableCards payments development checkpoint

Updated: 2026-12-04.

TableCards development uses one customer-facing checkout. BFF supplies the
available offers and chooses a payment route using the authenticated account.
The shared payment page explains how to pay and discloses test mode where
applicable. The implementation covers a project-scoped Event Pass, monthly
subscriptions, funded contiguous renewals, verified cancellation readback,
source-based product rights and scoped AI holds.

## December 4 development deployment and reset

Andrew requested that the latest candidate run in TableCards development with
only configuration retained. Draft PR #3's `fc9f995` passed CI. The development
Workers at `tablecards-dev.tofler.app` and `auth-dev.tofler.app` serve the exact
built assets. Both Convex development backends identify the candidate as
`dev-fc9f995198aa`.

The reset removed 933 TableCards development accounts, their sessions and
business-scoped records, and all 2,682 rows and 1,047 files in the dedicated
TableCards application database. The shared BFF check found zero TableCards
rows across the reset tables and preserved the two business configurations,
five offer configurations, three discount configurations and other Business
record counts. One shared auth principal was retained because another Business
still references it. Temporary reset functions were removed after verification.

Paddle confirmed cancellation of all three linked Sandbox subscriptions, and
the pending TableCards subscription change was canceled. The previous January 3
fixture can no longer prove native renewal. The advanced-clock tests remain
valid, and the next native renewal check needs a new fixture.

Three hosted Playwright smoke tests passed. They covered mobile and desktop
creator layouts and the print-test PDF without creating any accounts or
projects. The developer build still uses the Sandbox checkout policy.

### Event Pass confirmation on return to TableCards

A genuine development Event Pass purchase produced one collected payment and
one fulfilled order. BFF processed Paddle's signed `transaction.completed`
event and verified the transaction through Paddle's API. The selected project
received its 90-day access, 500-card limit and two AI batches. Account showed
Free because the pass applies to the selected project.

Account now shows the active Event Pass, its project link and its card limit
when verified project access is available for the Free workspace's active
project. The project editor identifies its Event Pass as well. A return URL
alone cannot show the pass as active.

The focused Account tests and web type and lint checks passed. Desktop Chromium
and iPhone 13 WebKit exercised the compiled app with synthetic verified access,
compared with the exact `fc9f995` baseline. The Owner saw the pass and card limit,
opened its project from Account and saw the editor notice. A Free fixture
without an Event Pass showed neither notice. Browser requests used fixtures for
authenticated data and did not open a second Paddle checkout.

Web-only development deployment `5deddb37705d4f97b214678786770d37` serves the
verified bundle. The hosted Account and project routes and their three affected
JavaScript assets matched the tested build byte for byte. All three hosted
public smoke tests passed for the phone and desktop creator and print-test PDF.

### Event Pass production follow-up

[PR #4](https://github.com/kabytaa/bff/pull/4) deployed as
`0234b1eeb64ce5079054f0ae2bcd86b125682443`. At that checkpoint, live metadata
matched the release commit and all 14 public production browser checks passed
on desktop Chromium and mobile WebKit. The authenticated Event Pass
confirmation had already passed on development with synthetic access.
[Production workflow](https://github.com/kabytaa/bff/actions/runs/47424146229).

## December 4 Live candidate

The current branch prepares Live through the shared BFF checkout. The first
customer quote admits an authenticated workspace Owner, reads the billing
country and postal code when required, verifies the Paddle customer and
address, then pins the exact terms. A checkout attempt preserves the Free
opening balance and consumed usage. Paddle callbacks and status readback use the
same mode-scoped order, payment and benefit checks. The production auth build
without a client token continues to serve the no-charge preview.

Local evidence used synthetic identities and intercepted provider responses.
The desktop and phone browser runs opened the bound Live transaction in the
built payment screen. The advanced-clock tests exercised Sandbox and Live
signed callbacks for a failed renewal, retry and redelivery. The forged route
or wrong-secret callback was denied before provider readback. The Live Event
Pass test applied one source grant to the selected project after duplicate
delivery. The stop-renewal test verifies an ambiguous provider response never
dispatches twice and preserves access through the paid date. The signed
first-quote test also proved that an invalid offer does not contact Paddle and
that a rejected provider quote does not activate the workspace's billing.

Repository formatting, lint, dependency boundaries, type checking, unit and
integration suites, builds, production bundle assertions, secret scanning and
local Playwright suites passed. The Live-token build was checked with a
synthetic client token.

Live provider credentials, activation, real payment and deployed smoke tests
were outside this preparation. At this checkpoint the Sandbox fixture was due January 3 at 20:28 UTC. The later development reset canceled it. Live discount configuration supports eligible
one-time and first-bill promotions, plus in-app returning-account offers. The
recurring promotion, optional cap and automated promotion email still have the
gaps recorded in the [schema review](../../../../docs/architecture/261203-payments-development-schema-review.md#task-7-development-promotion-additions).

## Try the development journeys

Use normal sign-in on the [TableCards development app](https://tablecards-dev.tofler.app).
Sign in to an opted-in development workspace as its Owner. The shared payment
page shows when to use a test card. [Paddle’s Sandbox test cards](https://developer.paddle.com/sdks/sandbox/).
Use synthetic workspaces for automated checks.

1. Save an event project. In **Account → Checkout**, select **Event Pass**,
   choose that project, and enter `EVENT50`. Select **Review Event Pass** and verify the savings
   on the quote and in Paddle. After the verified return, save a premium
   design in that project.
2. Start Planner Pro from a separate eligible workspace. After payment,
   note the AI balance. Enter `AI50` and review **AI credit pack**. Verify
   the prepaid credits add five batches while Planner Pro remains active.
3. Review a switch to Studio with two extra seats. Compare **Due now** with
   **Next bill on** before confirming. The account should show seven seats
   with the same renewal date after verification. Review a reduction to
   zero extra seats and confirm it for renewal. The seven current seats
   remain available through the paid period. Confirm a subsequent increase to
   eight and verify that it supersedes the pending reduction.
4. As an eligible Studio Admin, open **Replace payment method**. Verify the
   zero-charge notice, complete the Paddle Sandbox form, and confirm the next
   billing date and current access are unchanged.

Each example uses isolated test data and the Sandbox connection. Keep a
dedicated monthly fixture when collecting actual renewal evidence.

For the ordinary regression, run `pnpm test:e2e:tablecards-hosted`.
The separate `pnpm exec nx run tablecards-e2e:e2e-paddle-sandbox` target uses
an explicit development-only opt-in and a private owner-scoped fixture manifest.
Use the optional `cardScenario` value `decline_then_pay` or `authenticate` for
a fresh Event Pass fixture, with a separate synthetic workspace and project
pair for each case.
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

Cloudflare authentication blocked development frontend publication on December
3. After reconnection on December 4, both development Workers published
`ffd6927`. The release matched the staged HTML, account bundle and Sandbox
content security policy. The [development changes](https://github.com/kabytaa/bff/pull/3)
are under draft review.

The original managed key was recovered from the private server store and
validated against the Sandbox API. A development-only connection, five
synthetic price fixtures and a platform webhook destination are configured.
Amounts on those fixtures support verification and leave TableCards' public
offers intact. `offerConfigs` holds the versioned TableCards offer, including
the available items, quantities, terms and benefits. TableCards evaluates
discount eligibility at quote time. The adapter uses reusable Paddle price IDs
to verify approved lines at checkout, subscription update and settlement. One
base price supports many seat quantities and promotions. Paddle also accepts
inline prices and products for custom transactions and subscription items.
[Paddle non-catalog pricing](https://developer.paddle.com/build/transactions/bill-create-custom-items-prices-products/).

A read-only Paddle Sandbox preview confirmed two fully inline cases. The
one-time quote priced ten extras at $2 and two at $4 for $28 before tax.
The monthly quote priced a $20 plan and two $3 seats for $26 before tax.
Both requests supplied their own products and prices. This evidence covers
provider preview. The shipped adapter still verifies reusable price IDs.

The December 3 browser tests loaded the compiled TableCards and shared billing
bundles locally while using hosted development sign-in, Convex and Paddle
Sandbox. The December 4 browser tests loaded the assets from the published
development domains.

## Genuine Sandbox browser checks

The December 3 checks below used locally loaded app assets with hosted
development services. On December 4, phone WebKit verified the fully published
journey. The ordinary owner saw a neutral checkout notice that cleared on
return to Account. A separate opted-in synthetic workspace completed Event
Pass with `EVENT50` at $2.72 including test tax, received signed webhook and
provider lookup verification, and saved a funded premium design.

| Journey | Verified result |
| --- | --- |
| Event Pass | Paddle collected $5.44 including test tax. The signed platform event and transaction lookup verified payment. The selected project saved a premium design. |
| Planner Pro | Paddle collected $9.80 including test tax and activated the monthly subscription. TableCards showed account-wide Planner Pro access and ten AI batches. |
| Public promotion | Event Pass showed $2.50 savings and a $2.72 total. Paddle collected the same amount, and the funded project saved a premium design. |
| Account-bound private link | Planner Pro showed 50% off the first bill, with ordinary pricing described for the next renewal. Paddle collected $4.90 and TableCards showed the subscription. |
| Prepaid AI pack | Paddle collected $2.18. After a product-access fix, reopening the same paid account showed fifteen batches and the existing Planner Pro plan. No second pack was purchased. |
| Studio upgrade | A prorated $17.41 Sandbox payment upgraded the existing subscription to Studio with two extra seats. TableCards showed seven seats and the updated AI balance. The native subscription ID and January 3 renewal date stayed the same. |
| Scheduled seat reduction | Scheduling removal of the two extra seats left current capacity at seven. The next-bill quote showed zero due now, and the payment count stayed unchanged. |
| Upgrade after a scheduled reduction | Previewing eight seats left the scheduled reduction intact. Confirming the verified increase replaced it, and TableCards showed eight seats on the same subscription and renewal date. |
| Partial refund | One $1 adjustment against the original Event Pass payment reached Paddle’s approved state. BFF linked the successful operator operation to the adjustment on that payment and retained the fulfilled order. |
| Studio Admin card replacement | A Studio Admin selected the paid workspace, confirmed the zero-charge notice, and completed Paddle’s Sandbox form. The form showed no existing card or payment history. The original orders, payments, renewal and access revision matched before and after. |
| Phone-sized WebKit | In the 390-pixel viewport, a new development Owner completed a genuine Event Pass payment and saved the funded project’s premium design. The authenticated promo-code controls also fit the viewport. |
| Decline and retry | Paddle declined the first test card. Server readback showed a single unfulfilled order and no collected payment. A valid test card paid the same order, and the funded project saved a premium design. |
| Card authentication | Paddle Sandbox opened its authentication challenge. Approving it completed collection and the selected project saved a premium design. |
| Cancellation at period end | A dedicated Planner Pro subscription received a Sandbox provider cancellation scheduled at its paid-through date. BFF recorded the scheduled cancellation and cleared the future renewal with one original payment. The app retained Planner Pro and saved another premium design before cutoff. |

The retained synthetic monthly subscription was active in the December 4
operator readback. Its paid-through date and next billing date match at
2027-01-03 20:28 UTC. No renewal order exists yet. The initial automatic-renewal
fixture is waiting for its provider cycle. Moving the provider date separately
would no longer test renewal at the verified paid-through boundary.
Scheduled execution at renewal, exact automatic renewal funding, recurring
three-month promotions, and payment recovery authority still have separate
proof obligations. The public and private promotion tests above use
single-order or first-bill discounts. Provider-dependent cap shapes remain
gated. The recorded browser journeys cover test-card entry.

## Renewal rehearsal with an advanced clock

The December 4 BFF integration test advances the application clock to the next
monthly cutoff. It sends signed test events through the billing webhook and
supplies local provider readback fixtures. The failure establishes a recovery
deadline while the original AI allowance expires. A successful retry on the
same provider transaction clears the failure and creates one renewal order,
one collection and one funded allowance. Redelivery with another notification
ID preserves all of those records. The test only makes mocked reads. The
retained Sandbox subscription stays on its January 3 schedule.

The rehearsal verifies BFF behavior before the billing date. Genuine Sandbox
collection at the original monthly boundary and a native past-due recovery
remain unobserved. [Executable rehearsal](../../../../platform/bff/service/convex/paymentCheckout.test.ts), [Paddle billing dates](https://developer.paddle.com/build/subscriptions/change-billing-dates/).

## Signed Sandbox redelivery

On December 4, Paddle replayed the delivered completion event for the synthetic
Event Pass purchase to the existing development platform webhook. The replay
kept the event ID and changed only the notification ID. The deployed receiver
returned HTTP 409 because it compared the hash of the whole signed body. The
scoped account readback still showed one fulfilled order, one collected payment
with one allocation, and the same access revision.

The fix keeps byte-exact signature verification and the first body hash as
evidence. Duplicate delivery compares the retained event type, provider object
and occurrence time. Valid redelivery returns the original receipt. A change to
those facts still returns HTTP 409. The test exercises signed delivery through
the HTTP route with and without a promo, and verifies that the accepted replay
does not look up or settle the completed payment again.
[Paddle redelivery contract](https://developer.paddle.com/api-reference/notifications/replay-notification/).

After `pnpm check` and an independent Astra recheck passed, BFF development
published `dev-payments-261204-a2371000ba7e`. Paddle redelivered the genuine
event again and recorded HTTP 204. The original order, payment allocation and
access revision matched the before snapshot. No new checkout or charge was
started. The release includes the verified adjustment-case logic below and
requires no schema change. Production and the frontend deployments were
untouched.

The local TableCards candidate also uses neutral return text and shows the
workspace's verified current offer. Both desktop Chromium and phone WebKit
completed the no-charge cancel and upgrade paths against the development
services. The 144 TableCards web tests passed, including a direct visit with a
legacy success parameter on a Free workspace.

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

Verified provider-originated refunds, chargebacks and reversals open or update
one internal support case per payment where Operator Work and the verified
account contact are available. Each note records the verified provider status,
adjustment reference and observation time. Evidence is retained even when a
case cannot be opened. An exact match to an approved, dispatched refund is
bound to its operator operation atomically. A provider reversal still reaches
the case and updates that operation. Case creation runs no bot, customer email,
refund, restriction or benefit action. Deterministic tests cover replay,
out-of-order evidence, competing provider adjustment IDs, exact refund matching
and cross-account denial. Actual Paddle dispute and reversal delivery are
unverified.

On the updated development service, a separate synthetic Event Pass fixture
received one provider-originated Sandbox refund. Paddle delivered the genuine
`adjustment.created` notification while the refund awaited approval. The
operator readback showed a single linked case with internal notes, no draft or
delivery, the same collected payment and the same access revision.
The later provider approval reached that same case with an approved note. The
case still had zero mail deliveries, the original payment and the same access
revision.

## Cancellation status readback

Both development backends published `dev-cancellation-status-261204-8da98e2c9fee`
after `pnpm check` passed. The Account candidate read the status from the
development services. Desktop Chromium and phone WebKit each showed the verified
cancellation date alongside the current Planner Pro access, including after
reload. The provider-scheduled fixture still has exactly one collected payment.
The focused lifecycle test proved that the paid period cuts off without
failed-renewal grace on ordinary cancellation. Legacy clients receive the
previous response shape. TableCards also accepts the existing recovery deadline
field, so the authenticated renewal screen can display that deadline.

The Account frontend was verified from the local candidate. The owner command
to initiate cancellation remains open pending approval of the [optional
subscription claim](../../../../docs/architecture/261203-payments-development-schema-review.md#proposed-owner-initiated-stop-renewal).
The separate monthly renewal fixture was rechecked and remains active with zero
renewal orders before January 3.

## Payment-method replacement

One bounded `accountSubscriptions.paymentMethodReplacement` record holds the
current authorized claim, verified provider transaction reference and outcome.
It is optional for existing subscriptions. The change needs no historical
backfill or fixture reset. Authorization checks the authoritative account
membership and current subscription. The customer sees the zero-charge notice
and confirms before any replacement is allocated. A fresh confirmation from
the same eligible session can recover a previously bound zero-charge form.
An ambiguous allocation waits for review. The handoff does not give access to
stored card details or payment history. A development Admin session now uses
the workspace's effective Studio benefits, including the restricted recovery
case after coverage expires.

## Hosted migration and regression

All 145 legacy TableCards development conversations migrated. The readback
found 427 native message rows at the end of the cutover and no remaining
legacy conversations in the scope.

The native membership writer is active for TableCards development. The
staged and active fingerprints matched across 876 membership rows. The
migration retained 47 legacy references to deleted members as historical
evidence. The hosted team journey passed invitation acceptance, promotion,
ownership transfer and removal after activation. A previously authenticated
paid workspace retained access. [Membership cutover](../../../../docs/architecture/261203-account-membership-cutover.md).

The compatibility suite passed 37 cases on its first pass and skipped the
two opt-in live-AI cases. The desktop focus case and longer mobile team
journey both passed on focused recheck after synchronizing keyboard input
with route focus and giving the multi-user journey more time.

The December 4 rerun passed all 39 hosted desktop and phone cases after the
legacy checkout test clicked the visible Review action and checked the current
offer. The two opt-in live-AI cases were skipped. The suite used the published
frontends and the BFF development release during rollout.

Both hosted development Convex services reported `24bf7ae` for the Admin,
decline/retry and authentication browser checks. Repository validation passed
for that deployed revision. [GitHub validation](https://github.com/kabytaa/bff/actions/runs/47207474074).

### Unified checkout rollout

Development release `e67f049` published the shared payment and TableCards
frontends and the TableCards backend. The hosted web assets matched the exact
build, and TableCards backend health reported that revision. TableCards sends
the selected offer, project and optional promotion to BFF. BFF verifies
eligibility and chooses the route. Each successful handoff uses the configured
shared checkout origin.

- On 390-pixel mobile WebKit, the Event Pass link preselected the offer in the
  standard **Checkout** section. `EVENT50` showed $2.50 savings and a $2.72
  total including test tax. The shared quote disclosed test mode. Paddle
  collected the test payment, BFF verified fulfillment, and the same project
  saved a premium design.
- Hosted desktop Chromium and phone WebKit verified the no-charge route through
  the same TableCards controls. The designated Owner completed checkout and
  retained Studio access after designation was removed. An ordinary workspace
  received a neutral notice only when opening a paid-offer link.
- Authenticated reads on separate synthetic paid workspaces verified that an
  Owner sees **Subscription** and **Payment method**, and an eligible Admin
  sees **Replace payment method**.
- The hosted Event Pass, Planner Pro and Studio user stories passed on
  desktop Chromium and mobile WebKit. The mobile Planner Pro test passed on
  focused recheck using the editor's visible **Review and export** action.
- The TableCards web suite passed 138 tests. The TableCards backend passed 102,
  the shared SDK server passed 28, and customer-auth passed 17. TypeScript,
  affected lint and development builds passed.

## Sandbox renewal failure notice fixture

The development fixture uses
`BFF_PADDLE_SANDBOX_RENEWAL_NOTICE_MODE=capture` with the development auth
issuer and the matching TableCards Sandbox connection. Use a synthetic test
workspace with Sandbox billing and a current test Owner whose verified
address ends in `.invalid`. Simulate the Sandbox payment failure for the
renewal period that starts at the end of the paid coverage. The notice is
captured at or after that boundary for inspection in the failure record.
Repeated failures for the same paid period keep the original deadline and
produce at most one notice. The fixture checks that capture makes no email call.
[Renewal capture regression](../../../../platform/bff/service/convex/paymentSubscriptionChanges.test.ts),
[capture guards](../../../../platform/bff/service/convex/paymentSubscriptions.ts).
