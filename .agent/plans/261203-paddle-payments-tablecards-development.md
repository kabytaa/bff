# Feature: Shared Paddle billing and TableCards development acceptance

> **Status**: Implementation in progress
> **Created**: 2026-12-03
> **Last updated**: 2026-12-04
> **Repository baseline**: `33f411732739574dfd809d1f1baafeeba947359e`
> **Source brainstorm**: [Shared payments with Paddle](../brainstorms/261015-paddle-payments.md#current-proposed-erd-and-contract--2026-10-24), accepted for planning on 2026-12-03.
>
> Andrew authorized unattended implementation, development schema changes and development fixture resets, full scenario validation, a PR, a hands-on development environment and a recorded walkthrough on 2026-12-03. The [first physical schema review](../../docs/architecture/261203-payments-development-schema-review.md) records the additive compatibility boundary. Production is outside this delivery.

## Prelaunch data decision

On December 4, Andrew confirmed that replaceable
TableCards test data can be reset and reseeded. Use fresh synthetic records for
prelaunch acceptance where practical and skip historical backfill for that
disposable scope. Keep reset selection within the TableCards environment and
the designated test data. Preserve shared Business setup and data from other
Businesses. Retain the January 3 Sandbox renewal fixture until its acceptance
check and reconcile any provider subscriptions before resetting their linked
fixtures. This is a release data strategy. A reset is run when a specific test
or deployment needs it.

Andrew confirmed that the prelaunch TableCards support inbox should start
empty. Its old test conversations and their linked test records are disposable
and do not need a format conversion. Scope the release reset to the TableCards
support records before activating the new inbox. Verify fresh support case
creation and leave shared environment settings and provider routing in place.

**Later December 4 development reset.** Andrew requested an empty TableCards
development environment, preserving configuration. The reset superseded the
January 3 fixture-retention decision for development. The three linked Paddle
Sandbox subscriptions were canceled before their BFF records were removed.
Use a new fixture for native renewal evidence. The reset leaves Example
development records and the retained configurations in place.
[Verification](../../projects/tablecards/docs/reviews/261203-payments-development.md#december-4-development-deployment-and-reset).

**Later December 4 production reset.** Andrew authorized the TableCards
no-charge production release and a fresh production data set. The production
inventory showed one operator-owned workspace, one project, four old
conversations and zero payment or subscription records. The scoped reset
removed 32 TableCards BFF rows, one attachment, and two dedicated application
rows. Verification found zero scoped rows and files and unchanged Example
records and business configuration. No migration or backfill was needed.
[Production workflow](https://github.com/kabytaa/bff/actions/runs/47376999698).

## Repository context snapshot

The December 3 handoff points to owner-private Billing Atlas v13 and the accepted policy record. The Atlas has 22 logical nodes and fictional records. The production baseline at `b260092` is a no-charge preview with test-user checkout and Operator work. The working tree includes uncommitted brainstorm, research and product-documentation changes at the stated Git baseline. The running service has mock checkout, authoritative access grants and unit reservations. It has no implemented Paddle payment workflow. The October 24 provider-only test proved selected sandbox operations and removed its temporary configuration. Its credential was supplied for that bounded proof.

## Feature description

**Type:** New capability, with staged migrations. **Complexity:** High. Verified payments must drive account access exactly once across asynchronous provider traffic, two databases and existing entitlement/support workflows.

**User story.** A TableCards workspace Owner can see the configured price and terms, buy an Event Pass or a subscription, and see the resulting access in TableCards. A designated testing Owner can exercise sandbox payment and mock separately. An authorized operator can explain and recover a purchase or refund from durable evidence.

**Outcome.** The shared BFF owns offers, quotes, verified payment history and benefit accounting. TableCards owns product presentation and applies its actual limits. Complete means the whole scenario matrix is covered at the right test layer **and an authenticated TableCards development checkout completes through Paddle Sandbox and unlocks actual product behavior**. This implementation target ends at hosted development. Live activation is a separate release decision.

## Scope and implementation decisions

| Area | Selected approach and trade-off |
| --- | --- |
| Offers and shared billing page | One logical `offerKey` per Business environment with immutable revisions, embedded priced items/benefits and validated provider bindings. The shared BFF-hosted page displays offers, accepted terms, quote/status and counters. TableCards provides a guarded launch/return and enforces project, design and export rights. Paddle handles card entry. Versioned CLI configuration supports repeatable publishing. |
| Orders, funding and authority | An order freezes the selected server-side revisions, quantities, terms, material price/tax/currency basis and consent. Embed bounded checkout state. Persist an exact provider binding before opening checkout. Server confirmation controls fulfillment. Record `transaction` and adjustment identity separately from attempts, transport events, access effects and operator decisions. Maintain an auditable payment-to-order allocation when one collection settles multiple orders. |
| Subscription changes | One effective recurring plan. Use one desired-configuration preview/update path for same-interval plan and seat changes. Preserve the subscription and renewal anchor. Show due-now, future amount/date and payable vs deferred status. A pure decrease is scheduled only if current use fits. A verified accepted upgrade replaces the saved downgrade. Preview, decline, unknown or stale events preserve it. Check again at effectiveness. If usage later exceeds an unavoidable lower seat limit, preserve member/data records and use the accepted restriction and recovery policy. Required immediate remedies go through the reviewed exception path. |
| Benefits and coverage | Sum numeric grants by account, context, stable capability, matching scope and validity. Apply Free only as fallback. Event Pass binds one event for 90 days. Subscription-included allowances expire with their funded occurrence. Preserve usage and holds on seat-only changes. For a real positive allowance increase, grant the remaining-time share rounded up once per accepted change. Independent packs retain their own expiry and consumption policy. `accountBenefitSummary` is rebuildable. Source balances, never the summary, authorize reservations. |
| Lifecycle and remedies | Provider initiates renewals. Keep previously verified paid-through rights until their coverage ends. A confirmed failed enabled renewal starts the configured recovery grace at coverage end (default three days). At most one BFF notice per failure episode under the configured notification policy. No next-period units until verified funding. Ordinary cancellation ends at coverage cutoff without failure grace. Record provider refund/dispute/reversal facts, correlate support once and use explicit approved remedies. Preserve customer data. Refund and support states alone confer no authority to revoke benefits, return extra money or cancel the plan. |
| Promotions | Public/private codes and links, server-checked account issuance, never-paid eligibility, configurable reuse, one accepted promotion per quote. Carry original redemption through eligible changes and renewals without restarting its clock. Optional money cap belongs to a redemption per billing period for subscriptions. In a one-time quote, the separate quantity example prices 10 units at $2 and 2 at $4 for $28. That example does not select shared quantity accounting across purchases. Validate supported offer configurations before publishing. Exercise the narrow never-paid activation rule in development with safe delivery capture and return presentation. |
| Account and operator roles | Owner manages purchases and subscription. Admin's scoped payment-method replacement requires scoped provider entry, no access to the existing card/history, and any collection consequence disclosed before confirmation. Ownership transfer preserves billing with a warning. Customer roles cannot cross Business/account boundaries. Operators approve exact financial actions separately from exact substantive Send. The bot can propose supported actions. Executing domains own recovery and financial evidence. |
| Testing contexts | Mock, signed simulator and verified Paddle Sandbox platform traffic remain distinguishable. Use the same logical billing collections with trusted environment, provider and context provenance. Sandbox-funded benefits are legitimate for the designated development account. Analytics and provider references label them as sandbox and exclude them from live revenue. The paid-account mock proposal below is gated independently. |

**Commercial and scope boundary.** Use the four accepted TableCards offers and current public prices as reference data. Adjustable Studio seat rates/bounds, AI pack price/expiry/spending priority, actual private packages and campaign delays/eligibility are sandbox fixture settings until approved commercially. Use test credit packs and seat quantities to prove shared capability. Keep annual/per-person tiers, Stripe, gift cards, general postpaid/wallet accounting, automated dispute remedies, campaign-builder UI and unapproved email marketing outside this delivery. Preserve the accepted no-charge preview and support workflows during migration.

## Required reading and code map

| Existing file / integration | Implementation cue |
| --- | --- |
| `platform/bff/service/convex/http.ts:154`, `platform/bff/service/convex/lib/checkoutHttp.ts:32` and `platform/bff/service/convex/checkouts.ts:105` | Existing `/v1/checkouts` is the mock handoff even though its contract admits the word Paddle. Add separate authenticated billing/order/confirmation ingress. Preserve compatibility for the legacy mock. Never call its client-completion path to settle a paid order. |
| `platform/bff/service/convex/productAccess.ts:67`, `platform/bff/service/convex/checkoutServiceAuth.ts:29`, `platform/bff/service/convex/lib/authorization.ts:80` | Resolve actual environment, account, identity and current membership server-side. Recheck mutable authority at consent, execution, fulfillment where needed, and recovery. Operator identity has its own boundary. |
| `platform/bff/service/convex/schema.ts:32`, `:458`, `:545`, `:563`, `:589` and `platform/bff/service/convex/unitLedger.ts:232` | Actual environment, grant, bucket, hold and membership storage. Single-source balances and transactional claim/commit/release/expiry are the starting point. |
| `platform/bff/service/convex/operations.ts:605`, `:790`, `platform/bff/service/convex/operationsState.ts:748`, `:1092`, `:1469` and `platform/bff/service/convex/operationsMail.ts:21` | Draft identity/fingerprint, customer-safe projection, bot stale/attempt guards and durable mail delivery. Preserve execution/approval/delivery distinctions. |
| `platform/bff/libs/contracts/src/checkout.ts`, `platform/bff/libs/sdk/typescript/src/server/checkout.ts`, `platform/bff/customer-auth/src/main.tsx:12` and `platform/bff/customer-auth/src/checkout.tsx` | Extend existing typed shared boundaries and host a reusable billing route on the customer-auth surface. An order reference alone conveys no customer authority. Add a scoped exchange where required. |
| `projects/tablecards/backend/convex/productAccess.ts:307`, `projects/tablecards/backend/convex/ai.ts:300`, `projects/tablecards/backend/convex/exports.ts:86` and `projects/tablecards/workloads/web/src/pages/account-page.tsx:72` | Existing server-side entitlements and browser launch flow. Replace provider return flags as authority with account-scoped server readback. Verify saves, exports, AI debit and membership behavior in the actual separate backend. |
| `tools/bff-operator/src/cli.ts`, `tools/bff-operator/src/customerAuthConfiguration.ts` and `tools/bff-operator/src/supportOperations.ts` | Configuration previews, validated CLI mutation, explicit approvals and durable readback patterns. |
| `platform/bff/service/convex/checkouts.test.ts`, `platform/bff/service/convex/productAccess.test.ts`, `platform/bff/service/convex/operationsRuntime.test.ts`, `projects/tablecards/backend/convex/productAccess.test.ts` and `projects/tablecards/e2e/src/support/hosted.ts` | Use Convex HTTP and multi-identity fixtures, fake clocks, bounded provider stubs and hosted authenticated test users. Use the TableCards test-user Playwright configuration for browser and privacy defaults. |

Internal references: [current decisions and remaining work](../brainstorms/261015-paddle-payments.md#reconciled-open-questions--2026-10-25), [TableCards product promises](../../projects/tablecards/docs/product.md#offers-and-working-prices), [Build 4](../../docs/factory/mvp-delivery-plan.md#build-4--payments), [billing correctness and migration](../../docs/architecture/adr/0001-convex-first-bff-stack.md#billing-correctness), [implemented storage](../../docs/architecture/shared-bff-data-model.md), [October Sandbox evidence](../../docs/research/261015-paddle-payments.md#latest-evidence-bounded-sandbox-proof--2026-10-24), [development operations](../../projects/tablecards/docs/operations.md#development-providers) and [provider credential guidance](../../docs/operations/provider-accounts-and-secrets.md).

Official provider references rechecked December 3:

- [Sandbox setup](https://developer.paddle.com/sdks/sandbox/) and [server transaction checkout](https://developer.paddle.com/build/transactions/pass-transaction-checkout/) for separate credentials, test cards and transaction-ID handoff. [Editable checkout items](https://developer.paddle.com/build/checkout/pass-update-checkout-items/) explains why local binding and final line validation remain essential.
- [Webhook signatures](https://developer.paddle.com/webhooks/about/signature-verification/), [at-least-once delivery](https://developer.paddle.com/webhooks/about/how-webhooks-work/) and [webhook simulator](https://developer.paddle.com/webhooks/simulator/) for raw-body validation, event identity, out-of-order observations and simulation isolation.
- [Update preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/), [proration modes](https://developer.paddle.com/concepts/subscriptions/proration/) and [discount schema](https://developer.paddle.com/api-reference/discounts/create-discount/) for exact quote totals, native deferral, cutoff and the lack of a documented capped-percentage field in that schema.
- [Adjustments](https://developer.paddle.com/api-reference/adjustments/create-adjustment/) for pending approvals, distinct partial refund identities and authoritative financial outcomes.

The codebase uses TypeScript, Convex, Nx, Vitest/convex-test and Playwright. Follow the current repository lockfile. New files named below are proposed targets. Existing relative files and commands are present at the baseline unless explicitly marked planned.

## Implementation tasks

Execute in order within each dependency group. Start with Task 1. After its review gate, Tasks 2–3 can proceed on separate backend surfaces. Build the first purchase slice in Tasks 4–5 before extending lifecycle and operator work. Include regression coverage in each task.

### 1. CREATE the exact schema, environment and test contract for review

- **Target:** [First structural review](../../docs/architecture/261203-payments-development-schema-review.md) with validator shapes, field and index inventory, role/route matrix, migration rehearsal and rollback. Later physical migrations and provider-dependent slices require their own exact contracts as described below.
- **Work:** Inventory the accepted logical model including `businessEnvironmentConfigs`, `accountMemberships`, `offerConfigs`, `discountConfigs`, `accountCommercialAuthorizations`, `accountOrders`, `accountPayments`, `accountSubscriptions`, `accountDiscountRedemptions`, `accountBenefits`, `accountBenefitSummary`, `accountBenefitTransactions`, `accountOperations`, `conversationMessages` and `paymentProviderEvents`. List the extended/reused account, conversation and email records and the separate TableCards `projects` storage. Map native references, unique lookup scopes, due-work indexes, bounded payloads, recovery and mappings for references outside the Atlas. Include the pricing/funding decision table for collected, zero, credit-funded, deferred, declined, mismatched and unknown. Make earned access and paid evidence separately observable.
- **Proof and dependencies:** Confirm exact current development origins, auth fixture route, separate provider account, checkout URL, server key, client token and webhook endpoint secret scopes before any future write. The October credential and destroyed routes are historical. Propose a fresh least-privilege development connection or explicit authorized equivalent. Check documented exact provider operations and safe bounded sandbox fixtures for cap/cutoff, immutable quote enforcement, deferred settlement attribution, Admin replacement and real renewal timing. Use the repository's structural confirmation process before changing validators, tables, references or indexes. Establish a single documented configuration choice for each test scenario. Record constrained unsupported settings as explicitly unavailable.
- **Validate:** Review the inventory against `schema.ts`, the ERD JSON and actual consumers. Pin the role matrix and phase-by-phase proof requirements. Keep unsafe or unproved paths gated behind their preconditions.

### 2. ADD the billing model and rehearse compatible cutover

- **Target:** `platform/bff/service/convex/schema.ts` and planned migration functions in the existing BFF service. Update generated bindings through normal Convex tooling when executing.
- **Work:** Add approved target storage and indexes first. Build resumable dry-run/backfill keyed by trusted environment and stable source IDs. Reconstruct truthful grant templates and opening counters from existing `accountAccessGrants`, `accountUnitBuckets` and `accountUnitReservations`. Preserve Free lifetime history, open allocations, public reservation IDs, expiry and retry bindings. Keep the bounded outstanding checkout references while migrating off `checkoutAttempts`. Unknown lineage is explicit. Never infer payment or fabricate transaction effects from aggregate consumed counters. The new effect history begins with an attributable migrated opening position plus legitimate subsequent effects. Compare old/new effective rights and open holds per scope.
- **Migration dependencies:** Environment and membership IDs occur in auth/session/login/ownership/invite relationships. Introduce verified maps and staged readers/writers. Preserve public IDs and documented DTO compatibility. Rehearse expiry/drain for short-lived transactions where appropriate. Switch each scope with one authoritative writer using revision fencing, compatibility readers and a short quiescence if required. Scope-specific cutover blocks or reconciles existing work claims first. Keep legacy source rows available through rollback. Destructive removal requires separate approval. Update glossary/code mappings when the active contracts actually change.
- **Validate:** `pnpm exec nx run bff-service:typecheck` and `pnpm exec nx run bff-service:test-integration`. Repeat dry-run, backfill, interruption/resume, parity and rollback over default/mock grants, active/completed/expired holds, active sessions, membership/invitation links and account transfer. Disable new checkout on rollback while keeping provider evidence ingestion and safe recovery for any accepted work. Never roll back paid history to legacy overwrites.

### 3. REFACTOR conversation and execution state under existing approval boundaries

- **Target:** BFF `operations.ts`, `operationsState.ts`, `lib/operationsCore.ts`, `operationsMail.ts`, `schema.ts`, operator/customer DTOs and all message references. Planned new storage `conversationMessages` holds the outgoing lifecycle and bounded attempts. The real thread stays `conversations`.
- **Work:** Add mapping for incoming/public replies, private notes and diagnostics, planned outgoing messages, active/current/latest pointers, drafts, tool resume identity and delivery outcomes. Keep exact approved content/version, ready fingerprint/envelope, configuration and distinct Send authority. Preserve the helper retry identity/ceiling, page binding and stale guards. Migrate references from attachments, feedback, email and support provenance. Preserve unknown source-run links for historical sent replies. Gate one authoritative Send writer during cutover. Public projections allowlist visible fields and exclude embedded private execution/approval data.
- **Validate:** Existing service operator integration and backoffice/customer auth E2E via `pnpm test:integration` and `pnpm test:e2e`. Add fixtures for no-reply, failed-generation retry on the same row, late completion after human edit, missing provenance, tool-resume replay, already queued delivery, duplicate Send, attachment and inbound reply correlation, and private field denial.

### 4. CREATE the catalog, quote and provider boundary

- **Target:** Planned `platform/bff/service/convex/{billingCatalog,billingOrders,billingProviderEvents}.ts`, `convex/lib/{billingHttp,paddle}.ts`, `platform/bff/libs/contracts/src/billing.ts`, `platform/bff/libs/sdk/typescript/src/server/billing.ts`, exports and `tools/bff-operator/src/cli.ts`. Match existing Convex object-form validators, Result/error contracts, server-only SDK placement and environment config preview pattern.
- **Work:** Resolve catalog from trusted environment/current version. Validate shape, whole-unit quantities, supported providers, signed/unsigned amount semantics, rates, currency and tax/quote basis. Compare accepted terms and expiry under one local operation key. Qualify provider references by connection, environment/mode and type. Server creates the transaction and establishes exact local binding before checkout. Apply an explicit supported quote-lock approach when demonstrated. Treat buyer-editable payloads and callbacks as untrusted. Keep card data, raw payloads and credentials out of BFF records, logs, traces and bot context. Store only sanitized facts, IDs, money, evidence hashes and bounded status. Developer monitoring reports stale claims, signature/schema/mismatch counts and recovery backlog with redacted reasons.
- **Provider and replay:** Verify raw-body signature/timestamp and configured ingress purpose before trusting facts. Reject foreign mode without creating order/benefit effects. Persist deduplicated qualified event identity before acknowledging. Run bounded scheduled/explicit recovery. Compare signed observations/verified API data with exact order binding, amounts/discounts/items, environment, state and occurrence. An external call is between transactions. Claim before dispatch and reconcile unknown writes by exact matching rather than repeating after a timeout or expired lease. Provide separate command, event and fulfillment effect keys. Apply payment/rights exactly once in guarded internal mutations. Simulations stay on isolated ingress and never authorize real Sandbox fulfillment.
- **Validate:** `pnpm exec nx run bff-contracts:test`, `pnpm exec nx run bff-sdk-typescript:test`, `pnpm exec nx run bff-operator:test`, and service integration. Use fake HTTP with raw-signature fixtures, provider timeout after remote success, incorrect context, order facts mismatch and concurrent redelivery/fetch cases.

### 5. ADD the first Sandbox purchase and actual TableCards fulfillment

- **Target:** Planned `platform/bff/customer-auth/src/billing.tsx` routed from `main.tsx`, TableCards `backend/convex/productAccess.ts` and `workloads/web/src/pages/account-page.tsx`, shared product access and benefit readers.
- **Work:** Reuse the trusted launch/return path with a narrow server-verified billing session. Display selected items, material terms, final amount and pending/recovery status. Open Paddle for the bound Sandbox transaction using the development client token. Query the authorized order after return with safe resume. Link only verified completion to the initial Event Pass or subscription and merged benefits. TableCards counts active projects and applies premium/card limits and Event Pass scope using existing product storage. Preserve Free and production preview routes. Start with one-time Event Pass and one monthly offer, then prove Studio and packs alongside lifecycle tasks.
- **Cross-deployment checks:** Resolve the event from a verified TableCards resource reference. If fulfillment needs a remote product write, give it a stable effect ID, scoped recipient, durable pending state, receiver deduplication and acknowledgment. BFF's local claim alone is insufficient proof. Decide how downstream mutations handle a collection/account/benefit revision changing between the access action and product write. Prove races at the contractual authorization/commit boundary, including long-running jobs completing after expiry, revocation or context switch. The two Convex databases have independent transactions.
- **Validate:** `pnpm exec nx run bff-customer-auth:test`, `pnpm exec nx run tablecards-web:test`, TableCards integration. For the first actual hosted vertical slice, test in TableCards development with checkout, verified event/lookup and successful eligible project actions in the same workspace. Cross-account, other-event and return-flag-only access must fail.

### 6. ADD subscription lifecycle, source credits and account recovery

- **Target:** Planned `platform/bff/service/convex/billingSubscriptions.ts`. Update `productAccess.ts`, `unitLedger.ts`, `crons.ts`, `accounts.ts`, `memberships.ts`, `invitations.ts` and TableCards product-access, AI, exports and recovery views.
- **Work:** Record provider paid-through and effective/current/future configuration with version guards. Apply accepted decisions in the scope table. A tiny deferred charge needs a clearly accepted provider schedule and honest unpaid status. Renewal settlement can carry prior accepted allocations, with verified exact attribution and no double discount/effect. Preserve previously funded allowance and grant verified cycle or incremental units only once. Transactionally reserve pinned eligible sources with configured deterministic priority, replay exact work, commit once and release on cancellation/lease expiry. A released hold does not extend an expired source. Resolve summary staleness at validity boundaries. Implement recovery that preserves data, scoped eligibility and unrelated paid rights. Enrollment, payment-method replacement and ownership transfer require current authority. Prove provider recovery/disclosure before enabling Admin or past-due flows.
- **Validate:** Both integration projects. Use fake clocks for period edges, concurrent reservation/expiry, no refill, deferred evidence, usage-fit, over-seat enforcement for owner/admin/member, recovery and transfer. Then exercise native same-interval update and actual Sandbox renewal in the hosted suite.

### 7. ADD discounts, one-time packs and bounded promotion delivery

- **Target:** Catalog, orders and planned promotion logic in BFF service, with validated CLI, authorized backoffice readback, shared billing page and TableCards guarded links.
- **Work:** Reserve one account/code claim transactionally before payment and settle/release from same origin. Check exposure, recipient eligibility, first-paid history, accepted terms and allowed reuse at acceptance and recovery. Preserve published versions. In a single period, consume the remaining permitted saving and guard against racing quotes. Preserve eligibility at the regular rate when the cap is exhausted. Bind issued quote/savings to the exact claim and period once. Prevent duplicate discounting on a combined settlement. Derive and verify provider cutoff and cap enforcement, including proration and currency/tax allocation. Surface unsupported shapes at configuration time. A one-time pack adds an independent funded source. For the narrow configured never-paid rule, use one issuance, a claim deadline at most seven days away and at most one reminder. Test with bounded synthetic fixtures and delivery capture or an explicitly approved sink. Preserve support approval, permission and unsubscribe rules. Only synthetic promotion settings are active during this milestone.
- **Validate:** Quote/contract and provider-fake tests, integration with simultaneous claims and forwarded links, configured percentage/fixed discounts, stale revisions, failure/release, expiry during checkout and refund/cap accounting decisions. Prove supported normal discount in actual Sandbox. Cap or mixed-quantity configurations require matched charge proof before activation. Keep exact launch terms unselected.

### 8. ADD operator payment recovery and manual adjustments

- **Target:** Planned `platform/bff/service/convex/billingPayments.ts`. Reuse `operations.ts`, operator CLI and `platform/bff/backoffice/` for account-scoped readback and authorized actions.
- **Work:** Surface order, payment, allocation, linked support case and mismatch/pending recovery. Keep exact scoped operator proposal/decision and separate provider execution. Reserve refundable capacity across approved/pending/unknown adjustments; serialize when provider state requires waiting. Resolve timeout by provider evidence before another write. Make multiple intentional partials possible on the original payment. Separate verified financial status from intentional product consequences. Provide validated human execution and reconciliation without a generic extra audit/queue or broad portal exposure.
- **Validate:** Tests for concurrent partials, rejected/unknown adjustment, overlap with dispute/credit authority, stale approval, replay and amount bounds. Genuine Sandbox partial refund, provider state and update correlation in hosted acceptance. Use signed simulation for dispute ingress and deterministic tests for application behavior.

### 9. ADD the paid-account mock isolation slice behind a design gate

- **Target:** Current `platform/bff/service/convex/mockCheckout.ts`, shared billing/benefit readers, actual TableCards access/AI/storage paths and hosted test-user fixtures. Keep existing paid-grant denial until scoped isolation is proven.
- **Proposed experience for review:** A designated Owner of an all-test account takes an explicit **Test purchase** route within that same account. Normal browsing opens ordinary access. The test route issues a short-lived, revocable, server-bound authorization for a persistent test workspace and labels it **Simulation — no charge**. The context pins quote, order, benefits, holds, product jobs and resources end to end. Only synthetic items may be created or used there. Re-entry retains test state without refilling allowances. Closing the test experience returns to the ordinary account. Real paid access, purchases, members, notices and history stay intact. The user-facing choice for review is whether simulated purchases may use separate test product data inside the same account. Confirm that and exact data-shape impact before enabling the route.
- **Dependencies:** Current mock applies account policy overrides and TableCards resources are keyed by actual account ID. A context tag on billing writes alone leaves real seats, invitations, project quotas and AI jobs exposed. Fence simulated membership/capacity state and synthetic resources where the journey needs them. Preserve ordinary identity and verify that cross-context project IDs, jobs and recovery references always fail. Do not globally swap the selected account's grant. Distinguish testing a same-account mock from making a genuine Sandbox purchase in a dedicated development account. If the proposed interactive test context cannot prove isolation, keep that branch blocked and bring back the smallest product choice. The primary Sandbox purchase path can be built and verified independently.
- **Validate:** Tests with different actors/accounts and overlapping identifiers, designation loss mid-checkout, newly added non-test member, same-account mock after verified Sandbox payment, two tabs/context replay, late provider callback, mock/paid jobs completing after context return and pinned original reserve/commit/release. Compare ordinary paid order, roles, project history and unit balances before and after the test. Verify safe team behavior across both deployments before enabling the route. Bring back any unavoidable limits on simulating a Studio team.

### 10. ADD the full test matrix and run hosted development acceptance

- **Target:** `projects/tablecards/e2e/project.json` and generic `playwright.config.ts`, planned `projects/tablecards/e2e/playwright.paddle-sandbox.config.ts` and `src/paddle-sandbox.spec.ts`. Test fixtures and operator runbook live with TableCards operations and shared BFF integration guidance. Add a clearly gated, uncached `e2e-paddle-sandbox` Nx target excluded from generic hosted CI. Follow the test-user config for desktop Chromium, phone WebKit, one worker, zero automatic retries and disabled trace/video/screenshots around payment and secret-bearing flows.
- **Work:** Run all deterministic gates, normal TableCards hosted regression and the genuine Sandbox acceptance matrix below. Prove initial checkout by testing the real development domains and both Convex deployments. Use test-card input only inside provider UI, synthetic users with scoped development auth and fixture AI. Verify the app, resulting records, role boundaries and no production writes. Capture redacted run facts with order/provider identifiers and evidence lane. Test failure and recovery with a deliberate supported action or deterministic fixture, never a repeated unknown write. Keep an authorized development configuration usable after acceptance. Clean up only run-owned subscriptions, test identities and temporary settings. Inventory intentional persistent development fixtures, with a follow-up entry for a test still waiting for its actual provider cycle.
- **Validate:** Use the commands and gate below. A green local fixture suite, a screenshot of a payment page or a standalone Paddle dashboard transaction cannot satisfy hosted product acceptance.

## Full scenario matrix

Use the smallest layer that proves each outcome. **D** means deterministic unit/contract/integration and targeted local UI. **S** means actual Paddle Sandbox through the hosted development integration. **E** means observed elapsed Sandbox lifecycle with real provider readback. Provider simulation exercises signed ingress in an isolated lane and remains a simulation.

| Scenario family | Required coverage and evidence |
| --- | --- |
| Catalog and consent | **D:** invalid revision/price/quantity/currency/tax basis, changed or expired quote, exact idempotent consent, supported items/bounds, unsupported terms refused. **S:** show quote and paid result match authorized prices/items/discount/totals and provider-calculated basis. |
| Checkout delivery and recovery | **D:** repeated launch, declined/canceled/abandoned, return before callback, missing callback reconciled by verified lookup, successful callback before return, reordered snapshots, API timeout after accepted create, failed or mismatched updates, safe retry. **S:** actual paid Event Pass and monthly subscription checkout after authenticating on TableCards development, decline/recovery and supported 3DS as distinct test flows. Refresh/revisit status and verify persisted outcomes. |
| Evidence and isolation | **D:** malformed/invalid signature, raw body change, timestamp replay, signed simulator supplied with real-looking IDs, wrong connection/customer/Business/role, forged custom metadata, duplicate/cross-origin notification, parallel webhook and lookup. **S:** genuine signed platform event, safe provider replay or controlled redelivery of an existing notification, exact matching API readback, only one fulfillment. Test that changing browser-visible values cannot grant wrong access. Unexpected collection remains reviewable with no incorrect grant. |
| Four offers and actual product rights | **D:** Free lifetime usage once, export 25 vs over limit, no paid designs, Event Pass exact event/90-day boundary and unrelated event denial, correct Planner Pro/Studio project and credit limits. **S:** Free remains available, one-time Event Pass unlocks eligible actions, paid Planner Pro/Studio account can save/export and exercise fixture AI. Studio memberships respect effective seats. |
| Allowances and holds | **D:** included/prepaid source priority and exact scope, exhaustion, concurrency, pinned allocations, reserve/commit/release/expire and replay, Free fallback, independently expiring pack, preserved old balance/holds on edit, just-in-time expiry boundaries. **S:** a one-time Sandbox pack coexists with recurring access and grants exactly one independent source. Fixture debit is visible by account. |
| Subscription edit / timing | **D:** positive, zero/credit, exact charge, below-minimum deferral, mixed/unchanged, usage-fit, rejected/stale/unknown, accepted upgrade after queued decrease, repeated upgrade rounding, pending hold attribution, settlement without double effects. **S:** native same-interval seat and plan changes with same subscription and renewal anchor, scheduled decrease/current rights separation, superseding an accepted downgrade, and supported deferral and next-invoice preview. **E:** capture verified final settlement for deferred amounts and the aimed-at renewal. |
| Renewal, failure, cancellation | **D:** provider renewal order once, correct source expiry, configurable three-day failed-renewal grace with no unpaid units, stable failure notification, genuine recovery and intentional stop at coverage cutoff, unknown-to-confirmed distinction. **S:** schedule cancellation and verify dates/visible status. **E:** native renewal and supported failure/recovery/cutoff observations, using sandbox cadence/fixture documented below. |
| Promotions and one-time quotes | **D:** public/private, forwarded code rejected, eligibility and never-paid distinction, claim race/reuse and release, no stack/replay, deadline/duration/cap continuity, renewal and upgrade share cap, period transition and combined settlement, 12-extra $28 quote, insufficient support rejected, activation/reminder dedup/suppression. **S:** actual supported code checkout and native discount continuity. Verify quoted capped or tiered one-time amounts through actual collection before enabling those shapes. **E:** provider cutoff/next normal price where that configured promise is being certified. |
| Roles, retention and recovery | **D:** owner-only billing, member/admin denials except scoped recovery, cross-account and Business separation, verified Owner transfer preserving provider facts, plan/past-due/expiry preserving data and restricted over-seat workspace recovery. **S:** authenticated authorized and unauthorized account paths, Admin replacement shows provider-only entry with safe verified scope and collection disclosure before enabling it. |
| Refunds and operator control | **D:** manual proposed/approved execution, separate Send, stale consent, partial/unknown/duplicate/pending/rejected/refund capacity, dispute/reversal case correlation and no automatic benefit changes. **S:** verified genuine Sandbox partial refund and status readback for the correct original payment, with exactly one linked support outcome per event family. |
| Mock and migration | **D:** fresh mock and post-Sandbox isolated mock candidate, revocation/data separation, all-test guard, compat/backfill, rollback and old fixtures. **S:** same development account can still see/recover its genuine provider-funded purchase with all flags in the appropriate state. Enable paid-account test route only after approved end-to-end isolation. Legacy preview and operator/support regressions pass on each affected surface. |

### Genuine renewal schedule and proof classes

Start a separate controlled Sandbox subscription early enough to observe one genuine automatic renewal in the acceptance run window. Prefer a supported short Sandbox-only cadence or documented next-billing-date test mechanism after verifying it preserves the specific behavior under test. Keep monthly TableCards fixtures for ordinary monthly change and commercial assertions. Capture period start/end, same subscription, renewal transaction, linked deferred allocations when configured, actual provider collection state and one application allowance. No shortened fixture can attest to literal three elapsed monthly cycles. Use deterministic application time for full month/grace/discount-expiry logic and use the isolated provider simulator for event handling. Track outstanding actual provider cutoff/recovery variants as pending until observed; record their absence explicitly and keep any feature relying on that proof gated. A required actual renewal with no real provider observation leaves hosted acceptance incomplete. Terminal test evidence should say **passed**, **failed**, **waiting for provider cycle**, or **unsupported with the relevant feature gated**, with links to the run and scope per scenario.

## Validation commands and development runbook

Run from the repository root with its Node 24 and pnpm versions. Focused examples in dependency order:

```bash
pnpm exec nx run bff-contracts:test
pnpm exec nx run bff-sdk-typescript:test
pnpm exec nx run bff-service:typecheck
pnpm exec nx run bff-service:test-integration
pnpm exec nx run tablecards-backend:test-integration
pnpm exec nx run bff-customer-auth:test
pnpm exec nx run tablecards-web:test
pnpm exec nx run bff-operator:test
pnpm check
```

Once approved execution reaches deployment, follow [TableCards development operations](../../projects/tablecards/docs/operations.md) and [shared customer-auth release order](../../docs/operations/build-2-customer-auth.md#development-release-order). Verify installed tools, active connections, origin/health metadata and exact non-production targets first. Documented runbook targets are BFF `compassionate-buffalo-689`, TableCards `scrupulous-hawk-991`, `auth-dev.tofler.app`, `tablecards-dev.tofler.app` and `api.tablecards-dev.tofler.app`. Reconfirm these before execution. Use `pnpm exec convex dev --once --typecheck enable` in the verified BFF root and `projects/tablecards/backend` separately. Build and deploy only affected development Workers via their development `wrangler.jsonc`. Use `pnpm exec nx run bff-customer-auth:build-development` and `pnpm exec nx run tablecards-web:build` as appropriate. Keep token, route and target identities environment-specific. Check customer and server origins, source version, Sandbox mode, exact provider connection and sanitized verified-event path after the deployment.

```bash
pnpm test:e2e:tablecards-hosted
# Planned target introduced by Task 10. Requires approved Sandbox preflight.
pnpm exec nx run tablecards-e2e:e2e-paddle-sandbox
```

The existing `pnpm check` embeds local BFF browser tests and deterministic integration. Run both hosted commands separately. Obtain approved Sandbox-only API and endpoint secrets through managed configuration, use the public development client token only for Paddle.js, keep Simulator receipts out of the platform funding path, and fail closed on secret/config/host mismatches. Reuse scoped dev sign-in support. No provider secrets, cards or full webhook payloads in generated artifacts. Record commit, target, fixture ownership, test outcome, DB assertions, safe status excerpts, resource cleanup and remaining provider proof in a dated TableCards development review.

## Acceptance criteria

**December 4 payment reconciliation.** BFF development now acknowledges native
Sandbox redelivery without a new order, payment allocation or access change.
A genuine provider-originated refund opened one internal case without changing
earned access. The exact candidate passed `pnpm check`, and all 39 hosted
compatibility journeys passed on desktop and phone. The first automatic
renewal is waiting for the retained fixture's
2027-01-03 billing date. [Development evidence](../../projects/tablecards/docs/reviews/261203-payments-development.md#signed-sandbox-redelivery).

**December 4 cancellation follow-up.** The Account candidate displays the
verified cancellation date and preserves the paid-through display. The
proposed [owner stop-renewal claim](../../docs/architecture/261203-payments-development-schema-review.md#proposed-owner-initiated-stop-renewal)
needs approval before the app can initiate a cancellation. The existing
provider-scheduled cancellation fixture remains separate from the monthly
renewal proof.

**December 4 unified checkout.** TableCards development has one purchase
entry. The shared BFF client uses current workspace eligibility to open the
payment route, and the shared payment page explains test-card use. The hosted
mobile Event Pass promo and genuine Sandbox payment passed through verified
project access. The ordinary and simulated routes passed desktop and phone
verification. See the [development review](../../projects/tablecards/docs/reviews/261203-payments-development.md#unified-checkout-rollout).

**December 3 implementation checkpoint.** The [TableCards development review](../../projects/tablecards/docs/reviews/261203-payments-development.md) records the verified Sandbox scenarios, active conversation and membership cutovers, and separate remaining gates. Both hosted development Convex services run the card-replacement implementation. The browser test used compiled TableCards and shared billing assets with hosted development services because the updated public frontend Workers await Cloudflare reauthentication. The general Business environment table rename, paid-account mock isolation, and elapsed native monthly renewal remain open.

- [ ] Exact structural changes reviewed before schema writes. Verify fresh provisioning for reseeded TableCards test data. For any records carried forward, demonstrate that the applicable cutover and recovery procedure preserves the relevant access, credits, references and history.
- [ ] The shared page supports the selected offer and verified outcome flow on development. A signed-in synthetic TableCards user completes genuine Paddle Sandbox one-time and recurring checkout, followed by verified BFF binding and real TableCards entitlement enforcement. Phone and desktop cover the authenticated journey.
- [ ] Exercise same-subscription plan/seat changes, one-time top-up, authorized manual partial refund, failure/return recovery and real event replay. Observe a genuine native renewal and verify one funding occurrence. Establish deferred attribution and actual supported provider effects before enabling dependent configurations.
- [ ] Every applicable deterministic scenario in the matrix passes, including concurrency, guard denials, exact benefit arithmetic, expiry, authorization, account/environment/context isolation and preserved support approvals. A capped or optional provider shape remains gated until its proof is recorded.
- [ ] Existing `pnpm check` and explicit hosted TableCards regression pass. The uncached Sandbox target passes its required genuine provider scenarios with server/product readback. Evidence identifies fixture vs simulator vs actual Sandbox observations and states any gated or pending cases.
- [ ] Development routing remains usable after the run. The review record explains fixture cleanup, open-work recovery and the authorization boundary for any later live launch. Published offer promises, source/README, CLI and operations docs match the implemented development contract.

**December 4 production preparation.** Andrew authorized preparing the shared
Live code path and verifying the candidate locally. Production configuration
and deployment remain separate. The provider mode and customer-auth issuer
must agree. Check the [provider configuration](../../docs/operations/provider-accounts-and-secrets.md#paddle)
and [schema additions](../../docs/architecture/261203-payments-development-schema-review.md#december-4-live-preparation).
Self-service cancellation now has a transactional claim and native Paddle
period-end command. Synthetic evidence covers the dispatch fence and preserves
paid-through access. Real checkout, renewal, failed-payment recovery and
provider email links still require observed provider evidence.

## Risks, decision gates and rollback

- **Customer impact on payment errors.** Preserve already earned access while delivery or verification is unresolved. Recheck the original provider transaction before asking the customer to take another payment action. Once verified, apply the accepted rights once, regardless of how many confirmations arrive.
- **Unknown provider outcome or duplicate charge.** Freeze exact local command/order identity before dispatch. Look up authoritative state and reconcile. Block uncertain fulfillment/retry until resolved. A paid mismatch gets review and preserves the verified financial fact.
- **Renewal/credit drift.** Keep paid-through, desired provider items, current local access, accounting effect keys and original promo/coverage anchors separate. Rehearse late delivery, unknown-next-charge, concurrency and cutoff. Readback uses a guarded reducer.
- **Cross-context effects or privacy leak.** Scope queries/writes by trusted environment/account/context. Verify all participating TableCards and BFF boundaries. Gate post-paid mock and provider payment-recovery routes until behavior is demonstrated. Conceal sensitive financial and internal execution data in customer/bot views.
- **Complicated migration and rollback.** Additive staged storage, deliberate scope cutover, backup/parity/readiness checks and preserved legacy reads. Disable new entry when rolling back while continuing provider reconciliation and in-flight work handling. Destructive cleanup and production rollout have separate approvals.
- **Provider and test availability.** Use approved Sandbox-only setup, known-safe fixtures and one-worker tests without automatic retry on financial work. Do not convert a simulator or elapsed-time preview into actual settlement evidence. Keep unavailable gates explicit.

**Open for execution review.** Confirm the proposed user-visible paid-account test context and its exact structural impact before enabling that slice. Review validated provider-adapter constraints for cap/cutoff, renewal timing, and past-due Admin entry when evidence is available. The per-period cap decision and the accepted benefit and subscription policies remain settled. The launch settings and merchant terms remain external to this development milestone.

## Document history

| Date | Status | Change |
| --- | --- | --- |
| 2026-12-03 | Draft — Awaiting execution review | Created from the accepted brainstorm. Added full scenario coverage and required actual TableCards development / Paddle Sandbox proof. |
| 2026-12-03 | Execution authorized | Andrew authorized implementation, tests, a PR and hosted development. First structural review prepared. Existing integration baseline passed and development routes were checked. |
| 2026-12-03 | Implementation in progress | Andrew authorized executing all phases without per-phase confirmation, including the reviewed development structures and scoped development fixture resets. Added hands-on verification scenarios and a recorded walkthrough to the handoff. |
| 2026-12-03 | First development checkout slice | [Draft PR #3](https://github.com/kabytaa/bff/pull/3) implements the initial Sandbox path, paid renewal evidence, cancellation readback and source-backed product rights. Both development Convex deployments report `5e358aa`. Full `pnpm check`, PR validation and 39 hosted compatibility cases passed. Two opt-in live-AI cases were skipped. The [development review](../../projects/tablecards/docs/reviews/261203-payments-development.md) identifies the Cloudflare and Paddle connection gates and tracks the remaining phases. |
