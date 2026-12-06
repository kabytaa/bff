# Brainstorm: Shared payments with Paddle

> **Status**: Accepted — ready for planning as of 2026-12-03. The implementation plan is under review. Exact structure, migration, provider verification and the paid-account test experience retain their own gates.
> **Created**: 2026-10-15
> **Last updated**: 2026-12-06
> **Repository baseline**: `33f411732739574dfd809d1f1baafeeba947359e`
> **Review copy**: [Private Billing Atlas](https://tablecards-billing-atlas.kabytaa.chatgpt.site). See the current contract below for decisions and the [open register](#reconciled-open-questions--2026-10-25) for remaining work.
> **Implementation plan**: [Shared Paddle billing and TableCards development acceptance](../plans/261203-paddle-payments-tablecards-development.md).

## Current proposed ERD and contract — 2026-10-24

**Reading priority:** this section reconciles the dated discussion and supersedes
conflicting recommendations, unresolved-question lists and diagrams below. It
distinguishes accepted behavior from recommended storage. The
[2026-10-20 ERD](#recommended-erd-for-review), Page/PDF and older videos remain
historical explanations, not the current field/count specification. Baseline
remains `33f411732739574dfd809d1f1baafeeba947359e`; real billing is not implemented.
**No exact schema, migration or implementation plan is approved.**

**Open-question readback:** use the
[October 25 reconciled register](#reconciled-open-questions--2026-10-25) rather
than treating earlier open lists as current. Separate accepted policy from
engineering work and commercial launch settings; do not ask settled questions
again merely because an older section still calls them open.
Andrew explicitly reconfirms on October 26: check the accepted decision record
before raising another question. A settled choice is not open because an older
artifact missed the update. Only genuinely unresolved points or concrete new
evidence changing the accepted assumptions justify returning to him.

**Accepted October 25 benefit merge:** Andrew approves combining source rights
and consumable balance state into **`accountBenefits`**, with the history named
**`accountBenefitTransactions`**. Each benefit represents one capability from one
source/allocation occurrence and scope; consumables alone have balance counters.
See the [accepted decision](#accepted-benefits-and-balance-merge--2026-10-25).
This supersedes the separate `accountEntitlements` / `accountUnitBalances`
proposal and the `accountUnitTransactions` name in dated history. The teaching
JSON and private Site are now reconciled in the
[October 25 completion record](#whole-model-consistency-fixes-and-private-publication--2026-10-25).
Earlier publication inventories remain historical. Andrew also accepts keeping bounded checkout state
on `accountOrders` instead of a standalone checkout-tracking collection; see
[that decision](#checkout-state-on-the-order--2026-10-25). Andrew additionally
accepts the [reservation/transaction merge](#accepted-reservation-and-transaction-merge--2026-10-26)
on October 26: one `accountBenefitTransactions` collection holds typed reservation
headers and immutable accounting effects. Other consolidation candidates remain
unapproved except the later [planned-message consolidation](#accepted-conversation-message-lifecycle-and-config-suffix--2026-10-26):
`conversationMessages` replaces entries and owns bot preparation/execution state,
with no separate proposed `botRuns`. The complete physical schema and migration
remain unapproved.

**Benefit summary clarification — October 25:** Andrew favors keeping a stored,
rebuildable summary for frequent reads and prefers **`accountBenefitSummary`**
over `accountEffectiveAccess` or the suggested `accountBenefitsCache`. Original
`accountBenefits` remain authoritative; summary persistence/refresh details are
described in the decision note and represented in the teaching Site, not a real
persistence implementation.

**Latest October 24 direction:** Andrew requests the same native
existing-subscription change approach for plan switches and seat quantities,
avoiding separate full-renewal/replacement defaults. The delegated impact review
is complete; [reconciliation and dependent questions](#unified-native-subscription-change-impact-review--2026-10-24)
below control this change. Ordinary same-interval changes are not new billing
periods. Andrew selects proportional incremental consumable units, rounded up
in the customer's favor. Tiny positive upgrade charges use native next-renewal
deferral; loss of those tiny amounts on cancellation is accepted without a
separate collection workflow.
Historical version 5 illustrated the former restart policy. The current private
Site uses the native anchored teaching flow; passing fixture/browser checks
does not establish a built provider adapter.

**Naming revision — 2026-10-24, updated October 26:** Andrew requests applying
clearer names, not retaining old proposal names behind wording aliases. Current
proposed names use `…Configs` for shared definitions (suffix, not prefix),
`account…` for account-owned records, and descriptive names for person/operational data. Generic `billing`
prefixes are removed. “Order” and “Subscription” are settled; the later accepted
`accountBenefits` owns source rights/counters and `accountBenefitSummary` is only
their calculated answer. The old proposal names remain in dated history only.
Priced items contain `benefits[]`, not generic components. This changes the design
proposal, not running schemas. See [name groups and copy review](#naming-groups-and-redundant-copy-review--2026-10-24)
for exact old/new mappings, existing-data impact and remaining simplification
recommendations. The existing-schema documentation remains factual about runtime.

### Current direction and retained safeguards

- The account buys and receives rights. Existing Owner/Admin/Member roles do not
  create personal paid tiers. One-time-only Businesses need no subscription.
  Current recurring scope is one effective recurring plan per account, with
  fixed/configurable **priced items** inside it, plus independent one-time orders.
  Extra recurring seats are plan items, not a second plan.
- Stable `offerKey` identifies a logical offer in a trusted Business environment;
  immutable revision rows preserve terms. Development/production can share keys
  with different database IDs. Concurrent materially different offers use separate
  keys; eligibility must not select among ambiguous duplicate logical keys.
- An offer defines choices; the accepted **order** freezes revisions, selected
  item quantities/rates, resolved grants, discount, policies, dates and consent.
  Verified payment establishes funding. Checkout handoff is temporary transport,
  not durable money/order history. Later definition edits do not rewrite orders.
- Source grants carry numeric `amount` and `sourceOrderId`/line/item/occurrence.
  Sum only currently applicable grants of the same registered key and scope.
  **No max operator.** Permission means sum > 0; capacity is not spent down;
  consumables use source balances. Unknown capability keys do not become code.
- Free is fallback, not additive paid base: Planner Pro means 25 projects, not
  Free 1 + Planner 25. Keep original Free lifetime allocation/consumption so
  fallback does not refill it. Event Pass applies to its exact purchased event
  and interval, not global account capacity or unrelated purchases.
- Use one desired-configuration preview/update workflow for plan and quantity
  changes. Ordinary same-interval increases retain the subscription and billing
  dates and use native proration, not a full-period restart/automatic old-payment
  cash refund. Verify accepted financial outcome before local rights once;
  legitimate zero/credit-funded changes do not require fresh positive cash.
  Ordinary decrease-only changes still wait for renewal; required immediate
  remedies remain subject to the separate Business legal-policy review. No-op
  does nothing. Immediate
  mixed reductions must fit usage. Existing included-unit spend/reservations and
  expiry persist on a seat-only edit; no fresh full allowance. When the configured
  periodic allowance rises, add the increase proportionally to remaining time,
  rounded up to whole product units in the customer's favor. Existing credits
  and spend remain; purchased units stay independent. Tiny positive upgrade
  charges below the provider collection minimum use native next-renewal billing.
  Show the deferred amount before acceptance; activate the accepted upgrade now,
  retain truthful financial status, and accept loss of that tiny amount on
  cancellation without a separate collection process. This is not blanket debt
  forgiveness or permission to defer ordinary large charges.
- Shared `usagePolicy` is a bounded rule/wording shape, not a generic rule engine.
  Permission to buy is distinct from reducing price. Product may forbid discounts;
  one accepted promotion per order/quote, no stacking. Product and discount caps
  have distinct scope. Discount follows eligible current quantities, not original-seat cohorts.
  Andrew explicitly reconfirms that eligible added seats receive the existing
  promotion only for its remaining duration and subject to its configured cap;
  adding seats does not create a fresh introductory window or bypass that cap.
  The [December 3 decision](#optional-discount-cap-per-billing-period--2026-12-03)
  makes the monetary cap optional. When configured on a subscription promotion,
  eligible orders using the same redemption share the cap for that billing period.
  The next period gets a new allowance only while the promotion is still active.
  The separate add-on example limits the quantity receiving a discount and allows
  extra units in the same one-time purchase at regular price.
  Keep original promo anchors; record customer-favorable provider extensions rather
  than restarting the entire promotion after login, quantity change or replacement.
  One provider collection may settle several already accepted orders, including
  deferred changes; this does not authorize another discount, redemption or cap
  reset on settlement. Preserve accepted per-order reductions/attribution without
  applying the collection's discount again. Exact provider translation remains
  unproved; do not enforce an incorrect universal one-order/one-payment rule.
- Over-seat accounts preserve members/data while ordinary use is restricted for
  all; narrow existing-power Owner/Admin recovery stays. BFF owns seats; Business
  owns project counts/premium checks/content behavior. No automatic deletion or
  new paid seat tiers/non-counting guests in current scope.
- Reusable private packages and account permission are separate. Bot proposes
  predefined actions, never invented prices. Scoped human execution/Send approval
  remains, except the separately approved narrow activated marketing rule.

### Current collection responsibilities — reconciled 2026-10-26

These are the selected/proposed responsibilities after the accepted merges,
not an approved physical schema or a fixed table-count target. Dated inventories
below preserve older alternatives. Reusable package definitions and recipient
permission remain distinct; do not duplicate a package for every recipient.

| Proposed collection | One row represents |
| --- | --- |
| `offerConfigs` | One immutable offer revision; bounded embedded `items[]` identify fixed/selectable quantities, bounds, item pricing and numeric grant templates. Cadence/price options remain separate. |
| `discountConfigs` | One immutable price-reduction revision with optional code/targets and shared `usagePolicy`; claim validity differs from applied duration. |
| `accountCommercialAuthorizations` | **Recommended storage:** one account's permission/issuance for reusable offer or discount, with target, accepted policy, state and claim deadline. Authority may be exact human approval or the narrowly activated rule/revision; source operation is optional. Permission is neither a purchase nor granted product access. Ordinary public checkout needs no personal issuance. |
| `accountOrders` | One durable initial order, accepted change or renewal, with selected target/pricing/policies, effective timing and verified application/funding evidence. Bounded current checkout is embedded here. Historical orders are not rewritten when the subscription changes; the target is not another full allowance. |
| `accountPayments` | One provider transaction, with independently identified adjustments for refunds/disputes. It may settle multiple accepted orders when deferred charges join renewal; attribution remains unproved and the old single-order example is not final. A card attempt/callback is not another payment row. |
| `accountSubscriptions` | One ongoing subscription with current/accepted future configuration and provider references. Ordinary same-interval changes keep it. One-time orders need no subscription. |
| `accountDiscountRedemptions` | One reserved/applied/released discount claim, kept separate by explicit decision. Eligible change/renewal orders reference the original claim and anchors; no growing continuation-order array or fresh redemption per renewal. |
| `accountBenefits` | One numeric capability allocation per actual source/occurrence/context/scope and validity. Permission/capacity amounts are not spent; only consumables have consumed/reserved/expired counters, with available calculated. Paid sources refer to their order; defaults do not invent payments. |
| `accountBenefitTransactions` | One explicitly typed mutable work reservation header OR immutable source-specific allocation/reserve/commit/release/source-expiry effect. Optional `reservationId` points to a reservation row in this same collection. Preserve work identity/owner, input-bound retries, pinned source allocations and lease expiry. Only effects enter the accounting tally and atomically change source counters; not a payment or universal audit. Correction remains a responsibility with exact shape pending. |
| `accountOperations` | One preserved exact operator action/proposal revision: origin, optional conversation/triggering-message/source-message links, immutable inputs, human decision, domain reference and bounded reported outcome. Technical execution/retries remain domain-owned; no artificial operator record for ordinary customer/system/provider work. |
| `conversationMessages` | One incoming message, internal note/diagnostic, or intended outgoing message linked to its conversation. Outgoing preparation can begin before text exists and owns bounded bot execution/attempt evidence; generation, human decision and delivery remain distinct. No separate proposed bot-run collection. |
| `paymentProviderEvents` | One verified qualified provider event with trusted connection/mode/traffic provenance, safe evidence and processing state; may be unmatched. |

Existing responsibilities to extend or migrate include:

| Proposed name for existing responsibility | Proposed change, not implemented fact |
| --- | --- |
| `businessEnvironmentConfigs` | Versioned capability/unit definitions, defaults, provider references, billing presentation and bounded activation-rule configuration; no credentials or entire catalog array. |
| `businessUsers` | Attributed Business-scoped restriction; existing `isTestUser` remains server-controlled. |
| `accounts` | Bounded provider customers, billing contact/overrides, first-paid history/claim, effective plan/restriction. No card fields. |
| `accountBenefitSummary` | Stored rebuildable current account/context/scope answer, respecting source validity and restrictions; not the spend authority. Rebuild from migrated benefits, not a simple rename of the existing authoritative access grant. |
| `emailDeliveries` | Typed support/billing/promotion context, issuance/operation, frozen content and human/activated-policy authority; suppressions separate from purchase eligibility. |

Reuse `accountMemberships`, `accountInvitations` and `emailWebhookReceipts`.
Keep `conversations` as the support or helper thread and update its pointers to
`conversationMessages`. The new message lifecycle consolidates the separate
entry and run responsibilities. Existing ownership/security/business-event evidence is
adjacent, not another payment engine. [Currently implemented model](../../docs/architecture/shared-bff-data-model.md)
still describes what actually exists. TableCards project/artwork records live in
its separate backend: registered opaque resource references, not cross-database
Convex foreign keys. The teaching inventory includes reused infrastructure and
TableCards projects; its diagram count is not the count of new backend tables.

Offer items, order lines/items, policy snapshots, payment adjustments and
reservation source allocations stay embedded. A refund has its own adjustment
identity/state inside the original payment. No extra plan, catalog, price,
component, refund, campaign, reminder or gift-card table is proposed here.

Existing reservation responsibilities migrate to `accountBenefitTransactions`;
there is no separate proposed reservation table. The current runtime reservation
table remains unchanged until a reviewed implementation/migration. Stable public
IDs, initiating users, retry keys, terminal outcomes, expiry and pinned source
allocations must survive. Missing history must not be fabricated from final state.

The removed standalone checkout/audit and merged benefit/balance/reservation responsibilities
do not silently lose transport recovery, approval or once-only effects. Orders,
adjustments, source benefits and appropriate domain evidence own those duties;
see the [completed mapping](#completed-payment-evidence-ownership-review--2026-10-25).
No universal execution/audit replacement table is selected.

New names are not deployed names. Existing `accountAccessGrants` is the only
authoritative default/mock capability template in the current implementation,
not merely a cache to rename. Migrate truthful source benefits using grant,
bucket and reservation evidence; preserve Free lifetime consumption, funded
provenance and source allocation without inventing historic orders/payments.
Then rebuild `accountBenefitSummary`. Move necessary current `checkoutAttempts`
state to its order while preserving unresolved-payment references. Exact
compatibility/index/data strategy requires scoped review; no migration has run.

### Relationships and TableCards data example

```text
Environment 1 ── N accounts / offer revisions / discount revisions
Account 1 ── N orders ── N embedded selected offer-line/item snapshots
Offer revision 1 ── N selected order-line snapshots (reference + frozen terms)
Account 1 ── N permissions ── 1 offer/discount target
Subscription 0..1 ── N period/change orders; one-time order needs none
Orders N ── M provider payments through attributed settlement; payment owns adjustments
Accepted source item 1 ── N benefit occurrences (consumable counters are on source)
Account/context/exact scope 1 ── 0..1 rebuildable benefit summary
Typed transaction reservation rows N ── M source benefits through bounded allocations
Typed transaction effects N ── 0..1 reservation row in that same collection
Conversation 1 ── N conversation messages (incoming / planned outgoing / internal)
Incoming message 1 ── 0..N linked outgoing messages or internal notes
Planned outgoing message ── bounded bot execution / draft / decision / delivery state
Operator action ── optional originating conversation / triggering message / source message
Operator action 0..1 ── domain command/result reference; no generic audit table
Provider events correlate to domain records and may initially be unmatched
```

**Teaching arithmetic, not new commercial terms:** choose Studio with its five
included seats plus two configurable seats. Invent $3 per extra seat only to show
the math: $19 + 2×$3 = $25 before tax; illustrative 50% intro gives $12.50. Extra-
seat rate/bounds and promo eligibility of this configuration are **unselected**.
Existing $19/five-seat Studio, 100 projects and 30 monthly AI batches stay canonical.

1. Trusted account loads published `studio` revision. Embedded base item grants
   seats 5, projects 100, premium designs 1 and monthly AI 30; selectable
   `extra_seats` quantity 2 grants seats 2. Do not multiply every base benefit by 2.
2. Order freezes selections/prices/promo/policy. Persist immutable local provider
   transaction→order/account binding before checkout. Personal offer authorization
   permits purchase but does not itself grant access or prove collection.
3. Verify actual provider items/quantities/promo/currency/totals against accepted
   order. Webhook and recovery lookup use shared internal logic; redirect is only
   navigation, unknown/mismatch stays pending/review, fulfillment happens once.
4. Funded source grants yield seats 5+2=7, projects 100, premium 1>0; Free does
   not contribute another base. TableCards checks values, not `studio` identity.
5. Monthly AI source benefit amount 30, consumed 3, reserved 1 means available
   26. A separately purchased fictitious 5-batch pack stays its own source; pack
   commercial price/expiry are unselected and plan changes do not erase it.
6. BFF enforces members/pending invitations against seats. TableCards counts its
   active projects and checks premium actions. An Event Pass grant is checked
   only against its purchased event and 90-day validity, not merged global limits.

### Actual provider findings and recommended mapping

The [completed bounded sandbox proof](../../docs/research/261015-paddle-payments.md#latest-evidence-bounded-sandbox-proof--2026-10-24)
supersedes earlier untested assumptions. **Historical strict fresh-period adapter
candidate, not the new ordinary-change direction:** paid provider replacement,
guarded local cutover, old cancellation
and original-payment refund after new payment. Generic `full_immediately` billed
the changed item and retained anchor; separate full charge/no-bill edits shifted
next date but kept old native period start. Replacement proved native start at
capture. This is a mapping recommendation, not approved implementation or proof
that every remote failure is solved. Two provider subscriptions temporarily in
flight must never mean two effective local base-plan grants.

Persist provider references, accepted quote, domain recovery state, financial
results and owed remedies on the owning order/adjustment/domain records, not
the support/operator action. Lost response is **unknown**, not failed. Fetch/
match exact existing transaction/subscription/adjustment before repeating a write.
Refunds reserve capacity while pending/unknown; action references in reasons aid correlation,
not provider idempotency. Refund unused **actual paid** value within remaining
refundable capacity, accounting for credits/reversals so value is not returned
twice. Approval is not bank receipt; a partial goodwill refund does not silently
terminate a proportional entitlement. Keep its product consequence separate.

Browser quantity **and `custom_data` overwrites** succeeded on the same server-
created transaction. A signature authenticates the event, not its metadata's
authority. Use immutable local binding plus matching collected facts, never
returned order/account IDs as authority. Event identity deduplicates receipts;
accepted domain-command identity deduplicates commands; source effect/occurrence identity
deduplicates fulfillment/allowances. Signed simulations require distinct trusted
provenance and cannot become collected revenue. Webhook/lookup are two evidence
routes into the same function, not two independent payment flows.

Store deferred target/date locally while preserving current paid rights: tested
deferred billing changes provider items immediately. If usage grows beyond the
scheduled lower target, recommend preserving accepted target/price/date, warning,
then applying accepted non-destructive restriction/recovery rather than silently
renewing the expensive plan. This is a recommendation applying settled safeguards,
not an approved new pricing exception. Narrow active payment-method screen was
tested; BFF Admin role authorization and past-due collection still need built-app
proof, not more policy questions.

### Personal claim window and one reminder

Current intended scope includes the bounded never-paid/account-age rule, permitted
email and/or return presentation, several predefined subscription choices and
selected **50% off for three months**, then normal price. Former payers on Free
are not never-paid accounts. No generic automation/ML/campaign builder is added.

Andrew proposes personal offers claimable **at most seven days after first
sending**. Recommend persisting the first successful provider-accepted send and
one absolute claim deadline shared by email/in-app; a failed send is not claimed
as delivered, and retries reuse issuance. If shown before email, recommend an
earlier first-presentation anchor that later sending cannot extend. Exact anchor
is a contract recommendation, not permission for open tracking.

Recommend one reminder **24–48 hours before expiry**; Andrew suggests either
24 hours or two days, exact lead time unselected. Initial email plus one reminder
maximum; suppress if paid/redeemed, expired, opted out or otherwise not permitted.
Login/reminder/resend never resets claim deadline or original applied discount.
Seven days to claim and three months of accepted discount are separate values.

### Remaining work

The [reconciled register](#reconciled-open-questions--2026-10-25) is the current
list of design choices, technical verification and commercial activation gates.

### Operational placement and migration boundary

Validated **Codex/operator CLI** owns catalog revisions, registered capabilities,
approved rule/permissions and repeatable exact recovery. Reject unsupported
configurations before publishing. **Backoffice** shows safe joined state, queues
and evidence; sensitive human Execute/Send remains explicit. **Product/shared
billing UI** owns selection, code, material terms, accepted quote, pending/result,
customer cancellation/recovery within existing authority; Business enforces its
own actions. No unnecessary campaign-builder web controls are introduced.

No structural changes occur during planning. Exact-schema review must
explain the reconciled responsibilities, validators/indexes/bounded
reads, migration of existing single-offer and one-bucket contracts, and truthful
legacy/default/mock sources. Do not backfill invented historic payments. Overall
direction is accepted for planning. Confirm exact schema and migration before
making structural changes.

The sanitized [interactive ERD data](assets/261015-paddle-payments/interactive-erd/design-data.json)
is a teaching projection of this current proposal, not actual customer records,
accepted new prices or a replacement for canonical TableCards promises.

**Historical publication checkpoint — 2026-10-24 (before October 25 merges):**
[Billing Atlas](https://tablecards-billing-atlas.glassyboot10.chatgpt.site) is
owner-private. It explains one illustrative TableCards purchase, lets Andrew
adjust seat quantity/discount arithmetic, and exposes the 25 collection nodes,
55 logical relationships, actual selectable example rows and remaining approval details.
Twelve new collections/eight extensions are proposed; four reused collections
and one Business-owned record complete this teaching scope. Embedded arrays
are not extra tables. The diagram uses selected relationship highlighting and
a compact phone list to avoid putting the whole model on one unreadable screen.
The [retained source and run instructions](assets/261015-paddle-payments/interactive-erd/site/README.md)
and [desktop/phone checks](assets/261015-paddle-payments/interactive-erd/qa/browser-report.json)
record the boundary: no provider actions, customer data, billing implementation,
schema/migration approval or BFF production change. The
[reconciled register](#reconciled-open-questions--2026-10-25) controls remaining
policy choices versus technical verification before planning. The historical
counts here do not describe the subsequently merged model.

**Reading clarification — 2026-10-24:** Andrew asks to visually distinguish
shared configuration from per-user records. The same private reading copy now
labels Business configuration, per-account, per-person and operational records
using both text and color. Catalog definitions are environment-scoped; orders,
subscriptions and grants belong to accounts, which may contain one person or a
team. Membership links person/account; private-offer permission is account data,
not the shared package definition. Unmatched events and support/mail evidence
are not falsely presented as mandatory per-account records. These are teaching
labels, not added database fields, authorization changes or approved schema.
Also clarify the spoken correction: an order's `subscriptionId` references the
subscription, not a separate “acceptance record.”

**Example completeness correction — 2026-10-24:** Andrew correctly points out
that `usagePolicy` must appear in the actual example rows, not only in a field
dictionary. The private reading copy now includes it in offer/discount JSON;
account permission includes `usagePolicySnapshot`, and the order and related
order example include `policySnapshot` with copied offer/discount rules.
Relevant diagram boxes label those embedded fields and JSON highlights their
keys. The interactive order removes the discount snapshot when that promotion
is switched off. This restores the already described policy/snapshot proposal,
not a new table, migration, policy default or approval of exact schema. Added
static and phone/desktop checks assert these contents rather than only that an
example exists.

**Review sequence — 2026-10-22:** Andrew requests a guided review of every
proposed collection and existing-collection change: what it stores, its fields,
why it is needed and why each change is proposed. Start with `configOffers`
and proceed one collection at a time. Then review the Paddle integration and
run a small, explicitly scoped sandbox proof with a securely supplied sandbox
credential before implementation planning. The proof should test assumptions,
not build the billing feature. At this historical checkpoint no credential had
been supplied or provider test started; October 24 proof is now complete above.
This order does not approve the ERD, exact schema changes,
production payments or implementation planning. Repository HEAD remains `33f4117`;
working changes are still documentation/reading exports only.

**Review presentation — 2026-10-22:** While driving, Andrew asks for a spoken,
top-down explanation: first the three diagram areas and their connections, then
the tables, then fields. Repeated boxes in different diagrams are the same
collection, not duplicate storage. For every table begin with **what one row
represents**, its logical identity and when another row is created; explain the
relationships and why similar-looking records are separate. Pause to check
understanding before going deeper. The first commercial comparison is offer
revision versus account purchase/order versus provider transaction. Andrew also
wants meaningful risks surfaced when the later planning review happens; that is
not approval to begin planning now.

**Field-review clarification — 2026-10-22:** Andrew wants field meaning explained
through functionality and the flow between records, especially type/status
values. Do not only enumerate columns. Distinguish order `kind` (checkout,
renewal, amendment) from workflow `state`. Explain a monthly renewal using the
existing agreement, a new cycle-specific purchase and provider transaction, and
the verified funding/benefit outcome. A renewal is not relabelling the original
purchase, and a repeated provider notification is not a new order or grant.
Exact provider-event triggers remain part of the forthcoming integration review
and sandbox proof, not an already tested behavior.

**Renewal initiator — 2026-10-22:** Andrew asks whether BFF requests each renewal
or receives it from Paddle. Official documentation confirms normal automatic
subscription collection is initiated by Paddle; BFF consumes verified evidence
to create/find the period's renewal purchase and provider transaction. We do not
build a second monthly charging scheduler. Purchase `kind=renewal` identifies
the transaction's commercial purpose; its workflow state and funding evidence
are separate. See the [renewal mapping research](../../docs/research/261015-paddle-payments.md#21-who-initiates-renewal-and-local-record-mapping--2026-10-22).
This is documented behavior and a proposed local mapping, not a sandbox-tested
implementation. Preserve out-of-order/replay handling and once-only fulfillment.

**Payment-row clarification — 2026-10-22:** Andrew asks which current flow
actually needs multiple payments for one purchase. Real billing is not yet
implemented; the normal proposed initial checkout is one purchase and one provider
transaction. Paddle documents multiple payment attempts inside a transaction's
`payments[]`, including unsuccessful attempts: retrying a card is not by itself
a reason for another BFF payment row. The proposed one-to-many relationship
preserves distinct provider transactions if they really occur, including an
unexpected duplicate collection; no normal first-delivery split-payment or
cross-provider fallback feature is selected. A replacement-transaction path is
not proven and must be checked in sandbox before it is promised. See
[Paddle transaction attempts](https://developer.paddle.com/api-reference/transactions/list-transactions/)
and [failed-payment events](https://developer.paddle.com/webhooks/transactions/transaction-payment-failed/),
checked on 2026-10-22. Do not equate an HTTP retry, card attempt, provider
transaction, checkout handoff or purchase.

**Catalogue scale — 2026-10-22:** Andrew notes that a store-like Business may
have a large catalogue, potentially one offer per product. Do not assume that
every Business has a handful of plans. The proposed separate `configOffers`
collection already provides one row per offer revision; the entire catalogue
must not become one Business-configuration array or be fetched for every checkout.
Customer/operator listings should load relevant pages/results, and purchases
retain only their selected offer lines and accepted snapshots. This is a scale
requirement on the proposed catalogue, not approval to build a storefront,
inventory/shipping, a separate product model or a new provider integration.

**Reading copy — 2026-10-20:** Start with the
[recommended ERD](#recommended-erd-for-review), or open the
[readable Page](https://chatgpt.com/space/page_5808e69a1c248191baf580cecc882167)
and [PDF with rendered diagrams](assets/261015-paddle-payments/payments-erd.pdf).
They export the same recommendation: eleven new collections, eight existing
extensions, field dictionaries, examples, migration impact and decision coverage.
The Page/PDF are historical reading copies; the October 24 current contract above
supersedes stale counts/diagrams. This brainstorm remains the discussion source.

**Latest discussion — 2026-10-20:** Andrew requests a full-scope database
brainstorm before planning, including existing tables, proposed changes, new
tables and example records. A private **offer** can itself be a different package,
not merely a discount on a public plan. Discounts independently target one,
several or all eligible offers. Andrew also suggests embedding related details,
such as refunds inside a payment, where that avoids unnecessary tables. See the
[recommended data model](#recommended-erd-for-review) and the earlier
[embedded-refund comparison](#embedded-refunds-versus-linked-records). This is a
proposal for review, not an accepted physical schema or implementation plan.

**Accepted review detail — 2026-10-20:** Andrew accepts account-bound private
offers as the initial recipient model. Eligibility and purchased benefits stay
with the account across ownership changes; a forwarded link does not authorize
another account. No person-portable offer feature or exact schema is approved.
Andrew subsequently accepts compact embedded refunds, linked to the original
purchase/payment; gifts remain separate. No standalone send-money/payout tool is
requested. Two of the four data-model review choices remain open: rights
composition and mock/real experience. These are review refinements, not a new
thirteen-question product register or overall approval to plan.

**Further clarification — 2026-10-20:** Andrew specifies that Paddle and mock
share the same collections, distinguished by provider kind; no duplicate mock
tables. That settles storage topology, not every same-account transition or
provider-side effect. He also corrects plan/add-on-centric framing: a Business
may sell only standalone one-time purchases, without any recurring/main plan.
Keep the foundation offer → purchase → benefits, with charging schedule separate
from benefits. Plans/add-ons are optional Business presentations, not required
database parents. Shared-collection storage is accepted; detailed benefit/source
composition remains under discussion.

**Historical discussion — 2026-10-20:** Andrew resumes the brainstorm and resolves
Q08: initially keep discretionary refund/dispute support remedies manual.
Record verified provider facts and open/update the support case; AI prepares
actions and a customer reply, but the operator explicitly executes chosen actions
or gives feedback for a revised suggestion. No automatic suspension, ban, new
refund or benefit adjustment just because a dispute arrives. Normal expiry and
the separately accepted failed-renewal policy remain distinct. Q09 is accepted:
one shared catalog of relevant available operator actions and AI suggestions,
with explicit human execution and case feedback, not a smaller bot-only toolbox
or autonomous write authority. This does not require implementing every future
product capability now. Q10 is accepted: existing Owner-managed billing, with
Admins additionally allowed to set a replacement payment method without seeing
the existing card details. Ownership transfer keeps account billing unchanged,
with one clear continued-charging warning and no mandatory card review. Q11 is
accepted: a ready shared BFF-hosted billing page, configured by each Business,
with optional Business marketing/inline counters; Paddle handles payment entry.
Q12 is accepted at capability/policy level, including extensible eligibility,
public/personal codes, per-account reuse and no stacking, without automatic
marketing targeting. Q13 is now accepted: designated test users can choose mock
or Paddle checkout to experience buying and receiving benefits, without a
special test-to-paid migration feature. Mock facts cannot become real revenue
or overwrite protected paid benefits. All thirteen numbered decisions are
captured; overall approval to start planning is still pending. The 2026-10-19 pause
and earlier unaccepted automatic-response proposals remain dated history below.
Repository HEAD remains the baseline above; working changes are documentation
only. No planning, implementation or provider changes are authorized. The dated
2026-10-15 pause and earlier reasoning remain in the decision log.

## Narrated explainers and file delivery — 2026-10-22

Andrew asks whether narrated React/Remotion videos could teach this proposal:
begin with tables/relationships and what one row represents, then columns and
state transitions through concrete examples, then Paddle API/webhook integration.
Several short chapters are proposed rather than silently committing to a single
long video. Content must distinguish proposed local behavior, official provider
behavior and what the sandbox has actually proven. This does not accept the
schema or begin implementation planning.

He requests a local credential lookup, identifying Hermes on this VPS as a likely
OpenRouter credential holder. Inspect only relevant configuration; do not expose,
copy into the repository or change that agent's credential. At this initial
lookup, no speech generation or video rendering had run. An independent research agent checks official
speech-model options while the primary checks credential availability.

**Media execution authorization — 2026-10-22:** Andrew says he is going to work
and asks Codex to send the completed videos. He clarifies Hermes is named Victor;
use that bot for outbound delivery, not a new incoming-file workflow or a request
for Victor to interpret attachments. This authorizes the explanatory media and
its delivery, not billing-feature implementation. The first narration/smoke and
full audio generation use the existing OpenRouter key with a $2 local reservation
ceiling, no top-up or provider setting changes. All 81 scenes are generated at
an estimated character charge of $0.55176 before fees, with slower pacing.
The destination is the verified current private session user/chat, not the
different configured home destination. No incoming updates or webhook settings
are touched. See [media source and verification notes](assets/261015-paddle-payments/videos/README.md).

**Media completed — 2026-10-22:** five chapters, 81 scenes, 45 minutes 40 seconds
in total, sent serially to the verified Victor private chat. All five Telegram
acknowledgements match the final file hashes. Astra reviewed scripts and the
media/delivery source; all-scene layout checks, five complete decoding checks,
timing/codec/hash checks and opening/mid-chapter visual samples pass. The local
render interruption was resumed from caches without another speech request.
Transcripts, estimated-timing subtitles, media manifests, spending and delivery
evidence are retained with the media sources. Provider acknowledgement is not
proof of viewing; subjective voice feedback remains for Andrew. No Paddle test,
schema change, implementation planning, production release, commit or push is
performed or approved by this media task.

**Presentation correction and short sample — 2026-10-23:** Andrew says the
original videos are too long and the voice monotonous. He wants an expressive
two-person discussion explaining why the design choices exist, similar in format
to a NotebookLM audio overview, not a spoken field dictionary. He requests only
an approximately one-minute style sample before any longer remake. The sample
uses `google/gemini-3.8-flash-tts` with Kore/Puck, one native multi-speaker request,
142 words and turn-specific expressive directions. The 51.864-second MP3 passes
full decoding and is acknowledged by the verified private Victor Telegram chat.
No per-sentence stitching, artificial slowing, voice cloning or long production
batch was used. Subjective quality remains for Andrew to judge. He also asks for
the eventual total to be substantially shorter; Codex proposes ~5–8 minutes total,
focusing on reasons, examples and trade-offs, with detailed fields left in the
document. Exact final length and style approval remain pending. This changes
presentation only, not the proposed billing schema or the sandbox boundary.
See [sample script and evidence](assets/261015-paddle-payments/videos/README.md#short-podcast-style-trial--2026-10-23).

**ERD visual pilot and later skill — 2026-10-23:** Andrew says the new emotional
delivery is much nicer. He requests richer visuals: small ERD sections with
connections, one/many cardinality and a limited set of columns, without crowding
one screen. A 52-second video reuses the existing audio, with six visual beats:
order versus payment, accepted terms, monetary outcome, decline, retry identity
and support traceability. It shows one order linked to zero or more provider
transactions, while stating that one transaction is normal and a card
retry does not itself create another payment record. Example IDs and fields are
illustrative, not real provider outcomes or a changed database. Visual timing is
manual, not forced speech alignment. Voice approval does not approve this visual
layout or a full production remake. Andrew also requests an explainer-video skill
**after** he likes the complete format, to help him understand future work;
record that conditional request but do not create/install a skill yet.

**Style approved and full short production authorized — 2026-10-23:** Andrew
says the visual pilot is great and asks for the full ERD and Paddle integration
videos. This satisfies the presentation gate, not the billing-design approval
gate. Produce two concise videos within ~5–8 minutes **total**, focused on
reasons, row identity, relationships and the API/evidence journey. The reviewed
931-word script has ten multi-turn topic blocks; native expressive synthesis
totals ~6 minutes 23 seconds before short inter-topic pauses. Astra checks facts
and cardinalities; corrections include discount redemptions, renewal-enabled
failed-payment grace and persistent proposed/untested labels. Narration is cached
per coherent topic rather than generated sentence-by-sentence. Rendering uses
the approved mobile ERD cards and semantic integration flows. No top-up,
Paddle request, billing/schema change, implementation plan, commit or deployment
is authorized by this media production. After style approval the requested
global skill `explain-work-with-video` is created and validated; its presentation
defaults are not standing paid-generation or external-delivery authority.

**Short pair delivered — 2026-10-23:** ERD chapter 187.313 seconds and Paddle
chapter 197.687667 seconds, **6 minutes 25 seconds total**, are sent serially to
Andrew's verified Victor private chat. Each acknowledgement matches the final
artifact hash. Both files pass full decoding, portrait H.264/AAC/24 fps and
audio/video timing checks; representative source and encoded frames are inspected.
All ten native multi-speaker requests return audio; revised labels and resumed
renders reuse cached narration. Official Paddle sources accompany the transcript.
There is no claim of full human audio audition, successful sandbox proof or
newly implemented billing. The reusable global skill validates. Production and
database remain unchanged, with no commit/push for this media work.

At that initial lookup, targeted Hermes configuration inspection finds an OpenRouter credential;
read-only authentication returns HTTP 200. No secret value is displayed or
persisted. Key metadata reports no per-key limit, which does not establish the
account's balance or other controls. That read-only check did not test speech
generation or subjective voice quality. The later authorized batch uses the
explicit budget described above; media decoding, pacing and layout checks do
not constitute a human audition.
Hermes also has Telegram configured. Reusing its existing approved chat/delivery
path is a candidate for artifact exchange; do not create a competing poller,
consume its updates or send files until the intended destination is confirmed.

At the initial comparison, OpenRouter documents a dedicated text-to-speech endpoint. A candidate is
`x-ai/grok-voice-tts-1.0`, currently listed at $15/million characters; 5,000
characters would be about $0.075 for synthesis, excluding retries/account fees
and rendering. The authorized batch later uses this model with preset `rex`,
cached audio and slower pacing; this does not claim a human voice audition.
No model is selected solely from price. Cache each approved scene's audio rather
than paying to regenerate it on every render.
[OpenRouter TTS](https://openrouter.ai/docs/guides/overview/multimodal/tts),
[model and price](https://openrouter.ai/x-ai/grok-voice-tts-1.0), checked 2026-10-22.

Andrew initially asks about two-way, phone-friendly artifact exchange with the VPS, without
connecting personal Google Drive. A dedicated file-link flow or narrowly scoped
messaging bot are initial candidates. For this task, he selects outbound-only
delivery through Victor; no general two-way file-sharing product is provisioned. Ordinary bearer links
are not recipient authentication; sensitive files need an appropriate access
boundary. Do not expose a VPS directory or use a personal Drive connector as a
shortcut. Business how-to/value/marketing videos are separately saved in
[future ideas](../../docs/architecture/future-ideas.md#narrated-business-walkthroughs-and-marketing-videos).

## Context Snapshot

- Operator work and test-user checkout are production-deployed as a no-charge
  preview. Real billing is not implemented. Last main documentation checkpoint
  is `33f4117`; deployed release is `b260092`.
- At creation, the working tree contains the completed
  [payments research](../../docs/research/261015-paddle-payments.md) and its pending
  Markdown-only STATUS/roadmap updates. This brainstorm continues that research,
  rather than creating another specification or implementation plan.
- Andrew reports a Paddle account created for his wife's self-employed business.
  Seller/domain/payout approval and a sub-$10 quote remain unverified.
- Accepted product facts remain in
  [TableCards Product](../../projects/tablecards/docs/product.md#offers-and-working-prices)
  and [Build 4](../../docs/factory/mvp-delivery-plan.md#build-4--payments).
  Prices are $5 once, $9/month and $19/month; no annual or per-seat billing.
- BFF has account access and nonfinancial AI-unit reservations, not durable real
  purchase, subscription or refund history. Research identified uncertain-action,
  paid-period, Event Pass, forced restriction and payer/portal privacy gaps.
- Andrew explicitly requires idempotency and now requests one-at-a-time discussion
  with current question/open counts, options and thoroughly explained recommendations.

## The Idea

Agree the smallest reusable payment capability that sells the accepted offers,
explains money versus access, and keeps Business rules out of shared executable code.
The discussion is about a foundation for many independent Businesses, not a
TableCards-only payment system. TableCards grounds examples and existing contracts;
it does not define universal resource types, prices, refund windows or retention.
This authorizes discussion/documentation, not schema changes, provider setup,
charges/refunds, production changes or implementation planning.

**Possible TableCards adoption — 2026-10-15:** Andrew explicitly identifies team
subscriptions with paid extra seats and prepaid AI packs as useful possible
TableCards extensions, not merely hypothetical needs of another Business.
Reopen them for consideration rather than treating the current launch exclusion
as a permanent product ban. Their pricing, eligibility and initial-delivery
inclusion are not chosen; the existing product catalog remains unchanged.
Shared machinery should let such offers be registered as Business-owned data,
without embedding TableCards constants in shared code. Discounts/special offers
are also requested, and are discussed under existing Q12 rather than adding an
extra numbered question. Q05 is still next; nine decisions remain open.

## Discussion protocol

- Every decision response states **current question and remaining open count**,
  then issue, alternatives, recommendation, reasons and trade-offs. Ask one decision.
- Explain shared capability and Business configuration first. Use examples from
  varied Businesses only to clarify; never ask for one product's commercial rule
  as if it were a global foundation rule.
- IDs Q01–Q13 are stable. Start: “Question 1 of 13; 13 decisions remain open.”
  After resolving Q01, Q02 normally becomes “Question 2 of 13; 12 remain open.”
- Update this record after each answer: Open, Accepted, or Deferred by explicit
  agreement. A proposed recommendation is not an accepted answer.
- Explain and log any important new question or consolidation and its count change.
  Do not invent questions to maintain a number or silently drop unresolved concerns.
- **2026-10-19 refinement:** Andrew asks to take remaining decisions one at a
  time, most important first, with options and a recommendation. Prioritize by
  payment/access/privacy consequence without renumbering IDs. Q06, failed renewal
  and end-of-coverage behavior, is next; there are eight open decisions.
- Engineering safeguards and external confirmations below are separate from the
  13 decisions. They are not optional safety votes or extra numbered questions.
- After discussion, summarize decisions/uncertainties and ask whether the whole
  brainstorm is accepted and ready for planning. One accepted answer is not that approval.

## Codebase Context

### What We Have

- Shared accounts, Owner/Admin/Member authority, protected ownership transfer,
  Business/environment isolation and a typed checkout handoff.
- Test designation and all-test-workspace mock rules; mock writers cannot replace
  provider-paid access.
- `accountAccessGrants`, `accountUnitBuckets`, `accountUnitReservations` and
  validated Business configuration/CLI patterns.
- Scoped support/backoffice and Business-owned catalogs. The
  [implemented data model](../../docs/architecture/shared-bff-data-model.md)
  remains authoritative for existing records.

### Constraints

- Mock monthly clock renewal cannot become real paid renewal.
- One overwritten offer is not purchase history or a purchase-to-event binding.
- Provider/API actions are outside a Convex database transaction. Local claims
  and an expired lease cannot prove a remote operation failed.
- Paddle reuses customer emails; a workspace relationship is not automatically
  a separate provider customer or isolated portal.
- Financial retention, product retention and AI consumption are different things.

### Opportunities

- Retain provider-neutral access while adding a real provider-backed writer.
- Reuse guarded local transactions, async processing and operational evidence.
- Delegate payment/tax/invoice capabilities to Paddle where appropriate.
- Share workflows/UI; keep offer content and resource compatibility Business-owned.

## Options — Q01: financial recordkeeping

### Option A: Provider-led history, minimal local records

**Approach:** Read detailed history primarily from Paddle; retain essential local
mapping, durable intents and once-only fulfillment evidence.

**Leverages:** Provider dashboard/reports and existing access projection.

**Constraints:** Still requires durable ingress, deduplication and recovery; not
“store nothing.” Detailed support/history depends more on provider availability.

**Effort:** Lower relative to B.

**Risk:** Harder local diagnosis/reconstruction when old provider evidence is
unavailable or a financial change and product effect disagree.

### Option B: Small billing journal plus current state

**Approach:** Retain purchase, paid-period, adjustment and applied-effect facts
with provider references, plus fast subscription/access projections. Use provider
reports and professional accounting for settlement/bookkeeping.

**Leverages:** Existing grants/units, shared processing and provider evidence.

**Constraints:** Requires bounded retention and reconciliation. Exact tables,
fields and indexes are not approved here.

**Effort:** Medium.

**Risk:** Provider/local state can diverge; retained history must not become an
unlimited personal-data dump.

### Option C: Full financial/accounting ledger

**Approach:** Add financial accounts, balanced entries and a wider internal
accounting platform rather than limiting BFF to purchase/access evidence.

**Leverages:** Could serve a future actual wallet or complex settlement caller.

**Constraints:** No accepted cash-wallet, purchased money-credit or marketplace
requirement. Does not replace reconciliation or professional accounting.

**Effort:** High.

**Risk:** More accounting semantics and maintenance without a current product need.

**Recommendation, accepted below on 2026-10-15:** B. We should be able to answer what was paid,
what changed, and why that purchase granted or removed access after a refund,
retry or later plan change. A current-plan row cannot explain that; a bounded
history can. Keep original purchases and linked corrections, distinguish unknown
outcomes from failures, and record which product effects were applied once.
This supports reliable backoffice explanations and recovery without adding a
wallet or accounting platform. AI units remain separate. The trade-off is more
retained state and explicit reconciliation than relying mainly on provider reads.

### Q01 decision — 2026-10-15

**Accepted:** Option B: a small durable billing journal and current projections,
not a full accounting ledger or money wallet. Andrew adds a strategic constraint:
own and retain reasonably provider-neutral payment/subscription/refund data,
so a future provider such as Stripe does not require rebuilding the product.

This is **moderate portability, not total genericity**:

- Our own stable IDs and workspace/environment relationships identify payments,
  purchases, subscriptions and adjustments. Retain exact amounts/currencies,
  relevant periods, state and once-only access/usage effects.
- Provider identity, connection/mode and native customer/transaction/subscription/
  adjustment IDs remain attached references. Keep relevant provider-specific
  details/evidence as needed; do not discard meaningful distinctions just to
  force every provider into identical statuses.
- Existing Business-facing access and billing contracts should not require
  Paddle objects or raw Paddle statuses. Shared provider integration translates
  them into our facts/rules. Paddle-specific API, checkout and webhook code is fine
  behind that boundary; price bindings remain validated configuration/data.
- Build only the selected real integration now. No universal plugin platform,
  automatic payment failover, runtime customer provider picker or second live
  provider is authorized. The aim is a bounded future integration/change, not a
  claim that every provider or migration is automatically interchangeable.
- A future Stripe example is not a provider selection or a decision to take on
  tax/MoR responsibilities. Andrew explicitly leaves those future choices open.
- Separately acknowledge existing-customer migration: subscription schedules,
  saved payment methods and seller/compliance duties can require provider
  cooperation and additional work. Owning good records reduces application
  coupling but cannot guarantee a small commercial/data migration.

The existing [stack ADR](../../docs/architecture/adr/0001-convex-first-bff-stack.md#billing-correctness)
already calls for a clean provider adapter and separate payment/subscription/
entitlement state; this makes that boundary explicit for the current discussion.
Paddle describes a provider-assisted exit migration in its
[subscription migration guide](https://www.paddle.com/seller-guides/subscription-migration);
confirm current method/destination-specific support rather than promising its
advertised timing. No such migration is being performed.

## Decision register

Q01–Q13 are accepted as recorded below/above. There are **0 open numbered decisions**.
Andrew approved overall planning on December 3. Q08 selects manual initial remedy handling, not an automatic
ban/suspension rule. The topics remain Q01–Q13, but the unaccepted product-specific
prompts are reframed as shared capabilities and Business policy ownership.

| ID  | Decision                                                                                       | Status   |
| --- | ---------------------------------------------------------------------------------------------- | -------- |
| Q01 | What provider-neutral financial history belongs in BFF?                                        | Accepted |
| Q02 | How do payment schedules relate to resource access, duration and consumable benefits?          | Accepted |
| Q03 | How are overlapping purchases/benefits combined, and who defines those rules?                  | Accepted |
| Q04 | Which plan-change timing/proration capabilities are shared versus Business policy?             | Accepted |
| Q05 | How are included/prepaid units and postpaid usage accounted for, limited and billed?           | Accepted |
| Q06 | How do Businesses configure failure/grace/access lifecycle without hardcoded product behavior? | Accepted |
| Q07 | How are Business refund policies registered and evaluated?                                     | Accepted |
| Q08 | How do refund/dispute facts affect different kinds of benefits?                                | Accepted |
| Q09 | What shared human approval/execution interface handles financial actions?                      | Accepted |
| Q10 | How do payer, account authority and provider-customer privacy relate across Businesses?        | Accepted |
| Q11 | Which shared billing components and provider-hosted flows can each Business use?               | Accepted |
| Q12 | How do Business offers map prices/currencies/tax presentation to providers?                    | Accepted |
| Q13 | How do test/mock access and live payments coexist and transition per Business?                 | Accepted |

### Q02 — Charge schedule versus purchased benefits

**Issue:** One-time payment, subscription, resource access and credits are not
mutually exclusive alternatives. The first two describe charging; the others
describe what a customer receives.

**Options discussed:** Account-wide plans only; shared charging/benefit concepts
configured by each Business; or separate custom payment logic per product.

**Accepted direction — 2026-10-15:** Support configurable combinations:
one-time and recurring charges can grant specific-item access, account-level
access, a time-bounded right, consumable usage units, or a bundle. Andrew gives
buying a book, subscribing and buying credits as examples; TableCards is not the
global model. A subscription may also include a periodically funded allowance.

**Clarification — 2026-10-15:** The same named usage unit can have multiple
funding sources on the same account: subscription-included units that reset or
expire each period, separately purchased prepaid units, and authorized postpaid
usage billed afterward (for example an enterprise agreement). These are not
mutually exclusive products or different units merely because their funding
differs. A subscription may bill annually while funding monthly allowances;
charge cadence and allowance cadence must remain distinct. Andrew wants the
foundation to accommodate these combinations eventually, not deliver every mode
in the first build.

**Recommendation and why:** Keep the charge and the benefit connected but
distinct. The provider proves payment; BFF records its once-only grants and unit
effects; each Business defines offer content, resource meaning and permitted
consumption. This avoids embedding weddings, AI images, one currency or a
universal ninety-day rule in shared code while reusing reliable money handling.

Included/prepaid funding and future postpaid usage are desired model shapes,
not a cash wallet, transferable money or approval to implement every billing
mode now. Postpaid usage creates a billable obligation, not a positive prepaid
balance. Provider support for collecting it must be verified separately. Credit
pricing, expiry, refund consequences, accounting depth and what must be delivered
in the initial slice remain for Q05/Q08 and final scope acceptance. No credit pack is added to the
TableCards catalog by this direction. Physical fulfillment/inventory/shipping
are not implied by the illustrative book example.

The original Q02 Event Pass activation question was **not answered**. Its chosen
resource, ninety-day start and repair/overlap rules remain TableCards-specific
configuration/journey decisions, not global defaults.

### Q03 — Combining overlapping benefits

**Issue:** A customer may hold a subscription plus a purchased item or usage
pack, and the same unit may also be authorized for postpaid usage. A new purchase
should not silently erase old rights or multiply benefits. A monthly reset must
not erase independently purchased units.
**Options:** One exclusive account plan globally; configurable composition of
shared grant types; or fully Business-owned entitlement logic.

**Accepted direction — 2026-10-15:** Andrew confirms separate balances for the
same unit, with source-specific restrictions and configurable consumption
priority. Shared machinery tracks and applies these rules; Business-owned
configuration supplies the restrictions and ordering. Existing independent
allocations must not be overwritten merely because another source is added.
This resolves the shared composition capability, not every offer's combination
policy, exact consumption ordering or initial implementation scope.

Andrew describes this as a ledger. More precisely, it is an account-scoped
**usage-unit ledger**: traceable grants, consumption and corrections by source,
with current balances. It is distinct from Q01's payment journal and is not a
decision to build a general double-entry accounting system or cash wallet.
Postpaid billable usage remains distinct from prepaid balances. The exact data
model and audit depth stay for Q05 and subsequent approved planning.

**Recommendation:** Shared grant types and provenance, with explicit
Business-defined composition: replace an exclusive plan, preserve an independently
bought item, add purchased units, or renew a time window as appropriate. Never
infer that a second webhook is a second purchase. This supports varied products
without rewriting payment reliability. Its trade-off is explicit combination
rules; avoid an arbitrary executable rule language. TableCards overlap cases
remain a concrete validation example, not a policy for every Business.

For the same usage unit, preserve source and expiry separately even if the UI
shows a combined available amount. A candidate consumption policy is earliest
expiry first, then prepaid units, then explicitly enabled postpaid capacity.
This is a recommendation to discuss, not an accepted universal ordering; Business
eligibility, offer restrictions and explicit postpaid limits take precedence.

**Next discussion — Q04:** Whether to hardcode one plan-change timing policy,
expose a bounded set of Business-configured modes, or build bespoke workflows.
The initial, unaccepted recommendation was configurable modes, with a paid upgrade taking
effect immediately after confirmed payment and a downgrade at the next renewal,
where supported, while allowing a Business to choose differently. Andrew then
expresses a preference for immediate changes in either direction, with unused
old-plan value offset against the new plan; see Q04. Immediate
changes provide access sooner but need explicit charging/proration treatment;
renewal-time changes are simpler to explain but delay the change. This default
and the available modes are not accepted merely by resolving Q03.

### Q04 — Changes to recurring plans

**Issue:** Charging/proration mechanics and permission changes are related but
not identical, and providers differ in supported timing.
**Options:** One global change policy; a small set of declared supported modes
per Business/offer; or bespoke change workflows for every Business.

**Accepted clarification — 2026-10-15:** Andrew distinguishes upgrade, downgrade
and cancellation as three separate actions, potentially with different options.
Do not equate a downgrade to stopping renewal. Represent their policies separately
in Business/offer configuration, constrained by actual provider support and
mandatory rights. That initial clarification alone did not select defaults;
the subsequent Q04 decision below records Andrew's choices.

**Q04 accepted — 2026-10-15:** Business-defined defaults with optional,
authorized per-account overrides for selected supported policy settings.
An account without overrides inherits its Business/offer defaults. Andrew calls
this part of the programming/configuration structure, not a reason to ask him
to decide every account's values now. Keep upgrade, downgrade, cancellation and
seat-quantity rules separate. The discussed normal directions are a fresh paid
period/new renewal date on plan upgrade with unused old value returned;
plan downgrades at renewal; and seat-only additions prorated to the existing
renewal date, with reductions normally effective at renewal. Accounts may need
different supported behavior because of agreed terms or applicable requirements.

Mandatory rights cannot be disabled by an account override. Treat actual
provider capabilities as constraints; if a required outcome is unsupported,
surface it for an authorized resolution rather than silently applying a
noncompliant default. This does not assert any specific legal entitlement or
provider operation exists for every account. Resolve policies from trusted
server-side configuration/facts, not arbitrary customer text or an unchecked
browser flag, and retain the effective policy/version with the quoted action.

This accepts the policy model and the discussed normal behavior, not every
future mode, exact schema or implementation plan. Andrew explicitly separates
future extensibility from initial delivery. Provider reset/refund/charge
compatibility and exact settlement remain technical/commercial verification;
refund eligibility and benefit effects remain Q07/Q08. Q05 is next; nine open.
Do not keep Q04 open merely because those later checks have not been performed.

**Recommendation:** Small explicit modes, provider capability checks and a
Business compatibility check before the financial action. Shared code owns
preview/approval/idempotency, not product-specific usage-fit rules. Immediate
versus renewal-time change and credit/refund treatment are offer policies,
not universal defaults. This reuses common operations while exposing unsupported
provider behavior honestly. Never prevent cancellation merely because the
customer exceeds a lower plan's resource limits.

**Andrew's current direction — 2026-10-15:** A plan upgrade should start a fresh
full billing period immediately, move the renewal date, and return the unused
old-plan value. This is not merely charging a difference for the remainder of
the old period. He describes refunding the unused portion and paying a full new
month. A permitted customer-approved net settlement against that full new charge
is financially distinct from retaining the old renewal date; do not conflate the
two choices or promise a completed cash refund before provider confirmation.

**Review clarification — 2026-10-20:** Andrew reiterates that this policy is
already answered: return the unused amount as a cash refund, charge the full new
month and start the new period at upgrade. Do not reopen cash versus account
credit or treat the earlier net-settlement discussion as permission to substitute
credit. The provider-supported execution/recovery sequence remains verification
work; the desired commercial outcome is not a new vote.

Refund the appropriate amount against the original provider transaction and
original payment method, keeping the new full-period charge separately linked
to the upgrade. Andrew's stated goal is preventing the customer receiving the
same money twice through refund plus dispute/chargeback. Correlate partial/full
refunds, pending requests, reversals and disputes to that payment and reconcile
their actual outcomes; do not issue another refund merely because a dispute
arrives or a callback is repeated. A refund request is not settled money. Do not
promise that a completed refund technically stops every bank dispute or overlapping
provider debit. For partial refunds, the original transaction also retains an
unrefunded portion. Applicable provider handling still needs verification; no
guaranteed bank outcome or chargeback immunity is approved. Sources/limits are in
[research section 20](../../docs/research/261015-paddle-payments.md#20-original-payment-refunds-and-overlapping-disputes--2026-10-20).

He clarifies a downgrade means moving to a cheaper plan and prefers it to take
effect at the next renewal, retaining the already-paid plan until then, unless
applicable obligations require another outcome. Cancellation/nonrenewal is a
separate action, not another name for downgrade. He now asks how adding/removing
individual paid seats should work. His subsequent Q04 acceptance above adds
the seat defaults and per-account override model; provider verification is not
yet performed.

**Verified provider distinction — 2026-10-15:** Paddle supports prorated charges
for subscription changes. With a retained billing period, the new plan's remaining
period cost can be netted against unused old-plan value. A negative net amount
can produce customer credit for future transactions in the same currency, not
automatically a cash refund. Sources: [proration](https://developer.paddle.com/concepts/subscriptions/proration/),
[subscription changes](https://developer.paddle.com/build/subscriptions/replace-products-prices-upgrade-downgrade/),
[customer credit balances](https://developer.paddle.com/build/customers/get-customer-credit-balances/).
Provider monetary credit is distinct from BFF usage-unit balances. Its
customer-level scope must also be considered under Q10, not assumed isolated to
one BFF workspace. No provider changes or financial actions are performed.

**Alternatives to discuss:**

- Immediate net proration: reuse the provider's preview and existing subscription;
  charge a positive difference and retain a negative difference as bill credit.
  Relative effort: Medium. Avoids separate refund-and-repurchase outcomes, but
  customers must clearly understand that bill credit is not cash back.
- Immediate change plus actual refund: return unused paid value and charge for
  new coverage under an explicitly chosen period rule. Relative effort: Higher.
  Needs separate refund/payment reconciliation and careful handling if only one
  succeeds; provider approval, timing and fee treatment must not be assumed.
- Deferred change: continue paid coverage until renewal, then switch. Relative
  effort: provider-dependent. Avoids mid-cycle value settlement, but delays the
  requested change. It is a candidate downgrade mode, not a confirmed universal
  policy or a substitute for cancellation/refund rights.

**Recommendation, adjusted to the expressed direction:** Treat plan replacement
and seat-quantity changes as separate configurable actions. A plan upgrade may
start a fresh period as Andrew prefers, while a future downgrade can preserve
the paid period. Show actual new-period dates, charge, unused-value credit/refund
and effective date before consent. Do not describe gross full-period collection
as unqualified extra earnings: unused-value return and fees still matter.
Business configuration remains constrained by mandatory rights/provider rules.
No change may erase consumed units or silently grant a full extra allowance
(Q05/Q08). The provider-supported reset/refund/charge sequence needs explicit
verification; a cash refund and a new charge are not one atomic operation.

### Q04 seat-quantity clarification — accepted default with configurable exceptions

Per-seat pricing is a generic future Business example, not a new TableCards
offer. Distinguish a price tier with included seats from a genuinely per-seat
price, and distinguish paid seat capacity from a person's membership/access.

**Andrew's clarification — 2026-10-15:** Each plan may have fixed included seats,
a customer-selected paid quantity, or included seats plus separately priced
extras. The recurring amount may therefore vary with quantity within a plan;
changing the plan can also choose a new seat quantity. There is no requirement
to create a different named plan for every possible team size. The Business
defines the supported pricing model, included allowance, quantity limits and
provider price bindings; shared code validates and presents the resulting quote.
This is an agreed modeling direction, not approval of every possible pricing
formula, exact schema or initial per-seat implementation.

Use three separate concepts: plan/pricing rules, paid seat capacity and assigned
members. Subscription-funded seats are reusable capacity, not consumable credits
or cash stored in a wallet. Assigning an available paid seat does not purchase it
again; a membership removal is not automatically a paid-quantity reduction.
Under a paid-capacity offer, eight purchased seats with six assigned still means
paying for eight until an authorized capacity change takes effect. Usage-based
active-member billing would be a different explicitly chosen offer policy.

Illustrative monthly pricing, before tax/discounts: fixed five-seat bundle $20;
per-seat $4 × selected quantity; or $20 including five, plus $4 for each extra.
The last option with eight total seats is $32, not $20 + $4 × eight. Keep
"total seats" versus "extra seats" unambiguous in quotes and provider mapping.
Preview a plan-plus-quantity change as one coherent commercial target; do not
charge for a plan first and discover afterward that its target quantity is
invalid or materially changes the price. Distinguish tier-plan replacement from
ordinary quantity changes before applying their timing policy. The unchanged
renewal date for quantity-only changes is accepted as the discussed default,
with supported Business/account-specific exceptions and future delivery bounded
separately.

- **One renewal date, prorated additions and scheduled reductions (recommended):**
  Reuse the current subscription, quantity/proration previews and shared authority
  checks. Activate additional capacity after verified required payment; charge
  only its remaining-period cost. Preserve paid capacity until renewal and lower
  the next bill for a reduction. Effort: Medium. Needs explicit pending-reduction
  state and revalidation, but avoids changing the whole team's renewal date.
- **Restart the whole period for every seat change:** Reuse a verified plan-reset
  mode if the provider supports it. Effort: Higher. Each personnel change can
  move renewal dates and cause whole-subscription refunds/charges, creating
  harder-to-explain totals and more independent financial outcomes.
- **Separate billing period per seat:** Keep individual purchase provenance.
  Effort: Higher. Many renewal dates, invoices and cancellation paths complicate
  the workspace's bill; do not add this without a demonstrated caller.

Example without tax/discounts: at $10/seat/month, adding one seat with exactly
half the paid period left costs $5 now. At renewal, six seats cost $60 rather
than five costing $50. Actual provider rounding and dates come from its preview,
not a hardcoded thirty-day month. Paddle documents quantity changes and
proration in [seat/item changes](https://developer.paddle.com/build/subscriptions/add-remove-products-prices-addons/).
That proves prorating capability, not that deferred billing automatically defers
the capacity reduction; effective capacity and future billed quantity must be
explicit and reconciled.

Removing an employee must revoke that person's access immediately when requested;
it is not delayed until billing renewal. Under the proposed policy the already
paid seat can remain available for reassignment until expiry; reducing next
period's quantity is a separate authorized billing instruction. Define any
billable-owner minimum and reject/reconcile a requested future capacity below
the then-required membership count without blocking cancellation itself.

Provider verification caveat: Paddle's billing-date guide allows
`prorated_immediately`, `prorated_next_billing_period` and `do_not_bill` for date
changes. Do not assume `full_immediately` with a changed date is supported, or
combine an automatic unused-value credit and a manual refund that returns it
twice. [Billing-date constraints](https://developer.paddle.com/build/subscriptions/change-billing-dates/).
No provider changes or financial actions are authorized by this discussion.

Andrew accepts the ordinary seat-change timing while requiring Business defaults
and optional account overrides. It is not one globally hardcoded rule, and this
discussion does not add per-seat billing to TableCards or the first delivery.

**Operational placement:** Recommend declaring defaults and authorized account
exceptions through validated Codex/operator configuration automation, showing
effective policy/state in the read-oriented backoffice and the actual quote,
dates and terms in the customer flow. No customer ability to edit their own
refund/override rules or new backoffice policy editor is implied; human financial
actions and any required web controls remain Q09.

**Cancellation and regional obligations — 2026-10-15:** Andrew recalls a Google
subscription refund/class-action payment in Israel. His specific case and amount
have not been identified or verified. Google's current
[partial-refund policy](https://support.google.com/googleplay/answer/15576180?hl=en)
does say eligible users in Israel may choose immediate cancellation and request
a refund prorated by remaining days; access ends immediately. Refund settlement
is not necessarily immediate: [Google's timelines](https://support.google.com/googleplay/answer/15576193?hl=en)
give card refunds typically 3–5 business days, sometimes up to ten. This is
evidence of a Google policy, not a verified universal statement about Israeli law
or every product/provider. Q07/Q08 and legal/provider verification must preserve
mandatory cancellation/refund rights; a configurable no-refund or renewal-only
default cannot override them. Future Google Play integration is a portability
example, not approval to implement a second provider now.

### Q05 — Included/prepaid units and postpaid usage

**Accepted direction — 2026-10-19:** Andrew agrees with the proposed source-based
defaults and asks whether they are configurable. Yes: Business defaults plus
optional authorized per-account overrides, applied separately by allocation
source under the already accepted Q03/Q04 policy structure. Included subscription
units normally expire with their allowance period; separately purchased units
retain their own declared expiry and survive ordinary renewals/plan changes.
A monthly allowance reset must not erase purchased units. This is not a promise
that every purchased pack lasts forever or remains usable without any required
feature entitlement. Offer eligibility and pack terms must be explicit.

Expiry, supported rollover, spending priority and plan-change allocation behavior
are policy dimensions, not one global expire/rollover/convert switch. No numeric
pack expiry, particular global ordering or conversion between unlike units is
accepted. A future supported rollover policy can differ from the default without
rewriting the shared machinery. Overrides cannot silently rewrite historical
consumption or remove mandatory rights. This is an accepted configuration model,
not an implemented policy engine or approval to ship all future options now.

Source-linked grant/debit/reservation history remains the basis. Any adjustment
targets its original purchase/allocation, preserving unrelated balances and past
consumption; actual refund eligibility and treatment of consumed units remain
Q07/Q08. For an upgrade starting a genuinely new paid period under Q04, close
the old included allocation under the declared policy and grant the new period's
allowance once from verified evidence, preserving history and prepaid packs.
Do not interpret an arbitrary refresh/plan edit as another paid period.
Postpaid remains a separately controlled future mode, not a positive credit grant
or automatic overage fallback. Its commercial limits/collection specifics are
not required for the initial slice absent an accepted caller. Q05 is resolved
at this policy/model level; Q06 is next, with eight decisions open.

**Issue:** A recurring allowance, lifetime bonus and purchased credit pack can
all fund consumption, but differ in expiry, rollover and refunds. Postpaid lets
an approved account incur a billable amount instead of spending purchased units.
**Options:** Model these distinctions but implement only the first required
funding modes; deliver all included/prepaid/postpaid modes immediately; or build
separate Business-specific usage billing. Cash wallets are a different capability,
not a prerequisite for combining these modes.

**Recommendation:** Reuse typed units and reserve/commit/release, linking each
allocation to its purchase, paid period or other source. Keep purchased versus
included balances distinguishable; consumption order, expiry/rollover and
mid-cycle upgrades must be explicit Business policies. Do not reset consumption
on plan changes or mint benefits just from time passing. A purchased usage pack
needs durable grant/debit/adjustment evidence beyond a mutable balance; the
appropriate audit/ledger depth needs consideration here. Postpaid additionally
needs trusted, once-only usage evidence, agreed pricing/version and billing
period, an explicit credit/spend limit and collection/failure rules. Do not
implement it as an unrestricted negative credit balance or silently enable it
when prepaid units run out. The invoice amount and product-unit count are
different quantities. Any usage correction must reconcile with its original
record so retries cannot bill the same work twice.

Recommend an extensible model with only the first needed modes delivered, rather
than either implementing all future billing now or collapsing sources into a
single balance. This keeps future options open without assuming unverified
provider features. The accepted direction above supplies the source-based
configuration/defaults; exact offer values, provider verification and initial
delivery scope remain to be selected, not an unresolved vote on those defaults.
No cash redemption, automatic top-up or full accounting engine is approved.

### Q06 — Failure, grace and access lifecycle

**Accepted — 2026-10-19:** For a renewal still enabled but its payment confirmed
failed when paid coverage ends, use a three-day grace period as the configurable
default, then restrict unpaid premium capabilities. Business defaults and
authorized account exceptions can change the supported duration/behavior.
Preserve billing recovery, existing data/members and unrelated paid rights;
do not issue a new monthly unit allocation without verified payment. Restricted
mode and retention remain Business-owned; this is not a universal read/export
promise or a cancellation/refund decision. A provider outage/unknown response
is not confirmed nonpayment. Tie grace to the actual covered period and stable
failure episode; retries or duplicate callbacks cannot restart it indefinitely.

Andrew additionally requires an email to the customer. Send an automatic,
preapproved transactional failure notice to the authorized billing recipient,
explaining the failure, payment-recovery action, exact grace deadline and the
access consequence. Do not expose raw payment credentials or unrelated account
information. This fixed billing notice is distinct from operator-approved
substantive support replies; it does not authorize freeform autonomous bot mail.
Recipient/payer authority is still Q10. Further reminder cadence is not selected.

Recommend coordinating one notification owner per notice with the provider,
using stable deduplication/correlation and checking current recovery state before
sending delayed work. A duplicated webhook must not produce duplicate mail or
repeated grace. Reuse adequate provider notices where possible; do not assume
Paddle Retain is enabled or that provider mail reflects BFF's three-day access
deadline. Paddle documents recovery emails in
[Payment Recovery](https://developer.paddle.com/concepts/retain/payment-recovery-dunning/)
and a recovery flow in [payment details](https://developer.paddle.com/build/subscriptions/update-payment-details/).
Actual configured provider capabilities/delivery still need verification; no
email is sent or provider setting changed in this discussion.

**Issue:** Different Businesses may pause service, allow read-only use or retain
different resources after paid coverage ends. Billing retries do not define all
of those rights.
**Options:** One BFF-wide grace/retention policy; registered Business policies
over shared coverage/failure states; or entirely separate lifecycle code.

**Recommendation:** Shared trustworthy paid-through/failure timestamps, with
bounded Business policies and Business-owned execution for resource access,
warnings and deletion. Preserve billing remediation and provenance. This keeps
money semantics reusable without BFF needing to know what “read/export” means.
The trade-off is a real integration contract and recovery/revalidation tests.
The existing TableCards 30/60-day promise remains its own requirement, not a
default for twenty or fifty Businesses.

**Alternatives discussed — 2026-10-19:** Present strict restriction at the end of verified
paid coverage versus a short configurable grace period followed by restricted
mode. Both preserve independent paid rights, billing remediation and data under
the Business's retention policy. Recommend the latter to allow recovery from a
payment problem without treating retries as payment or granting another unpaid
allowance. Grace does not automatically authorize new costly AI work; previously
purchased units remain separately governed by their source/eligibility policy.
Keep existing paid-through rights until their actual end, and do not delete data
or remove team members merely because a renewal attempt failed. Business defaults
and authorized account exceptions configure grace/restricted-mode behavior;
exact duration is a configurable offer setting, not a hardcoded TableCards rule.
Andrew subsequently accepts the three-day default as recorded above.

**Clarification — 2026-10-19:** Andrew reiterates the accepted cancellation
direction: normally stop renewal, while supporting immediate cancellation and
refund where required. Do not treat that as an answer to involuntary payment
failure, or reopen Q04's cancellation distinction. Earlier spoken examples mixed
"they cancel" and "their renewal fails", creating unnecessary ambiguity.

Keep the Q06 example narrow: an account still wants to renew, its paid period
ends on November 1, and its renewal payment is confirmed failed. Should unpaid
premium features restrict then, or after a short recovery grace period? A
three-day grace was initially illustrative and is subsequently accepted as the
configurable default above, not a mandatory global duration. Actual data
retention and restricted-mode capabilities are Business-owned. Voluntary
nonrenewal is not a reason to silently extend paid coverage, retry an intentionally
canceled renewal or ignore an immediate-cancellation/refund obligation. The
cancellation clarification itself did not resolve Q06; the later explicit Yes
does. Q07 is now next; seven decisions remain.

### Q07 — Refund policy ownership

**Accepted — 2026-10-19:** Andrew says the refund promise depends on the Business.
Business/offer-owned published policy may choose a money-back window, usage
conditions or case review, within applicable mandatory rights/provider terms.
There is no global BFF fourteen-day guarantee, no selected TableCards refund
window and no universal case-by-case-only default. The earlier competing
recommendations are superseded by this accepted policy-ownership direction.
A guaranteed eligibility policy and manual verification/execution are not
mutually exclusive; honoring a qualifying guarantee is not discretionary merely
because an operator processes it.

Andrew requests U.S.-focused legal/practice research across subscriptions,
one-time digital purchases and physical goods. See the
[2026-10-19 follow-up](../../docs/research/261015-paddle-payments.md#14-refund-policy-follow-up--2026-10-19).
Its primary-source examples are not a statistical industry survey or legal
clearance. Fourteen days usually means a request within the window, not an
automatic guarantee that starts after two weeks. Consumer/B2B, location, product,
initial versus renewal charge and delivery/use can change the result.

Andrew also agrees that a provider-issued refund within Paddle's authority is
not a BFF veto decision. BFF still verifies/correlates its notification, records
the outcome and applies the declared purchase-specific product effects (Q08).
No refund is performed or provider configuration changed. Q07 is resolved;
Q08 is next, six decisions remain.

**Issue:** Products and legal/provider obligations differ; one blanket refund
window does not follow from sharing a payment service.
**Options:** A common mandatory commercial policy; per-Business declared policy
with optional defaults; or unstructured manual decisions only.

**Recommendation:** Registered per-Business policy and a human-reviewed path,
with provider/legal constraints taking precedence. Shared code validates scope,
amount, approval and result; Business owns published eligibility and reasons.
Optional defaults can reduce setup without becoming hidden global rules. The
earlier suggested fourteen-day TableCards example is unaccepted, not a rule for
all Businesses. The trade-off is maintaining truthful policy settings/wording.

**Earlier question framing — 2026-10-19, superseded by the acceptance above:** Andrew agrees to continue after Q06. Keep
Q07 focused on voluntary commercial eligibility, not re-deciding cancellation,
Business/account configurability or the required operator/audit route. Context:
a customer has paid and used a product, then changes their mind; what promise
do we make beyond applicable mandatory rights/provider terms?

Initially presented two approaches: a published guaranteed-refund window whose
conditions each Business declares, versus requests reviewed by an authorized
operator under a published Business policy with no blanket additional guarantee.
The first is more predictable/generous but needs usage/abuse/cost rules and a
truthful customer promise; the second avoids an unchosen cross-product guarantee
but adds manual handling and requires consistent decisions. The initial
recommendation favored the second, but Andrew instead resolves policy ownership
per Business rather than accepting a single global commercial default. A
guarantee can also use manual processing. Mandatory refunds are not discretionary
goodwill. No duration, exclusion or legal conclusion is selected by Q07.

Paddle's own refund approval can be a separate step from our operator approval;
its [adjustment contract](https://developer.paddle.com/api-reference/adjustments/create-adjustment/)
documents pending/approved/rejected outcomes. That is an execution constraint,
not permission for BFF to ignore applicable refund rights. Q07 is accepted as
above; no implementation or provider action is performed.

### Q08 — Adjustments and benefit consequences

**Accepted initial behavior — 2026-10-20:** Andrew explicitly chooses manual
support/dispute handling at the current early stage. Provider-originated refunds,
chargebacks and reversals are verified and recorded, and open/update a correlated
support case for operator attention. Do not automatically ban, suspend benefits,
cancel renewal, grant extra units, restore an operator restriction or issue an
additional refund as a discretionary remedy solely because one of these events
arrives. Keep financial facts truthful even while a product consequence awaits
review; a reversed payment must not be displayed as still paid. Human-chosen
remedies use the composable tools below and the Q09 interaction. No extra unpaid
period/allowance is granted while waiting. Existing benefit expiry, provider
financial/subscription facts and Q06's failed-renewal policy/automatic email are
not disabled by this manual-support choice. Mandatory obligations still apply.
Manual handling leaves some continued-usage exposure until review; cases must
show their state and cost-bearing benefits so this is visible, not hidden.
Q08 is Accepted for the initial version; eight decisions accepted, five open.
Later Business-specific automation is possible but not selected or enabled now.

**Requested interaction — 2026-10-20:** AI prepares an explicit action with its
parameters and proposed customer message. The operator can execute that exact
action, decline it, or explain why another remedy is preferable so the AI revises
the suggestion in the case. This is a human-triggered operation, not authority
for the model to call mutating tools on its own. Execution and sending a customer
reply remain separate controls. Q09 records the concrete operator interaction
and remaining initial catalog decision. This settles Q08, not the whole
brainstorm or permission to begin implementation.

**Accepted multiple-partial-refund clarification — 2026-10-20:** Andrew wants
several intentional partial refunds against one original payment, not a
one-refund-per-payment restriction. For an illustrative $100 payment, refund
$20 and later another $50: $70 total refunded, leaving up to $30 refundable
assuming no other adjustments/disputes. Each distinct refund has its own
operation identity and audit/outcome; retrying the first $20 request must not
create another $20 refund. All remain linked to the original provider payment
and original payment method. One-promotion-per-payment does not limit the number
of legitimate refund adjustments.

Check the remaining refundable amount using authoritative monetary/item/tax and
provider state, accounting for prior refunds and pending/unknown commitments;
do not let concurrent actions reserve/refund the same remaining value twice.
Disputes/reversals require reconciliation rather than a naive original-total
minus completed-refunds calculation. Paddle explicitly disallows another
adjustment while that transaction has a refund pending approval, so a second
intentional request may have to wait for that state to resolve. This is provider
execution ordering, not a product ban on multiple partial refunds. No refund,
schema change or implementation is authorized by this clarification.
[Adjustment constraints](https://developer.paddle.com/api-reference/adjustments/create-adjustment/).

**Historical partial direction — 2026-10-19; Q08 was still open at the pause:**
**Accepted capability/ownership direction — 2026-10-19, Q08 not fully closed:** Andrew says consequences also depend
on the Business and wants choices available as support tools, including blocking
a person or blocking an account for all its members. Record this shared
capability/policy-ownership direction rather than repeatedly asking for a
universal ban-versus-retain rule. Shared code supplies scoped, auditable actions
and records provider financial facts; each Business owns its supported policy,
and the operator chooses the appropriate response. Do not infer that every
chargeback proves abuse, that every Business must retain the customer, or that
automatic suspension/ban has been approved. Exact automated behavior, commercial
settlement and initial tool delivery remain unselected and must be explicit for
the relevant Business before activation; no silent global default is accepted.
Andrew pauses before final consequence handling is confirmed. Q08 remains Open;
the count stays six. Do not silently convert this partial direction into approval
of the earlier automatic-response proposal or the whole brainstorm.

Requested blocking capabilities have different scopes: a person-level
restriction and an account/workspace restriction affecting its members. Recommend
an account restriction stop use of that workspace without automatically banning
each member from private/other workspaces or other Businesses. Target scope and
affected members must be visible to the operator. Blocking is separate from
subscription cancellation, refunding and data deletion; preserve billing/data
resolution and mandatory obligations. Exact blocking semantics and initial
catalog/surface belong to Q09; no schema change or account action is approved.

**Accepted operational visibility and preference — 2026-10-19:** Andrew says a
chargeback/dispute should appear like a support ticket and he would normally
prefer not to spend time defending low-value transactions. Record a visible,
payment/account-linked support case with verified financial state and the
operator's available actions. Correlate repeated notifications/lifecycle updates
with the same case rather than opening duplicates. AI may suggest actions and
a reply, but does not execute mutations or send that reply. No BFF courtroom,
evidence-submission/representment workflow or routine manual defense work is
requested. This is not a second refund after a reversal, nor a blanket promise
to return all other purchases. Paddle itself can automatically contest disputes;
the preference does not prove that we can disable that provider behavior.
Current source: [Paddle dispute handling](https://www.paddle.com/help/manage/risk-prevention/understanding-chargebacks-with-paddle).
Case creation/routing is a requirement for later design, not a new tickets table
or implementation authorization. Do not automatically suspend on case creation
unless the applicable Business policy separately selects it.

**Accepted refund direction — 2026-10-19:** Andrew wants a small set of usable,
composable operator tools rather than one automatic refund-to-benefits rule or
a general conditional-policy engine. A customer contacting support may accept
a partial refund plus a discount, bonus units without a refund, or a refund plus
a separately chosen plan/access change. These are examples of supported remedy
capabilities, not a selected universal retention offer or exact initial catalog.
An operator may execute several explicit actions to deliver the agreed remedy;
a cash refund does not itself imply a new plan, deleted account or proportional
credit deduction. Returning money, changing renewal/plan terms and adjusting
benefits remain distinct, intentionally selected effects. Existing mandatory
rights/provider constraints still apply; an optional retention offer or bonus
does not replace an owed refund.

Use bounded actions with concrete targets and amounts, not arbitrary account
editing. A complimentary upgrade should state its duration and what happens
afterward; do not silently rewrite paid-purchase truth or charge for the gift.
Preserve unrelated benefits, customer data and consumption history. Reuse the
agreed operator authority/audit/timeline requirements from Q09 and once-only
processing from Q01. A multi-action remedy is not an atomic provider/database
transaction: record each outcome, show partial completion, and reconcile an
unknown financial outcome rather than repeating it or automatically undoing
successful actions. No workflow-builder UI or complete automatic rules engine
is selected. Exact tools, surfaces, limits and initial delivery remain Q09 work.

**Remaining consequence detail, alongside the ownership direction above:** Bank/card disputes (chargebacks), their reversals, and the
declared benefit-handling path for provider-originated refunds outside an
operator-composed remedy. Do not infer a universal revoke/keep rule from this
discussion or treat a dispute as an ordinary customer refund request. Q08 stays
Open with its refund sub-direction accepted; six decisions remain open.

**Concern, not a decision — 2026-10-19:** Andrew says a bank chargeback makes him
feel like ending the customer relationship: settle what is owed and stop serving
them. He immediately clarifies several times that this is only a feeling and he
does not know the best approach. Do not record an accepted ban, termination,
refund-all or cancellation policy from that statement. There is also no basis
to assume this customer was already banned.

**Refined recommendation, still proposed:** Separate financial protection from
the decision to end service. Use the verified payment-specific restriction below
and notify the operator; do not automatically ban a person or all their accounts
merely for disputing a charge. An operator can review the cause and consider a
separate, Business-scoped end-of-service decision under its applicable terms and
obligations. Settlement must account for money already reversed; do not promise
another full refund, confiscate unrelated paid benefits or delete data. Keep a
path for resolving billing and data obligations rather than interpreting ending
service as refusing all communication. Exact termination scope/notice/settlement
remains unaccepted. A financial recovery can remove its payment-specific hold,
but must not silently undo a separately chosen operator restriction.

Reason for not treating every dispute as abuse: Paddle identifies duplicate or
incorrect charges, processing errors and unrecognized subscription billing among
the possible causes, alongside fraud and dissatisfaction. This is a product-risk
recommendation, not a claim that one termination rule is legally valid for all
Businesses. Source checked 2026-10-19:
[Paddle's chargeback causes](https://www.paddle.com/resources/chargebacks).

**Earlier global-default proposal — 2026-10-19, not accepted:** Finish Q08 with the default for a
verified external full payment reversal, rather than re-deciding the operator's
refund toolbox. For example, a provider reports a chargeback or a full refund
that no BFF operator initiated. Option A: record/alert and leave the affected
benefits usable until an operator acts (simpler manual handling, but continued
unpaid usage/cost). Option B: record/alert and reversibly suspend only the
remaining benefits funded by that reversed payment (source-linked effect handling,
but less exposure to continued unpaid usage). Recommend B as a Business default;
keep customer data, unrelated purchases and consumption history intact. A partial,
tax-only or ambiguous adjustment goes to operator review, with no invented
percentage-to-credits conversion or account-wide suspension. An early signal
without confirmed financial effect is recorded/alerted, not silently treated as
a completed refund. A verified reversal of a chargeback removes its corresponding
restriction only to the extent the original benefits remain valid; it does not
issue a second grant or restart the period. Do not create an additional refund
for money already reversed. This is proposed handling, not permission to change
accounts or issue refunds now; six decisions remain open.

Official sources checked 2026-10-19: Paddle's
[chargeback explanation](https://www.paddle.com/help/manage/risk-prevention/understanding-chargebacks-with-paddle)
describes deduction of disputed funds, proactive refunds for pre-chargeback
alerts and recovery if a dispute is won. Its
[adjustment event contract](https://developer.paddle.com/webhooks/adjustments/adjustment-created/)
distinguishes refund approval, chargeback/warning and reversal events. Classify
the verified financial effect, not just an event name containing "warning."
The proposed product restriction above is our design choice, not a claim that
Paddle automatically manages BFF access.

**Earlier proposal — 2026-10-19, not accepted as a universal refund rule:** Example: a customer buys 100 usage
units, consumes 60, and the provider confirms a full refund. What happens to the
40 unused units? Options are automatic declared purchase-specific effects, manual
effect decisions for each refund, or a hybrid. Recommend a configurable hybrid:
full refund normally withdraws the unused rights funded by that purchase;
consumed units remain recorded as consumed, without inventing negative balances
or new charges. Unrelated purchased/included units and customer content remain
untouched. Partial goodwill refunds need not revoke benefits; ambiguous partial
refunds/consumed-benefit cases go to an operator unless an explicit safe policy
defines the effect. Money reversal is separate from ending subscription renewal.
This does not automatically cancel an otherwise active subscription or delete
data. Act only on verified authoritative outcome, not a pending request; keep
the state distinctions below. Business defaults/account exceptions configure
supported effects; mandatory rights remain constraints. Q08 stays open; six
decisions remain.

**Issue:** Returning money for a license, a consumed credit pack and a subscription
can require different consequences.
**Options:** One global revoke-all rule; generic adjustment facts with
Business-defined effects on the original grants; or completely local handling.

**Current direction:** Shared financial history and once-only adjustment/effect
handling, with explicit operator-composed refund remedies as agreed above.
Business-owned provider-originated/dispute benefit policy, visible support cases
and scoped operator blocking choices; the initial remedy default is now manual
as accepted on 2026-10-20, superseding the earlier automatic-hold proposal. Preserve
consumption history, unrelated purchases and data. Pending/rejected, partial,
tax-only, full, dispute and reversal facts stay distinct. Consumed credits and
already delivered resources require explicit policy, not negative balances or
a universal “refund means delete” shortcut. More policy work is the trade-off
for respecting different products and keeping reconciliation reliable.

### Q09 — Human financial actions

**Accepted — 2026-10-20:** Andrew clarifies that every relevant support/ticket
action available to the operator must also be available for the support bot to
suggest. Use one shared, Business-scoped action catalog, not a separately reduced
bot-only refund/credit subset. This includes discounts, plan changes, temporary
benefits or restrictions whenever those supported operator capabilities are
actually available and relevant. Do not invent nonexistent tools or expose
unrelated infrastructure/secrets/administrative operations as ticket remedies.
Adding a relevant operator action should also supply its proposal metadata and
validation for AI assistance, rather than requiring a separate bot integration.

Andrew wants as much preparation/automation as practical, but initially every
mutating support action still needs explicit human approval/execution. The AI
prepares the exact target/arguments, reason and proposed customer message; the
operator can Execute the reviewed action, reject it, or explain a different
choice and receive revised suggestions. The approved operator request is
executed through the validated action service; the model gets no independent
permission to run mutations. No ticket-wide blanket approval or silently
executed additional actions. Customer Send remains separate and exact-content
approval-gated. Backend scope/current-state/financial checks, idempotency and
authoritative audit plus readable timeline evidence remain required. No new
per-tool operator approval matrix is selected. Existing permitted reads and
assigned skill loading remain automatic.

This resolves Q09's shared execution/interface direction, not a mandate to build
every hypothetical future remedy/provider capability before the first release.
Concrete Business offers and supported implementations determine availability;
there must be proposal parity for the relevant tools that are delivered. The
earlier focused-versus-full framing was not the choice Andrew wanted to make and
is superseded below. Q09 is Accepted; four decisions remain, Q10 next. No UI,
bot write tool, schema or live action is implemented by this decision.

**Earlier question framing — 2026-10-20, superseded:** Which support actions belong in
the first delivery, rather than merely being possible later? Do not re-ask
whether the operator or AI acts; that boundary and the requested backoffice
interaction are already agreed below. One proposal is a focused refund/unit/
restriction toolbox first; the alternative also delivers every discussed
discount, plan-change and temporary-upgrade remedy immediately. Normal customer
subscription lifecycle work under Q04 is not removed by choosing a smaller
operator-support toolbox. Exact tool availability follows Business capabilities.

**Initial-catalog options, not accepted:**

- **A — Focused support toolbox.** Full/partial refund on an identified payment,
  bonus-unit grant, and scoped user/account restriction plus restoration. Leverages
  Q01 payment/effect evidence, Q03 source-labelled units and Q08 manual handling;
  subscription businesses still need their accepted normal lifecycle flows.
  Lower relative effort than B; risk is needing a validated operator/provider
  path for uncommon remedies not yet exposed as prepared action cards.
- **B — All discussed remedy cards initially.** Add case-specific discounts,
  operator plan changes and temporary upgrades immediately. Leverages the same
  guards and Business catalog, but each offer/provider needs truthful pricing,
  expiry and settlement semantics. Higher relative effort and broader financial/
  entitlement verification, but fewer support tasks require leaving the case UI.

**Earlier recommendation, not selected:** A for the first support-action surface, with
the others retained as requested capabilities rather than a general rules engine.
If a real first offer needs a particular plan/discount remedy, include it
explicitly instead of pretending all future tools already exist. Andrew has not
chosen A or B. This is scope exploration, not an implementation sequence.

**Prepared actions and feedback — 2026-10-20, requested:** Show a concrete action
card with the reason, Business/customer/account target and meaningful effects:
for example, a refund's original payment/amount/currency or a restriction's exact
user/workspace scope. The operator's explicit Execute click triggers that shown
action through the validated operator path; no separate role/approval matrix is
required. One click must not silently execute other suggestions or send a reply.
The operator can reject/edit or explain a different choice and receive revised
suggestions. Use feedback in the current case; do not silently turn it into
global policy or claim automatic model retraining. Recheck current state/scope
at execution, invalidate obsolete proposals, record results and prevent duplicate
effects. Unknown provider outcomes are reconciled, not blindly retried. A reply
must not claim an action succeeded before verified evidence exists. These are
workflow requirements, not newly implemented UI, API or schema.

**Issue:** Operators need evidence and an authorized way to act across Businesses,
without financial powers leaking into support bots or deployment credentials.
**Options:** Provider dashboard plus shared BFF evidence; secured shared backoffice
controls; or operator CLI actions.

**Accepted operator-access requirement — 2026-10-19:** Andrew requires these
actions to be executable by an authorized operator through the backoffice or a
conversation with Codex using a validated operator command. They are not merely
optional future bot suggestions. An implemented support capability must ship
with at least one usable operator execution path and its evidence, not just an
internal endpoint. This does not mandate building both web and CLI surfaces for
every action immediately, nor grant autonomous bot authority.

**Recommendation:** One guarded action service with shared scope, exact-action
confirmation and audit checks. Use validated Codex/operator CLI for conversational
execution and repeatable operations; add customer/case-scoped backoffice controls
where direct human handling justifies them. Provider administration can remain
an external fallback, not the only BFF support-action route. Q09 stays open for
the concrete initial actions, permissions/limits and chosen first surface; do not
reopen the accepted requirement that usable operator execution is necessary.

**New support-action ideas — 2026-10-19:** Andrew proposes giving a customer a
gift/bonus, granting a specific account exception and requesting a refund as
potential support tools. He explicitly distinguishes the higher burden of a
cash refund from granting bonus usage credits. Record these as separate
capabilities, not one undifferentiated financial permission. They belong to Q09,
which stays open; no new numbered question or current write-tool permission is
created. Existing support tools remain read-only and substantive replies still
require the operator's exact Send.

**Composability requirement — 2026-10-19:** The Q08 discussion confirms that
authorized humans need independent refund, discount, bonus-unit and temporary
plan/access actions that can be combined for a case, rather than one rigid
"refund package." Refund execution and product adjustments remain distinct;
each action has its own authority and durable outcome. This records the
capability requirement, not approval of every example in the first release.
Choose concrete initial actions/limits and backoffice versus validated Codex
execution here. Existing read-only bot scope is unchanged.

**Operator versus AI clarification — 2026-10-19, accepted:** Andrew does not want
a new per-tool permission/approval matrix limiting the trusted operator for this
initial design. The operator can choose and execute the supported remedies in
their authorized backoffice/Business scope. Existing authentication, scope,
financial validity, once-only execution and audit requirements remain; this is
not permission to bypass provider constraints or rewrite arbitrary payment facts.
The support AI remains advisory: it knows the relevant available-action catalog
and may suggest a combination of actions and a matching customer reply, but it
cannot execute state-changing tools itself. Approving a reply or accepting a
suggestion does not silently grant the bot execution authority. The human carries
out the actions through the supported operator path and separately chooses Send;
proposed actions must not be described as completed before their outcomes are
verified. No extra operator RBAC product is selected. Q09 remains open for the
concrete initial action set and execution surface, not whether to enable
autonomous AI financial actions.

Recommended action/risk separation:

- **Bonus usage grant:** Internal, source-labelled product-unit allocation with
  recipient, unit type, amount, reason, expiry, actor and a stable operation ID.
  Preserve purchased/included balances and spent history. Lower payment-system
  risk than a refund, but not economically free: impose authorized per-action
  and per-account/period limits before considering automation. Retrying a gift
  must not grant it twice. A complimentary unit is not provider money credit.
- **Account exception:** A separately scoped, authorized policy/entitlement
  change with explicit affected settings and duration; not permission to change
  arbitrary account data or override mandatory rights.
- **Refund:** A proposed adjustment to an identified original payment, with exact
  amount/currency, verified eligibility, human authority and provider execution/
  reconciliation evidence. Retain pending/unknown/failed/completed distinctions
  and the no-blind-retry safeguards from Q01. Receipt of a request is not proof
  that money was returned. Actual execution and benefit consequences remain
  Q07/Q08/Q09 decisions.

Use shared action validation and audit machinery, not separate implementations
per support bot. Earlier per-tool permission/automatic-gift proposals are not
the selected initial design: the human operates the supported tools, and the AI
only proposes actions and a reply as clarified above. Codex/operator CLI and any
backoffice control must use the same scope, financial-validation, idempotency
and audit guards; at least one supported operator execution route is required
with the capability. Choosing the initial catalog/surface remains this
question's work. Later autonomous action policy would require a new decision.
Bonus credits should not be treated as a substitute for an owed refund.

**Accepted evidence requirement — 2026-10-19:** Andrew distinguishes the audit
trail from a readable Business event about a support action affecting a customer.
Keep both roles: authoritative who/what/why/approval/outcome evidence, and a
minimal backoffice customer/account-timeline event linked to the action. Existing
`ownershipTransferAudits` versus general events provides a separation precedent;
the actual `businessEvents` schema records scoped event properties/deduplication,
not a complete action approval/execution audit. Source: shared service
`schema.ts` and service-authorized `operationsState.ts` event ingestion. No new
tables, fields, indexes or retention changes are approved by this distinction.

Recommendation: reuse Q01's durable action/billing-effect evidence where it
serves the audit need, with a stable action reference for the timeline projection.
Record actor, target Business/environment/account, exact unit grant or original
payment/amount, reason, authorization/approval and outcome/timestamps. Normal
action paths append corrections/transitions rather than silently erasing history;
this is not a claim of cryptographic tamper-proof storage. Apply appropriate
scoped access/retention and avoid secrets or unnecessary personal data.

Timeline examples are "Support granted 50 AI units" or "Refund requested";
show "Refund completed" only from verified completion evidence, not proposal or
API acceptance. Generate summaries from the authoritative result rather than
two independently editable copies. Stable action/event keys prevent duplicate
gifts, refunds or timeline entries on retries. Where the writes are local to one
database, commit the authoritative effect and its event together; external money
operations still need pending/unknown/outcome reconciliation. Schema reuse versus
an additional audit structure is deferred to the approved planning/schema review,
not decided from the word "audit" alone.

### Q10 — Payer, account authority and privacy

**Accepted — 2026-10-20:** Andrew explicitly locks in the simple account-based
model and asks to move on. Keep one Owner, optional Admins and Members, without
a new payer/Billing Manager role. Existing Owner manages subscription/account
decisions; keep billing contact/company and provider payment facts as data.
Ownership transfer uses the existing current-Owner confirmation and fresh
sign-in, with a clear warning that billing continues on the existing payment
method. The account's subscription, renewal date, credits, paid benefits and
payment method stay unchanged solely because its Owner changes. No mandatory
card review/replacement, recipient ceremony, cancellation, refund or new charge.
Provider-side contact/access is not magically revoked by changing a BFF role;
preserve historical financial facts and account-specific privacy.

**Admin exception, explicitly accepted:** An existing account Admin may set a
replacement payment method so a team can recover payment while its Owner is
unavailable. This is a narrow customer-account capability, not full billing
administration: no existing card/payment-method details or full customer portal
are exposed, and no ownership transfer, broader plan control, unrelated invoices
or shared payer-history access is granted by it. Members do not gain this power.
After ownership transfer, a former Owner who becomes Admin retains this limited
replacement ability, while losing Owner-only controls. The ability is planned
for real billing, not already implemented in the current no-charge release.

Use provider-controlled entry for new payment details; enforce account/role and
exact subscription scope on the backend, not merely by hiding fields. Provider
UI must be verified to support the required restricted exposure; do not silently
give an Admin a broad portal that reveals the old method/history. An active
subscription payment-update flow can have no charge due, but a past-due recovery
can collect the overdue amount: clearly show and obtain confirmation of that
amount before any such collection. Never claim that every replacement is a
zero-charge action. This is consistent with the checked
[Paddle payment-update guide](https://developer.paddle.com/build/subscriptions/update-payment-details/).
Do not automatically rewrite a shared provider customer's identity/email or
affect its other accounts. Exact provider mechanics remain verification work,
not permission to weaken the approved privacy requirement. No structural schema
change, code, provider write or implementation planning is approved here.
Q10 is Accepted; ten decisions accepted, three open. Q11 is next.

**Card-data clarification — 2026-10-20, accepted:** Andrew does not want BFF to
hold card information at all, not merely hide it from Admins. Payment-detail
entry/storage belongs to Paddle. No BFF customer/Owner/Admin/operator interface,
action card, bot context, durable record, analytics or log should collect, retain
or display card numbers, CVC, expiry, last-four/brand summaries or a saved-card
catalog. Replacing a method launches the appropriately authorized Paddle-controlled
entry flow; it is not editing stored card fields in BFF. We still retain the
necessary provider references, verified amounts/currency/status, subscription
periods and applied effects under Q01. Those payment facts are not card details.
Provider responses/webhooks may include metadata we do not need: filter/redact
it before persistence/logging, rather than assuming Paddle can never send any.
Do not persist whole raw payloads or forward them to the bot just for convenience.
This does not remove signature validation or durable, sufficient financial evidence.

This applies to the Owner too; the Admin exception is permission to initiate
replacement, not a special privacy restriction implying Owners see cards in
BFF. The separate requirement that the Admin's provider entry route not reveal
the existing method/history still needs verification; a general customer portal
is not an acceptable shortcut. Shared billing components in Q11 concern plans,
usage, subscription state and permitted handoff buttons, never custom card inputs
or a card-management database. Q11 remains Open, three decisions remain; no
schema or implementation changes follow from this clarification.

Andrew also wonders whether Owner means the legally responsible person. Current
BFF Owner is an account-authority role; do not infer a legal signatory/cardholder
or personal liability from that role alone. Actual customer/company and required
purchase agreement/authority remain part of the legal/checkout boundary.

**Earlier question/revised proposal — 2026-10-20, superseded by acceptance above:** Andrew says an
independent payer/Owner arrangement sounds unnecessarily complex initially and
asks how real apps handle it. Official-source comparison is saved in section 15
of the [existing research](../../docs/research/261015-paddle-payments.md). It
supports separating billing authority, contact/invoice data and provider payment
details without requiring separate authenticated roles for all three. These are
representative examples, not proof of what most applications do.

**Current BFF terminology:** An account is the container also called a workspace,
not a person's login. It has exactly one Owner, optional multiple Admins and
Members within its seat policy. Owner controls checkout and protected ownership
transfer; Admin cannot replace the Owner or administer other Admins. A transfer
changes the one Owner, not creates a co-owner. There is no Billing Manager role
today. See [auth ADR](../../docs/architecture/adr/0004-business-customer-auth-and-accounts.md#accounts-and-policy)
and [current TableCards roles](../../projects/tablecards/docs/product.md#teams).
Neither current-role clarification nor researching other apps approves changing
the Owner invariant or extending Admin authority.

**Revised options and recommendation, not accepted:**

- **A — Owner-managed billing initially.** Use the existing account Owner for
  subscription/billing management, with separate billing contact/company and
  provider payment details as data. Leverages current Owner checkout/transfer
  and Q01 history. Lower initial effort; finance staff cannot independently log
  in with a billing-only role. Review billing/payment continuity explicitly on
  ownership transfer; do not require that an Owner personally own the card.
- **B — Delegated payer/billing roles now.** Allow distinct authorized billing
  users or funding relationships from the start. More flexible for sponsorship,
  accountants and companies, but higher effort/risk around permissions, consent,
  recovery and provider portal exposure. Preserve the same financial history.

**Minimal transfer UX refinement — 2026-10-20, proposal only:** Andrew says a
company normally keeps its company card when a different person becomes the
account Owner and explicitly asks not to overengineer this. Do not require a
new payer role, mandatory card review/replacement, separate billing wizard or
new recipient acceptance step. The proposed normal experience is the existing
transfer: current Owner selects an active member, confirms the named target and
loss of Owner powers, and completes fresh sign-in. Completion changes the one
Owner; former Owner becomes Admin where enabled, otherwise Member. In BFF, new
Owner gains Owner-only account/checkout controls and old Owner loses them.
Current source: [delivered Team journey](../../projects/tablecards/docs/application.md#team-settingsteam)
and `projects/tablecards/workloads/web/src/pages/team-page.tsx`.

Keep this same account's subscription, renewal date, purchased benefits, credits,
billing contact and provider-held payment method unchanged solely because the
Owner role changes. Add a clear confirmation note: ownership transfer does not
replace the payment method or stop its future charges. If the card is a personal
one that should stop funding the account, arrange replacement before transfer
or an operator-assisted resolution; changing it is a separate deliberate action,
not an unconditional requirement for every company-card handover. New Owner can
use the authorized payment-update route when appropriate. No artificial renewal,
refund, new charge or credit refill is caused by transfer. Preserve historical
payment facts; do not rename all original purchases to the new Owner.

This is a billing-continuity proposal, not a legal conclusion about cardholder
consent. Owner change must not blindly rewrite a shared Paddle customer's email
or expose its unrelated history. A former Owner may retain provider-side payer
communications/access unless separately resolved; do not promise that changing
the BFF role revokes all provider links. Astra's bounded check supports the
minimal design with only the clear continued-charging notice and account-scoped
billing-access caveats. No extra role, modal sequence or implementation is
introduced. Q10 remains Open; four decisions remain.

Recommend A now, leaving B as a later capability if a real Business needs it.
Notion documents Owner billing management; Slack separates billing contacts from
authority; GitHub and Vercel provide optional specialized roles. This justifies
a simpler initial workflow, not a universal claim that Owner and legal payer
must be the same person. The transfer confirmation explains that billing remains
unchanged, with optional review/replacement where needed rather than a mandatory
billing handover wizard. Do not silently rewrite
historical purchases or assuming every transfer automatically authorizes future
charges. Whether a method is kept or replaced depends on the actual handover;
exact policy/provider behavior is unselected. Never expose a former payer's
unrelated records through a customer-wide portal. Shared billing contact data
does not itself grant account access. Q10 remains Open; no new roles, schema or
implementation are approved. Ask whether this simpler initial approach fits.

**Earlier question framing — 2026-10-20, superseded:** May the person/company paying remain
different from the account/workspace Owner? Example: Alice pays for a team, Bob
owns/manages its workspace, and later transfers ownership to Carol. Product
ownership transfer must not silently hand Carol Alice's billing identity or
permission to charge Alice's payment method. This is customer billing authority,
not a new restriction on the trusted backoffice operator settled in Q09.

Two approaches: require the Owner to also be the payer, with an explicit billing
handover/payment setup when ownership changes; or support distinct payer and
Owner relationships, with explicit billing consent/handover and narrow billing
visibility. The first reduces initial role combinations but limits delegated or
company-funded accounts. The second fits more Businesses and preserves history,
but needs clear billing-management/recovery routes. Recommend the second shared
model while allowing a Business to require the simpler owner-pays policy.
Neither choice grants an Owner a payer's other invoices or authorizes future
charges just because product ownership changed. The question is unaccepted.
Exact permissions, handover workflow and safe provider-portal scope still need
verification against the chosen direction; no new billing role/schema is approved.

**Issue:** A payer can fund several accounts/products, while an account's current
Owner can differ from the original purchaser. Provider customer identity is not
a universal BFF user/account boundary.
**Options:** Always equate payer and Owner; preserve distinct roles with explicit
handover; or enforce product-specific restrictions on billing/ownership changes.

**Earlier recommendation, superseded by the simpler proposal above:** Model payer and current authority separately, with verified
relationships and per-Business permitted handover flows. Do not assume a
subscription link isolates the provider's entire customer portal, or change a
shared payer email when one account changes Owner. This supports varied products
but requires a complete route to stop billing and recover access. Existing BFF
accounts stay billing/access containers, not every Business's domain team.

### Q11 — Reusable billing UI and hosted flows

**Accepted — 2026-10-20:** Andrew chooses a ready shared BFF-hosted billing page
with Business-configured branding, offers, plan descriptions and counter labels.
Show plans, subscription state and BFF-held usage on that page; a new Business
only supplies supported configuration and a guarded launch/return integration,
not a bespoke billing page. Business-specific marketing/pricing presentation and
inline product counters remain optional, using the same authoritative facts.
Paddle handles payment entry, not the entire BFF billing/usage page. This closes
Q11: eleven accepted, two open; Q12 is next. No implementation is authorized.

**Earlier question framing — 2026-10-20, then three open:** Where should the reusable customer
billing UI live? Andrew likes reuse and Business styling, but asks whether a
ready shared page/redirect would avoid making every Business create pages. He
then notes that BFF already owns product-unit balances/usage: a standard shared
screen could show them, including configurable counters. This is refinement,
not yet final acceptance of Q11. Shared components and hosted pages are not
opposites: the hosted page can use shared internal components without every
Business importing them or a public embed SDK being built now.

**Repository evidence:** Shared Business-aware sign-in is already hosted, with
registered presentation/return handling. The shared no-charge checkout already
shows the Business/offer and returns to the Business through a provider-neutral
SDK handoff. This is not a full billing dashboard or live Paddle integration.
See [auth ADR](../../docs/architecture/adr/0004-business-customer-auth-and-accounts.md),
the [completed checkout record](../plans/260929-shared-mock-checkout.md) and
`platform/bff/customer-auth/src/checkout.tsx`. Reuse the trusted handoff pattern,
not the assumption that a mock checkout URL grants unrestricted private billing
history. UI location never moves authorization or financial authority to clients.

#### Option A — Standard shared hosted pages

**Approach:** A Business opens a shared, Business-aware billing page for its
account. Show subscription/plan state, eligible offers, BFF-held units/usage and
permitted actions; Paddle owns payment-detail entry. Business mostly supplies
configuration and a launch button/SDK call plus return handling, not a billing
page implementation. It is not literally zero integration or a static trusted
account ID pasted into a URL.

**Leverages:** Existing central sign-in, themed no-charge checkout, SDK handoff
and shared account/access/usage authority.

**Constraints:** Branding/layout are limited to supported configuration; there
is a cross-site transition and one centrally operated customer surface.

**Effort:** Lowest per Business; a maintained shared page still needs to be built.

**Risk:** Confusing redirects/account selection or failed returns can strand
customers unless Business/account branding and recovery/navigation are clear.

#### Option B — Embedded shared components in Business pages

**Approach:** Each Business mounts reusable billing UI in its own route/layout,
using shared APIs and logic rather than rewriting billing rules.

**Leverages:** Existing React/SDK and shared themed-component patterns.

**Constraints:** Each app integrates and tests page/layout/auth/navigation; UI
changes normally ship through the consuming app's build/deployment. Data being
held in BFF does not make embedding necessary.

**Effort:** More integration/release coordination than A; avoids some redirects.

**Risk:** Theme/responsive/state differences across many Businesses; exposing
too much customization can turn one reusable surface into several maintained UIs.

#### Option C — Hosted default with selective in-product presentation

**Approach:** Use A for standard billing; only add in-app plan/usage counters or
Business-specific marketing where they improve an actual product journey. A
usage badge beside an AI-generation button is optional product UX, not required
to show the same balance on the hosted billing page. Keep the same APIs/facts.

**Leverages:** A's central maintenance and Business-owned product context.

**Constraints:** Do not build two complete hosted/embedded billing products or
mandate a public component SDK in the first version.

**Effort:** A initially; extra integration only for a demonstrated in-app need.

**Risk:** Small optional widgets could grow into duplicate management flows;
keep transactional authority and generic behavior shared.

**Revised recommendation, subsequently accepted above:** C with A as the complete default.
Every Business gets a ready shared billing page; no Business must build a page
wrapper or embed counters merely because usage is stored in BFF. The hosted
page can show BFF's existing quota/unit facts, labels, limits, remaining values
and relevant periods. Different supported units (for example generation credits
or export allowances) can be registered as Business-owned definitions/data,
not Business-specific code in the shared service. Exact counter fields/schema
are not approved here. A domain statistic BFF does not hold needs a trusted
Business-backend integration before display; do not invent a value or trust a
browser-supplied counter. This is customer product-unit usage, not revival of
the deferred per-user provider-dollar-spend dashboard.

Business-owned customization can be minimal: product name, supported theme/
colors, offer/counter labels and approved destinations. Optional custom marketing
or inline product counters stay in Business UI. Do not promise arbitrary hosted
HTML/CSS/code injection or a new logo/custom-domain schema. A full embedded UI
or custom frontend is a later need-driven use of the same APIs, not a mandatory
second first-release surface. Astra's bounded UX review supports this hosted-first
placement and selective in-app escape hatch.

Customer journeys must make the current Business/account obvious, honor Owner/
Admin/Member scope, provide mobile/keyboard access and predictable Back/Cancel,
preserve a recoverable destination if return fails, and show verified/pending
financial state on resumption. A returned/abandoned page is not payment truth.
Do not insert a redundant shared confirmation before every provider checkout
when the chosen safe handoff can go directly to the required provider step.
Paddle owns card entry; no card details or masked summaries in BFF. Its broad
customer portal is not a substitute for proving the narrow Admin replacement
scope. The no-card-data boundary reduces exposure, not our responsibility for
secure sessions, authorized billing actions, provider integration and webhooks.

**Earlier component-first recommendation:** Themeable shared billing components
plus headless APIs. Andrew's clarification favors ready hosted pages rather
than requiring every Business to assemble those components; the hosted-first
recommendation above supersedes that initial recommendation. Andrew subsequently
accepts it as recorded above; Q12 is current, two decisions remain. No pages, SDK, schema,
provider settings or deployment are implemented/authorized by this discussion.

### Q12 — Offers, price mappings and tax presentation

**Later clarification — 2026-10-20:** Private packages are first-class offers.
For example, an account-specific large credit pack can have different contents
and its own price, without a corresponding public package or any discount.
Discounts can independently target one offer, several offers or all eligible
offers. Offer eligibility and discount eligibility both apply. This supersedes
the earlier overly narrow suggestion that a special offer is only presentation
wording. A free support gift remains a grant, not an invented paid purchase.
The requested data-model review below explores how to store these distinctions;
it does not approve new Business prices, schema or planning.

**Accepted direction — 2026-10-20:** Andrew confirms the discount direction and
asks to continue. Business-owned offer/price configuration and supported provider
bindings remain the shared boundary. Include broad supported discount creation,
public codes, configured first-purchase reductions, personal identity restrictions,
per-account reuse limits and at most one promotion per payment. No aggregate
cross-account cap or independent marketing targeting/trigger engine now. Concrete
campaign values and provider compatibility remain configuration/engineering work,
not reasons to keep this policy question open. Q13 is next: twelve accepted,
one open. This does not accept the whole brainstorm for planning or enable billing.

Andrew also wants eligibility to accommodate additional supported conditions
later, rather than being modeled as one permanent first-purchase-only flag.
Country is an example of possible extension, explicitly not requested now.
Keep eligibility extensible without implementing hypothetical filters, collecting
extra customer data or introducing arbitrary executable campaign rules. The
first-purchase interpretation uses verified real Business-account purchase
history, not just an inactive subscription. Current support approval and no
automatic marketing restrictions remain unchanged.

The detailed discussion below preserves earlier proposals and the then-current
two-open count; the accepted summary above and register are the current position.

**Earlier question framing — 2026-10-20, then two open:** Andrew asks first to understand
offers versus discounts, customer experience, promotion sources and psychological
trade-offs. Do not ask him to choose configuration versus custom code before
explaining the commercial choices. Public/private availability and broad
configurable discount capability are now accepted below. Specific campaign
values and remaining price/provider constraints are not all selected. Stacking
is explicitly disallowed as recorded below.

**Accepted part of Q12 — 2026-10-20:** Andrew agrees to support both public and
private discounts, configurable per Business; a Business can enable either,
both or neither. Public describes advertised availability, not universal
eligibility. Private account eligibility must be checked; merely knowing a
forwardable code/link does not prove entitlement. Existing human approval for
support actions and replies remains unchanged. This settles availability, not
the whole price/promotion question: Q12 remains current, two decisions open.

**Accepted discount-capability clarification — 2026-10-20:** Andrew wants the
discount creation/redemption features in the initial capability, not only a
future extension or a narrowly fixed set of campaigns. Discounts should be
available across eligible Business-registered purchases, including one-time
items/packs and subscriptions, rather than hardcoded to a particular product.
Provide supported configurable discount forms and durations, without promising
that every imaginable form is available from every provider. Concrete campaign
values remain Business-owned; provider limitations must be surfaced rather than
silently redefining the requirement.

- A public promo code distributed in a video or other channel can be redeemed
  by everyone meeting its declared terms. Sharing is intentional for this mode;
  it is not automatically treated as a leaked personal code or limited to one
  customer globally. Repeat use and per-customer limits are configurable.
- A public first-purchase discount can be configured to apply automatically to
  an eligible first purchase. This is ordinary deterministic redemption of an
  operator-configured policy, not the rejected autonomous marketing/targeting
  mechanism. Confirm eligibility on the backend and keep once-only fulfillment.
- A personal discount can be bound to its intended customer/account, with
  configurable single-use protection. Forwarding or re-entering its code must
  not let another account claim it or the same recipient reuse a single-use
  benefit. Identity scope and concurrency-safe redemption are enforcement work,
  not something guaranteed by secret-looking text or a provider-wide usage cap.
- Keep price-reduction amount, applicable items, who qualifies, code versus
  pre-application, redemption frequency and affected billing periods separate.
  A one-time monetary reduction is distinct from a one-time purchase and from
  an account's one permitted campaign redemption. Shared code stays generic;
  Business data supplies its policy and offers.

**Accepted starter-eligibility capability — 2026-10-20:** Andrew also wants
offers/promotions that only customers who have not paid yet can claim. This is
an eligibility group, not a discount tied to a named individual. A starter offer
can therefore be public but purchasable only by eligible first-time paying
accounts, with or without a code. Account age alone does not decide whether it
is a first paid purchase. Enforce the rule on the backend at purchase, alongside
per-account reuse and non-stacking, rather than only hiding a card in the UI.

Recommended interpretation for a first-ever-purchase offer: check that account's
verified real purchase history for the Business, not merely whether its current
subscription is inactive. An expired subscription does not by itself make a
returning customer “never paid”; mock/test grants are not genuine paid history.
Exact offer/product scope and treatment of refunded or otherwise reversed history
still need explicit terms; do not quietly choose those edge cases here. This
accepts the configurable eligibility capability, not a new starter product/price,
global cross-Business customer blacklist or automatic offer targeting. Q12 remains
current, two decisions open.

**Accepted reuse clarification — 2026-10-20:** Andrew explicitly requires a
per-code, per-account redemption setting: once, a configured number of eligible
purchases, or repeat use with no per-account count limit, subject to the code's
other terms. For example, a Business can permit the same account to buy another
pack with the same discount, or disallow that second redemption. Do not make
every personal code intrinsically single-use: who qualifies and how often that
account can redeem are independent settings. The billing account is the counting
scope here; another member of that account does not create a fresh allowance.
This does not select a cross-account identity/anti-abuse policy.

**Subsequent scope decision — 2026-10-20:** Andrew explicitly does not need an
aggregate redemption cap across accounts. Do not require or build a “first N
customers”/campaign-wide quota as part of current discount scope. Public codes
can serve any number of eligible accounts; personal discounts instead restrict
who can claim them. This does not remove the accepted configurable reuse limit
for each account, and a personal discount may permit repeat use by its intended
account. The earlier optional overall-cap suggestion is not adopted.

Keep redemption count separate from how many subscription billing periods an
already-applied discount lasts. Payment retries, duplicate callbacks and repeated
button clicks must not consume another use or grant twice; concurrent checkouts
must not bypass a restricted allowance. Unknown/pending payment outcomes require
reconciliation rather than assuming a use is free again. Exact enforcement and
provider constraints remain planning work, not new schema approved here. No
specific code's cap is selected globally. Q12 remains current, two decisions open.

**Accepted no-stacking rule — 2026-10-20:** Andrew requires at most one
promotion/discount per payment. Customers must not combine multiple promo codes
to receive cumulative discounts. Count an automatically applied first-purchase
or existing subscription promotion too; a manually entered code must not add a
second discount on top of it. Enforce the final single-promotion quote on the
backend, not only by showing one code field. Do not assume “largest discount
wins” or a particular replacement policy; if replacement is supported, make the
one selected promotion and resulting charge clear before confirmation. This is
a promotion-stacking rule, not a requirement to prohibit multiple purchased items
or supported bundles. Q12 remains current, two decisions open; no implementation
or provider change is authorized.

No automatic discovery of who should receive a marketing offer, autonomous
monetization bot, usage-triggered upsell or unsolicited campaign delivery is
requested now. A possible future monetization bot mentioned in the conversation
does not grant present marketing/action authority or change Q09 support approval.
This clarification expands concrete initial discount capability; it does not
approve extra-credit products for a current Business, a campaign engine, an
implementation plan or provider changes. Q12 remains current, two decisions open.

**Next clarification, proposed:** “Special offer” need not become another
technical mechanism. It can be customer-facing wording for a discount, a bonus
benefit or a supported bundle. Recommend composing supported pricing/benefit
capabilities rather than adding an overlapping special-offer system. A genuinely
new benefit still needs its own explicit scope/terms; the label does not approve
trials, referral rewards, arbitrary bundles or extra grants. Andrew asks whether
it is needed, and has not yet accepted this simplification.

**Usage-triggered top-up example — 2026-10-20:** Andrew describes an account
using all its available AI allowance and being offered a one-time credit pack
at an illustrative 30% below the public site's price. This clarifies that an
offer includes when/to whom it is shown, not only a marketing label: an eligible
pack, discount and presentation condition can compose one targeted offer.
The pack is non-recurring; do not assume “one-time purchase” also means one
redemption per account for life. Exact amount, repeat eligibility, consumption
rules, expiry and initial delivery are not selected by the example. Andrew
subsequently clarifies this is a possible future use case, not a current offer,
credit-pack delivery requirement or request for automated presentation.

**Earlier proposed behavior — not adopted for initial delivery:** A Business registers the supported pack, discount and
eligibility condition; show the relevant offer in product/shared billing when
that trusted condition holds. Customer sees credit quantity, actual price,
applicable expiry and explicitly non-recurring terms, then chooses Buy or
declines. Never auto-charge, enroll in a subscription or change the current
subscription because a balance ran out. Grant purchased units once only from
verified payment; preserve existing source balances. A discounted-pack price
comparison must refer to the same actual pack/terms, not a fictitious list price.
The eligibility check/quote must still hold at purchase, not just when displaying
a button. Do not mistake a subscription allowance reaching zero for all eligible
balances being exhausted when purchased units remain.

Earlier recommendation, superseded by the decision below: bounded preconfigured usage-triggered offers,
not an AI inventing prices or a general campaign engine. Automatic display of a
Business-approved rule is different from autonomous support concessions; an
AI-originated support action/reply retains Q09 human execution/Send. Andrew
rejects building this automatic presentation now. Q12 remains current, two
decisions open; no implemented capability,
provider change, new schema or authority to send marketing messages is implied.

**Accepted scope clarification — 2026-10-20, clarified above:** Do not build automatic usage-triggered
promotions, targeted upsell pop-ups or promotional messages now. Andrew wants
to decide whether and when a particular Business needs them based on real
product/customer context, rather than overwhelm people with irrelevant offers.
Do not assume extra-credit packs are relevant to current Businesses or require
them to be offered. Preserve public/private discount capability and deliberate
operator offers for actual supported products; normal configured public pricing
and automatic application of an eligible first-purchase discount are not new
automated targeting mechanisms. Support AI still proposes only,
with human action/Send. Any future automated offer discovery/presentation needs
a separate Business-specific decision, including when not to show it; this is
not a request to design a campaign engine or reminders now. Q12 remains current,
two decisions open; no implementation or whole-brainstorm approval follows.

**Issue:** Different Businesses may use different amounts, currencies, recurrence
and tax-inclusive/exclusive presentation, including special offers/discounts.
Provider IDs are deployment-specific.
**Options:** Hardcoded shared catalog; validated per-Business offer/price
registration; or product-local catalogs with no shared validation.

**Recommendation:** Business-owned versioned offer definitions and validated
provider bindings, with explicit supported currency/recurrence/tax presentation.
BFF reconciles actual charged amounts and exposes accurate quotes; product copy
matches those facts. Keep provider-specific capabilities and legal constraints
visible rather than assuming identical behavior. This adds registration work
but keeps product content out of shared code. TableCards' current USD prices
are examples/requirements for it, not a platform-wide catalog.

**Requested capability — 2026-10-15:** Andrew also wants special offers and
discounts. Keep these in Q12; this adds no new question and does not resolve Q12
or change the nine-open count. Support a bounded, provider-verified set of
promotion shapes rather than rewriting base offer prices or creating a general
campaign/marketing engine. Candidate modes include percentage or fixed-amount
discounts, scoped per-unit discounts, coupon codes or authorized targeted offers,
and first-purchase, limited-period or ongoing application. Business owns the
terms, eligible offers/accounts, duration and customer-facing wording. Exact
modes, prices and initial scope were not accepted at that point. Subsequent
decisions above accept broad supported discount capability, public/personal
eligibility, configurable per-account reuse, no aggregate campaign cap and no
stacking; specific campaign values remain Business-owned rather than fixed here.

Paddle documents percentage, flat and per-unit discounts, optional codes,
product/price restrictions and limited or ongoing recurring discounts:
[discount guide](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/),
[create-discount contract](https://developer.paddle.com/api-reference/discounts/create-discount/).
Its redemption cap is global to a discount, not per account, and concurrent
checkouts can overshoot it before completion. Expiry also has context-specific
behavior. Do not promise strict per-account campaign enforcement from provider
fields alone; check/apply trusted eligibility through the supported shared flow.

Recommendation: shared promotion validation/quote/provider mapping, with
Business-owned campaign configuration and authorized account eligibility. Retain
base price, actual discount and actual paid amount separately; Q08 refund
consequences use verified paid/adjustment facts, not an undiscounted list price.
Define whether a promotion survives a plan/quantity change and when its renewal
price returns to normal; do not accidentally restart introductory periods through
retries or plan switching. Bonus product units, if offered later, are separate
once-only grants under Q05, not a money discount masquerading as a cash wallet.
Recommend validated operator automation for promotion setup, dashboard visibility
for effective offers/redemptions, and customer UI for codes/quotes/clear terms;
no new backoffice campaign editor or marketing automation is implied.

#### Customer-facing explanation — 2026-10-20, examples not selected terms

Use ordinary terms, not a mandatory marketing taxonomy: a plan/package is what
the customer buys; a discount lowers its price without necessarily changing its
benefits; a promotion is the broader incentive, which might be a discount,
bonus usage, trial or bundle. Everyday “special offer” can mean any of these.

- **Public price promotion:** For an illustrative $10 monthly plan, show “$8 for
  your first three months, then $10/month,” with tax treatment and actual final
  total clear before payment. A visitor may discover this on the Business site
  or in an email/link, then see it already applied on shared billing. A code is
  another distribution method, not a requirement to make everyone hunt for one.
  Lower entry cost may address price hesitation, but temporary-price customers
  may leave when it ends; this is a trade-off, not a conversion guarantee.
- **Private support offer:** An operator may propose a scoped temporary price
  reduction to an eligible account. AI can prepare the supported action and
  explanation, but a human executes it and separately approves the reply. The
  customer sees exact affected renewals and the later price, not an unexplained
  permanent plan change. Do not imply that support messages originate in Paddle
  or that possession of a link proves account eligibility. Inconsistent generosity
  can feel arbitrary, so Business eligibility and terms should be explicit.
- **Bonus value:** Keep the illustrative $10 price and add specified credits or
  another benefit, stating when they arrive and expire. This addresses a need
  for more value rather than a lower bill; it is not equivalent to saving cash
  or necessarily free for us. Preserve source balances and once-only grant rules.
- **Later distribution options:** Referral/partner rewards or other campaigns
  could provide codes/links, but attribution, qualification and abuse handling
  add scope. They are not selected for initial delivery.

Recommendation for discussion: reusable ordinary offers plus bounded price
discounts and existing supported bonus actions, available through Business-owned
configuration and human-operated support as applicable. A Business chooses what
to enable and why; do not require every Business to launch a campaign or build a
marketing engine. Automatic application of an already configured eligible public
promotion is different from AI independently inventing or executing concessions.
Keep customer acceptance of changed billing terms distinct from operator approval.
The accepted rules above settle non-stacking and configurable per-account reuse
without aggregate caps. Concrete campaign eligibility/duration and plan-change
effects remain to be specified; these examples do not accept all of Q12. The psychology here is our design
assessment, not measured evidence that a particular framing wins.

Baymard's checkout research supports avoiding a prominent empty coupon field
that sends people looking for a better deal; prefer applying a known eligible
promotion and keeping an optional code control unobtrusive. FTC guidance supports
truthful comparison prices and clear material terms, not fake “usual” prices,
false countdowns or hidden renewal increases. These are guardrails, not a
jurisdiction-wide compliance conclusion. Sources and provider constraints are in
[research section 17](../../docs/research/261015-paddle-payments.md#17-offers-discounts-and-promotion-experience--2026-10-20).

### Q13 — Test access and real-payment conversion

**Review discussion clarification — 2026-10-20:** Andrew describes mock as a
provider with the same functional purchase/benefit behavior, but no money
movement, not a permanently restricted demo path after live payment. Preserve
that requirement in the concrete journey rather than merely retaining the
current provider-grant denial. A prior spoken assistant suggestion generalized
this into removing paid-access protection; the discussion does not specify a
safe replacement for those guards or permission for mocked refunds to move
Paddle money. Distinguish active test-product behavior from immutable real
financial evidence and provider-originating subscription effects. The exact
paid/mock interaction remains a design finding to resolve, not a new migration
wizard or authorization to disable production guards now.

**Accepted — 2026-10-20:** Andrew clarifies that designated test users must be
able to experience the normal purchase-to-benefits journey using either mock
checkout or Paddle, while remaining test-designated. Do not require a new account
or removal of test designation merely to select the payment route. This is a
checkout-testing capability, not an account migration project. Ordinary Free
customers are separate and follow the genuine Free-to-paid journey.

- **Mock route:** Clearly no charge; the test customer can confirm the simulated
  purchase and receive the corresponding test access/units through authoritative,
  idempotent completion. Preserve the meaningful product experience: offer/price
  selection, discounts where applicable, confirmation, return and receiving the
  right benefits. Mock confirmation is not evidence of a Paddle payment or real
  revenue, and must not enter real financial totals or paid-history eligibility.
- **Paddle route:** A designated test user can also choose provider checkout,
  including actual card payment when intentionally making a real purchase.
  Clearly distinguish sandbox/testing from live charges, and obtain explicit
  checkout confirmation before any real charge. Paddle collects payment details;
  BFF still holds no card details. Only verified genuine provider completion can
  grant provider-paid benefits. This discussion does not authorize a live charge
  or provider mutation now.
- **Shared safety boundary:** Route selection is authorized server-side for
  designated test users within Business/account scope, not a public mock bypass
  or arbitrary impersonation. Preserve existing mock eligibility/isolation and
  protected paid rights; mocked actions cannot overwrite real paid access,
  corrupt paid balances or act as real refunds. Paid/mock coexistence details
  need explicit, tested separation during planning rather than quietly removing
  current protection. Do not force a visible test-account migration wizard.
- **Verification ownership:** Andrew mainly wants to assess buying and receiving
  the product, not manually rehearse disputes/refund edge cases. Codex owns the
  relevant automated negative/idempotency/provider-event tests during eventual
  implementation. Do not build a test-user dispute-management UI. Assuming
  Paddle's checkout works is not a reason to skip checking our integration,
  signatures, verified fulfillment or recovery.

The earlier statement “no work on test users” rejects speculative migration and
test-only workflow optimization, not this clarified ability to choose mock or
Paddle and experience fulfillment. Existing flag removal still preserves completed
access/data and does not charge anyone. No migration/deletion/reset of existing
test users or real benefits is approved. Q13 is accepted, leaving zero numbered
questions open. The whole brainstorm still awaits explicit approval before an
implementation plan; no code, schema, provider setup or deployment is authorized.

**Live integration-check intent — 2026-10-20:** Andrew explains that he may use
his own card with the family's Business to verify the actual Paddle integration,
not because test users need a special conversion lifecycle. Preserve that
optional intentional live-checkout path. It is still a genuine financial
transaction, not a mock or automatically cost-neutral transfer: provider fees,
retained refund fees and live reporting can apply. Routine integration checks
can use Paddle sandbox without real money; sandbox does not prove every live
behavior. Do not infer blanket authority to run charges/refunds, promise that
self-purchases are free, or assert a provider prohibition not established by the
sources. Applicable provider terms and an explicit live checkout confirmation
remain necessary before a real test purchase. This is a clarification, not a
new numbered question or overall approval to plan/build. See
[research section 18](../../docs/research/261015-paddle-payments.md#18-live-purchase-testing-intent--2026-10-20).

**Earlier question framing — 2026-10-20, then one open:** This concerns operator-designated
test users allowed to use no-charge mock checkout, not ordinary Free customers.
A real Free-to-paid upgrade keeps the same account/data and requires genuine
checkout/payment; it is not the unresolved test-conversion question. Andrew asks
to clarify this distinction before selecting a policy. The current test flag
is on the Business customer; do not invent an implemented account-mode field.

The unresolved narrow choice is whether designated test usage stays in separate
test accounts or needs a deliberate same-account real-payment conversion. Such
a conversion is only proposed, not implemented/accepted. Removing designation
alone must continue preserving completed access/data as already agreed; no mock
purchase becomes revenue or causes a real charge. A possible conversion that
replaces simulated benefits would require a separate explicit action/choice,
not reinterpretation of the existing flag. If test accounts are only for testing,
do not build a speculative conversion workflow without an actual need.

**Issue:** Reusable test behavior must not depend only on deployment or become
fabricated payment truth when a Business goes live.
**Options:** Preserve explicit mock identities/grants with deliberate conversion;
force migration at provider activation; or permanently separate test accounts.

**Earlier recommendation, superseded by the accepted clarification above:** Keep the accepted test-user boundary and visible mock
provenance, with explicit per-Business conversion rules and confirmed real
purchases. Preserve data/consumption and avoid surprise charges or reset bonuses.
This supports safe testing even in production. Handling residual simulated
benefits and member eligibility must be explicit, not an automatic reinterpretation
of old grants. The previously accepted preservation rule remains unchanged
unless Andrew explicitly revises it.

## Concerns recorded as required safeguards, not open safety votes

- Idempotency across intent, outbound claim/unknown result, webhook identity,
  economic fulfillment, monthly allowance, adjustment and cross-service effects.
  Reconciliation shares the same guards. No blind retry after a lost response;
  lease expiry does not prove remote failure.
- Verified server authority/catalog, raw-body signature validation, durable
  acknowledgment and scoped async recovery. No grant based on buyer email,
  browser redirect, arbitrary metadata or arrival order.
- Separate current entity ordering from historic payment facts. No clock-only
  paid renewal, maintenance-transaction refill or proration-as-full-month shortcut.
- Preserve members/data on failure and consumption after refund. Financial
  evidence and product content have different retention; recovered accounts
  must invalidate stale deletion work.
- Separate sandbox/mock/live and simulation from paid truth; native secrets only.
  No card credentials, guest content or unnecessary personal data in records/logs.
- Currency-aware exact amounts; distinguish gross/tax/fee/net/payout/MRR. Product
  unit accounting is not cash; no deferred AI-spending dashboard is reintroduced.
- Generic workflow in shared BFF; Business rules/content/resource binding in
  Business code/settings. Included/prepaid units and postpaid billing are desired
  shared model capabilities under Q02/Q05, not approval to implement all modes
  now, a cash wallet or automatic top-up.
  TableCards' annual/per-seat exclusions stay local to its current product scope;
  no unrequested future pricing model is implemented merely for generality.
- Later implementation requires schema approval, backup/recovery suitability and
  proportional security/provider/browser evidence. No financial action authorized here.

## External confirmations — separate from the 13 decision count

1. Actual Paddle sub-$10 one-time/renewal terms, tax/discount/currency boundary,
   retained refund fees and any optional-service costs.
2. Actual seller/domain approval, legal/brand identity, payout route and permissions.
3. Portal exposure, plan-change/payer handover capabilities and operation recovery.
4. Accountant/legal requirements for documents, notices/agreement and retention.

These are verification workstreams, not four more questions for Andrew now.
Do not invent compliance answers or create Nirvana tasks without an actionable
personal blocker. Specific technical uncertainties stay linked to the research.

## Current Direction

**Historical Q01–Q13 synthesis:** later dated decisions are consolidated in the
[current proposed contract](#current-proposed-erd-and-contract--2026-10-24).
Read its settled decisions/current material details instead of treating this
earlier synthesis as a second live open-question register.

**Review qualification — 2026-10-20:** All thirteen policy answers are recorded,
but “zero numbered questions” does not mean a complete first-release design or
verified Paddle compatibility. Andrew requests a full consistency/gap review
before overall acceptance. The review below is now the immediate next work;
do not start planning/implementation or silently weaken accepted behavior.

Q01 accepted: small durable history, our moderately provider-neutral records and
attached provider references; no full accounting platform or second provider now.
Q02 accepted: distinguish one-time/recurring charging from resource/account/time/
consumable benefits; allow configurable combinations across Businesses. The same
usage unit can have subscription-included, prepaid and future postpaid funding;
preserve their provenance and rules rather than one indistinguishable balance.
Q03 accepted: separate source balances, restrictions and configurable priority
in shared usage-unit machinery, with Business-owned policy. This is a usage
ledger, not a full accounting ledger. Exact ordering, expiry, provider support
and initial delivery depend on the offer. Q05 below now accepts configurable
source-specific expiry defaults; refund consequences remain Q07/Q08.
Q04 accepted: distinct upgrade/downgrade/cancellation/seat policies, Business
defaults and optional authorized account overrides. Plan upgrades start a new
full period with unused value returned; plan downgrades normally take effect at
renewal. Seat-only additions normally prorate to the existing renewal date and
reductions take effect at renewal, with supported exceptions. Future capability
is not initial implementation scope. Provider/settlement verification is still
needed, but does not reopen the accepted configuration direction.
Q05 accepted: subscription units normally expire with their allowance period;
purchased units keep their own expiry across ordinary renewals/plan changes.
Business defaults and authorized account overrides apply by source, not one
global balance. Actual refund eligibility/effects remain Q07/Q08; unchosen
numerical offer settings and future modes are not all initial build scope.
Q06 accepted: configurable three-day recovery grace after a confirmed failed
renewal, then restriction of unpaid premium features, without unpaid unit
refill or immediate deletion/member removal. Automatic billing failure email
with recovery action, grace deadline and access consequence is required; choose
provider/BFF notification ownership to avoid duplicates. Q07 accepts Business-owned
published refund policy within mandatory/provider constraints. Q08 now accepts
explicit operator-composed refund remedies: returning money and changing benefits
are separate, combinable actions, not a universal automatic revoke rule.
Q08 is accepted on 2026-10-20: manual initial support remedies, verified financial
facts and linked support cases, with no automatic discretionary ban/suspension,
refund or grant. Existing expiry and Q06's failure policy remain separate. AI
prepares specific actions and a reply; the human can execute an exact prepared
action or provide feedback for a revised suggestion, and separately chooses Send.
This does not disable Paddle's automated dispute handling or return money twice.
Q09 is accepted: the support bot can propose all relevant available operator
actions from one shared Business-scoped catalog, with the one-click backoffice
proposal/revise/execute interaction and separate approved customer Send. The
usable operator path, audit evidence and readable timeline are requirements,
not implemented features. Q10 is accepted: existing account roles, billing
continuity on ownership transfer with a clear warning, no mandatory card review
or payer role. Admins can set a replacement method without seeing existing card
details; no general billing/portal/plan powers follow. Provider UI/scope and
past-due charge confirmation must be verified before delivery. Q11 is accepted:
a shared BFF-hosted billing/plan/usage page with Business configuration, optional
Business marketing/inline counters, and Paddle-controlled payment entry. Q12 is
accepted at capability level: broad configurable public/personal discounts,
extensible eligibility, per-account reuse and no stacking, without aggregate
campaign caps or independent marketing targeting. Country filtering is not
requested now; concrete campaign values remain Business-owned. Q13 is accepted:
designated test users can choose mock or Paddle checkout to test purchasing and
receiving benefits, without a new migration flow. Keep paid/mock evidence and
protected paid rights separate; Codex tests disputes/failures rather than asking
Andrew to rehearse them. All thirteen numbered decisions are captured; overall
approval to move from brainstorming to planning remains pending.
Trusted operators do not need a new per-tool approval matrix; authentication,
scope, financial validation, stale-proposal checks and idempotency still apply.
The earlier smaller bot-only/focused-toolbox framing is superseded, without
requiring every hypothetical remedy to be implemented now. No autonomous bot
write authority or implementation is enabled. Other recommendations remain proposals.
Cancellation/refund eligibility must also respect jurisdiction/provider rules;
Google's Israel policy does not establish a universal refund rule.
No exact schema, migration, provider setup or implementation plan is approved.

### Consistency and gap review — 2026-10-20

**Historical review:** findings were subsequently resolved or refined. The
[current contract](#current-proposed-erd-and-contract--2026-10-24) and October 24
filtered reviews distinguish remaining details from settled choices.

Primary review plus an independent Astra review find the accepted policy
direction broadly consistent. Historical separate-payer roles, automatic dispute
holds and component-first billing recommendations are superseded, not current
requirements. Important design/verification gaps remain:

| Finding                                                   | Why it matters                                                                                                                                                                                                                                   | Required resolution, not a newly accepted behavior                                                                                                                                                                                                                                                        |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High: Q04 fresh-period upgrade and unused-value return    | A new full month, shifted renewal and real refund are not proven by a generic proration option. A provider credit plus a separate refund could return value twice.                                                                               | Verify the exact provider-supported charge/date/refund sequence, quote and partial/unknown outcomes. Do not substitute credit for cash or change timing without Andrew's decision. Normal customer-approved upgrade execution is not a discretionary support action requiring a second operator approval. |
| High: Q13 mock purchase after real paid access            | The accepted same-account route choice meets a current protection: `testCheckoutAvailable` in `mockCheckout.ts` denies mock when a provider grant exists. Merely leaving this unchanged would silently remove the promised choice after payment. | Specify a concrete, reviewed simulated-versus-paid journey and benefit isolation before implementation. No mock overwrite of real rights, invented real revenue, reset or forced migration wizard. This is our design gap, not an established Paddle limitation.                                          |
| Medium: first delivery versus future capabilities         | Per-seat, prepaid/postpaid and policy extensions were discussed without committing every future mode now; broad discount capability is explicitly initial scope. Current TableCards offers/lifecycle remain canonical.                           | Before implementation, identify the first release, deferred modes and required Business terms against existing callers. Do not silently add new products or make a universal framework. Propose scope for acceptance rather than treating thirteen answers as a finished delivery contract.               |
| High: Q10 restricted payment-method replacement           | A portal deep link does not prove narrow Admin scope or conceal old methods/unrelated history. Past-due replacement may collect money.                                                                                                           | Verify the whole provider journey, saved-method/navigation/link behavior and subscription scope for active/past-due cases; redact unwanted card metadata before durable storage/logging. Do not weaken privacy to use the broad portal.                                                                   |
| High: Q12 eligibility at every payment entry point        | Per-account counts, personal eligibility and one-promotion quotes are BFF requirements, not established guarantees of Paddle's code field.                                                                                                       | Prove forwarded codes, last-use races, duplicate attempts and provider-side code/item/customer edits cannot bypass the final authorized quote. A replacement-code UX needs a declared default; reject-or-replace behavior is not yet selected.                                                            |
| Medium: Q06/Q08 provider lifecycle versus manual remedies | Provider refund/dispute events may affect subscription state; manual support does not let BFF display false financial truth or promise a renewal the provider stopped.                                                                           | Map verified financial/subscription facts separately from discretionary benefit actions; coordinate the three-day notice/recovery deadline without duplicate mail, automatic bans or double refunds.                                                                                                      |

The first three are the main explanation for Andrew; the remaining rows are
specific proof obligations under already accepted privacy/discount/lifecycle
rules. New personal-policy votes are needed only if a proposed resolution changes
the accepted experience or the first delivery scope. Schema/migration proposals
remain separately unapproved. No sandbox prototype or provider account state
has been tested in this review, and no external account changes were made.

Documentation cleanup: the delivery summary still described other payment
decisions as open at Q10, and a product subsection still called the test-user
revision development-only despite the later production release evidence. Correct
those stale summaries without restamping deployment or claiming newly performed
authenticated production tests. Detailed historical discussion remains dated.

**What must be checked in Paddle:** account-specific sub-$10 pricing, verified
seller/domain/payout readiness and account-wide branding; exact upgrade/refund
mechanics; scoped payment-update exposure; discount application/escape paths;
recovery/refund event behavior and safe unknown-outcome reconciliation. Most are
our documentation/sandbox/integration work. Actual merchant pricing/approval
requires evidence from the account or Paddle, not inference from account creation.
No connected Paddle account-management tool was available in this review; no
account readiness or secret availability is claimed. See the dated
[provider-check matrix](../../docs/research/261015-paddle-payments.md#19-consistency-review-provider-check-matrix--2026-10-20).

## Cross-disciplinary review and filtered outcome — 2026-10-24

**Subsequent scope addition:** after these reviews, Andrew adds one simple
time-limited promotion rule for never-paid accounts after configured account age,
via permitted marketing email and/or return-login presentation. The
[Business-local product record](../../projects/tablecards/docs/product.md#proposed-payment-extensions--2026-10-24)
owns its boundaries and unselected values. This narrowly reopens the prior
blanket automatic-targeting/delivery exclusion; it does not introduce learned
selection, unrestricted bot sending, a campaign engine or implementation approval.
Include the added issuance/deadline/delivery/consent boundaries in the final
consolidation before planning; the earlier review verdict is not retroactive
verification of the added automation.

**Personal-offer claim window preference — 2026-10-24:** Andrew proposes that a
personal offer may be claimed for at most one week after it is sent. Primary
recommendation: preserve one deadline no later than seven days after the first
send, or an earlier campaign expiry; reminders and repeated logins never restart
it. This is the window to accept/pay, not the duration of an accepted subscription
discount: the selected three-month introductory benefit is separate. Exact send
event semantics and in-app-only issuance timing remain contract details; no
implementation or live delivery follows this preference.

**Reminder refinement — 2026-10-24:** primary recommends at most one reminder
before expiry, suppressed after purchase or opt-out. Andrew suggests either
24 hours or two days before expiry; the exact lead time is not selected. This
does not authorize an additional reminder at each of those times or a reset of
the original deadline.

Andrew requests independent Astra reviews of security/privacy, legal/commercial
obligations, customer UI/UX, and a separate gap/consistency pass. Primary synthesis
must compare all findings against the latest accepted decisions, remove duplicates,
settled choices, superseded text and immaterial suggestions, and present only
consequential unresolved issues. An existing safeguard that still needs provider
or implementation proof is not a new policy question. No fixed finding count,
new product scope, automatic acceptance, planning or schema changes follow.

All four independent Astra reviews are completed. Older ERD/exports are historical recommendations, not
the consolidated current contract. Latest dated revisions control superseded
proration, multiple-recurring-plan, max-aggregation and deletion suggestions.
The securely supplied sandbox key has now passed read-only authentication and
permission checks. Andrew subsequently authorizes the separately delegated
hands-on sandbox experiment; [actual dated evidence](assets/261015-paddle-payments/sandbox/README.md)
now includes payments, subscription changes and pending refund approvals. This
updates earlier no-credential/no-experiment checkpoints; no live money, product
implementation or schema changes follow.

### What remains after filtering

**No newly discovered major security, UX or consistency policy choice requires
Andrew's answer before the sandbox experiment.** This is a design review, not
proof of security, legal compliance or future UI behavior. Reviewers and primary
excluded repeated generic warnings, already accepted tradeoffs, stale historical
wording and minor suggestions. Two consequential external legal/contract checks
remain alongside existing provider/local-contract verification:

- **Exceptional direct repayment:** the currently published Paddle MSA §10.1
  requires supplier-agreed refunds to go through Paddle rather than direct
  repayment by the supplier. The manual exceptional-refund choice remains, but
  an unavailable original-method refund must not be interpreted as permission
  to use a bank transfer. Verify the account's actual agreement/version and an
  approved exception/route before any such real-money case. The public version
  is dated October 6 and has different commencement timing for new/existing
  suppliers; applicability to this account is not established. No obligation is
  extinguished by an API limitation. [Paddle MSA §10.1 and acceptance](https://www.paddle.com/legal/terms).
- **Actual creator campaigns:** a creator receiving payment, commission, free
  access or another material benefit may need a clear relationship disclosure;
  a valid personalized discount code does not necessarily disclose compensation.
  Review the real arrangement/claims before the affected US-facing campaign.
  This is an operator marketing/legal responsibility, not a new affiliate
  platform or a blocker to offering discount capability.
  [FTC endorsement guidance](https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking).

The following are **known details/proof work**, not another questionnaire:

| Area | Material remaining work | Who/when |
| --- | --- | --- |
| Provider sequence | Demonstrate real sandbox collection before fresh-period cutover and cash refund, shifted billing date and active-discount continuity, including unknown/pending outcomes | Hands-on sandbox agent; no accepted rule changed to fit a convenient API mode |
| Provenance and privilege | Separate genuinely signed simulator events from real provider traffic; match actual checkout terms/transaction to server-approved order; demonstrate narrow Admin payment-method flow without broad portal access | Provider/integration verification, not new security policy |
| Mock after paid | Specify a useful same-account mock journey that neither overwrites nor sums simulated coverage into real paid rights | Consolidated local design before implementation; ask Andrew only if accepted promises cannot both be preserved |
| Capped savings | State product/discount cap interaction, eligible-line allocation, per-payment versus cumulative/renewal scope, tax/currency arithmetic | Declare test-fixture arithmetic now; choose concrete commercial contract before its first campaign, not infer approval from test values |
| Scheduled reduction | If usage fits at scheduling but exceeds the future limit at renewal, make the resulting charge/restriction behavior explicit | Recommended application of current rules: retain agreed target/date, warn when usage no longer fits, use existing no-removal recovery behavior. Recommendation not a newly accepted policy |

Paddle confirms simulation destinations use `simulation`/`all`, while `platform`
excludes simulated traffic; an authentic signature alone is not financial truth.
[Simulator documentation](https://developer.paddle.com/webhooks/simulator/test-webhooks/).
Portal `subscription_ids` generates deep links and a general customer overview;
it does not document a narrowly delegated Admin authorization scope.
[Portal sessions](https://developer.paddle.com/api-reference/customer-portals/create-customer-portal-session/).

Existing early-renewal AI economics, source-scoped rights/default fallback,
concrete TableCards catalog selection and paying-launch legal/account/fee gates
remain in the focused review below; they are not newly discovered issues. No
voluntary guarantee needs a duration selected while none is advertised. The
operator choice, no-deletion rule, sum-only composition, single recurring plan,
whole-plan renewal consent, restricted-account recovery and customer-favorable
promo principle are not reopened. Material consent and accessible pending-state
UX must eventually be demonstrated in the built interface, not inferred from
this document review.

### Authorized hands-on follow-through

Andrew separately requests **inventory first, execution second**: collect the
operations, scenarios and expected evidence, then exercise actual Paddle sandbox
APIs with controlled fixtures. He explicitly delegates this to a separate agent
using the current model, not Astra, so primary remains available for conversation.
Send progress at meaningful milestones. No live payment, product implementation,
schema change or general production setup is authorized. Keep simulation,
documentation-only evidence, actual sandbox outcomes and unbuilt BFF invariants
clearly distinguished. Inventory/results belong in the existing payments research
and its sandbox evidence assets; do not turn this into an implementation plan.

**Completed provider proof, 12:31 UTC:** actual sandbox APIs and Paddle-owned
test-card checkout exercise the inventory. [Research summary](../../docs/research/261015-paddle-payments.md#latest-evidence-bounded-sandbox-proof--2026-10-24)
and [matrix/evidence](assets/261015-paddle-payments/sandbox/README.md) distinguish
tested, preview-only, docs-only and unbuilt local behavior. All test refunds
approve; exact cleanup restores original settings/routing and disables the test
runtime/connections. No real money, application or database schema changes.

The material refinement is provider execution, not a new policy vote:
`full_immediately` does not implement whole-plan renewal, combined item/date
updates fail, and a same-subscription one-time charge keeps the old native period
start. A fully paid replacement produces the strict fresh period before old
cancellation/refund: the evidence-backed candidate for the Paddle adapter.
Preserve guarded local cutover/recovery and provider history, not two effective
base plans. This candidate is not an accepted exact architecture/schema or an
implemented billing feature.

Browser quantity and `custom_data` changes on a server-created transaction prove
the mandatory immutable local order binding/collected-term checks. Deferred
billing changes provider items immediately, so paid coverage and future downgrade
targets must stay distinct. Refund references are correlation, not remote
idempotency; pending approval serializes adjustments. Signed simulation is isolated.

**Before planning:** consolidate these facts and the latest offer-item/grant/
automation scope into the reviewable ERD/contract. Resolve known three-month
meaning, cap semantics and useful mock-after-paid journey without re-asking
settled sum-only, one-plan, renewal/refund or expiry choices. Campaign activation
values/recipient permission and actual account/fee/legal readiness are later
activation gates, not evidence supplied by sandbox. Full BFF integration tests
cannot be claimed before implementation.

**Later-scope Astra legal follow-up:** the simple activation email and selected
50%-for-three-months introduction create no additional major policy question
beyond the unselected contract details. Resolve calendar-month versus billing-
period meaning before finalizing provider mapping; preserve the benefit through
early changes rather than silently counting three accelerated charges. Sender/
recipient legal permission and opt-out are activation checks, not a blanket
claim that US law requires opt-in or that sign-in supplies consent. If eligible,
Planner's $9 becomes $4.50 and Studio's $19 becomes $9.50 before tax; confirm
actual sub-$10 discounted transaction/refund fee treatment before activation.
These are consequences of the chosen discount, not a request to change it.
Business-local terms remain canonical; no live email or campaign was activated.

## Product, platform and operator naming — 2026-10-24

**Status:** Andrew says Paddle was registered using his wife's business name,
**KooMasha Solutions**; **Tofler** is the external platform/infrastructure name,
**BFF** is internal, and TableCards is one product/Business. This records his
reported arrangement, not verification of registered legal identity, account
ownership, approval or the correct legally required sole-proprietor wording.

**Operator clarification accepted from Andrew:** KooMasha Solutions is the only
registered/legal business in this current product/platform arrangement. Our
capitalized **Business** means a product/venture concept, such as TableCards,
not another incorporated company or independently registered legal seller.
Tofler is infrastructure/platform branding, not a second legal operator. Do not
ask Andrew again to choose among these names as alternative legal operators.
This resolves who he intends to operate the products; final registered wording
and Paddle verification remain factual checks, not another product decision.
Paddle is an external reseller/MoR, not an additional company owned by Andrew.

The requested site `https://koomasha.com` returned HTTP 200 through a read-only
fetch and the title `KooMasha | אוטומציה עסקית וייעול תהליכים`. The web text reader
could not fetch it, and the fetched HTML mostly supplies a client-rendered shell.
This verifies basic reachability/brand title only, not its visible legal pages or
Paddle compliance. No account/identity/payment credentials were inspected.

Proposed customer wording: keep the product name primary (“TableCards” / “Review
your TableCards subscription”); use optional **Powered by Tofler** for technical
platform attribution, and **Operated by KooMasha Solutions** for business/operator
identification, after confirming the exact required name. “Powered by” does not
establish legal seller, data-controller or payment authority. Do not expose BFF
as a new customer brand or require the customer to understand three organizations.

**Andrew's legal-document requirement:** the Terms of Service/Terms and Conditions
must identify the verified product operator/legal counterparty rather than rely
on a “Powered by Tofler” caption. Clarify the product/platform/operator distinction
where relevant and disclose Paddle's reseller/MoR role for purchases through it.
Privacy documents must identify the actual responsible entities and data roles
based on the real arrangement, not assume the infrastructure brand is a separate
company/controller. Exact sole-proprietor identity, registered-name wording,
required Paddle clauses and document applicability need legal/account verification
before publication. This is a drafting/review requirement, not completed legal
documents, public changes or permission to place private identity details in git.

Paddle is separately the reseller/merchant of record for transactions through it;
do not label Tofler as the merchant merely because it hosts billing. Draft checkout
explanation: “Payment is handled by Paddle, our authorized reseller and merchant
of record.” Required legal clauses need the actual account/contract review, not
only this paraphrase. Paddle's account-wide legal/display names and statement
descriptor may be shared across products; do not promise independently branded
receipts per Business without confirming capability/account settings.
[Paddle reseller role](https://www.paddle.com/about/procurement),
[account identity](https://developer.paddle.com/api-reference/account/),
[multiple products/accounts](https://www.paddle.com/help/start/set-up-paddle/can-i-have-multiple-paddle-accounts),
[website requirements](https://www.paddle.com/help/start/account-verification/what-is-domain-verification).

Keep reusable operator/provider identity separate from Business-specific product
copy in the eventual configuration model; bind a purchase to the actual provider
connection and accepted public/legal terms. This is a proposed boundary, not an
approved new organization table/field or proof that all Businesses use one legal
operator. No live footer, provider registration or deployed branding was changed.
Business-specific proposed screen wording is recorded in the
[TableCards application document](../../projects/tablecards/docs/application.md#proposed-live-purchase-branding--2026-10-24).

## Effective limits, Business behavior and over-seat recovery — 2026-10-24

**Status:** Andrew prioritizes the shared BFF contract over extended TableCards
edge-case brainstorming. BFF supplies effective rights/limits; the Business owns
its project-count and restricted-operation behavior. He rejects automatic project
deletion on plan expiry and delegates a simple safe TableCards default, now
recorded in its [product specification](../../projects/tablecards/docs/product.md#offers-and-working-prices).
No application, API, schema or deployed behavior changed by this documentation.

Fallback to Free is a change in applicable rights/limits, not deletion of account,
memberships or purchases, not forced sign-out across all Businesses, and not a
new lifetime welcome allowance on every return. The exact default/base grant
applicability must keep paid project limits from accidentally summing with Free.

**Over-seat behavior explicitly accepted:** after the recommendation, Andrew
says “let's go with it.” When the new seat limit is below current membership,
use restricted-account mode: authenticate the
customer normally, keep membership/role evidence, deny ordinary use of that
over-capacity shared account, and retain narrow Owner/Admin recovery controls
within their existing powers (restore billing or reduce membership). Do not choose
arbitrary “first N” members, auto-remove people, bypass paid gates for Owners,
or block access to their other valid accounts. Restoration must recheck live
capacity/rights; cached sessions cannot bypass a newly restricted account.
This is an accepted behavior decision, not proof that full paid-expiry
restriction behavior is already implemented or approval of exact schema. It does not
introduce per-member paid tiers, free viewers or arbitrary new admin powers.

The shared contract should distinguish effective seat capacity/over-limit state
and remediation authorization from ordinary Business-use authorization. Exact
response fields, consistency checks and migration still await schema/API review.
Whether a particular Business allows read-only product data while restricted is
Business policy, not universal BFF paid-access permission. Do not extend the
simple TableCards default into a global content-retention rule.

## Focused gap review and first concrete Business — 2026-10-24

**Later test-scope refinement:** Andrew explicitly includes adjustable Studio
seats to exercise the infrastructure. This supersedes deferring that test, not
the deployed five-seat limit or unselected commercial pricing/bounds. The
Business-local product document owns this refinement and the illustrative
creator-campaign journey; no extra recurring subscription, paid member tier or
live promotion is approved.

**Status:** Andrew requests another main-gap check and a concrete TableCards
expansion beyond its four current offers. Main-agent repository checks and an
independent Astra review agree on the following five areas. These are not a new
Q01–Q13 count or authority to implement unselected prices/schema.

1. **Early-renewal economics:** a customer may consume the included AI allowance,
   make a small capacity increase, receive a time-based refund and get a full new
   allowance. This is a consequence of accepted policy, not an accusation of abuse.
   Evaluate actual batch costs and repeated legitimate changes before pricing the
   new items. Do not silently change refund/refill rules to resolve the risk.
2. **Source-scoped effective rights:** prove defaults do not stack with paid bases
   (Planner 25 must not become Free 1 + Planner 25), Event Pass remains event-bound
   and separately purchased rights survive unrelated expiry/retention actions.
   The sum-only choice requires applicability/cutover rules, not a hidden max.
   Exact capability keys, cross-backend revision checks and item/grant shape still
   need consolidation into the updated ERD. Earlier rendered diagrams/scripts
   predate these refinements and must not be presented as the final current schema.
3. **Concrete first catalog:** select actual TableCards additions rather than
   implementing every shared possibility. The proposed Business-local candidates
   and undecided terms are canonical in
   [TableCards product](../../projects/tablecards/docs/product.md#proposed-payment-extensions--2026-10-24).
4. **Provider proof:** a realistic active-discount change must demonstrate full
   new payment, safe cutover/new period, old-source expiry/new allowance once and
   actual-paid unused-time cash refund. Include failed/unknown payments, pending
   refunds, repeated events and separately purchased sources. No sandbox key or
   result exists yet; provider docs do not prove our combined flow.
5. **Published readiness promises:** select Business-specific guarantee window/
   coverage if advertised, verify applicable legal/provider obligations and
   establish provider account approval/fees. Avoid treating an optional guarantee
   as a platform-wide promise or as discretionary once published.

**Alternatives for initial product breadth:**

### Option A: Existing catalog plus promotion/private-offer support

**Approach:** Keep the four familiar public choices and exercise the approved
distribution/eligibility rules. **Leverages:** current account/catalog/checkout
and support concepts. **Constraints:** real billing and source-grant changes
remain necessary. **Effort:** lower incremental product breadth, not a low-effort
estimate for the whole billing implementation. **Risk:** tests fewer independent
purchased-source cases and does not solve running out of included AI units.

### Option B: Add an independently purchased AI pack — recommended candidate

**Approach:** Option A plus one concrete prepaid-unit caller, with terms selected
before implementation. **Leverages:** existing batch generation and reservations.
**Constraints:** honest source expiry, availability, refunds and pricing needed.
**Effort:** medium relative incremental breadth. **Risk:** unclear value/cost or
selling units that a customer cannot actually use when another entitlement ends.

### Option C: Also make Studio quantity-configurable

**Approach:** Add adjustable seat items within the one subscription.
**Leverages:** current member/invitation checks and selected early-renewal policy.
**Constraints:** explicitly revise TableCards' fixed-five/no-per-seat launch
boundary; verify pricing/change economics and source/billing-date behavior.
**Effort:** higher relative breadth. **Risk:** additional refund/renewal and
capacity-concurrency cases before genuine demand for more than five members.

No option is accepted merely by recording it. Recommended next user question:
should TableCards let an account buy a separate AI batch pack without changing
its subscription? Quantity, price and expiry follow only after that choice.
Business documentation now labels these as proposals; no application/backend
code, schema, deployment, paid call, commit or push performed in this review.

## Any increase triggers early renewal — 2026-10-24

**Historical policy, superseded for ordinary same-interval changes:** the later
[unified native-update direction](#unified-native-subscription-change-impact-review--2026-10-24)
retains dates and does not expire/refill included units on a seat edit. Preserve
the original reasoning below; do not apply it as the current normal policy.

**Early-renewal allowance decision accepted:** Andrew explicitly confirms that
unused credits from the old subscription period expire when early renewal takes
effect, and the full allowance for the new paid period is granted once. Example:
two unused included units do not roll into a new thirty-unit allowance; the new
included allowance is thirty, not thirty-two. Separately purchased credit sources
remain untouched. Preserve usage history and source attribution; closing the old
allowance and creating the new funded occurrence must be idempotent and must
not precede verified new payment. Pending in-flight reservations need safe
reconciliation; expiring a source must not resurrect its units on later release.

**Status:** Andrew clarifies his desired simplified change rule: any increase
triggers early renewal of the entire recurring configuration and resets the
billing date. The assistant recommends this direction subject to the safeguards
below. This is the current product direction, not a proven Paddle recipe or
authorization for exact schema/implementation changes.

- Compare the current configuration with the requested one using supported item/
  capability semantics, not merely the monetary total. If even one item increases
  or a capability is added, treat the request as an immediate full-plan renewal,
  including any simultaneous decreases. A lower net price does not change this.
- Show and obtain acceptance of the whole configuration, new funded period,
  shifted next renewal, applicable discount, full new-period payment and unused-
  old-period refund. Confirm new payment first, then perform the guarded grant/
  subscription cutover and original-payment refund workflow. No refund on an
  assumed/unknown failed new payment; preserve original financial evidence.
- If the request contains decreases only, keep the current paid configuration
  until the existing next renewal, subject to reviewed legal/account exceptions.
  An unchanged request is a no-op, not a free opportunity to reset billing.
- The Business must reject or guide remediation if any immediately reduced
  capacity is below actual usage. Do not remove members, delete data or silently
  grant excess capacity to make a mixed request fit. Server-side enforcement and
  concurrency guards are required, not only a confirmation-page warning.
- Discount handling retains the accepted customer-favorable principle and original
  promotional anchor/evidence, with explicit provider-effective adjustments when
  needed. Early renewal must not silently restart the entire introductory offer.
- This supersedes the earlier default of prorating seat-only increases while
  retaining the existing billing anchor, and the proposed split effective dates
  for a combined increase/decrease request. Historical reasoning below remains
  preserved. No need for independently effective item changes in current scope
  merely to implement that rejected split-date proposal.

Exact increase classification for unlike plans, nonnumeric resource rights,
capacity checks across Business/BFF boundaries and new-period consumable grants
must be reflected in the final contract and tests. This policy does not itself
prove Paddle or Stripe's combined charge/date/refund operations are atomic.

## Downgrade exceptions and Business legal review — 2026-10-24

**Voluntary money-back guarantee:** Andrew raises an advertised “money back
within X time if dissatisfied” promise as another refund-policy capability.
Keep it Business/offer-configurable, consistent with accepted Q07, not a
platform-wide guarantee or a substitute for mandatory rights. No duration is
chosen. Published terms must specify the starting event/window and whether they
cover only the first purchase, each one-time purchase, renewals or upgrades,
plus any lawful usage/exclusion conditions and the remedy promised. Record the
accepted terms and applicable deadline against the purchase rather than reading
today's mutable definition when a customer later requests a refund. A valid
published guarantee must be honored; manual support execution does not make its
promise discretionary. No autonomous refund workflow or provider write approved.
Andrew expects customers to request this remedy through a support ticket;
operator execution and AI proposal boundaries remain unchanged.

**Status:** Andrew reaffirms next-renewal downgrade as the ordinary default and
requires the ability to apply immediate reduction/cancellation and a refund when
applicable obligations demand it. Availability of the capability is not a
universal promise that every voluntary downgrade is immediately refundable.

The relevant Business legal/readiness review must research its intended markets
(countries, states and applicable regulatory/customer/product distinctions),
using dated authoritative sources and qualified legal review where necessary.
Determine separately what applies to downgrade, cancellation, withdrawal and
refund; do not assume a cancellation right establishes the same rule for every
plan change. Record required timing, refund calculation, disclosures/consent,
provider/platform constraints and unresolved applicability. No jurisdiction's
actual legal rule is asserted by this design note.

Map reviewed outcomes to supported Business defaults and authorized account
exceptions; optional settings cannot override mandatory obligations. Unknown
applicability must be surfaced before claiming readiness for the affected market,
not treated as permission to apply the financially preferable default. Retain
source/version/effective-policy evidence with the accepted change/operation.
Do not build a speculative global legal rules engine or treat this discussion as
completed legal research, production approval or schema permission.

## Customer-favorable discount fallback — 2026-10-24

**Status:** Andrew selects the principle that technical discount limitations
should be resolved in the customer's favor, not the Business's favor. This is
accepted product direction; exact provider fallback/rounding mechanics and schema
still need review and bounded verification.

If a provider cannot represent the promised cutoff precisely after a change,
prefer honoring a little additional discounted time rather than ending the
discount early or charging more than promised. Original accepted terms remain
the minimum obligation. Proposed implementation: retain the original promo
anchor/deadline and record any deliberate provider-effective extension and reason
separately, so another change does not silently reset the whole promotion.
Do not infer approval for unlimited restarts or a specific rounding interval.

Show the actual expected discounted and subsequent normal charges before the
customer accepts the change. Preserve the quote and verified provider outcome;
unexpected billing still needs correction/reconciliation. A favorable fallback
does not turn financial uncertainty into confirmed success or authorize refunds
before new payment. No arbitrary negative customer balance or hidden extra charge.
This resolves the direction of the prior rounding question, not the exact
provider-supported schedule or an authorization to perform billing writes.

## Stripe portability check — 2026-10-24

**Status:** Andrew requests a second-provider documentation check before treating
Paddle's subscription-change behavior as universal. Research only; no Stripe
integration, credentials, writes or sandbox calls requested/performed.

Verified official Stripe docs support modifying the same subscription's prices
and quantities rather than cancel/recreate. Stripe documents resetting the billing
cycle anchor to `now`, with billing/proration behavior depending on billing mode.
Pending updates can condition supported invoice-generating changes on payment
success; this is not a blanket guarantee for every field, method or state.
Default updates can apply even if payment fails, so safe collection is not automatic.
[Subscription changes](https://docs.stripe.com/billing/subscriptions/change),
[billing anchor](https://docs.stripe.com/billing/subscriptions/billing-cycle),
[pending updates](https://docs.stripe.com/billing/subscriptions/pending-updates).

Stripe also documents limited-duration discounts. Its repeating coupon example
uses months elapsed from application, potentially applying to several invoices
inside that window. Paddle's documented limit counts subscription billing periods.
Do not normalize these as interchangeable “months” when renewal anchors change.
Stripe supports separate partial refunds against original payments, so cash
refund remains distinct from an invoice credit. Exact full-new-period collection,
failure gating, promo carryover and old-payment refund require integration tests
and reconciliation before claiming the chosen combined sequence is proven.
[Stripe coupons](https://docs.stripe.com/billing/subscriptions/coupons),
[refunds](https://docs.stripe.com/api/refunds/create).

Recommendation: keep the business-level change intent, accepted quote, discounted
duration/anchor and original-payment references in BFF; translate through each
provider adapter. Preview/validate the intended supported combination before
offering it; return a clear unsupported result rather than silently changing
commercial promises. Do not build a universal provider engine now or claim app
stores/other providers match Stripe/Paddle capabilities. No provider migration
can be promised to preserve active mandates/discount state automatically.

At the time of this portability check, rounding a promo to cover an overlapping
billing period was a proposal, not accepted. Andrew subsequently selects the
customer-favorable principle in the section above; the exact rounding interval
and provider mechanics are still not settled or permission to restart the entire
promotion on every change.

## Charge-before-refund and promotional changes — 2026-10-24

**Status:** Andrew explicitly requires confirming receipt of the new payment
**before** requesting the unused-old-period cash refund. He prefers the simplest
customer-friendly handling of active discounts within their applicable limits.
He requests official Paddle research, not provider execution or implementation.

The old period's refundable amount must be based on actual paid discounted/item/
tax evidence and remaining refundable capacity, not an undiscounted list price.
The financial operation records the new charge and old refund as distinct steps.
If the new collection fails or remains unknown, do not issue that refund based on
an assumption of success. A failed/pending refund after successful collection
remains a visible owed remedy to reconcile, not grounds for another charge.
Paddle-generated credits must be included in reconciliation so the same unused
value is not returned twice. Provider refund approval is not an instant cash
receipt by the customer. Cancellation/grant cutover needs guarded sequencing too.

**Documentation check:** Paddle supports updates to an existing subscription;
cancel/recreate is not universally necessary. Update permits changing items and
quantities and offers `on_payment_failure: prevent_change` (the documented
default). Its preview reports immediate/next transactions and credits. Updating
items requires the complete intended list so omitted items are not lost.
The `full_immediately` mode collects the full change amount, but that alone does
not prove a new monthly period/anchor. The billing-date guide restricts date
changes to prorated-immediately, prorated-next-period or do-not-bill modes. Hence
“one call does full new period, resets date and produces a cash refund” is not a
verified workflow. Normal proration credit must not substitute for agreed cash.
[Update subscription](https://developer.paddle.com/api-reference/subscriptions/update-subscription/),
[preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/),
[billing dates](https://developer.paddle.com/build/subscriptions/change-billing-dates/).

Applied discounts expose start/end evidence; the update request accepts discount
ID and immediate/next-period effectiveness, not an arbitrary writable elapsed-day
counter or a directly supplied applied-discount end date in the inspected schema.
Do not claim cancel/recreate automatically preserves promotional time. A three-
billing-period discount is not necessarily an exact calendar-day carryover after
a midperiod anchor change. Same-subscription item changes should be previewed
and tested for discount amount/end behavior; omitted discount edits are not
proof all date-change combinations preserve it. New-subscription carryover and
rounding remaining promotional time remain unproved, not a chosen restart rule.
[Get subscription](https://developer.paddle.com/api-reference/subscriptions/get-subscription/).

Andrew is open to an easy generous result, but has not explicitly approved
unlimited promotional restarts, silently increased charges or a replacement of
the agreed cash-refund policy. Proposed simplest discount direction remains:
apply the accepted discount to current eligible quantities, respecting its limits,
without tracking discount cohorts for original versus added seats. Confirm the
exact end/remaining-period behavior in the bounded sandbox proof and show the
customer the expected transition before accepting.

Item-level full `usagePolicy` objects are not selected. Recommended minimum is
offer/discount usage policies plus explicit item quantity bounds, pricing and
permitted-change settings. Add a separate per-item eligibility/discount exception
only for a concrete requirement, with clear precedence and wording; avoid
duplicating a generic policy engine onto every nested item by speculation.

**Independent Astra review:** agrees the docs do not establish a one-request
fresh-period/full-charge/anchor-shift/cash-refund workflow. Test same-subscription
updating first if it can meet the agreed policy cleanly. A paid replacement
subscription is a fallback candidate, not a selected implementation: confirm its
payment before canceling the old provider subscription and issuing the linked
cash refund. Any failure between steps requires durable reconciliation, and
temporary provider overlap must not create two effective base-plan grants.
Do not silently restart a full introductory promotion on every replacement.
These are bounded sandbox proof alternatives, not authorization for live tests.

## One recurring plan with configured items — 2026-10-24

**Status:** Andrew clarifies the intended current model: one recurring plan per
account, with quantified items inside it, plus independent one-time purchases.
This resolves the current-scope multi-subscription question; exact schema and
full brainstorm approval remain outstanding. No changes implemented.

- A recurring offer defines included/fixed and adjustable offer items. Seats or
  storage selected as part of that plan are configuration of its existing
  subscription, not independent recurring add-on subscriptions/offers. Do not
  justify a multiple-recurring-plan feature merely for these quantities.
- Sales/support may propose a supported offer with specified permitted item
  quantities. An approved customer-facing link opens a checkout/change summary
  showing the offer description, selected quantities, included capabilities,
  recurring total, any one-time charges/discount and applicable timing. Existing
  approved pricing/configuration bounds and explicit customer acceptance apply;
  the AI must not invent commercial definitions or charge through a support ticket.
- A change to the plan or its selected quantities records a new accepted quote/
  order and updates the same recurring arrangement through a guarded operation.
  Existing upgrade/downgrade/refund timing remains explicit; the group key marks
  alternatives, not an automatic cash-refund trigger.
- Separate one-time offers remain independently purchasable, with their own
  funded grants/expiry and source history. Plan cancellation does not by itself
  refund, erase or confiscate an unrelated paid one-time purchase. Any prerequisite
  on using a particular one-time item must be explicit, not inferred from “extra.”
- Do not add an independently billed recurring-extra lifecycle in the current
  scope. The retained group idea can express main-plan exclusivity without
  implementing a generic future parent-group dependency engine.

This supersedes earlier recommendations in this dialogue to model monthly extra
seats as a separately purchased recurring offer. Such seats are configurable
items of the one plan in this scope. It also reframes focused gap 1 below: do not
ask Andrew again whether every “extra” requires a base plan. Distinguish the
recurring plan's own items from independently purchased one-time rights first.
The dependency behavior of a specific future product is not a universal rule.

## Exclusive offer groups and base-plan changes — 2026-10-24

**Focused gap review, 2026-10-24:** Four remaining design areas in this newly
refined model, not a recount/reopening of Q01–Q13 or a claim that the full billing
project has only four unknowns:

1. **Dependencies:** which extras require which base capabilities, and what
   happens on replacement, nonrenewal or expiry. Recommended discussion default:
   dependent seat capacity cannot be newly used without a compatible base; do not
   erase paid-source history or unrelated purchased credits. Whether an extra
   expires, pauses or needs another remedy depends on its promised terms.
2. **Change quotes for configurable items:** how increases and decreases across
   several items are quoted/applied together. Existing upgrade/seat timing policies
   are not reopened, but their application to a combined request needs definition,
   particularly failed/unknown steps and a scheduled reduction that no longer fits.
3. **Promotion continuity:** what happens to an accepted introductory discount
   when quantity or the base plan changes. Avoid silently restarting its duration
   or promising discounts on incompatible replacement items. Cap allocation and
   renewal behavior need exact rules, not just a duration field.
4. **Final capability/item contract:** exact supported key registry, units,
   scope/resource binding, included-versus-selectable item shape and effective-rights
   response. Page lookup keys and commercial groups do not replace this contract.

Separate verification obligations remain: Paddle upgrade/refund sequencing,
temporary discount lifecycle, idempotency/reconciliation and final schema review.
Begin the next user discussion with dependencies; no answer is inferred yet.

**Status:** Andrew proposes a shared non-unique group/purpose key to identify
offers that cannot coexist for the same account/resource, particularly alternative
base plans. Suggested field name **`exclusiveGroupKey`**, example `base_plan`;
the naming and exact structural schema still require review/confirmation.

- An offer's stable `offerKey` identifies its logical definition; the group key
  is deliberately shared by alternatives such as Planner Pro and Studio.
  Exclusivity is scoped to the relevant Business/environment, account/context
  and, where applicable, resource. Different customers can hold the same group.
- Selecting a different offer in an occupied base-plan group is an explicit plan
  change, not an additional concurrent base-plan purchase. Initial scope does not
  require multiple simultaneous main subscriptions or member-specific paid tiers.
- The group identifies incompatibility, not cash-refund arithmetic. The approved
  operation/quote and effective change policy still determine immediate upgrade
  with unused-period cash refund/new full period, versus scheduled downgrade or
  supported exceptions. A mere group match must not dispatch an automatic refund
  or cancel a provider subscription before the approved workflow is safe.
- Keep independent additions outside the base-plan exclusive group. Billing
  cadence is separate: a one-time purchase is not necessarily additive, and a
  recurring seat item is not necessarily a second main plan. Repeating the same
  subscription renewal is a new funded period, not a conflicting new purchase.
- Source grant composition remains sum-only: an authorized replacement ends the
  old base's applicable grant coverage when the new coverage becomes effective.
  The exclusive group does not introduce a max aggregator. Independent valid
  extra-capacity grants remain unless their own prerequisites/lifecycle say otherwise.
- Concurrent checkout, operation retries and out-of-order provider events must
  preserve one effective base per group without destroying funding/history.
  Pending replacements and provider uncertainty remain visible workflow states,
  not a reason to blindly sum two bases or lose paid customer access.

This revises earlier open compatibility/group wording toward an explicit grouping
mechanism; no new table/index, migrations, provider calls or implementation plan
are authorized by this discussion. Exact group placement on offer versus item
and compatibility of existing extras after a plan change remain for design review.

## Offer items, order snapshots and discount timing — 2026-10-24

**Status:** Andrew clarifies the offer as reusable definitions with **offer items**;
the order records the chosen quantities, agreed prices and discount. “Offer
items” is his preferred discussion name for the configurable components below.
An order's agreed snapshot is not proof it was paid; provider payment and
fulfillment states remain distinct. Definition edits create revisions rather than
rewriting accepted orders. No schema or implementation approval is implied.

Add two clearly separate timing dimensions to the proposed `usagePolicy`:

1. **Redemption/availability window:** when an account may newly claim/use the
   offer or discount, for example until December 31 with an explicit timezone.
   A relative window also needs a defined anchor (e.g. personal authorization
   issuance); the anchor is not decided by simply saying “from the start.”
2. **Applied benefit/price duration:** how long the agreed discounted price lasts
   after initial application, for example three monthly billing periods before
   returning to the undiscounted recurring price. This is not the same as the
   expiry date for new redemptions and not a new code redemption every renewal.

Represent absolute instants, relative durations and billing-period counts
explicitly rather than treating all as one `expiresAt` value. Freeze accepted
timing/anchors and expected price transition in order/agreement evidence; render
both conditions plainly (e.g. “Claim by Dec 31; $7/month for your first three
monthly billing periods, then $10/month,” before applicable tax). Exact anchor,
calendar-month versus billing-period semantics, trial/pause/change interactions
and ongoing-discount stacking remain verification/design details, not inferred
from this example. Existing single-promotion rule is unchanged.

**Official Paddle check, 2026-10-24:** create-discount supports `recur: true` and
`maximum_recurring_intervals: 3`; `expires_at` concerns new redemption expiry.
The documented recurring-discount mechanism can express a $10 monthly price
with a 30% discount for three monthly periods, then the ordinary price. This is
documentation evidence, not a tested subscription lifecycle. A permanently
lowered non-catalog base price alone would not encode the later return to $10;
the adapter must carry the agreed schedule using supported provider mechanisms.
Arbitrary cap/quantity/change combinations still require bounded sandbox proof.
[Paddle create discount](https://developer.paddle.com/api-reference/discounts/create-discount/),
[discount guide](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/).

## Configurable quantities inside an offer — 2026-10-24

**Status:** Andrew asks to explore an offer containing independently quantifiable,
priced items/components, rather than only a quantity multiplying the whole offer.
This is a refinement for review, not an approved schema or TableCards launch change.

An offer can define a base package plus selectable components such as extra seats
and storage blocks. Each supported selectable component needs its identity/unit,
quantity bounds/step, pricing rule and mapping to granted capabilities. Static
included capabilities need not each have a customer-selectable quantity or price.
Price options (e.g. monthly/annual) remain distinct from those quantity dimensions.

The accepted order must snapshot the chosen component quantities, applicable unit
rates/rule revisions, calculated charges and resolved grants. Offer quantity may
still exist for fixed packages; it must not be confused with independent component
quantities. Do not assume the earlier single-line quantity field alone covers
this shape, or multiply every included entitlement by every chosen dimension.

Example, illustrative only: a $10 base, two extra seats at $3 each and two storage
blocks at $2 each totals $20 before applicable tax/discount treatment. This is
reserved capacity, not automatically metered actual consumption. A plan can
configure different rates for the same supported component; no particular rate
table, volume-discount mode or new subscription product is selected yet.

Quantity changes must identify the affected component and desired total. The
prepared change quote records current/requested quantities, effective dates and
payment/refund policy, rather than inferring a plan replacement from an offer ID.
Independent purchases add grants; replacement configurations end old applicable
coverage before new capacity contributes. Existing no-max/sum-only direction,
paid-period idempotency and no-per-member-tier scope are preserved.

Exact embedded shape, component versus order-line mapping, pricing/discount
allocation, provider translation and mixed-direction changes remain design review
questions. No provider supports arbitrary dynamic component pricing merely by
virtue of this proposal; Apple/Google store catalog constraints still apply.

## Numeric grants and sum-only composition — 2026-10-24

**Status:** Andrew selects the current-scope simplification: numeric amounts and
sum-only grant composition; no `max` operation now. This supersedes prior
recommendations to implement max-of-base/sum-of-extras or per-capability
aggregation choices in the current delivery. Exact schema remains unapproved.

Use an array of structured included-component objects in each offer, with a
stable component identity, capability key and numeric amount. An array preserves
explicit component/source identity rather than silently overwriting duplicate
keys in an object map. Separate funded grant records retain account, order/line/
component, amount, scope, validity and state; they are not one endlessly mutated
account object. Exact property names/validators/precision are for schema review.

For a defined key and scope, sum currently applicable independent grants. Another
intentional purchase of additive capacity/units adds its own grant; repeated
provider events, retries or grant reads do not. Permission-like keys may also
store numeric grants (normally 1); access checks the resulting amount is positive,
so two grants can total 2 without inventing two spendable permissions. The key's
registered meaning still distinguishes permission, capacity, consumable units
and resource-scoped rights. No unknown key acquires executable meaning merely
because it has an amount. Capacity occupancy stays in the owning Business; unit
consumption remains in balances/reservations/movement history.

Andrew's example is “buy another item without reversing the previous one, and
it adds.” This applies to independent, fulfilled and still-valid grants, not an
unconditional sum of all historical payments. Expired/suspended/ended grants do
not contribute. Refund and benefit termination remain separate recorded actions:
a goodwill partial refund must not implicitly remove a proportional entitlement.
Accepted upgrades end/replace the old base's applicable coverage and establish
the new funded coverage, rather than adding both base limits indefinitely. No
concurrent main-plan purchase behavior is approved by choosing sum.

Recurring funded periods must not duplicate the same capacity each renewal.
Monthly capacity retains the contracted level over successive paid intervals;
consumable monthly units allocate once per funded occurrence with their own
expiry. Support/manual grant adjustments stay source-attributed and retry-safe.
Sum alone does not settle renewal, partial-refund, allocation-expiry or upgrade
sequencing. These lifecycle safeguards do not introduce a max operation.

## Account-wide commercial scope — 2026-10-24

**Status:** Andrew explicitly excludes mixed per-person commercial entitlements
and separate personal consumption under a shared account from current scope.
This narrows the discussion, not the already implemented membership/role model.
Baseline remains `33f4117`; no code, schema or account changes performed.

- Purchases fund an account as a whole: either a personal account for one person,
  or shared account access/capacity/balances for its members. Owner/Admin/Member
  authority and operational attribution remain distinct from what was purchased.
- Do not introduce seat-specific paid tiers, independently billed member plans,
  or per-person consumption balances under one shared commercial account now.
  Microsoft-style mixed license assignments do not justify that extra scope.
- **Clarification from Andrew:** this does not exclude simple role distinctions
  such as an external read-only viewer who does not consume an editor seat.
  Permission role and seat-counting classification are separate from an
  individual's paid subscription tier. **Andrew subsequently explicitly defers
  this whole extension**, including non-counting viewers and differentiated seat
  classes, to a [future idea](../../docs/architecture/future-ideas.md#role-based-seat-counting-and-mixed-member-tiers).
  It is not current scope or approval to add a Viewer/Guest role to TableCards or
  change its existing five-member Studio promise. Exact roles, invitation
  authority, viewer limits and count transitions require review if reopened.
  A future non-counting guest must
  not gain editing via another endpoint; promotions to a counted role must check
  capacity, and existing members must not be silently removed on expiry.
- A future Business may connect people who each have independently funded
  accounts; Business relationships do not automatically merge those accounts'
  balances, billing or entitlements. No new group-account feature is selected.
- Multiple valid source grants can still contribute to account-wide rights:
  subscription allocation, one-time purchase and attributed support gift. This
  supports combining sources without establishing a requirement for multiple
  simultaneous main subscriptions. Andrew subsequently chooses sum-only numeric
  composition for current scope in the section above; max/base-plus-extra
  alternatives are not selected for implementation.
- Keep subscription history/renewals distinct from allowing concurrent plans.
  Current TableCards Planner Pro and Studio are alternative account-wide plans.
  No new multi-subscription UX or blanket one-subscription-ever database
  constraint follows from this scope boundary. Exact lifecycle/compatibility
  rules remain part of the unapproved data-model design.

## Stable offer keys and page selection — 2026-10-24

**Status:** Andrew proposes stable Business-facing keys for predefined-page
references; recommendation below is for review, not schema/implementation approval.
The earlier recommended ERD already includes `offerKey` and immutable revisions;
this clarifies lookup semantics rather than inventing another catalogue table.
Repository baseline remains `33f4117`; offer definitions still live in the
TableCards code-owned catalogue, not a new deployed offers collection.

- A static Business page can request a stable key such as `event_pass`, rather
  than embed an environment-specific database ID. Development and production can
  use the same logical key while holding different record IDs and publication
  states. The request must use its trusted Business/environment context; a key
  alone does not authorize cross-environment lookup or guarantee matching prices.
- Recommend one logical offer per key within a Business environment, with version
  rows distinguished by revision. A key lookup selects an explicitly published
  revision, not whichever eligible duplicate happens to be returned first. Orders
  pin the exact resolved revision and agreed terms. Unknown/unpublished keys fail
  clearly rather than falling back to an unrelated offer.
- Eligibility/usage policy controls availability and use; it does not define all
  purchased capabilities. Included feature/limit/allocation components remain
  separate structured settings inside the offer.
- Concurrent materially different offers use separate keys, for example
  `event_pass` and `event_pass_starter`. A change to one logical offer can create
  a new immutable revision while preserving the key. Do not assume a repeated
  name/key with different eligibility is a safe variant selector.
- A page wanting a single slot that selects among several audience-specific
  offers needs an explicit grouping/selection policy with deterministic conflict
  behavior. That is a separate unresolved design choice, not implied by a key.
  Prior suggestion to choose the cheapest equivalent offer automatically remains
  a recommendation, not accepted marketing/selection automation.
- Discounts-to-offer targeting and whether a public sale price is represented
  directly or through a discount remain under discussion; the dialogue does not
  settle removal of all code-based/conditional discount support required at launch.
  No new product requirement to duplicate stores or add a catalog table is implied.

## Shared conditions and customer-facing wording — 2026-10-23

**Status:** Andrew requests shared structured conditions and reusable checking/
presentation logic across distinct product and discount objects. Design direction
only; no code, schemas, migrations or generalized rules engine approved.

**Naming agreed in discussion:** Andrew prefers **usage policy** / `usagePolicy`
for the shared structured concept in code. He then confirms **Usage policy**
also works as the in-app heading; use it consistently in the discussion, code
and app. **Terms and conditions** is not a required separate UI label. This
supersedes tentative labels eligibility (as the whole object),
redemption policy, usage rules and `termsAndConditions`. Eligibility remains one
section of the usage policy; redemption counts and applicable savings limits
retain separate typed meanings. This is naming direction, not approval to add
the exact field to an implemented schema. Generated offer conditions remain
distinct from the site's general legal terms.

Use a small supported rule vocabulary, not arbitrary expressions or AI-generated
executable policies. Candidate fields cover audience/account authorization,
required code or access link, per-account permitted uses, validity dates and
supported customer groups such as first-time payer or returning payer. Rules can
combine; catalogue listing visibility is not authorization. Reuse the rule shape
and evaluators without merging products, discounts or their economic effects.

Andrew also wants product-side limits on discounts and discount-side maximum
savings. These can reuse a monetary-limit value shape but must remain explicitly
scoped: a product limit governs eligible savings on that product; a discount cap
governs savings from that discount. A redemption count is a separate unit, not a
money amount or a generic `limit` field. Interaction in mixed orders, per-payment
versus cumulative caps, tax/rounding and currency treatment are still open detail;
do not collapse them into one ambiguous shared number. No cross-account total-use
quota or stored-value spending system is added by this discussion.

Generate concise customer-facing conditions from the same versioned structured
rules that the backend enforces, using maintained templates rather than an LLM's
interpretation at checkout. Examples: “New paying customers only,” “Once per
account,” “20% off, up to $20,” and an explicit expiry with timezone. Personalized
eligibility should be explained without exposing other accounts' identifiers or
private audience lists. Show material conditions near the offer and price, not
only hidden in tiny print. The accepted order retains the rules/wording version
so later policy edits do not rewrite what was promised.

The wording generator describes supported commercial conditions; it is not a
replacement for refund terms, consumer rights, provider terms or reviewed legal
documents. Contradictory/unsupported configurations must be rejected or flagged,
not displayed as an unenforceable promise. Shared-condition changes must update
both enforcement and wording tests when eventually implemented.

Future gift cards may reuse applicable conditions/wording if separately approved,
but gift-card value, transfer, redemption accounting and legal/provider behavior
are not implemented or promised by this reuse. Gift cards remain out of scope.
Operators configure rules through validated configuration/CLI; relevant state and
approved support actions appear in backoffice; customers see plain-language
conditions and backend-validated checkout results. Existing AI proposal/human
approval boundaries remain unchanged.

## Product discount controls and capped savings — 2026-10-23

**Status:** Andrew's requested capabilities, not approved schema or proven Paddle
support. Product/Offer terminology remains under review.

**Launch rationale clarified:** Andrew needs discounts and special packages from
the beginning to help convert potential customers across Businesses (including
TableCards and possible content/story products). Examples include an advertised
percentage reduction or a configured special package distributed through an
influencer's code/link. These are launch capabilities, not merely deferred support
remedies. Existing exclusions remain: no autonomous targeting engine, no bot-made
prices/packages and no unsolicited offer automation selected. Comparative savings
must reflect genuine reference prices; an example percentage is not approved
deceptive marketing copy or a selected pricing policy.

Gift cards were raised to distinguish shared access/redemption rules from the
underlying economic effect. Andrew explicitly excludes gift cards/stored-value
gifting from this scope; possible future support must not add a gift-card balance,
transfer flow or extra collection now. Products define what is sold, discounts
reduce a price, and prepaid monetary gift value would be a separate funding
concept if revisited, requiring its own provider/legal research. This example
does not change purchased product-unit credits into monetary stored value.

- A product can explicitly disallow discounts. A private/specially priced package
  is a motivating example, not a rule that every private package is automatically
  non-discountable. A broad or product-targeted discount must not override the
  product's prohibition. Product policy and discount targeting/eligibility must
  both permit application.
- A percentage discount can specify a maximum monetary reduction in the relevant
  currency. Example: 20% off, capped at $20; a $200 eligible amount receives $20
  off, not $40. Without a cap the configured percentage applies normally. The
  reduction must not exceed the eligible amount and must use exact minor-unit
  arithmetic and declared rounding, not floating-point money.
- Preserve the existing at-most-one-promotion-per-payment rule. Product exclusions
  do not authorize another simultaneous promotion for the remaining items.
- Recommended mixed-order behavior, still for review: calculate on eligible lines
  only, exclude non-discountable products, and apply one cap across the payment
  rather than once per line. Show exclusions and the final saving before payment.
  Cap scope across renewals, tax basis, rounding/allocation and supported currency
  values need explicit definitions before implementation; do not assume this
  arithmetic example settles them or invent provider capabilities.
- Paddle's ability to enforce the accepted cap and product exclusions in checkout
  remains a documentation/sandbox verification item. No provider writes, new
  discount engine, structural database changes or implementation planning approved.

## Reusable private products and discount eligibility — 2026-10-23

**Status:** Andrew's clarified product direction; exact schema remains proposed.
This revises the earlier recommendation to embed the recipient directly in every
private offer. A reusable predefined package need not be duplicated for each
recipient. Product/Offer naming is still being discussed.

Andrew wants the support bot to select from operator-approved products/packages
and discounts, propose giving an account access, and draft an email containing
the offer. The bot must not invent packages, prices or a new commercial policy.
No autonomous targeting/evaluation engine is requested. After explicit human
approval, the system should create the account-specific eligibility record;
email delivery must follow that successful authorization, not promise unavailable
access. Approval to grant and approval to send must be explicit: a combined
approval can cover both clearly previewed effects, but an action-only approval
does not silently authorize sending. Repeated execution or email retries must
not duplicate the authorization, redemption or order. Delivery failure leaves
the existing authorization available for a safe resend, not a new grant.

Four useful concepts apply to products and discounts, where supported:

1. **Public availability:** everyone may buy/redeem, subject to other restrictions.
2. **Account-specific access:** an explicit authorization lets a particular
   account buy/redeem a reusable private item. This is eligibility, not delivery
   of purchased access or credits and not permission for other accounts.
3. **Code/link access:** a configured shareable code, or a link carrying an access
   code/token, can enable eligible holders to buy/redeem without being personal.
   An ordinary URL alone does not grant access. Account-bound codes/links remain
   account-bound even if shared. No access tokens belong in repository files.
4. **Eligibility conditions:** first-time payer or other supported filters.
   These are additional checks, not necessarily a mutually exclusive audience.
   First-time payer still means the agreed Business/account payment history,
   not merely lacking a current subscription.

Recommend separate dimensions for listing, account/code access and eligibility,
not one four-value enum: a public code can be first-purchase-only; a private
package can require both account authorization and a further condition. Code
possession does not override personal restrictions or product eligibility. The
one-promotion-per-payment rule and per-account reuse rules remain unchanged.
Reusably authorizing private products does not itself give an extra discount.

An independently managed account-authorization record is now a justified design
candidate, rather than making every private product contain one recipient.
Its exact name, fields, relationships, storage shape and migration impact need
the ERD review and Andrew's schema confirmation; the older eleven-collection
count is not a verified count for this revised proposal. No schema implemented.
Human operators use the existing support/backoffice approval surface or validated
Codex/operator action; the bot prepares the same action. Customers receive the
approved email/link and must pass backend eligibility checks before checkout.

## Proposed payments glossary — 2026-10-23

**Historical naming research, superseded.** The October 23 proposal below
preserves the original terminology research. Use the [current contract](#current-proposed-erd-and-contract--2026-10-24)
and the [Billing Atlas glossary](https://tablecards-billing-atlas.kabytaa.chatgpt.site)
for the selected proposal names. Baseline at the time was `33f4117`.

### Research findings and naming approach

There is no single universal billing vocabulary. Use familiar commerce concepts
and explicit row meanings; map provider entities in adapters rather than making
Paddle or Stripe terminology the BFF contract. A familiar name must not silently
change the record's lifecycle or imply a new collection.

- **Order / line item:** Shopify uses an order with individual purchased product
  or service line items. This fits our order and embedded line snapshots.
  [Shopify line items](https://shopify.dev/docs/api/admin-graphql/latest/objects/LineItem).
- **Product / price:** Stripe separates what is sold from how much and how often
  it costs; a subscription tier can itself be a product. A product need not be a
  physical item. This makes Product a legitimate alternative to Offer, not a
  reason to introduce a separate mandatory product table.
  [Stripe products and prices](https://docs.stripe.com/products-prices/how-products-and-prices-work).
- **Entitlement:** established for a customer's right to a feature. Stripe's
  active feature entitlement is narrower than our proposed source-backed record,
  which can also authorize seat capacity or recurring credit allocations. Do not
  imply exact equivalence or confuse an allocation schedule with available units.
  [Stripe entitlements](https://docs.stripe.com/billing/entitlements?dashboard-or-api=api).
- **Credit grant:** Stripe uses this for prepaid/promotional billing credits,
  including expiry and multiple allocations. Its invoice-credit semantics are
  not automatically the same as BFF's consumable AI units. The useful shared
  distinction is original grant versus remaining balance versus spending history.
  [Stripe billing credits](https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits).
- **Discount / promo code:** a price-reduction rule differs from the code used to
  redeem it. Stripe separates coupon definitions, promotion codes and applied
  discounts; Paddle permits a discount with or without a code. We can explain
  these separately without copying Stripe's collection structure or stacking
  policy. Our approved direction remains at most one promotion per payment.
  [Stripe coupons and promotion codes](https://docs.stripe.com/billing/subscriptions/coupons),
  [Paddle discounts](https://developer.paddle.com/api-reference/discounts/).
- **Payment / transaction / attempt:** Paddle calls its collection/calculation
  entity a transaction and its collection attempts payments. Therefore the earlier
  suggestion to rename everything after Paddle's terms is not the recommendation.
  BFF needs its own precise definition and provider mapping; a database transaction
  is a different concept again.
  [Paddle transactions](https://developer.paddle.com/api-reference/transactions/).
- **Subscription:** the familiar term for a recurring billing relationship.
  Metered usage may be billed through subscriptions, but future postpaid authority
  need not always be a subscription. Keep that distinction rather than promising
  all future agreements can be renamed subscriptions.
  [Paddle subscriptions](https://developer.paddle.com/api-reference/subscriptions/).

### Proposed everyday glossary and record mapping

These are discussion names, not an instruction to rename existing collections.
The row meanings below preserve the recommended design, not every provider's API.

| Recommended term | October 23 draft label | One record or embedded object means | Important distinction |
| --- | --- | --- | --- |
| **Offer**; customer copy can say **plan**, **package** or **product** | `billingOffers` | One version of a sellable package, with prices, promised contents and eligibility | Public/private describes eligibility or listing, not another entity. Product is a viable alternative; see G1. |
| **Price** | Offer `prices[]` | One identified charging option, such as monthly, annual or one-time in a currency | Not an order's final quoted/paid total. Remains embedded. |
| **Plan** | A recurring offer's customer-facing label | A subscription package, not another mandatory collection | A one-time-only Business does not need a plan. |
| **Order** | `billingPurchases` | One account's order with its selected items and accepted terms; draft before acceptance | Prefer proposed `billingOrders`. New checkout, renewal and change are reasons for creating an order, not payment statuses. |
| **Order line item** | Purchase `lines[]` | One selected package/version, quantity and agreed terms within the order | Remains embedded; does not mean a separate line-item table. |
| **Payment record** | `billingPayments` | One provider collection transaction associated with an order, tracked through pending/success/failure and adjustments | Not one HTTP call or card attempt, and not only a successful transfer. Keep provider terminology explicitly mapped; see G3. |
| **Payment attempt** | Provider attempt evidence within the payment context | One attempt to collect money, which may fail before another succeeds | A retry of an HTTP request is not necessarily a new attempt. No new attempts collection proposed. |
| **Refund** | Embedded payment adjustment child | One intentional return of all or part of that original payment | Two approved partial refunds are two records; retrying one request is not another refund. |
| **Subscription** | Recurring kind of `billingAgreements` | One ongoing recurring arrangement and its schedule | Not proof a particular period was paid. Keep **billing agreement** as the internal umbrella for the future non-subscription variant, rather than inventing another table. |
| **Discount rule** | `billingDiscounts` | One version of a price-reduction rule, including targets, eligibility and duration | Calling it a rule avoids implying it is already applied to an order. |
| **Promo code** | Optional discount `code` | The text a customer enters to claim a discount | Not the discount itself; a discount need not require a code. No separate collection required. |
| **Discount redemption** | `billingDiscountRedemptions` | One account/order's claimed use of a discount, reserved then applied or released | A three-month discount is not automatically three code redemptions. |
| **Entitlement grant**; explain as **what the account receives** | `accountBenefitGrants` | One source-backed right to access, capacity or a defined credit allocation/schedule | Proposed `accountEntitlementGrants`, not the account's merged effective access or remaining credit balance. Gifts/defaults may be sources too; see G2. |
| **Unit ledger entry**; **credit ledger entry** for AI-credit examples | `accountUnitEntries` | One immutable allocation, reservation, consumption, release, expiry or correction movement | Proposed `accountUnitLedgerEntries`. Not a monetary accounting ledger, and not only consumption. |
| **Account operation** | `accountOperations` | One durable intended action/workflow with exact inputs, authorization and outcome | Can require multiple provider calls; not one webhook, payment or audit entry. |
| **Provider event inbox** | `billingProviderEvents` | One verified incoming provider event with processing state | Keep the collection name; the inbox label explains its role. Not payment history itself. |
| **Operation audit log** | `operationJournal` | One append-only authorization, transition or effect-evidence entry | Proposed `operationAuditEntries`. Avoid accounting-journal implications; preserve effect claims, not just diagnostic logging. |

Existing records also need distinct explanations, without authorizing renames:

- `accounts`: **customer account**, the shared container; not a person's login or
  our Business/operator organization. `businessUsers`: a **user/person**.
- `accountAccessGrants`: **effective account access** in the proposed read model,
  derived from applicable source grants. Current implementation has an existing
  account-level mutable access record; the richer composition is not built.
- `accountUnitBuckets`: **unit balances**, or **credit balances** in AI-credit UI.
  Current rows group account/unit/period allowances; proposed source-specific
  allocations and expiry are changes still requiring approval. They are not cash
  wallets, and monthly expiry must not erase an unrelated purchased balance.
- `accountUnitReservations`: **usage reservations**, explained as units held for
  work in progress. The future postpaid exposure variant is only proposed.
- `checkoutAttempts`: **checkout attempts**, temporary browser handoffs, not
  durable orders or financial records.
- **Fulfillment** means delivering what the order promised. **Reconciliation**
  means checking provider evidence to resolve missing or conflicting information.
  **Idempotency** means repeating the same intended operation does not apply its
  effect again. These are process names, not extra collections.

### Naming alternatives

#### Option A: Copy a provider's vocabulary

**Approach:** Name BFF concepts after Paddle or Stripe API objects.
**Leverages:** Convenient mapping to the first integration.
**Constraints:** Providers use different boundaries for payments, transactions,
discounts and entitlements. **Effort:** Low initially. **Risk:** misleading shared
contracts and harder provider changes. Not recommended.

#### Option B: Familiar domain terms with explicit provider mappings — recommended

**Approach:** Order, line item, payment record, subscription, discount rule, promo
code and entitlement grant; retain broader internal names only where needed.
**Leverages:** Existing proposed row identities and established commerce terms.
**Constraints:** Some concepts still need a one-sentence definition; there is no
universal standard. **Effort:** Low for this glossary, later rename/migration
work assessed separately. **Risk:** confusing a source entitlement with merged
access unless diagrams show the distinction.

### Three focused naming questions

**Historical prompts:** later discussion chooses offer items, numeric sum-only
grants and shared `usagePolicy`. Physical collection renames remain proposed;
these prompts do not reopen settled behavior. See the current contract above.

These are glossary questions, not reopened Q01–Q13 policies or new product scope.

1. **G1 — Offer or Product?** Both can describe a sellable bundle or private
   package. Recommend **Offer** internally because it names the complete deal
   and preserves Andrew's earlier distinction from a specific book/SKU; use
   ordinary plan/package/product names in each Business UI. **Product** is a
   reasonable alternative if Andrew finds Offer sounds like a discount. Neither
   choice requires a separate product table or permits physical sales via Paddle.
2. **G2 — Entitlement grant or Grant?** Recommend **entitlement grant**, explained
   as “what this account receives from this source,” including access, capacity
   or an allocation schedule. The shorter alternative is **account grant** if
   entitlement is unfamiliar. Avoid just **entitlement** where readers might
   mistake several source rows for the account's combined currently usable rights.
3. **G3 — Payment record or Billing transaction?** Recommend **Payment record**
   as the everyday label, defined by the row identity above, while retaining native
   provider transaction IDs. **Billing transaction** maps more directly to Paddle
   but is easier to confuse with refunds, unit movements or database transactions.
   The choice changes the name, not whether pending/failed collections are stored.

No exact collection renames are approved. After agreement, reconcile the ERD,
field references, explanatory diagrams and future plan consistently; preserve
historical terms as a migration/reference map rather than silently rewriting
the original reasoning. No operator CLI, backoffice or customer-facing action
is introduced by this glossary. Existing human execution gates stay unchanged.

## Recommended ERD for review

**Created and updated:** 2026-10-20. **Status:** historical recommendation,
superseded where it conflicts with the [current October 24 contract](#current-proposed-erd-and-contract--2026-10-24).
Preserved to explain prior reasoning; not accepted schema or an implementation plan. **Baseline:**
`33f411732739574dfd809d1f1baafeeba947359e`; production remains the no-charge
preview release `b260092`.

### 1 Summary

Use **eleven new collections**, extend **eight existing collections**, and keep
small related details inside their parent records. Paddle and mock use the same
collections and fulfillment machinery. No separate tables are needed for plans,
one-time offers, personal offers, prices, purchase lines or refunds.

The foundation is **offer → purchase → benefits**, with payment facts attached
to the purchase. A Business may sell only one-time items, only subscriptions,
or a mixture. No customer must have a subscription or main plan to buy something.

The recommended changes from the earlier draft are:

- Remove `billingCoveragePeriods`. A purchase line records its funded interval;
  source grants record actual benefit validity and later authorized changes.
- Keep compact refunds/adjustments inside the original payment. Operations and
  provider receipts locate pending work; the journal retains status history.
- Use one benefit-grant row per component, so changing a credit allocation cannot
  accidentally change unrelated access or seats from the same package.
- Use `billingAgreements` for subscriptions and the future metered-agreement
  variant. A one-time purchase has no agreement row unless one is genuinely needed.
- Name the durable action records `accountOperations` and their evidence
  `operationJournal`. These replace the earlier proposed names `billingOperations`
  and `billingJournal`; they are not additional collections.
- Add scoped restriction state to existing `businessUsers` and `accounts` for
  the already-requested support tools. Do not create a second users/accounts model.
- Reuse `emailWebhookReceipts` unchanged structurally. Its optional delivery/
  conversation references already fit; the delivery-processing logic must change.

This is the complete proposed foundation, not a commitment to ship all modes in
one release. Postpaid charging, new TableCards packages, annual offers and paid
seat pricing remain future capabilities until their actual delivery is selected.

### 2 The terminology in one place

| Term                      | Meaning in this model                                                      | Storage                                                   |
| ------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------- |
| Offer                     | Something an account may buy, with defined benefits and commercial terms   | One revision in `billingOffers`                           |
| Plan                      | Optional customer-facing name for an offer, often recurring                | Not a separate collection or mandatory parent             |
| One-time package          | Offer with a one-time price variant                                        | Same offers collection                                    |
| Private or personal offer | Offer restricted to an account, possibly with unique quantity/price        | Same offers collection; account-bound audience            |
| Price variant             | How that package is charged: currency, amount, cadence and quantity rules  | Small `prices[]` array in the offer revision              |
| Discount                  | A reduction of an eligible price, separate from package contents           | One revision in `billingDiscounts`                        |
| Promo code                | Optional way to identify a discount                                        | Field on the discount, not a separate kind of payment     |
| Special offer             | Presentation wording for a package or discount                             | No extra engine or collection                             |
| Purchase                  | A durable sale/checkout intent, renewal collection or future metered batch | `billingPurchases`, with embedded item lines              |
| Payment                   | One provider transaction and its verified monetary state                   | `billingPayments`                                         |
| Subscription              | An ongoing recurring agreement, not evidence that the next bill was paid   | `billingAgreements`, subscription variant                 |
| Benefit grant             | A source-backed right: resource access, timed access, capacity or units    | `accountBenefitGrants`                                    |
| Gift                      | Operator-authorized benefit grant without a fictional payment              | Grant linked to an operation and support case             |
| Operation                 | A durable intended action, its authorization and recovery state            | `accountOperations`                                       |
| Usage ledger              | Source-specific unit movements and current balance projections             | Unit entries, buckets and reservations; not a cash wallet |

An offer bundles benefits; it does not necessarily bundle other offers. An
account may have many purchases, and one purchase may have several identified
offer lines. This directly links **what was bought** to the purchase without
creating a collection for every line.

### 3 Relationship diagrams

The diagrams are exported as PNG images and included in the PDF/reading copy;
Mermaid support is not required. Embedded objects use a different style from
collections. Diagram boxes show selected fields; the dictionary below is fuller.
`1:N` means one-to-many, `N:1` many-to-one and `N:M` many-to-many. The reservation
relationship is many-to-many through its embedded source-allocation objects.

![Commercial relationships and embedded records](assets/261015-paddle-payments/01-commercial-erd.png)

**Commercial relationships:** an account has many purchases; offers are
snapshotted in purchase lines. A recurring agreement may authorize many renewal
purchases, but a standalone purchase has no agreement. A purchase can have several
provider transactions; fulfillment is not repeated for every retry or duplicate
collection. Each payment owns its adjustments array.

![Benefit grants and source-specific usage relationships](assets/261015-paddle-payments/02-benefits-erd.png)

**Benefit relationships:** purchase-line components or operator actions create
grants. A grant can fund several allowance occurrences/buckets. A reservation
can draw from several eligible buckets while preserving each source allocation.
The effective-access record is a derived read model, not the purchase history.

![Operation, provider event and audit relationships](assets/261015-paddle-payments/03-operations-erd.png)

**Operational relationships:** provider events are verified evidence; operations
describe intended work; journal entries preserve authorization, transitions and
once-only effect claims. Existing support conversations and business events link
to those records instead of becoming a second financial truth.

### 4 What exists today and what changes

The current implementation has no real payment, subscription, refund, offer
registry or general operation collections. Existing no-charge checkout/access
records are useful foundations, not financial history.

| Existing collection       | Current fact                                                                | Recommended change and why                                                                                                                                                                            |
| ------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `businessEnvironments`    | Business/environment root with auth and operator-work configuration         | Add versioned billing configuration: presentation, default policies, benefit/unit definitions, provider connections and catalogue references. Offer terms stay in the catalogue, not duplicated here. |
| `businessUsers`           | Customer identity with optional `isTestUser`; no restriction state          | Add current Business-scoped restriction state linked to the authorizing operation. Does not block the person's other Businesses.                                                                      |
| `accounts`                | Owner, optional policy overrides and membership counts                      | Add billing contact/default overrides/provider-customer references and current account restriction. No payer role or card fields.                                                                     |
| `checkoutAttempts`        | Temporary no-charge handoff with one offer snapshot; expires and is cleaned | Link to a durable purchase/operation and exact route/quote. Browser handoff expiry does not erase payment history or prove remote failure.                                                            |
| `accountAccessGrants`     | One mutable effective offer/projection per account                          | Derive composed access from source grants, scoped to the selected benefit context. Retain as a read model while deliberately revising its single-offer contract.                                      |
| `accountUnitBuckets`      | Account/unit/period aggregate with allowance, reserved and consumed         | Add source grant/occurrence, context, eligibility/expiry and priority. Purchased/included/gift balances must not collapse into one period total.                                                      |
| `accountUnitReservations` | One unit type and one period/bucket                                         | Add pinned context and bounded source allocations. Support atomic reserve/commit/release across eligible sources.                                                                                     |
| `emailDeliveries`         | Conversation-linked replies/receipts with human-approval fields             | Add a typed billing-notice context and system-policy authorization, without inventing a support conversation or manual Send for failure notices.                                                      |

These are the **eight proposed collection extensions**. `emailWebhookReceipts`,
memberships, ownership-transfer audits, conversations, entries, bot runs and
business events are reused. Some readers/contracts need changes even where the
stored shape does not. In particular, mail callback code currently assumes a
conversation in several paths despite receipt links already being optional.

Current hard constraints that this design must replace deliberately:

- `accountAccessGrants` is read with `.unique()` per account and holds one current
  offer, not many independently funded purchases.
- The unit ledger rejects multiple same-unit grants and reserves one bucket.
- Mock checkout refuses an account whose current grant is provider-backed.
- Completed checkout handoffs are eligible for cleanup after their short lifetime;
  durable economic idempotency cannot live there alone.

### 5 Field conventions

Fields below describe the intended schema, not deployed validators. `?` means
optional. `Ref` means a native relationship inside this BFF deployment; Business
product references remain validated opaque strings, not cross-database foreign keys.

Every new collection has Convex `_id`/`_creationTime`. Business-owned records
have `environmentId`; the provider inbox is the deliberate exception because a
verified merchant event may still be unmatched. Account-owned records also have
`accountId`; externally referenced records have
an opaque `publicId`. Lifecycle records have `createdAt`, `updatedAt` and a
revision where conditional updates matter. Immutable journal/unit entries have
their event time and identity rather than editable business payloads.

| Shared shape     | Fields and meaning                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Money`          | `currency`, `minorUnits`: currency-qualified integer amount; not floating dollars or a universal cents field                                                      |
| `ProviderRef`    | `providerKind` = Paddle/mock, `connectionKey`, `mode` = live/sandbox/simulated, native entity ID where applicable                                                 |
| `Audience`       | Public eligibility or an exact `accountId`; public listing and permission to buy are separate                                                                     |
| `Eligibility`    | Bounded typed conditions such as first real paid purchase, account restriction and active dates; no arbitrary code, country filter or autonomous targeting engine |
| `SourceRef`      | Purchase + stable line/component/occurrence, operator operation, default or legacy provenance; never an invented paid source                                      |
| `ResourceRef`    | Registered Business resource kind and opaque ID; no TableCards event concept hardcoded into shared code                                                           |
| `PolicySnapshot` | Effective values plus Business/offer/account revision references accepted for this purchase/action                                                                |
| `contextKey`     | Benefit/usage lane, proposed as primary, mock or a scoped sandbox lane; same collections, never separate mock tables                                              |

Provider IDs are qualified references, not authorization. A Paddle customer may
relate to more than one BFF account; email/customer ID alone cannot authorize
access or route a shared billing portal safely.

### 6 Catalogue collections

#### N01 billingOffers

One row is one commercial revision. Keep immutable terms and mutable publication
metadata distinct; changing tomorrow's offer cannot rewrite yesterday's purchase.

| Field                        | Type                        | Purpose                                                                                 |
| ---------------------------- | --------------------------- | --------------------------------------------------------------------------------------- |
| `offerKey`, `revision`       | Stable key, integer         | Logical offer identity and immutable terms version                                      |
| `publication`                | State/current marker, dates | Draft/published/retired and active revision selection                                   |
| `displayName`, `description` | Text                        | Business-owned presentation, not shared product copy                                    |
| `listing`                    | Public/unlisted             | Whether the ordinary catalogue displays it                                              |
| `audience`, `eligibility`    | Typed objects               | Who may buy; private packages bind to the account                                       |
| `purchasePolicy`             | Typed object                | Any configured repeat-purchase/compatibility restrictions; separate from discount reuse |
| `prices[]`                   | Bounded price objects       | Amount, currency, one-time/recurring charging and supported quantity rules              |
| `benefits[]`                 | Bounded component objects   | What the purchase grants, independent of charging schedule                              |
| `policies`                   | Versioned values/references | Published refund terms and supported lifecycle rules resolved into purchase snapshots   |
| `presentation`               | Bounded safe metadata       | Highlights, labels and ordering for the shared page; no injected HTML/code              |

Each **price object** has `priceKey`, currency, exact base/unit amount, tax
presentation, `billing` (one-time or recurring interval), quantity bounds/step,
quantity-pricing mode and provider price/product bindings. Annual and monthly
variants can share an offer when benefits genuinely match; different benefit
packages remain distinct offers. A future usage-rate variant is explicitly typed,
not disguised as an ordinary prepaid pack.

Each **benefit component** has `componentKey`, benefit kind/key, scope/resource
binding, quantity/value rule, validity policy, allocation cadence if applicable,
compatibility prerequisites and combination-group/policy reference. Buying
quantity 3 and receiving 3 units differs from buying 3 packs of 10,000 units;
that multiplier must be explicit.

No separate plan, add-on, private-offer, bundle, price or component collections
are needed. Catalogue arrays are bounded definitions, not growing customer history.

#### N02 billingDiscounts

One row is one immutable discount-rule revision, with publication metadata.

| Field                        | Type                                      | Purpose                                                                             |
| ---------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| `discountKey`, `revision`    | Stable key, integer                       | Identity independent of edits; usage limits do not reset accidentally on a revision |
| `publication`, `displayName` | State, text                               | Enable/retire the rule and explain it                                               |
| `code?`, `normalizedCode?`   | Text                                      | Optional public/personal redemption code; not a provider credential                 |
| `reduction`                  | Percentage/fixed/per-unit supported shape | Amount and currency where relevant; separate from granted credits                   |
| `targets`                    | All eligible, or bounded offer/price keys | General discount or one/subset of packages                                          |
| `audience`, `eligibility`    | Typed objects                             | Public/personal/first-paid eligibility independently of targets                     |
| `startsAt?`, `endsAt?`       | Timestamps                                | Validity; recurring application duration remains separate                           |
| `reuse`                      | Once/N/unlimited per account              | No aggregate cross-account quota                                                    |
| `duration`                   | One charge/N periods/ongoing              | How long an already-accepted recurring discount applies                             |
| `application`                | Code/configured automatic                 | Configured first-purchase application is allowed; autonomous marketing is not       |
| `providerBindings[]`         | Bounded references                        | Provider translation/capability constraints, not the authority for BFF eligibility  |

Both offer eligibility and discount eligibility must pass. One discount targeting
all offers does not expose a private package. The final payment has at most one
promotion, including an existing recurring or automatically applied promotion.

Recommended second-code UX: show the current promotion and offer an explicit
replacement/requote; never stack or silently select a different promotion. The
backend must reject unauthorized provider-side code/item/quantity changes before
fulfillment. If money nevertheless arrives with mismatched terms, record it
truthfully and open recovery/review rather than silently granting a different deal.

### 7 Purchase and money collections

#### N03 billingPurchases

One record connects the account, what was bought, the accepted agreement and
fulfillment. A quote can be abandoned; a completed purchase cannot disappear
when its browser handoff expires.

| Field                                                   | Type                                                 | Purpose                                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `kind`                                                  | Checkout/renewal/amendment; future usage batch       | Separates fresh selection from collection under existing consent                         |
| `buyerUserId?`, `operationId`                           | References                                           | Who initiated it and the durable workflow                                                |
| `agreementId?`, `consentRef?`                           | References/evidence                                  | Optional ongoing agreement; absent for ordinary one-time purchases                       |
| `contextKey`, `providerRoute`                           | Context/provider identity                            | Same structures for Paddle and mock, with truthful provenance                            |
| `collectionKey`, `idempotencyKey`, `requestFingerprint` | Stable strings                                       | Same intent/renewal cannot become duplicate purchases; changed arguments conflict        |
| `state`                                                 | Draft/accepted/collecting/completed/cancelled/review | Quote/purchase workflow, separate from detailed monetary facts                           |
| `acceptedAt?`, `quoteExpiresAt?`                        | Timestamps                                           | Quote expiry does not erase later legitimate financial evidence                          |
| `lines[]`                                               | Bounded item snapshots                               | Stable line IDs, exact offers/prices/quantities and resolved benefits                    |
| `promotion?`                                            | Zero-or-one snapshot                                 | Discount identity/revision, allocated reduction and recurring terms                      |
| `quotedTotals`, `verifiedTotals?`                       | Currency-qualified totals                            | Preserve original quote and verified provider totals separately, including tax treatment |
| `policySnapshot`, `acceptanceEvidence?`                 | Bounded objects                                      | Effective rules and authority once accepted; absent on an unaccepted draft               |
| `fulfillment`                                           | Current projection                                   | Pending/partial/fulfilled/review with durable effect references                          |
| `metering?`                                             | Future-only typed object                             | Authorized rate/window/limit, accrued/reserved summary and closure state                 |

Each **line** contains `lineId`, `offerKey`, `offerRevisionId`, `priceKey`,
`quantity`, resource binding if needed, agreed base/reduction/tax amounts,
resolved benefit components, effective policy, `intendedInterval?` and a
write-once `fundingResult?` containing `fundedInterval` and `fundingEvidenceRefs`.
Keep three phases explicit: the quote is initially mutable and unaccepted;
customer/existing-agreement acceptance freezes the commercial snapshot; verified
funding later adds a write-once `fundingResult` with evidence references and the
actual funded interval. `intendedInterval?` in a quote is not proof of funding.
The verified interval has start/end and evidence kind: positive live collection,
authorized zero-price commercial completion, or simulation. Defaults and ordinary
operator gifts go directly to grants and do not invent a purchase. The original
funded result stays immutable even when an operator later changes actual rights.

An account can buy book A and book B in separate purchases or two lines of one
supported purchase. A single offer can also bundle several benefits. Supporting
these relationships does not require a general shopping-cart UI or unsupported
mixed-currency/cadence checkout: provider-compatible quote boundaries still apply.

#### N04 billingPayments

One record is one provider collection transaction. Several attempts/transactions
can relate to one purchase; grants use purchase-line effect identity, not “one
grant for every payment event.” Unexpected double collection remains visible.

| Field                                              | Type                           | Purpose                                                                           |
| -------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| `purchaseId`, `operationId?`                       | References                     | Commercial agreement and collection/recovery work                                 |
| `provider`, `providerTransactionId`                | Qualified provider identity    | Original transaction; mock references are explicitly simulated                    |
| `contextKey`, `purpose`                            | Context, collection purpose    | Purchase/renewal/amendment, not a payment-method maintenance transaction          |
| `state`, `providerState`                           | Normalized state, native state | Pending/unknown/collected/failed/reversed facts without losing provider meaning   |
| `amounts`                                          | Money/tax/discount totals      | Actual original collection and item amounts, separate from today's refund summary |
| `providerLineMap[]`                                | Bounded mappings               | Provider item ID to stable BFF purchase line and actual monetary breakdown        |
| `adjustments[]`                                    | Compact child records          | Refund/dispute/reversal facts linked to this payment                              |
| `refundSummary`, `disputeSummary`                  | Reconciled projections         | Confirmed/pending/unknown effects and currently eligible capacity                 |
| `observedAt`, `providerOccurredAt?`, `evidenceRef` | Time/reference                 | Ordering/reconciliation and supporting receipt or operation evidence              |

Each **refund/adjustment child** contains `adjustmentId`, kind, optional native provider reference,
`operationId?`, amount/currency, bounded original-item breakdown, normalized and
native status, occurrence/observation times and correction/reversal references.
Only its compact current state is embedded; repeated callbacks/status history
go in the journal. A refund initiated in Paddle's UI can have no BFF request
operation initially, but still has its original payment and verified evidence.

Create the stable local child ID and reserve capacity transactionally **before**
dispatching the refund. `providerAdjustmentId?` is initially absent. Once verified,
the qualified native identity becomes a unique alias for that same child, not
another refund. Responses, early webhooks and reconciliation use one merge path.
If the original request timed out and correlation is ambiguous, retain unknown
state/capacity and reconcile; do not guess by amount or create a second confirmed
refund. Provider-initiated adjustments with no local request still get one stable
child identity. The same native identity cannot belong to two children/payments.

Refunds remain against the original provider payment/method. No standalone
send-money object or transfer feature is included. Bonus access is a grant, not
a refund. If the provider cannot process an exceptional return, Andrew handles
that outside this feature rather than BFF inventing a successful provider refund.

Pending/unknown requests reserve refundable capacity. Overlapping disputes,
tax and reversals require reconciliation; do not naively subtract every event
amount as if independent. Measure embedded growth and define overflow handling
without imposing an arbitrary customer refund-count limit.

#### N05 billingAgreements

One subscription row records an ongoing recurring agreement. A future metered
agreement is an explicit variant; standalone purchases require neither.

| Field                                            | Type                                      | Purpose                                                                                                        |
| ------------------------------------------------ | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `kind`                                           | Subscription; future metered              | Not every purchase is a subscription                                                                           |
| `provider`, `providerAgreementId?`, `contextKey` | Qualified identity                        | Native subscription/agreement and benefit lane                                                                 |
| `status`, `providerState`, `termsRevision`       | State/revision                            | Current commercial schedule, not proof the next invoice was paid                                               |
| `acceptedTerms`, `consentRef`                    | Snapshot/evidence                         | Agreed item/price/policy/discount rules and authority                                                          |
| `items[]`                                        | Bounded current agreement lines           | Offer versions, selected prices and purchased quantities                                                       |
| `currentBillingInterval?`, `renewalAnchor?`      | Time bounds                               | Provider-verified schedule, distinct from purchase-funded intervals                                            |
| `scheduledChange?`                               | Typed target/effective time/operation     | Downgrade, seat reduction or nonrenewal without a growing history array                                        |
| `cancellation?`                                  | Typed state/effective time                | Immediate cancellation and stop-renewal remain different actions                                               |
| `recovery?`                                      | Failure episode ID, grace deadline, state | Stable failure episode for deduplication and coordinated notices                                               |
| `providerOrdering`, `latestEvidenceRef`          | Revision/time/evidence                    | Out-of-order events trigger guarded updates or reconciliation                                                  |
| `usageTerms?`                                    | Future rate/meter/window/limit snapshot   | Postpaid authority, never an unrestricted negative prepaid balance                                             |
| `usageExposure?`                                 | Future current projection                 | Reserved + unbilled + billed-but-uncollected exposure across all outstanding windows, bounded by agreed limits |

The normal plan-upgrade policy stays as agreed: refund unused old value in cash
against its original payment, charge a full new period and move the billing
date. One operation links those separate outcomes. The exact Paddle-supported
ordering remains a verification gate, not a reason to substitute bill credit.

Seat-only additions normally prorate to the unchanged renewal date; reductions
normally start at renewal, with supported Business/account exceptions. Paid seat
quantity and assigned members remain separate. Additional seats must explicitly
mean total capacity or increments; filling an already-paid seat is not a purchase.

#### N06 billingDiscountRedemptions

Keep growing use history outside the small discount definition.

| Field                                             | Type                      | Purpose                                                               |
| ------------------------------------------------- | ------------------------- | --------------------------------------------------------------------- |
| `discountKey`, `discountRevisionId`, `purchaseId` | References                | Count against stable rule identity, retain exact accepted revision    |
| `contextKey`                                      | Context                   | Simulation cannot consume live redemption quota                       |
| `status`                                          | Reserved/applied/released | Once/N/unlimited and concurrency-safe reservation                     |
| `operationId`, `reservationKey`, `effectKey`      | Stable references/keys    | Repeated clicks, callbacks and payment retries consume one use        |
| `reservedAt`, `appliedAt?`, `releasedAt?`         | Timestamps                | Status evidence; expiry alone does not prove remote failure           |
| `releaseEvidence?`                                | Reference                 | Do not free a slot while an unknown remote payment may still complete |

A recurring discount applied for three billing periods is one redemption with
duration, not automatically three new code uses. First-real-paid eligibility
also needs a transactional account/history claim across competing codes/offers,
not just a per-discount counter. Cancelling/refunding an earlier paid purchase
does not silently make the account a first-time payer again.

The concrete owner of that cross-discount claim is a bounded per-context slot in
`accounts.billing.firstPaidEligibility[]`: context, state, purchase/operation
reference and timestamps. A mutation reads the exact account, checks real paid
history and reserves that slot before provider checkout, across all qualifying
codes/offers. Unknown outcomes keep the claim. Success commits the paid-history
projection; release requires evidence that the attempt cannot subsequently pay.
The purchase retains the accepted eligibility evidence, not an independent
competing claim. Primary real history spans live provider connections within
that Business/account; mock/sandbox claims and history stay in their own contexts.

### 8 Benefits and usage collections

#### N07 accountBenefitGrants

One row is one benefit component from one source. A purchase with access, seats
and units can create several grants while preserving their common purchase line.

| Field                                                           | Type                                        | Purpose                                                                            |
| --------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------- |
| `contextKey`, `benefitKind`, `benefitKey`                       | Typed identity                              | Resource/access/capacity/units; no hardcoded Business concepts                     |
| `scope`, `resourceRef?`                                         | Account or Business resource                | Buying item A does not overwrite item B                                            |
| `source`, `sourcePurchaseId?`, `sourceLineId?`, `componentKey?` | Source references                           | Trace back to the exact purchased component, gift, default or legacy state         |
| `fulfillmentKey`, `operationId`                                 | Stable effect/operation                     | Deduplicate fulfillment across remote retries and events                           |
| `value`, `quantity?`                                            | Resolved typed value                        | Actual granted feature/capacity/units, not an executable formula                   |
| `validFrom`, `validUntil?`                                      | Time bounds                                 | Current right's validity; preserves original purchase evidence                     |
| `combination`, `groupKey?`, `precedence?`                       | Typed policy snapshot                       | Independent/additive/exclusive replacement and bounded support override            |
| `prerequisites`                                                 | Registered compatibility rules              | Credits can require an enabled feature without being erased when it is unavailable |
| `allocationSchedule?`                                           | Cadence/anchor/amount/funded-until          | Included units can allocate monthly inside annual funded coverage                  |
| `state`, `termination?`, `revision`                             | Active/suspended/ended and reason/reference | Operator changes remain attributed; unrelated grants survive                       |

Recommended combination rules are scoped to the benefit, not the whole account:

| Benefit                           | Recommended combination                                                              | What does not happen                                              |
| --------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Different purchased resources     | Union of independent permissions                                                     | Buying book B does not replace book A                             |
| Consumable packs/allowances/gifts | Separate source balances, summed for eligible display and spent in declared priority | A monthly reset does not erase purchased units                    |
| Capacity such as seats            | Explicit base plus increments, or a declared maximum-of-bases rule                   | Do not blindly sum every numeric limit                            |
| Mutually exclusive access level   | Replace only identified grants in a named group/scope                                | No universal “latest purchase wins”                               |
| Temporary support exception       | Explicit precedence/expiry and original-source reference                             | Expiry exposes still-valid underlying rights, not deleted history |

The Business owns supported definitions/defaults, and purchases/grants retain
their policy snapshots. Definition revisions that would combine incompatibly
require an explicit migration/change operation, not arbitrary mixing at read time.

#### N08 accountUnitEntries

One immutable movement records what changed in a source allocation. Buckets are
its current balance projection; journal entries are its audit links, not another
independently applied debit.

| Field                                         | Type                                         | Purpose                                                                      |
| --------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `contextKey`, `unitType`, `kind`              | Typed identity                               | Allocate/reserve/commit/release/expire/correct; future metered usage variant |
| `bucketId?`, `grantId?`                       | References for prepaid/included units        | Every funded movement retains source identity                                |
| `reservationId?`, `workKey?`                  | References                                   | Which product operation reserved/used units                                  |
| `quantity`, `effectKey`                       | Exact scaled units, unique movement identity | No float drift or duplicate debit                                            |
| `occurredAt`, `operationId?`, `correctionOf?` | Time/reference                               | Preserve consumption and attributed corrections                              |
| `meteredSource?`                              | Future agreement/rate/window/purchase batch  | Authorized unbilled usage without a prepaid bucket                           |

Reserve 100 means `reserved += 100`. Commit then means `reserved -= 100` and
`consumed += 100`, not a second 100-unit subtraction. Release reduces reserved
without adding consumption. Expiry makes the relevant remainder ineligible;
release must not revive an expired source. Each bucket's balance mutation and
movement identity are committed atomically.

Future postpaid measurements reference an accepted agreement/rate and an
accruing purchase batch/window. Finalization creates bounded aggregate bill
lines, collected through ordinary payments. Usage corrections remain attributed;
collected bills are not rewritten. This variant also needs spend/exposure
reservations and hard limits; running out of prepaid units never enables it.

The future reservation allocation is a discriminated variant: prepaid references
`bucketId` and quantity; metered references `agreementId`, `rateRevision`, window,
`purchaseBatchId`, reserved units and maximum monetary exposure. The agreement's
`usageExposure` projection covers all open windows, not only the current batch.
Reservation, commit/release, correction and verified collection update that
projection through deduplicated source movements. No prepaid bucket is required
for an authorized metered allocation, and no new collection is needed to show
this conceptual home. It is future capability, not an implemented credit line.

### 9 Operations and evidence collections

#### N09 accountOperations

One durable intended command/workflow. This is a new proposed collection,
not an existing BFF queue. It supports refunds, purchase fulfillment, gifts,
supported plan changes, restrictions and transactional notice intents.

| Field                                                    | Type                                                                                     | Purpose                                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `action`                                                 | Typed action and exact parameters                                                        | No arbitrary code or free-text mutation payload                                                   |
| `state`                                                  | Proposed/ready/running/provider-pending/unknown/succeeded/failed/superseded              | An AI proposal is explicitly non-executable until human authorization                             |
| `proposer`, `sourceRunId?`, `conversationId?`            | Actor/case references                                                                    | Show AI action cards beside its proposed customer reply                                           |
| `initiator`, `authorization?`                            | Exact human/customer or system-policy evidence                                           | Human Execute/Send stays separate; automatic fulfillment/notices are not discretionary AI actions |
| `argumentFingerprint`, `idempotencyKey`                  | Immutable intent identity                                                                | Same key/different input conflicts; identical retry resumes the same operation                    |
| `expectedRevision`, `preconditions`                      | Guarded state                                                                            | Stale proposals cannot apply to changed payments/grants/restrictions                              |
| `purchaseId?`, `paymentId?`, `adjustmentId?`, `grantId?` | Typed targets                                                                            | Exact account/environment/provider-qualified references                                           |
| `currentStep`, `attemptSummary`, `nextWorkAt?`           | Bounded progress                                                                         | Indexed recovery without embedding all historical attempts                                        |
| `businessEffect?`                                        | Target/resource, stable effect token, pending/unknown/confirmed state and acknowledgment | Only when fulfillment needs a write in a separate Business backend                                |
| `remoteReferences`, `result`, `error?`                   | Safe provider/outcome evidence                                                           | Acceptance, completion, rejection and unknown result remain distinct                              |
| `supersedesOperationId?`, `expiresAt?`                   | Proposal lifecycle                                                                       | Revision/rejection never silently changes the previously approved action                          |

The operator can execute an exact prepared action, reject it or give feedback
for a revised proposal. Every relevant available operator action is suggestible
from the same Business-scoped action catalog. Availability is not permission for
the bot to execute it. No new per-tool operator RBAC matrix is introduced.

#### N10 billingProviderEvents

The durable inbox of verified provider observations, not the payment ledger.

| Field                                                                | Type                       | Purpose                                                                                                                  |
| -------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `provider`, `eventId`, `eventType`                                   | Qualified receipt identity | Deduplicate within the exact trusted merchant connection/mode, independently of unresolved Business routing              |
| `occurredAt`, `receivedAt`                                           | Timestamps                 | Provider ordering versus local arrival                                                                                   |
| `payloadDigest`, `safeEvidence`                                      | Digest/allowlisted data    | Verify raw body in memory, then retain enough evidence without card metadata/raw payloads                                |
| `providerEntityRefs`, `resolvedEnvironmentId?`, `resolvedAccountId?` | Resolved references        | Business/account may be unknown until matched to trusted transaction/agreement/operation records; never guess from email |
| `processingState`, `attemptCount`, `nextWorkAt?`                     | Bounded work state         | Received/processed/unmatched/review/failed recovery                                                                      |
| `operationId?`, `entityRefs`, `outcome?`                             | Correlation                | Several events may prove one effect; unmatched events remain diagnosable                                                 |

Mock emits equivalent internal verified outcomes through its adapter, never an
unauthenticated public “paid” event. Paddle receipts are signature-verified before
normalization. Provider states can arrive out of order and require fetch/reconcile,
not blind last-arrival-wins updates.

One merchant connection may serve several Businesses. Its signed event can be
stored safely before the Business mapping is known. Connection identity comes
from trusted ingress configuration, not an unchecked body field. Only after
matching known provider/BFF references may processing claim an account-scoped
effect; unresolved safe receipts remain operator-visible, not customer-readable.

#### N11 operationJournal

Append-only evidence of authorization, transitions and claimed effects. It is not
a monetary balance, a second editable payment record or a claim of cryptographic
tamper-proof storage.

| Field                                    | Type                          | Purpose                                                                 |
| ---------------------------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| `entryKind`, `operationId`               | Typed identity/reference      | Requested/authorized/attempted/observed/applied/corrected outcome       |
| `effectKey?`                             | Unique claim where applicable | Applying a purchase-line/component/occurrence once                      |
| `actor`, `authorizationRef`, `reason`    | Bounded audit evidence        | Who did what and under which approved input/policy                      |
| `targetRefs`, `evidenceRefs`             | Exact entity references       | Purchase, payment/embedded adjustment, grant, restriction or unit entry |
| `outcome`, `occurredAt`, `correctionOf?` | Immutable event data          | Status history and corrections without rewriting the original evidence  |

There are three distinct deduplication boundaries: **operation identity** for
intended work, **provider event identity** for receipt, and **fulfillment effect
identity** for applying the economic/product result. Qualified adjustment IDs own
financial adjustment facts; source-specific unit-entry IDs own unit movements.
Audit rows reference these outcomes rather than applying them again. Local claim,
entity changes and their read-model/timeline effects commit together.

That local atomicity does not include a separate Business deployment. If a grant
requires a remote product action rather than an ordinary BFF access check, the
operation carries the same stable effect token to the Business backend. That
backend deduplicates its change and returns acknowledgment evidence. Until then,
the purchase remains partially fulfilled/pending or unknown; a local claim does
not prove remote completion. Retry/reconcile the same token, never a fresh effect
on every timeout. No separate external job system is introduced.

### 10 Important embedded changes to existing records

| Record                 | Proposed fields/shape                                                                                                                                                             | Why                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Business configuration | `billing.configurationRevision`, `presentation`, `defaultPolicies`, `benefitDefinitions`, `unitDefinitions`, `providerConnections`, supported contexts and catalogue settings     | Generic shared machinery with Business-owned labels, offers and rules; non-secret references only                |
| Account                | `billing.contact?`, bounded `providerCustomers[]`, `policyOverrides?`, per-context first-paid claim, immutable-history-derived paid-history projection and current `restriction?` | Owner continuity, concurrent first-paid eligibility and effective policy without payer/card tables               |
| Business user          | `restriction? {state, operationId, revision, effectiveAt, expiresAt?}`                                                                                                            | Person block applies only within this Business; no principal-wide cross-Business ban                             |
| Account restriction    | Same attributed current-state shape with account scope                                                                                                                            | Blocks the workspace's product use, not all its members' other accounts; preserve recovery and data              |
| Checkout attempt       | `purchaseId`, `operationId`, selected provider route/context, expected quote fingerprint                                                                                          | Short-lived transport only; financial completion may arrive after browser expiry                                 |
| Effective access       | Account/context key, composed flags/limits, source summary and projection revision                                                                                                | No single mutable offer/source pretending to represent all purchases                                             |
| Unit bucket            | `grantId`, `occurrenceKey`, `contextKey`, validity, restrictions, priority and source identity plus current counters                                                              | Multiple same-unit balances and annual/monthly occurrences retain provenance                                     |
| Reservation            | `contextKey`, typed `allocations[]` (prepaid bucket or future metered agreement/rate/window/batch/exposure), work/effect identity and state                                       | One 300-unit operation may reserve 100 included + 200 prepaid; future postpaid does not require a prepaid bucket |
| Email delivery         | Typed support/billing context, frozen safe content/recipient snapshot, human/system authority and operation reference                                                             | Billing failure mail without a fake conversation; keep approval-gated support replies                            |

Provider customer mappings are bounded and qualified by connection/mode. They
are not a saved-card catalogue. The selected display context need not be a new
session table: it can be a checked request preference, with server authorization
and a reservation's context pinned. Client selection never authorizes mock access.

### 11 Concrete examples

All IDs, prices and quantities here are illustrative, not new Business offers.

**Many independent items:** account A buys digital book A, then digital book B.
P1/line-A and P2/line-B each reference their offer revision and create an access
grant for that resource. Neither needs a subscription or replaces the other.
One supported purchase could contain both lines instead. Physical inventory,
shipping and fulfillment are outside this model and outside Paddle's supported
digital-product scope.

**Private package plus general discount:** offer `large-pack/v1` grants 100,000
units for $100 once, account A only. Discount `WELCOME/v2` gives 20% off eligible
offers, once per account making its first real paid purchase. A's purchase has
one line, that one discount and an $80 pre-tax amount. Account B cannot buy the
package even if it knows both link and code. A private offer may also have no discount.

**Multiple partial refunds:** payment M1 collected $100. Child R1 returns $20;
child R2 requests another $50. While R2 is pending, display $20 confirmed and
$50 pending, not $70 already returned. Once both are confirmed and no other
effects apply, $30 remains. Retrying R1's operation does not create R3. A refund
does not prevent someone contacting their bank; reconcile overlap without a
second discretionary reimbursement.

**Mixed sources:** one reservation needs 300 units. It takes 100 from an expiring
included allowance and 200 from a purchased pack. Commit/release retains both
portions. A period reset never clears the independently purchased balance.
Source restrictions/priority and expiry remain visible even if the UI sums them.

**Annual payment, monthly allowance:** one purchase line funds January–December.
Its units component schedules monthly occurrences inside that interval. Each
occurrence has a stable source key and creates its own bucket once. There are
not twelve fictional payments. Monthly time passing alone cannot refill beyond
the verified funded interval or a later authorized restriction.

**Renewal versus a seat amendment:** renewal creates a purchase under the
existing agreement, not fresh fictional customer consent. Seat-only addition
funds the declared capacity change for the remaining interval; it does not grant
a second full month's AI units merely because a new transaction exists.

**Legitimate zero-price completion:** a 100%-discount purchase may grant its
agreed benefits and consume its redemption without a real charge. Keep its
zero-price completion evidence; do not invent a paid card transaction or stamp
it as first genuine paid history. Mock and sandbox outcomes are likewise distinct
from live revenue, with simulated history/quota confined to their context.

**Support remedy:** AI suggests “refund $10 and grant 500 units,” plus a reply.
These are two explicit action proposals. The operator can execute either, reject
or revise them, and separately send the exact reply. Each outcome is visible;
success of one does not pretend the other succeeded. Gifts and restrictions have
their own reason/audit, not a fabricated payment or automatic dispute punishment.

### 12 Recommended mock and Paddle experience

**Accepted:** same account, same collections, normal buying/receiving experience,
provider-kind distinction, no real money from mock and no test-account migration
project. The exact active-rights behavior is the remaining design recommendation.

Recommend **separate benefit contexts inside the same account and collections**:
primary real benefits, mock and a scoped Paddle sandbox context. This is one
context field on the relevant grants/projections/buckets/reservations/redemptions,
not duplicate databases, duplicated offers or a new customer identity.

After mock checkout, return to the normal product with its mock context clearly
marked. A designated tester can switch back to real purchases without changing
account/data. The same fulfillment/composition code runs in both contexts;
mock tests do not consume real credits, erase paid rights, cancel live renewal or
pretend a mock refund returned real cash. Every in-flight reservation pins its
context, so switching the UI cannot redirect its debit.

The alternative is mixing simulated and real grants into one active projection.
It has fewer visible concepts, but makes a mock downgrade or exhausted-balance
test ambiguous and can accidentally consume real capacity. That is why separate
contexts are recommended despite added SDK/read-model integration.

Real subscriptions continue unless explicitly changed through their real route;
say this clearly in the mock UI. Shared product data is not duplicated. Returning
to lower limits produces the ordinary over-limit state, never data deletion or
an automatic charge. Preserve existing all-test-workspace protections and the
current promise that removing test designation stops new mock purchases without
erasing already-completed access. Detailed legacy-context mapping requires review.

### 13 Policies, support and shared UI

Business defaults, offer terms and authorized account overrides resolve into a
snapshot before an action. Mandatory requirements/provider constraints still
apply; overrides are not a way to turn them off. Do not edit historical accepted
terms by changing current defaults.

The shared BFF-hosted billing page shows current Business/account/context,
eligible offers, plan/usage, one-promotion quote and allowed recovery/actions.
Business-owned branding and optional marketing/counters use the same facts.
Paddle collects payment details. BFF stores/shows **no card data**, including
brand/last-four/expiry, in records, logs, tools or bot context.

One Owner and optional Admins/Members remain. Owner transfer keeps billing,
renewal, benefits and provider relationships unchanged, with the agreed warning.
Admins may initiate a narrowly scoped new-payment-method entry flow, not see
the old method or unrelated history. Confirm any overdue amount before collection;
provider exposure must be verified before enabling this capability.

Failed renewal has the accepted configurable three-day grace and a coordinated
transactional email with recovery link/deadline/consequence. It does not refill
unpaid units or erase unrelated purchases. Stable failure episode + notice kind
gives the operation/email deduplication key; coordinate with provider mail.

Verified refund/dispute facts open/update one support case. Initial discretionary
remedies remain manual: no automatic ban, new refund, grant or restoration.
Normal expiry, truthful provider subscription state and the failed-renewal policy
remain distinct. A business event provides the readable timeline linked to the
operation/journal, not a second editable financial audit.

| Surface                      | Responsibility                                                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Validated Codex/operator CLI | Register/version offers, discounts, policies and bindings; preview/reconcile state; controlled testing and replay                              |
| Backoffice                   | Essential billing/source/audit state; exact AI action cards; human Execute/reject/revise; customer Send separately                             |
| Shared customer billing page | Offers/usage and authorized purchase/change/cancel/recovery journeys; provider handoff; no card forms                                          |
| Business product/backend     | Resource semantics, optional marketing/counters and trusted usage/resource evidence; no duplicate payment ledger                               |
| System processing            | Verify receipts, deduplicate fulfillment, maintain projections and send declared transactional notices; no autonomous concessions or marketing |

### 14 Integrity, indexes and existing-data impact

This design needs guarded mutations and indexed access, not a database that
automatically enforces SQL foreign keys. Every reference must match the correct
Business/environment/account/context. Unique logical claims are checked and
written transactionally; defining an index alone does not establish uniqueness.

| Access or claim                      | Required indexed identity                                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Published catalogue revision         | Environment + logical key + revision/current publication; discount code within that Business         |
| Account purchase history             | Environment/account/context + creation time; purchase/collection identity                            |
| Provider transaction/agreement/event | Provider kind + connection + mode + native ID                                                        |
| Pending or unknown financial action  | Operation state + next-work time; exact target/payment/adjustment                                    |
| Discount reservation/application     | Account/context + stable discount identity + purchase; first-paid claim across competing codes       |
| Once-only fulfillment                | Purchase + line + component + allowance/change occurrence; not webhook ID or latest month alone      |
| Active benefit/projection            | Account/context + scope/key/group; one projection per account/context                                |
| Unit allocation and spending         | Grant + occurrence; account/context/unit + eligibility/priority; reservation and movement identities |
| Support action/timeline              | Environment + conversation/account + time and stable operation/event reference                       |

Paddle currently does not offer general client idempotency keys for arbitrary
requests. A network timeout or expired worker lease therefore does not prove
failure. Resume/reconcile the same operation and original references before
retrying a possible charge/refund. External calls are not part of a Convex
transaction. A late webhook can complete an accepted purchase after the browser
left, but cannot silently authorize changed terms.

Refund accounting uses actual original paid/item/tax amounts, confirmed effects
and pending/unknown commitments. Paddle can require approval and block another
adjustment while a refund awaits approval; that does not remove the ability to
make several intentional partial refunds over time.

Migration consequences, for later explicit approval:

- Add the eleven new collections and revise the eight existing shapes/contracts.
  Keep old records readable during a deliberate compatibility period.
- Existing default/development/test grants remain honestly classified, not
  backfilled as real purchases or revenue. Historical paid-source evidence cannot
  be invented from current aggregate totals.
- Preserve consumed/reserved quantities and outstanding reservation behavior.
  Source/context identities and new projection indexes require a reviewed mapping,
  not resetting balances to make the new schema fit.
- Current completed mock access and stable customer/account IDs survive. No new
  payer identity, forced customer migration or deletion is implied.
- Raw provider payloads/cards/secrets are excluded from new retention. Keep safe
  financial evidence and durable identities after short protocol rows are cleaned.

No schema, index, backfill, provider setup, charge, refund, commit or deployment
is performed by producing this proposal.

### 15 Decision coverage and approval boundary

| Earlier decision                                             | Where the design accounts for it                                                                                              |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Q01 Small provider-neutral billing history                   | Purchases/payments/agreements, qualified references and operation evidence; no cash ledger or universal provider platform     |
| Q02 Charging separate from benefits                          | Price variants versus component grants; standalone one-time purchases need no subscription                                    |
| Q03 Mixed sources and priority                               | Source grants/buckets/reservation allocations and explicit combination policy                                                 |
| Q04 Upgrade/downgrade/cancel/seats                           | Agreement changes + operation + original refund/new charge; paid capacity separate from memberships                           |
| Q05 Expiry, purchased units, annual/monthly, future postpaid | Grant validity/schedules, independent allocation occurrences and typed metered variant                                        |
| Q06 Failed renewal and email                                 | Stable recovery episode/grace state + notice operation + generalized delivery context                                         |
| Q07 Business refund policies                                 | Versioned effective policy snapshots constrained by mandatory/provider requirements                                           |
| Q08 Manual remedies/disputes and partial refunds             | Embedded adjustments, correlated support cases and separate explicit product-effect operations                                |
| Q09 All available actions suggestible, human execution       | Structured non-executable proposals, exact authorization/fingerprint, separate Send, journal and timeline                     |
| Q10 Owner/Admin/privacy                                      | Existing roles, billing continuity, restricted provider handoff and no BFF card metadata                                      |
| Q11 Shared billing UI                                        | Registered presentation/labels/counters and common billing facts                                                              |
| Q12 Public/private/first-paid/targeted discounts             | Offers versus discounts, target/audience separation, per-account/context redemptions, no stacking/global cap/marketing engine |
| Q13 Mock and Paddle                                          | Same collections/provider adapter; recommended benefit contexts preserve normal testing and real-money truth                  |
| Later account-bound private package clarification            | Offer audience binds the account, including through ownership transfer                                                        |
| Later embedded-refund/no-transfer clarification              | Refund child belongs to its original payment; gifts remain separate; no standalone send-money feature                         |
| Later many-purchases/no-main-plan clarification              | Many account purchases, embedded offer lines, optional recurring agreement and per-component grants                           |

The entity/field proposal is ready for review. **Three design review points
remain before planning can be approved:** the recommended detailed composition rules, the
same-account benefit-context experience, and the first-delivery boundary. These
are not a reopening of the thirteen accepted policy directions or a claim that
provider compatibility is complete.

Provider/commercial proof remains separate: exact upgrade cash-refund/new-date
sequence, narrow Admin payment-entry exposure, discount bypass paths and
reconciliation, seller/domain/payout readiness and actual sub-$10 fees. The model
does not turn unverified Paddle behavior into a product promise. A 10% microprice
fee is not established by the public standard price.

Recommended first-delivery boundary for later discussion: accepted current
Business offers, real Paddle plus mock purchase/fulfillment, source-safe units,
required discounts/refund/support/lifecycle paths and the shared billing page.
Keep annual charging, new paid-seat offers, postpaid, automatic marketing,
physical fulfillment and a second real provider outside that first boundary
unless explicitly selected. Modelling them does not add them to TableCards' catalog.

### 16 Source and reading references

Repository facts: [actual schema](../../platform/bff/service/convex/schema.ts),
[implemented model](../../docs/architecture/shared-bff-data-model.md),
[checkout logic](../../platform/bff/service/convex/checkouts.ts),
[access writer](../../platform/bff/service/convex/productAccess.ts),
[unit ledger](../../platform/bff/service/convex/unitLedger.ts),
[mock guard](../../platform/bff/service/convex/mockCheckout.ts),
[mail processing](../../platform/bff/service/convex/operationsState.ts), and the
earlier Q01–Q13 discussion retained in this document. Current Business prices/promises remain
in [TableCards product](../../projects/tablecards/docs/product.md), not these examples.

Official technical references checked on 2026-10-20:
[Convex relationships and nested documents](https://docs.convex.dev/database/document-ids),
[Paddle original-transaction adjustments](https://developer.paddle.com/api-reference/adjustments/create-adjustment/),
[Paddle retry/idempotency behavior](https://developer.paddle.com/sdks/libraries/#idempotent-and-retried-requests),
[Paddle non-catalog items](https://developer.paddle.com/build/transactions/bill-create-custom-items-prices-products/),
[Paddle discounts](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/),
[subscription date changes](https://developer.paddle.com/build/subscriptions/change-billing-dates/),
[payment-method updates](https://developer.paddle.com/build/subscriptions/update-payment-details/).
The [research report](../../docs/research/261015-paddle-payments.md) contains the
commercial/legal distinctions and provider-check matrix.

The independent Astra review informed consolidation, per-component grants,
support restriction/proposal completeness and the recommended context separation.
Its follow-up checked the complete field dictionaries; the final revision also
clarifies unresolved provider routing, refund identities, funding snapshots,
first-paid concurrency, future metered allocations and remote-effect receipts.
The earlier alternatives/history remain below, rather than becoming another
competing current architecture document.

## Full-scope data-model proposal — 2026-10-20

**Historical earlier draft:** neither this draft nor the October 20 eleven-table
recommendation is a current open-question/schema source. Use the consolidated
[October 24 contract](#current-proposed-erd-and-contract--2026-10-24); preserve this
section only as dated reasoning.

**Historical candidate, superseded by the [recommended ERD](#recommended-erd-for-review)
on 2026-10-20:** retain the twelve/optional-thirteen table discussion and its
reasoning. The current recommendation above uses eleven new collections,
embedded refunds and purchase-line intervals instead of a coverage collection.

**Status:** Proposed for discussion. Primary inspection of the actual schema and
contracts, a read-only implementation inventory and an independent Astra design
review inform this section. Repository baseline remains `33f4117`; real billing
is not implemented. No table, field, index, provider configuration or customer
data has been changed. This is the full conceptual scope Andrew requested, not
a promise that every capability ships in the first delivery.

The original Q01–Q13 directions remain recorded. This review refines their data
meaning; it does not silently declare all design gaps closed or authorize a plan.

### Start with five different kinds of information

| Information            | Plain meaning                                       | Example                                                                  |
| ---------------------- | --------------------------------------------------- | ------------------------------------------------------------------------ |
| Offer                  | What someone may buy                                | A monthly team plan, a public credit pack or a larger account-only pack  |
| Discount               | A reduction of an eligible offer's price            | 20% off one pack, selected plans or all eligible offers                  |
| Purchase               | The specific commercial terms the customer accepted | Account A bought offer O/v2, quantity 1, with discount D/v1              |
| Payment and adjustment | What happened to the money                          | A charge, then two separately tracked partial refunds                    |
| Benefit and usage      | What the account can use and what it consumed       | Plan access, five seats, and separate included/purchased credit balances |

A private package and a discount are independent. An offer may be unlisted yet
still purchasable by anyone eligible; an account-restricted offer must reject
other accounts even if its link is shared. A general discount never makes a
private offer public. A free operator gift bypasses checkout and has its own
grant/audit source; a purchased package with a 100% discount is a different,
explicit purchase journey.

### Storage approaches

#### Option A — Payment-centred nested records

**Approach:** Store a payment with an embedded refunds array; keep other small
details nested with their parent as well. In the candidate model below this can
remove the separate adjustments table if all adjustment types are embedded.

**Leverages:** Convex supports nested objects/arrays and atomic updates to one
payment plus its local balance/effect records.

**Constraints:** A nested refund still needs an immutable identity, operation
link, amount, provider reference, status and independent deduplication rules.
The proposed operations table already supplies indexed pending/recovery work;
provider events identify the parent payment. No duplicate parent-level queue is
required. Direct arbitrary searches inside nested refunds are less convenient.

**Effort:** Lower initial storage surface, with careful parent-scoped updates,
stable child identities and explicit growth handling.

**Risk:** Keeping every status observation/retry inside the array would grow it
unnecessarily. Keep compact adjustment records there and history in the existing
proposed journal. Payments with many adjustments require a measured overflow
strategy, not a customer-facing refund-count limit.

#### Option B — Small embedded definitions, linked lifecycle records

**Approach:** Embed small bounded components, price variants, policy settings
and purchase snapshots; use linked records for purchases, renewals, refunds,
provider events and usage history. Return a composed payment-with-refunds view
to the backoffice.

**Leverages:** Existing indexed Convex records, local transactions, the shared
account/support foundation and current access/balance projections.

**Constraints:** More named collections and explicit relationships. They must
remain understandable and must not become duplicate financial truths.

**Effort:** Medium across the full requested scope.

**Risk:** Over-normalization if every small array is split out. The proposal
below deliberately avoids standalone tables for each price, item, feature,
personal recipient, billing contact or refund line.

**Recommendation after review:** Use linked records for growing purchases,
renewals, provider events and usage; prefer Option A's compact embedded
adjustments initially if operational access is through their parent payment and
existing operation/event indexes. A separate adjustments table is the optional
alternative when independent cross-payment lookup or actual growth warrants it.
An independent lifecycle alone does not require an independent document. The
precise refund placement remains a proposal, not an accepted decision.

#### Option C — Fully split catalogue/accounting framework

**Approach:** Separate tables for all prices, benefit components, discount
targets, recipient lists and journal/accounting concepts; generic provider plugins.

**Leverages:** Maximum independent queryability and potential reuse.

**Constraints:** Introduces abstractions without current callers; payment
provider neutrality does not require a universal billing framework.

**Effort:** High.

**Risk:** Too much machinery for many small POC Businesses. Not recommended;
no cash wallet, full double-entry accounting system or marketing engine is proposed.

### Existing tables: reuse and specific gaps

Actual baseline: [schema.ts](../../platform/bff/service/convex/schema.ts),
[implemented model](../../docs/architecture/shared-bff-data-model.md),
[checkout contract](../../platform/bff/libs/contracts/src/checkout.ts),
[access contract](../../platform/bff/libs/contracts/src/productAccess.ts).
Current TableCards offers are defined in
[Business catalogue code](../../projects/tablecards/libs/core/src/catalog.ts),
not an existing shared registered-price table.

| Existing table                                                               | Proposed treatment                                                                                                                                             | Why / existing-data impact to review                                                                                                                                                              |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `businessEnvironments`                                                       | Extend with bounded billing registration: presentation, supported capabilities/default policies, catalogue references, provider connections/modes and revision | Reuse Business/environment root. Non-secret merchant references/configuration only; credentials remain outside database/repository. No separate Businesses table.                                 |
| `accounts`                                                                   | Extend with bounded billing policy overrides, billing contact and provider-customer references where needed                                                    | Reuse account identity; no payer role. Small settings can stay embedded instead of a billing-profile table. Owner transfer does not change these facts.                                           |
| `businessUsers`, `memberships`, existing authentication and ownership audits | Reuse                                                                                                                                                          | Existing identity, one Owner, optional Admins and test designation. Do not add a second payment identity or duplicate transfer audit.                                                             |
| `checkoutAttempts`                                                           | Extend the handoff to reference durable purchase/quote, provider route and expected terms                                                                      | Current attempts expire after 15 minutes and are eligible for cleanup 24 hours later, including completed attempts. They cannot be financial history or the only durable idempotency evidence.    |
| `accountAccessGrants`                                                        | Keep as the current effective-access projection; extend its source/composition contract                                                                        | Implementation expects one row per account and replaces the current offer. Multiple packs/plans cannot be represented by simply overwriting it again.                                             |
| `accountUnitBuckets`                                                         | Extend to one source allocation, with grant/component provenance, validity, restrictions and spending priority                                                 | Current identity is account + unit type + period key. Included, purchased and gift units must remain distinct even for the same unit/period. Old totals do not prove paid provenance.             |
| `accountUnitReservations`                                                    | Extend with bounded allocations across eligible source buckets                                                                                                 | Current implementation selects one grant per unit type and one bucket per reservation. It rejects multiple same-type grants as ambiguous; that constraint must actually change for mixed sources. |
| `conversations`, `conversationEntries`, `botRuns`                            | Reuse support cases, proposals, discussion and action-result references                                                                                        | There is no separate tickets table. Exact approved actions/results point to durable operation evidence, not an unvalidated free-text tool command.                                                |
| `businessEvents`                                                             | Reuse readable customer/account timeline and KPI events                                                                                                        | Link to operation/payment/grant evidence; it is not the authoritative financial or actor/action audit.                                                                                            |
| `emailDeliveries` and `emailWebhookReceipts`                                 | Extend delivery context/purposes for transactional billing notices                                                                                             | Existing delivery is conversation-linked support reply/receipt. General billing email cannot be assumed to fit unchanged or require a fake support conversation.                                  |

Seven existing tables have definite proposed extensions: Business environment,
account, checkout, access projection, unit bucket, reservation and email delivery.
A persisted email-webhook-receipt change is conditional on the eventual
correlation design; it may need processing changes only. These are candidate
boundaries, not an approved migration count. Other rows are reused.

### Proposed new tables: twelve core candidates, one alternative

Names are discussion aids, not final field validators. All records are scoped to
their Business/environment; account records additionally carry `accountId`.
Provider references are qualified by provider connection and `mock`, `sandbox`
or `live` mode. These are not interchangeable sources of real revenue.

| Proposed table               | One row means                                                                                       | Main proposed information / relationships                                                                                                                                                                                                                                                                                    |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `billingOffers`              | One version of a purchasable package                                                                | Stable `offerKey`, revision, publication metadata; immutable terms containing name, one-time/recurring schedule, bounded price variants, quantities, benefit components, availability/eligibility, refund/policy references and provider price/product bindings.                                                             |
| `billingDiscounts`           | One version of a price-reduction rule                                                               | Stable discount key/revision, optional code, percentage/fixed supported form, duration, target all-or-selected offers/prices, audience/conditions, validity and per-account reuse policy. A single offer's price does not have to be discounted.                                                                             |
| `billingPurchases`           | One purchase/renewal collection under accepted terms; future metered batches have an accruing state | Account/buyer, origin, immutable bounded item and price/benefit/policy snapshots, selected offer versions, at most one discount snapshot, currency/tax/final expected totals, subscription/coverage references and fulfillment state. Checkout retries do not create a fresh purchase.                                       |
| `billingPayments`            | One provider transaction/collection obligation and its observed collection state                    | Purchase/coverage links; provider-qualified transaction reference; original amount, currency, actual verified totals, normalized/provider state and refund/hold summary. Individual retry observations belong to operation/journal evidence, not a growing nested attempts log.                                              |
| `billingSubscriptions`       | One ongoing recurring agreement                                                                     | Account, provider subscription reference, accepted offer/quantity/terms, provider state, current coverage reference, renewal anchor, scheduled plan/seat/cancellation change, recovery/grace state and revision. No array of all renewals.                                                                                   |
| `billingCoveragePeriods`     | One coverage interval backed by verified funding/authorized zero-price evidence                     | Subscription/purchase/payment or zero-price/simulated evidence, start/end, accepted terms/quantity and lifecycle. An annual payment may fund one year of coverage and twelve separately timed monthly unit grants; twelve grants do not imply twelve charges.                                                                |
| `billingAdjustments`         | OPTIONAL linked alternative to the payment's embedded adjustments array                             | Original payment and item references; type, amount/currency, provider reference/state, operation link and financial-effect evidence. Several partial refunds link to the same payment. Unclear overlap is reconciled, not blindly summed.                                                                                    |
| `billingDiscountRedemptions` | One account's reservation/use of a discount for a purchase                                          | Account + discount identity, immutable terms version, purchase/operation, reserved/applied/released state and effect key. Supports once/N/unlimited reuse without embedding all customers in the discount. A recurring discount's future billing periods do not consume fresh purchase redemptions by accident.              |
| `billingOperations`          | One durable intended command/workflow                                                               | Typed action and immutable exact input/fingerprint, initiator/approver, account/case, idempotency key, prerequisite revision, current step/outcome, provider recovery references and next-work time. Covers human remedies and clearly distinguished system work, including notification intents. No autonomous AI approval. |
| `billingProviderEvents`      | One accepted provider event receipt                                                                 | Qualified event identity, safe allowlisted evidence, provider occurrence/receipt times, processing/reconciliation status and linked operation/payment/subscription. Never store raw card-bearing payloads; signature verification precedes durable processing.                                                               |
| `billingJournal`             | One immutable operation/audit or applied-economic-effect entry                                      | Typed event/effect key, actor/reason/approval reference, operation and entity links, verified outcome or correction, timestamps and safe supporting facts. This is not a second mutable purchase history or a general accounting ledger.                                                                                     |
| `accountBenefitGrants`       | One source-backed group of granted benefits                                                         | Account/resource scope, source purchase/coverage/operator operation, bounded benefit components, validity and suspension/expiry/revocation state with evidence. Includes access/seat allowances and source allocation definitions; gifts do not invent payments.                                                             |
| `accountUnitEntries`         | One immutable usage-unit movement                                                                   | Typed entries: prepaid movements carry bucket/grant, reservation/effect key and quantities; future metered entries instead carry agreement/rate version, billing window, collection batch and measured units. Links usage to its funding source; aggregate bucket totals remain a projection.                                |

Why twelve rather than “just a payment table”: the requested full scope includes
subscriptions/renewals, private packages, redeemable discounts, independently
refundable payments, mixed-source credits, provider recovery and human-action
audits. Combining all those lifecycles into one object would not remove their
rules. The adjustments row in the table above is optional: compact embedded
adjustments give twelve core table candidates; the linked alternative gives
thirteen. Neither count is an agreed first release. No separate catalogue-head/
version tables are required initially:
one row per key/revision can retain immutable terms while publication metadata
changes. Existing subscriptions and purchase snapshots keep their historical version.

The journal is append-only evidence, not a competing financial balance. The
qualified adjustment identity owns one refund/dispute fact, whether embedded or
linked. A unique fulfillment-effect claim in the journal owns applying a paid
purchase/coverage grant once; source-specific unit entries own the individual
unit movements. Audit entries reference those effects and outcomes rather than
claiming them again. Claim and resulting local entity/projection writes commit
together in one mutation. Corrections preserve the original evidence.

Catalogue ownership is explicit: `billingOffers` and `billingDiscounts` own
versioned commercial definitions. Business registration owns supported
capabilities, default policy revision and catalogue references, not another
copy of those definitions. A purchase embeds the effective policy values and
their Business/offer/account revision references; historical refunds or grants
must not dereference a mutable current default to discover old terms. A separate
reusable policy-version table is unnecessary until real reuse justifies one.

### What an operation record means, and what exists today

`billingOperations` is **proposed**, not an existing collection. Current schema
has specialized workflow records such as temporary `checkoutAttempts`,
`emailDeliveries` and permanent ownership-transfer audits, but no shared durable
financial-command record.

For example, an operation says “operator Andrew requested a $20 refund against
payment M1,” with the exact input, actor/reason, stable retry identity and a
current state such as awaiting-provider, confirmed, rejected or result-unknown.
It links to the embedded/linked refund child and the provider's reference. After
a timeout, it tells us to reconcile that request rather than issue another $20
refund blindly. The payment/adjustment records describe financial facts; the
operation records intended work and progress. It is not an additional charge,
an accounting ledger or a grant of autonomous bot authority.

Andrew asks whether this collection already exists on 2026-10-20; explicitly
answer no. “Reuse the operation queue” above means reuse within the proposed
design, not pretend the current implementation already has it.

### What stays inside an object instead of getting a table

- Offer benefit components, a small number of price variants and provider bindings.
- Discount target keys and a small typed eligibility expression. A personal
  recipient can be a direct account reference; do not create an audience/list
  engine just to address one account. Large future lists would need re-evaluation.
- Purchase item lines and the accepted discount/price/benefit/terms snapshots.
- A refund's item-level breakdown, not a separate table for every refunded line.
- Account overrides, contact settings and a bounded set of provider references.
- The portions of a unit reservation allocated to each selected bucket, with a
  declared fan-out bound and no unbounded search through historic buckets.
- A scheduled subscription change's proposed terms and the current operation
  step, not growing arrays of all changes, events or retries.

Embedded fields are still validated, access-controlled data. Promo codes or a
normalized lookup representation are legitimate discount-catalogue data, not
provider credentials. Checkout/session tokens, portal URLs and credentials are
not durable catalogue/audit content; avoid logging personal redemption codes.
No card number, security code, brand, expiry or last-four data is proposed.

### Embedded refunds versus linked records

**Accepted placement and scope — 2026-10-20:** Andrew agrees to compact refund
records embedded in their original payment/purchase context. Each refund still
has its own identity, amount, status, provider reference and operation/audit
links. This accepts the design boundary, not exact field validators, indexes,
migrations or immediate schema implementation. Whether other provider adjustment
types share the same container remains detailed schema work; it is not a claim
that Andrew separately approved every dispute/reversal representation.

Bonus credits/access are gifts, not refunds. If Paddle cannot process a refund
against the original purchase, do not build a standalone cash-transfer or
unlinked-refund feature now. Andrew will handle any exceptional money return
manually using whatever provider/external route is actually available. Paddle
dashboard support for such a transfer is not verified or promised. Never mark a
Paddle refund successful just because an operator intends to send money another
way. A verified provider refund initiated outside BFF still reconciles to its
original payment; that does not require a BFF send-money tool.

The comparison below preserves the reasoning behind this choice and the linked
alternative, not an unresolved vote on the accepted refund placement.

Andrew's suggestion is technically possible: a payment document could contain
a `refunds` array. It would preserve the obvious parent-child relationship, and
Convex can update the payment and local financial safeguards transactionally.
Separate tables are not necessary merely because something is plural.

There are good reasons for the linked `billingAdjustments` alternative:

- $20 requested, approved or rejected is a different lifecycle from a later $50
  refund. Each keeps its own identity, original-payment link and provider status.
- Recovery needs queries such as “which refunds are awaiting approval or have an
  unknown result?” and lookup by provider adjustment identity, across payments.
- Provider events, human operations and audit history can update/reference the
  same adjustment without copying it into separate authoritative arrays.
- Several adjustments and their observations can accumulate. The hard size
  limit is a backstop, not the main reason for this recommendation; normal
  payments often have very few refunds.

**Accepted compact-refund direction, with proposed container details:** keep a compact
`adjustments` array inside each payment, with one child ID, kind, amount,
provider reference, operation link and current status per adjustment. Refunds
are a filtered part of that array. The existing proposed `billingOperations`
queue already locates pending/unknown requests; provider events carry the parent
transaction reference. Journal rows hold observations and audit history, so no
second queue or unbounded per-refund history is needed inside the payment.

Idempotency, concurrency and refund limits can be enforced in either design.
Measure document sizes and define overflow handling during detailed schema
review; do not impose an arbitrary product refund-count limit merely to fit an
array. A future independent adjustment table can preserve child IDs. Prefer the
linked alternative only if actual required cross-payment lookups/growth justify
reopening the accepted placement. Exact container/schema details remain proposed;
no collection or production database has been changed.

**Backoffice/query shape in either case:** one payment with original amount,
refunded amount, pending amount, remaining eligible amount, and an expandable
refunds list. A composed response may expose a `refunds` array without storing
the authoritative history inside the payment. Paginate the list if necessary;
do not store a duplicate authoritative array just for UI convenience.

This recommendation is consistent with Convex's
[nested-document versus relationship guidance](https://docs.convex.dev/database/document-ids#trading-off-deeply-nested-documents-vs-relationships)
and [relationship modelling discussion](https://stack.convex.dev/relationship-structures-let-s-talk-about-schemas).
Their relevance is document/query boundaries, not a prohibition on arrays.
Paddle exposes each
[adjustment with its own identity and original transaction reference](https://developer.paddle.com/webhooks/adjustments/adjustment-created/);
that supports either representation but makes independent records natural.

### Relationship overview

```text
Business environment
  ├─ offer versions ─────────┐
  ├─ discount versions ─────┼─ accepted purchase ── payment ── adjustments
  └─ account ───────────────┘         │                │
         │                       subscription ── paid coverage
         │                             │                │
         └──────────────── source-backed benefit grants ┘
                                      │
                           effective access + unit buckets
                                                │
                                   reservations + unit entries

Operations + verified provider events → typed audit/effect journal
                                       → linked support timeline/notices
```

This diagram is not one-to-one cardinality: one purchase can have several
payment attempts/transactions, a subscription has many coverage periods, a
payment has many adjustments and a source can grant several benefits. Every
cross-reference must pass Business/environment/account checks in mutations;
Convex indexes are not SQL foreign-key or uniqueness constraints.

### Sample records: see the product through data

These are invented examples, not accepted Business prices or configurations.
Amounts below are before applicable tax unless noted.

#### A. Public package, private package, independent discounts

| Record                        | Terms                                                                    | Who can buy / redeem                                     |
| ----------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------- |
| Offer `small-pack/v1`         | 10,000 AI units, $15 once; own expiry/restrictions                       | Listed publicly; eligible accounts                       |
| Offer `large-private-pack/v1` | 100,000 AI units, $100 once; own expiry/restrictions                     | Not listed publicly; account A only                      |
| Discount `WELCOME/v1`         | 20%; targets all eligible offers; first real paid purchase; once/account | Publicly advertised, subject to eligibility              |
| Discount `PACKS/v1`           | 10%; targets `small-pack` and `large-private-pack`; configured reuse     | Public code, but private-offer eligibility still applies |
| Discount `A-THANKYOU/v1`      | $5; targets `small-pack`; account A; once/account                        | Sharing the code gives account B no right to use it      |

Account A may buy `large-private-pack/v1` for $100 without a discount, or for
$80 if the single applicable 20% discount is authorized. Account B cannot buy
that package by knowing its ID or applying a general discount. Attempting both
`WELCOME` and `PACKS` cannot produce two reductions. Whether the UI rejects a
second code or offers explicit replacement remains to decide; never silently
stack or change the accepted quote.

Paddle documents [non-catalog products/prices on transactions](https://developer.paddle.com/build/transactions/bill-create-custom-items-prices-products/)
for bespoke items managed outside its public catalogue. That is a candidate
provider mapping for private packages, not proof of BFF audience enforcement or
account-specific availability. The private eligibility check and matched final
quote remain BFF's responsibility; no provider object was created or tested.

Offer audience, offer purchase-frequency restrictions, discount audience and
discount reuse are separate settings. A private package may be repeatable even
when a discount on it is single-use. Andrew now accepts account binding for
private offers. A future person-portable offer across accounts is not selected;
discount eligibility continues under Q12 rather than expanding from this answer.

An operator instead gifting account A 100,000 units records an approved grant
from an operation/case, with source `operator_gift`, not a fictitious $100 payment.
The bot can suggest that action and its customer reply; only the human executes.

#### B. Purchase snapshot and two refunds

| Record          | Example contents                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Purchase `P1`   | Account A; private offer v1; no discount; accepted $100 USD total in this no-tax illustration; immutable benefit/expiry/terms |
| Payment `M1`    | Purchase P1; qualified original provider transaction; $100 verified collected                                                 |
| Adjustment `R1` | Payment M1; intentional operation O1; $20 refund; provider-confirmed result                                                   |
| Adjustment `R2` | Payment M1; different operation O2; $50 refund; provider-confirmed result                                                     |
| Payment summary | Original $100; confirmed refunds $70; $30 remains before other pending/unknown/dispute effects                                |

If R2 is still awaiting approval, show $20 confirmed and $50 pending, not $70
already returned. Retrying O1 returns the existing $20 operation/result; it does
not create R3. Another intentional refund requires a new operation and a fresh
provider-aware remaining-amount check. Paddle currently disallows another
adjustment while a refund awaits approval; amounts, item/tax rules and uncertain
results must be reconciled before another request. A later bank dispute is
correlated to M1; it does not trigger a second discretionary refund automatically.

#### C. Same units, separate balances and prioritized spending

| Source allocation         | Granted | Used  | Available before new reservation | Rule in this example                      |
| ------------------------- | ------- | ----- | -------------------------------- | ----------------------------------------- |
| Monthly allowance `G1/B1` | 1,000   | 900   | 100                              | Expires with its period; priority 1       |
| Purchased pack `G2/B2`    | 5,000   | 1,000 | 4,000                            | Own expiry; priority 2                    |
| Operator gift `G3/B3`     | 500     | 0     | 500                              | Its own validity/restrictions; priority 3 |

A 300-unit reservation can hold 100 from B1 and 200 from B2, retaining both
allocations. If the action fails, each source is released correctly. If it
commits, source-linked entries retain what was consumed. G1's later expiry does
not erase B2 or B3. This order is illustrative; Q03 accepted configurable priority,
not this exact default. Expiry while a reservation is held needs a consistent
policy; releasing expired capacity must not make it spendable again.

Current aggregate records cannot implement this merely by adding three grants:
the actual same-unit lookup and single-bucket reservation contract need redesign.
Future postpaid usage is separately identified billable usage with agreed rates
and limits; it is not a negative prepaid bucket or a cash balance.

The unit-entry convention must be explicit. For an eligible bucket with 1,000
units, reserving 100 increases reserved by 100; committing that reservation
decreases reserved by 100 and increases consumed by 100. It does not debit 200
units. Releasing decreases reserved without increasing consumed. While valid,
available = allowance - reserved - consumed; expiry/revocation additionally
makes the relevant remainder ineligible, so release cannot revive expired units.
Each movement has one authoritative source-specific entry/effect identity;
the audit journal references it rather than applying it a second time.

#### Future postpaid: conceptual home, not implementation scope

An accepted offer/agreement version must specify meter/unit, rate/rounding,
billing window, authorized usage/spend limit and responsible account. The future
metered variant of `accountUnitEntries` records measured usage against that
agreement/version and collection window, **without requiring a prepaid bucket**.

One `billingPurchases` metered-batch variant can be opened in an accruing state
under the existing authorized agreement. Usage entries point to that batch;
bounded aggregated lines finalize its quantity/rate/amount at the window end.
Collection then uses normal payment records. No growing usage-ID array is
embedded in the batch, and collecting under the agreement is not fresh customer
consent each time.

Illustration: agreement `metered/v1` → usage entries U1/U2 for November → batch
P-November → collection M-November. A corrected measurement appends an attributed
correction; if already collected, a related adjustment/credit decision follows
the agreed policy rather than rewriting the original bill. Unbilled exposure
counts against authorized limits. This supplies a conceptual data home without
new tables, negative prepaid balances or claiming postpaid behavior is built.
Exact metering/rating rules and whether that variant belongs in the first
release remain unselected.

#### Recurring renewal and legitimate zero-price fulfillment

A subscription retains its accepted ongoing agreement and current state. Each
collection/renewal gets a purchase record under those existing agreed terms,
not a fictional new customer acceptance. A stable subscription + coverage-period
identity ties provider collection, period and fulfillment together; several
webhook events or retries cannot grant that interval twice.

For example, an October collection funds coverage C-October; the November
renewal creates its own purchase/collection evidence and C-November. Provider
subscription status alone does not prove November was paid. An annual
collection can instead fund one yearly coverage interval with monthly unit
allocations, each deduplicated separately.

Coverage is therefore evidence-qualified, not universally labelled cash-paid.
A deliberately authorized 100%-discount purchase may legitimately fulfill
coverage with zero cash collected; record its accepted discount and zero-price
completion rather than inventing a successful card charge. It can consume the
discount redemption while not becoming real paid history/revenue. A simulated
provider completion is separately qualified as mock/sandbox. Grants and access
use the relevant authorized evidence; live-cash reporting and first-paid
eligibility must not treat these three cases as identical.

#### D. Mid-period upgrade is one operation with several truthful results

The operation links old paid coverage, calculated unused value, refund against
the old payment, the new full charge and new coverage/benefits. The new billing
period starts at the accepted upgrade time. Cash return and new collection stay
separate financial facts even if the UI presents one upgrade summary.

For example, a successful new charge plus an uncertain old refund is not “all
done” or “everything failed.” Preserve each result and recover the unresolved
step without charging/refunding twice. The requested policy remains closed;
the exact provider-supported ordering, access transition and failure behavior
remain a design/verification gap. This diagram does not invent atomicity across
Paddle and Convex or select a new billing-credit substitution.

#### E. Test provider shares shapes, not real-money truth

**Accepted storage direction — 2026-10-20:** Paddle and mock use the same
purchases, payments, recurring agreements where applicable, embedded refunds and
benefit machinery. Provider-backed records identify their provider/connection
and live/sandbox/simulated provenance; do not create separate mock collections.
Shared offers need not be duplicated per provider. This is a storage/design
direction, not approval of exact schema fields or destructive source replacement.

Both mock and Paddle purchases use the same offer → purchase → verified outcome
→ grant journey. Each purchase/payment/grant retains route and mode. Mock
completion can prove simulated fulfillment, never real cash collection; a mock
refund cannot claim to return a live Paddle payment.

Proposed option for review: keep the same account and ordinary checkout UI, but
make the active simulation versus real product context explicit for designated
test users. A test context can reproduce plan/credit changes without rewriting
real financial records. This has nontrivial consumption/access-context effects;
it is not accepted or implemented, and must not become the migration project
Andrew rejected. Alternative: deliberate same-account mixed-source operation,
with clearly specified grant precedence and provider-specific financial actions.
No silent source overwrite or invented real refund is acceptable in either case.

### Correctness and access patterns that shape the tables

- **Durable idempotency has three identities:** requested operation, received
  provider event, and applied economic effect. Several events can prove one
  effect; one operation can have several financial steps. Expiring checkout
  protocol records cannot be the sole deduplication memory.
- **Small local changes can be atomic:** claim a redemption/reserve refundable
  capacity, record intended action and its audit/effect together where applicable.
  External provider calls cannot participate in that database transaction. A
  timeout is an unknown result until evidence/reconciliation resolves it.
- **Refund capacity is concurrency-controlled:** include confirmed refunds,
  pending/unknown commitments and relevant dispute state without double-counting
  overlapping provider facts. Do not infer capacity from one stale UI total.
- **Discount counters survive retries:** check/reserve per-account use in the
  same mutation as the relevant operation. Release abandoned reservations only
  when they cannot subsequently complete remotely; a local timeout is not proof.
- **Historical terms stay stable:** offer/discount term revisions and accepted
  snapshots do not change when the catalogue is edited. Publication state may
  change; existing subscription terms change only through an explicit operation.
- **Money is currency-qualified:** integer minor-unit amounts with validated
  arithmetic, tax/rounding/actual totals, not unqualified `priceUsdCents` as a
  universal contract. No in-house FX, tax engine or cash wallet is implied.
- **Queries have indexable ownership:** catalogue key/revision; account/date
  purchase history; qualified provider transaction/adjustment/subscription IDs;
  payment→adjustments; subscription→coverage; operation/effect/event identity;
  status + next-work time; account/unit/source eligibility. Exact indexes are
  later schema work, not added here. No global scans of all payments for refunds.
- **Source rights compose predictably:** unit packs add; replacing an exclusive
  plan differs from adding seats/resource rights. A revoked source cannot erase
  unrelated sources. Expiring support exceptions remain attributed and bounded.
- **Audit versus timeline stays distinct:** authoritative typed operation/effect
  evidence links to a readable business event and support entry. No second
  editable refund truth or autonomous AI execution is introduced.

### Where each operational action belongs

| Surface                      | Responsibility                                                                                                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validated Codex/operator CLI | Register/version offers, private packages, discounts, supported policies and provider bindings; inspect/reconcile state; run controlled provider/negative tests. No secrets in files or unvalidated direct financial edits.         |
| Backoffice                   | Essential billing/grant/usage state and linked audit/support history; human-judgment actions such as exact prepared refund, bonus, supported plan/discount or blocking action; preview, execute/reject/revise and visible outcomes. |
| Shared customer billing page | Eligible offers, current plan/usage, single-promotion quote, authorized purchase/plan/cancellation actions and provider entry/recovery handoffs. No card data.                                                                      |
| Business product             | Product-specific marketing or optional counters and trusted usage/resource references. It does not implement a parallel payment/discount ledger.                                                                                    |
| Automated system work        | Verify/deduplicate provider facts, fulfill the agreed paid purchase once, maintain balances/lifecycle and send coordinated transactional notices. Not discretionary dispute punishment or unsolicited marketing.                    |

### Existing-data impact and remaining design choices

If accepted later, this is structural work: new tables plus optional fields,
changed source identities/relationships and indexes on existing tables. It needs
a reviewed migration/compatibility proposal and Andrew's schema confirmation;
this discussion is not that confirmation.

Existing access/buckets must be classified as legacy/default/mock evidence,
never backfilled as money collected. Preserve usage and reservations, stable
account/user IDs and completed test access. Deriving a new multi-source
projection from old aggregate totals requires an explicit reconciliation choice;
historical paid-source detail cannot be invented. No record deletion, payment
backfill or live write occurs here.

Four consequential modelling choices were exposed for discussion. Private-offer
recipient scope and embedded refund placement are accepted; two remain open.
They are not replacements
for the historical thirteen-question register:

1. **Recipient scope — accepted for private offers, 2026-10-20:** Andrew agrees
   to account binding. Offers remain available to that account after an ownership
   change, and links cannot confer eligibility on another account. No additional
   person-portable offer type, discount-scope expansion or schema is approved.
   Personal discount rules remain under Q12.
2. **Rights composition:** which benefit groups replace a plan versus add to
   existing rights, with explicit seat/resource rules. Recommend a small typed
   composition vocabulary, not an arbitrary policy programming language.
3. **Mock/real experience:** active simulation context versus deliberate mixed
   source behavior on the same account. Preserve route choice and truthful money
   history without a special conversion project; the actual journey needs review.
4. **Embedded refunds — accepted, 2026-10-20:** compact refund records belong
   inside the original payment/purchase context; proposed operations/events
   handle recovery and journal evidence holds history. Refunds are not gifts or
   unlinked money transfers. Exact schema and treatment of other adjustment
   types remain unapproved details; linked storage is retained as an alternative
   if later evidence justifies revisiting placement.

These overlap the existing consistency-review gaps; they are not an additive
claim of seven unrelated product questions. The full-scope model should be
reviewed before selecting first-delivery versus future capabilities. Per-seat
pricing, annual coverage, postpaid billing and new Business packages are visible
in the model but not silently added to the current release. Exact Paddle
upgrade/recovery/privacy/discount behavior remains a verification workstream.

#### Benefit composition: standalone purchases first, not mandatory plans

**User clarification — 2026-10-20:** Some Businesses may sell only one-time
purchases per item/action. No main plan, subscription or add-on dependency is
required. This reinforces Q02's accepted distinction between payment schedule
and purchased benefits; it is not a new requirement to build every Business type.

**Proposed representation:** an offer contains bounded benefit components;
purchase completion creates source-backed grants. A component can grant a
specific item/resource, time-limited access, consumable units, a capacity limit
or a combination. It declares scope, validity, prerequisites if any, and the
supported combination rule. Optional recurring collection replenishes or
extends the relevant grants; a one-time purchase does not need a subscription
record or base-plan reference.

Examples: buying book A grants access to book A without affecting book B;
buying a unit pack adds its own source balance; purchasing a replacement level
changes only an explicitly named exclusive benefit group. A subscription is
one possible recurring offer, not the parent of all purchases. “Add-on” is an
optional label/compatibility rule selected by a Business, not a separate
mandatory entity. Do not treat the latest purchase as replacing the entire
account's rights.

Recommend a small typed combination vocabulary at the relevant benefit scope
(independent, additive or replacement of an explicit exclusive group), rather
than a universal single-main-plan rule or executable policy language. This is
still a proposal for detailed composition, not Andrew's approval of every rule.

### Overall approval checkpoint — pending after review

The direction is Paddle initially behind moderately provider-neutral purchase/
subscription/adjustment records, shared access/unit machinery with Business-owned
policies, a configurable shared hosted billing page, broad non-stacking discounts
and human-executed AI support suggestions. Designated test users can use mock or
Paddle checkout; normal customers cannot claim mock payments. No separate payer
role, BFF card storage, automatic marketing targeting, campaign-wide redemption
quota, test-account migration project or delivery of every future billing mode
is selected. Existing Business catalogs are not rewritten by examples.

Provider commercial terms/approval, exact supported proration/recovery and scoped
payment-entry behavior still need verification, as do applicable mandatory rights
and precise schema/migration proposals. These are known verification/design
constraints, not additional numbered policy votes or claims that integration is
ready. Ask Andrew whether this brainstorm is accepted and ready for planning;
do not start a plan from the individual decisions alone.

## Decision Log

| Date       | Decision / event                                            | Context                                                                                   |
| ---------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| 2026-12-03 | Overall design accepted for planning | Andrew reviewed all tables and requested the implementation plan. Full scenario testing and a working TableCards development integration with Paddle Sandbox are acceptance requirements. Exact structure and execution have separate review gates. |
| 2026-12-03 | Optional monetary cap per billing period accepted | Share one cap across eligible orders for the same subscription redemption within a period. One-time promotions are the expected main use. No rule restricting caps to one-time offers was chosen. |
| 2026-10-26 | Planned conversation-message lifecycle and suffix configuration names accepted | Merge proposed bot execution into `conversationMessages`, retain `conversations`, use `offerConfigs` / `discountConfigs` / `businessEnvironmentConfigs`, and reconcile reference fields/docs/examples/Site. Same-entity stages favor one lifecycle; different responsibilities remain separate. No runtime/schema migration approved. |
| 2026-10-24 | Current ERD/contract consolidation and interactive teaching data | Preserves settled behavior, clearly supersedes older diagrams/open-question lists, recommends independent account authorization and records actual sandbox findings. Twelve-table recommendation, cap/time/mock choices and exact migration remain unapproved; no planning or schema change. |
| 2026-10-15 | Andrew starts the brainstorm and sets the discussion format | Current question/open count, one issue at a time, options and detailed reasoning.         |
| 2026-10-15 | Register Q01–Q13 as Open; begin Q01                         | Zero architecture/policy answers accepted; safeguards/external checks tracked separately. |

### 2026-10-15 — Q01 accepted and clarified

Andrew accepts Option B and specifies moderately provider-neutral, locally owned
data rather than a Paddle-shaped core or a fully generic framework. Future Stripe
and tax decisions remain open; no second integration or migration is authorized.
This resolves Q01 without adding another question: 12 remain open, Q02 is next.

### 2026-10-15 — Shared scope correction and Q02 resolved

Andrew clarifies the foundation should serve twenty, thirty or fifty varied
Businesses; discuss generic capabilities first, not Event Pass details as shared
defaults. The original unaccepted Q02–Q13 prompts were too TableCards-specific.
They are reframed above with the same IDs and concerns, not silently accepted or
discarded. The product-specific purchase/expiry examples remain unresolved in
their owning Business and the research, rather than being applied globally.

Andrew then says one-time purchases, subscriptions and bought credits can all
be needed together. Record Q02's charging/benefit distinction and combinations
as accepted direction. Q05 covers purchased/included consumable policies and
initial scope; Q08 covers adjustment consequences, without adding a new question.
Count changes from 12 to 11 open because Q02 is resolved; Q01 remains accepted.
This is not approval to implement every future payment model or physical fulfillment.

### 2026-10-15 — Same units, different funding sources

Andrew clarifies that subscription-included units and purchased prepaid units
can pay for the same usage on the same account; included units may reset monthly.
He also wants future enterprise-style postpaid usage, settled afterward. Extend
Q02's accepted capability direction, not the current implementation scope:
funding source is distinct from the unit and the charge/allowance cadences.
Preserve source/expiry, distinguish accrued postpaid charges from positive
prepaid units, and leave ordering, limits, collection rules and initial delivery
to Q03/Q05. No automatic-overage policy is accepted. The count stays 11 open;
Q03/Q05 are not resolved by these examples.

### 2026-10-15 — Q03 composition accepted

Andrew explicitly confirms different balances for the same unit, restrictions
per source, and priority for choosing which balance to consume. Record Q03 as
accepted at that shared capability/configuration level. His ledger description
means traceable product-unit changes and balances, not a reversal of Q01's
exclusion of a full accounting platform. No particular priority, expiry,
postpaid credit limit or provider feature is selected. Q05 retains those policy,
audit-depth and initial-scope decisions. Count changes from 11 to 10 open;
Q04, subscription-change timing and proration capabilities, is next.

### 2026-10-15 — Q04 immediate-proration preference

Andrew describes changing plans in either direction, recovering unused old-plan
value and paying for the new plan. Record the preference without equating
"refund" to provider bill credit or assuming a new billing-cycle start. Official
Paddle docs distinguish prorated credit from returning money to a payment method.
Present the netting/refund distinction and ask one clarification at a time.
Q04 remains open; there are still ten open decisions. No earlier suggested
plan-change default is accepted by silence.

### 2026-10-15 — Upgrade versus cancellation clarification

Andrew clarifies his unused-value example is for upgrades; stopping renewal is
acceptable as a downgrade possibility. He recalls a roughly ILS 200 Google/legal
refund but is unsure of the exact rule. Correct the current preference rather
than treating the prior interpretation as accepted. Verify Google's official
Israel partial-refund and refund-timeline policies; do not claim to identify his
case or infer that every cancellation must settle immediately. Keep nonrenewal,
downgrade and immediate end/refund distinct. Q04 remains open, with ten open
decisions. Mandatory rights are safeguards/external verification, not optional
questions added to the count.

Andrew then explicitly names upgrade, downgrade and cancellation as distinct
actions, each potentially offering different options. Record that distinction as
agreed; it resolves the terminology ambiguity but not the actual timing/refund
defaults. Do not repeat the earlier question as if downgrade and cancellation
were synonyms. Q04 and the count remain unchanged.

### 2026-10-15 — Fresh-period upgrades and the seat question

Andrew explicitly chooses a fresh full month from the plan-upgrade date, a new
renewal date and return of unused old-plan value. He clarifies that downgrade
means a cheaper plan and prefers the next renewal, subject to mandatory rights;
cancellation remains separate. Record those directions rather than repeatedly
asking whether he wants to retain the old billing period. His next question is
how per-seat additions/removals should behave. Recommend keeping one renewal
date for quantity changes, prorating additions and scheduling billed reductions,
while revoking a departed person's access immediately. This seat rule is not
accepted yet. Verify reset/refund/charge compatibility separately; no operation
is performed. Q04 remains open, ten decisions remain.

### 2026-10-15 — Plan pricing versus purchased seat quantity

Andrew describes fixed-seat plans, dynamic paid quantities and included seats
with optional extras, with price varying by the selected plan and quantity.
Record that generic model direction and distinguish purchased subscription
capacity from member assignment or consumable credits. A plan change may also
select the target quantity; show one validated quote rather than separate
uncoordinated commercial changes. No concrete prices or TableCards offer changes
are adopted. Seat-only proration/renewal timing remains a proposal; Q04 remains
open with ten decisions open.

### 2026-10-15 — Q04 accepted: defaults and account exceptions

Andrew accepts normal seat reductions at renewal, with different supported
options where appropriate for individual accounts, and explicitly reiterates
that not every future capability should be implemented now. He then states
the structure directly: a default per Business and the ability to change selected
settings per account. Record Q04 as accepted at this capability/policy level,
including the discussed ordinary seat-change behavior. Do not ask him to specify
all account values or imply universal legal/financial rules. Mandatory rights
remain constraints, and provider/settlement feasibility remains verification.
Count changes from ten to nine open; Q05 is next. No schema, code, deployment
or implementation plan is authorized by this acceptance.

### 2026-10-15 — TableCards extensions and special offers

Andrew notes TableCards itself could benefit from paid extra team seats and
prepaid AI packs, then asks to include special offers/discounts. Record the
TableCards ideas as real candidates, not permanently excluded by the earlier
launch scope; no product catalog or price change is selected yet. Promotions are
a requested shared capability under Q12, with details/scope open. Verify current
Paddle discount shapes and distinguish actual discounted payments from base
prices and product-unit grants. Q05 remains next; nine decisions remain open.

### 2026-10-15 — Discussion pause and saved checkpoint

Andrew asks to save everything discussed and resume brainstorming later.
Preserve Q01–Q04 as accepted, nine remaining decisions, Q05 as the resume point,
and the latest TableCards/promotion ideas. The brainstorm as a whole is still
unaccepted and not ready for implementation planning. Stop discussion work after
saving and checking this documentation; no code/provider changes or deployment.

### 2026-10-19 — Resume, Q05 accepted and proposed support actions

Andrew resumes at Q05 and asks for a recommendation. He agrees subscription
units should normally expire with their period while purchased units keep their
own expiry and survive ordinary plan changes, and asks whether this is
configurable. Confirm Business defaults plus authorized account overrides by
source, consistent with Q03/Q04. Expiry/rollover/convert are not mutually
exclusive global choices. Record Q05 accepted at that model/default level;
actual refund rights and effects on consumed units remain Q07/Q08. Count changes
from nine to eight open; Q06 is next. No planning or implementation is approved.

Andrew then proposes support gifts, account exceptions and refunds, and notes
that refunds are more consequential than bonus usage credits. Add these to
existing Q09, preserving separate risk/authority and once-only actions. A gift
still has a cost and requires limits; a refund is not a local balance edit or
an automatically successful API request. Q09 remains open; eight decisions
remain. No support write tool, automatic gift policy or refund execution is
enabled. Repository HEAD is unchanged; updates remain documentation-only.

### 2026-10-19 — Operator execution, audit separation and next priority

Andrew clarifies that gifts/exceptions/refunds need an actual authorized
backoffice or Codex execution path, not only future bot-tool consideration.
He then asks for both audit evidence and a Business event showing support action
on the customer. Record both requirements under Q09 without changing current
permissions or adding a question/table. Existing shared ownership-transfer audit
and event schemas support separating detailed evidence from a readable timeline;
exact payment/support storage remains unselected.

Andrew asks to continue the open questions one at a time, most important first,
with alternatives and a recommendation. Q06 is next because unpaid coverage and
recovery affect every subscription. Present strict expiry restriction versus a
configurable grace/restricted-mode policy. No Q06 answer is assumed. Eight open
decisions remain, with stable original IDs; no implementation planning starts.

### 2026-10-19 — Keep cancellation distinct from a failed renewal

Andrew repeats stop-renewal as the normal cancellation behavior and the need for
an immediate-cancellation/refund path where required. This is consistent with
Q04, not a new Q06 decision. Correct the mixed spoken example and present only
the genuinely unpaid renewal question: no new paid period was verified, but the
customer still wants renewal. Restrict premium access immediately versus allow
a configured recovery grace. Do not infer approval of grace or a duration from
his cancellation answer. Eight decisions remain open.

### 2026-10-19 — Q06 accepted and billing email required

After the failed-renewal scenario is separated from voluntary cancellation,
Andrew answers Yes to a configurable short grace, with three days proposed as
the default. Record that default, followed by Business-defined restricted mode,
preserved billing recovery/data/members and no new unpaid monthly allowance.
He then adds that the customer should receive an email in this case. Record an
automatic transactional failure notice; recovery-link/deadline wording and
deduplicated provider/BFF ownership are implementation requirements to verify,
not permission to send anything now. Q06 is accepted; seven decisions remain,
Q07 is next. The whole brainstorm is not yet ready for planning.

### 2026-10-19 — Q08 refund remedies are operator-composed

Andrew wants enough flexibility without a complicated automatic policy engine.
He explains that a support conversation can lead to a partial refund with a
discount, extra benefits instead of a refund, or a refund combined with a manual
plan change/one-time upgrade. Record independent, composable, authorized actions
as the accepted refund direction and carry their concrete initial catalog and
permissions into Q09. Preserve per-action idempotency/evidence and visible
partial completion; several actions do not create a remote atomic transaction.
No current refund, discount, grant, provider write or implementation is performed.
The bank-dispute and provider-originated-effect subcases have not been decided,
so Q08 remains Open; the register still has seven accepted and six open rows.

### 2026-10-19 — Human executes, AI proposes

Andrew corrects the implication that an initial per-tool permission system is
needed for the trusted operator. Keep the supported operator toolbox available
within its authenticated Business scope; do not add another role/approval matrix.
The AI may know which tools exist and recommend several actions together with
the proposed customer message, but cannot call mutating tools itself. The human
executes the chosen actions and chooses whether to send the reply. Preserve
scope/financial checks, idempotency and evidence, without treating a suggestion
as an executed action. Q09's initial catalog/surface remains open. Andrew asks to
continue; present Q08's external full-reversal choices next. Six decisions remain.

### 2026-10-19 — Ending the relationship is a concern, not an accepted ban

Andrew describes wanting to settle what is owed and stop serving a customer who
raises a bank chargeback, then explicitly says it is only his feeling and asks
for the best approach. Preserve that concern without accepting an automatic ban
or refund-all rule. Recommend payment-specific financial protection plus human
review of whether to continue service; mistakes and legitimate billing complaints
must not be silently classified as abuse. Settlement, subscription termination,
access restriction and financial reversal remain separate effects. No actual
account action, provider change, schema or implementation is authorized. Q08
remains Open and the count stays six.

### 2026-10-19 — Business-owned blocking tools, dispute cases and pause

Andrew clarifies that support tooling should let the operator choose what to do,
including blocking a person or an account and its members; the choice depends
on the Business. Record those capability requirements, not a universal ban or
automatic suspension policy. Recommend account blocking remain scoped to that
workspace rather than banning every member elsewhere; exact semantics remain
to confirm. He also wants chargebacks/disputes visible like support tickets and
would normally not spend time defending small amounts. Leave financial outcome
handling to verified provider facts and operator actions; Paddle's own automated
defense is distinct from building or running a BFF dispute-fighting workflow.

Andrew still does not understand the repeated default question and then asks
to pause. Preserve the agreed requirements without assuming his assent to an
automatic payment-benefit suspension or closing Q08. Discussion is Paused, not
Accepted/Ready for planning; seven register decisions are accepted and six remain
open. On resume, recap the Business-owned direction plainly rather than treating
one global ban/retain choice as mandatory. No implementation or provider action
was taken.

## Notes

- **2026-10-20 provider sharing and no plan-centric foundation:** Andrew
  clarifies that “same collections” means Paddle and mock, with a provider kind,
  not a request to merge every purchase/refund entity. Record shared storage as
  accepted; active-source transition semantics remain to review. He then rejects
  mandatory plans/add-ons: one-time-only Businesses must work without recurring
  subscriptions or a main-plan parent. Reconcile the proposed composition with
  Q02 rather than reopening payment-versus-benefit policy. No schema/code change.

- **2026-10-20 embedded refunds and no standalone payout feature:** Andrew
  accepts refunds stored with the original payment and clarifies an exceptional
  provider refusal. Bonus access is a gift. A cash return that cannot be made
  against the purchase is not a requested BFF feature now; he will handle it
  manually if needed, checking available provider UI/options at that time.
  Do not promise Paddle supports arbitrary transfers or report an unperformed
  refund as completed. Two data-model review choices remain: rights composition
  and mock/real experience. No schema, provider action or planning is authorized.

- **2026-10-20 account-bound private offers accepted:** Andrew says “sounds
  good” to private offers being tied to the account rather than following a
  person across accounts. Record this as the first resolved data-model review
  choice, not overall planning/schema approval. Three review choices remain:
  rights composition, mock/real experience and embedded versus linked adjustments.
  He agrees to discuss embedded refunds next; that is not yet storage approval.

- **2026-10-20 private packages and data-first review:** Andrew clarifies that
  an offer may be an independently defined private package, not just a public
  product with a discount. Discounts may target one/several/all eligible offers.
  He requests the full database proposal before planning to understand scope
  and gaps, and suggests embedded details such as refunds inside a payment to
  avoid unnecessary tables. Add the proposed model, actual inventory, embedding
  comparison, sample records and review choices above. This supersedes the
  earlier “special offer is only wording” interpretation, without authorizing
  implementation, schema changes, new prices or automated marketing.

- **2026-10-20 refund linkage and no double reimbursement:** During review,
  Andrew reiterates the already-decided cash return plus full new month/date,
  asks that refunds stay against the same original payment, and explains the
  goal as not receiving the refunded amount again through a chargeback. Preserve
  original-provider/payment linkage and reconcile overlaps; do not promise bank
  disputes become technically impossible. He also describes mock as the same
  functional provider contract, without real money; concrete paid/mock behavior
  still needs a safe design. No actual refunds, provider writes, schema changes
  or implementation approval result from this conversation.

- **2026-10-20 full review requested before approval:** Andrew asks to review
  everything for inconsistencies/gaps and explain what the Paddle checks mean.
  Primary plus independent Astra review find consistent policy direction, but
  unproven upgrade/refund settlement, real-plus-mock coexistence, first-release
  scope and privacy/discount/lifecycle proof obligations. Correct the earlier
  overly categorical “everything covered” statement: thirteen policy answers
  are not implementation readiness. Findings above stay open; no planning or
  implementation approval is inferred and no paid/provider operation occurs.

- **2026-10-20 Q13 clarified and accepted:** Andrew does not want test-user
  migration/optimization work, but explicitly wants designated test users to
  choose real-card Paddle checkout or no-charge mock checkout and assess the
  normal buying/benefit experience. Capture this rather than excluding all
  checkout-testing capability. Codex handles dispute/edge-case tests; no special
  manual dispute UI. Preserve mock/live truth, paid protection and no card data.
  Thirteen decisions accepted, zero numbered questions open; whole-brainstorm
  approval before planning is still pending. No implementation or charge occurs.

- **2026-10-20 Q12 accepted, eligibility extensible, Q13 introduced:** Andrew
  agrees with the direction and asks to continue, adding that future eligibility
  filters should be possible; country is an illustration, not requested scope.
  Close Q12 at policy/capability level: twelve accepted, one open. Q13 concerns
  designated no-charge test users only. Andrew explicitly asks whether “test”
  means that or ordinary Free customers; clarify before asking for a conversion
  choice. No answer to Q13, extra filter implementation, schema change or whole
  brainstorm approval is inferred.

- **2026-10-20 one promotion per payment:** Andrew explicitly prohibits stacking
  promo codes/double discounts. Apply the rule to automatic/existing promotions
  as well as entered codes, with an authoritative final quote. No automatic
  best-price or replacement policy is inferred. Q12 remains current, two open.

- **2026-10-20 no aggregate promo quota:** Andrew declines a total-use limit
  across accounts. Keep personal eligibility and per-account redemption frequency,
  without adding a cross-account campaign cap. Provider-wide cap documentation
  below is a constraint fact, not a requirement to configure such a cap. Q12
  remains current, two decisions open.

- **2026-10-20 discount tooling versus automatic targeting:** Andrew explicitly
  wants broad supported discount creation now: public shareable video codes,
  automatically applied public first-purchase terms, and personal restricted/
  single-use discounts. Rejected automation means independently choosing people
  or moments for promotional outreach, not deterministic checkout eligibility
  or configured discount application. Preserve both public reusable and personal
  identity-bound redemption; do not rely only on a secret code or a provider's
  global cap. Concrete terms/remaining Q12 choices are still open, two in total.

- **2026-10-20 no automatic promotion mechanism now:** Andrew explicitly rejects
  the automatic-display recommendation. The exhausted-credit/30%-off pack was
  an illustrative future possibility; current Businesses may not need extra
  packs at all. Keep public/private discount capability, but defer triggered
  promotion machinery until a real Business need is understood. Avoid irrelevant
  offers and customer bombardment; do not substitute unsolicited messages for
  the rejected automatic prompt. Current support concessions remain deliberate
  human actions. This is an initial-scope decision within Q12, not acceptance of
  the whole question or an extra numbered decision. Two remain open.

- **2026-10-20 public/private discounts accepted within Q12:** Andrew says
  “sounds good” to both being available, with each Business choosing which to
  use, then asks whether special offers are also needed. Record acceptance of
  availability only, not final prices, stacking or all of Q12. Proposed answer:
  special offer is presentation over supported discounts/benefits, not a second
  overlapping engine. Q12 remains current and two decisions remain open.

- **2026-10-20 Q11 accepted; Q12 explanation requested:** Andrew chooses the
  configurable shared hosted billing page to minimize new-Business setup, while
  allowing optional product-specific plan marketing and inline counters. Correct
  earlier spoken “Paddle-hosted page”: BFF hosts its plans/usage page; Paddle owns
  payment entry. Eleven decisions accepted, two open. Andrew asks to understand
  offers/discounts, psychology, promotion sources and customer journeys before
  deciding Q12, not to choose an engineering configuration approach. A bounded
  Astra UX consultation and primary Paddle/Baymard/FTC checks inform proposed
  examples, without accepting campaign types, terms or scope. Andrew also reports
  plain-text-looking emails as unprofessional; retain this presentation concern
  for the existing mail-branding goal, not as a new numbered payments question
  or authorization to change deployed mail now.

- **2026-10-20 Q11 hosted-page refinement:** Andrew asks for hosted redirect
  pages versus components, then points out BFF-held usage can simply appear on
  one shared screen. Main inspection confirms central themed sign-in/no-charge
  checkout and SDK handoffs, not live billing pages. Astra independently favors
  hosted standard flows with optional selective in-app presentation. Revise the
  recommendation to a complete shared billing-page default with Business-owned
  configuration/counter definitions; no mandatory per-Business page or embed SDK,
  and no two full billing experiences. UI placement and data ownership are separate.
  Preserve app-specific marketing/optional inline-counter flexibility, no card
  data, scope checks and reliable navigation. This is not Q11 acceptance: ten
  accepted/three open remains unchanged.

- **2026-10-20 no card data in BFF:** Andrew corrects the implication that Owners
  might see cards while Admins cannot: no card information should be held or shown
  by BFF at all. Paddle captures/stores payment details; BFF keeps only necessary
  transaction/subscription evidence, not even a last-four/card-summary UI. Provider
  payload/log filtering must preserve this boundary. Replacement permission is a
  secure handoff, not card access. Q10 remains accepted and Q11 open; three remain.

- **2026-10-20 Q10 accepted with narrow Admin payment replacement:** Andrew says
  to lock in the simple transfer and move on, adding that Admins should be able
  to set a new payment method while an Owner is away, without seeing old card
  details. Record billing continuity and warning, no forced review/new role, and
  this limited recovery capability. Do not equate it with full billing access,
  old-card visibility or plan/ownership control. Former Owner becoming Admin
  retains that limited ability. Provider-scoped entry/privacy and any overdue
  collection must be verified, not assumed from a portal deep link. Register
  moves from nine accepted/four open to ten accepted/three open; Q11 is next.
  This is a functional decision for later billing, not a live privilege change
  or schema/implementation approval.

- **2026-10-20 Q10 transfer UX refinement:** Andrew asks what old/new Owners
  experience, then objects to overengineering for the normal same-company-card
  case. Existing transfer is immediate after current Owner confirmation/fresh
  sign-in; it does not await a new recipient acceptance. Proposed billing addition
  is just a clear continued-charging notice. Keep account subscription, date,
  credits and payment method unchanged, with optional separate payment update;
  no forced card replacement or payer role. Astra checks the bounded proposal
  and flags only continued-charge clarity and account-specific portal privacy.
  Q10 is still a proposal: nine accepted/four open; no live changes.

- **2026-10-20 Q10 research and terminology:** Andrew questions the complexity
  of separate payer/Owner workflows, asks for real app comparisons and clarifies
  current BFF roles. Two parallel researchers and primary checks cover official
  Slack, Notion, GitHub, Vercel, Trello, Shopify and Spotify sources. Save evidence
  in the existing research rather than another document. Revise the recommendation
  to existing Owner-managed billing plus contact/payment data, without a separate
  payer role initially; ownership-transfer billing review and provider portal
  privacy still need explicit handling. This is a proposal, not an accepted Q10
  decision or role/schema change. Nine accepted/four open remains unchanged.

- **2026-10-20 Q09 accepted:** Andrew says every relevant support action available
  to the operator must also be suggestible by the bot; he wants automation of
  preparation but explicit human approval before support mutations. Record a
  shared catalog and guarded human-triggered execution, not a reduced bot-only
  subset or autonomous tool rights. Operator feedback revises the case proposal;
  customer Send remains separate. This moves the register from eight accepted/
  five open to nine accepted/four open. He says Yes to continuing with Q10.
  Scope applies to delivered Business capabilities, not all future product modes.

- **2026-10-20 resumption and Q08 accepted:** HEAD remains `33f4117`; changes are
  documentation only. Andrew resumes after the 2026-10-19 pause and explicitly
  picks manual early-stage dispute/support remedies. AI prepares actions for an
  operator's explicit execution and revises suggestions when the operator explains
  a different choice. This resolves Q08, moving the register from seven accepted/
  six open to eight accepted/five open; he agrees to continue to the next question.
  Q09 now asks initial action scope, not whether to allow autonomous AI writes.
  The whole brainstorm remains Active, not accepted for planning. No provider,
  financial, account, schema or deployed-app action occurred.

- **2026-10-19 Q07 resolved:** Andrew says refund policy depends on the Business,
  asks for U.S./other-country practice/legal research, and confirms provider-issued
  refunds are not ours to veto. Preserve the requested research in the existing
  report, not another document. Business-specific policy is accepted; no universal
  fourteen-day guarantee or case-by-case-only promise is chosen. Q08 is next;
  six decisions remain open. No provider or product changes are made.
- The [research](../../docs/research/261015-paddle-payments.md) owns provider sources
  and commercial caveats; this document owns the live discussion/decision history.
- Preserve the [accepted product brainstorm](260927-tablecards-product-and-launch.md)
  and its history. The [future credits idea](../../docs/architecture/future-ideas.md#usage-based-billing-and-account-credits)
  is a historical prompt, now partly reopened for prepaid/postpaid funding by Q02;
  it is not adopted cash-wallet/accounting scope.
- Selectively consulted Agency Agents'
  [Finance Tracker](https://github.com/msitarzewski/agency-agents/blob/main/support/support-finance-tracker.md)
  for evidence/cash-flow distinctions and
  [UX Architect](https://github.com/msitarzewski/agency-agents/blob/main/design/design-ux-architect.md)
  for complete journeys and clear states. They are review lenses, not technical/
  legal authorities; no enterprise accounting or extra workflow scope is adopted.

## Whole-model and example-data Astra review — 2026-10-24

**Historical version-3 findings:** retained below with original evidence. The
[authorized cleanup and recheck](#whole-model-example-cleanup-and-independent-recheck--2026-10-24)
resolves these twelve defects; this list is not twelve still-open decisions.

**Request and boundary:** Andrew explicitly requests Astra review the entire
billing ERD and actual example data: inconsistent shapes/values, duplication,
old or ambiguous names, and data placed in the wrong entity from a normalization
perspective. This is a new whole-artifact semantic review, not another check that
columns exist. No automatic fix, physical schema rename, implementation plan or
publication is authorized by the review request.

**Reviewed baseline:** BFF HEAD `33f411732739574dfd809d1f1baafeeba947359e`
plus the current uncommitted proposal; private Atlas publication source
`6a4fbaf6f809d17ae7135a6c2b475498dcc90751` (version 3). Both
[model JSON copies](assets/261015-paddle-payments/interactive-erd/design-data.json)
are byte-identical. Astra reviews all 25 collection definitions, 136 field
definitions, 54 relationships, all actual/related example rows, decisions,
evidence and the complete renderer, walkthrough and checks. Sources also include
the current contract, relevant historical decisions/glossary, canonical TableCards
product, currently implemented shared-model documentation and bounded provider
proof. Reused-table contracts are spot-checked read-only against the real schema.

Primary independently captures [128 rendered cases](assets/261015-paddle-payments/interactive-erd/qa/261024-entire-model-render-review.json):
all 25 collections in both views, six walkthrough stages, and seat/promotion
variations. There are no browser runtime errors, **but semantic inconsistencies
are reproduced**. Earlier static/browser checks pass because they check inventory,
endpoint existence, UI behavior and selected policy contents—not full relational
coherence. They must not be called proof of whole-model consistency.

### Verdict and normalization boundaries

**The collection decomposition is defensible; the teaching data is not yet
internally consistent.** No reviewed finding justifies another collection or
removing an existing proposed collection. Most corrections are fixture,
rendering, terminology or ERD-path corrections within the selected direction.
Known calendar-time/cap/mock questions are not reopened merely by this audit.

Correct normalization here means explicit authority and lifecycle, not deleting
every repeated value or forcing embedded bounded arrays into separate tables:

| Information | Authoritative home / reason a related copy may exist |
| --- | --- |
| Reusable package and discount definitions | Immutable catalog revisions. They are not the customer's order or a permission granted to one account. |
| Accepted commercial promise | Order's frozen item/rate/grant/policy/promotion snapshot and consent. This historical copy is intentional; later catalog changes cannot rewrite it. |
| Actual monetary facts | Bound provider payment and its identified adjustments. Accepted quote, collected money and refund outcome are different facts, not interchangeable totals. |
| Source entitlement | Individual funded/default/gift grant with source, component, scope and validity. Not the merged account answer or a spendable balance. |
| Effective access | Derived projection of applicable source grants. It must not become an independently editable second answer. |
| Consumable units | Source bucket counters, pinned reservations and immutable unit movements have different jobs; explicitly reconcile counters from their authoritative effects, never issue units again merely because the same amount appears in a grant or ledger. |
| Eligibility and execution | Account permission is different from redemption/use, which is different from approved execution/Send. A rule snapshot is also different from evidence that someone passed the rule at one time. |
| Operation versus audit | Command identity/progress and append-only authority/effect evidence are distinct. The audit record must not apply the economic effect again. |

Source grants versus effective access, allocation versus balance versus movement,
permission versus redemption, and operation versus journal are therefore **not
accidental duplicate tables**. Actual example aliases and snapshots still need
clear ownership and a consistent rendering source.

### Findings, verified and consolidated

Source abbreviations: **D** = [model data](assets/261015-paddle-payments/interactive-erd/design-data.json);
**A** = [renderer](assets/261015-paddle-payments/interactive-erd/site/dist/app.js).
Line references below describe the reviewed version; examples are fictional.

| ID / priority | Concrete finding and evidence | Smallest recommended correction; not an implemented change |
| --- | --- | --- |
| R01 High | Accepted order examples lack the promised complete commercial snapshot. D20/D107 and A67 show revisions, quantities, policy and totals, but no frozen per-item rates/resolved grant components; D107 also lacks the accepted promotion object. The shown rows cannot independently explain the agreed $12.50 deal. | One complete accepted order with stable line/item identities, rates, resolved grant components, promotion and funding evidence, reused by both views. This preserves the existing snapshot direction; immutable references are valid but not a substitute for demonstrating the selected copied facts. |
| R02 High | Offer grants use `grants:{seats:5,...}` plus a different `grantKey` form for extras (D17/A66), despite the current numeric-grants decision selecting an array of structured components with identity. | Use the selected component-array semantics consistently inside offer items. Exact validators/property names remain unapproved. |
| R03 High | A72 changes checkout operation ID/action into `operation_change_demo`/`change_plan`, while inheriting `idempotencyKey:checkout_demo` and the original checkout order. This happens at every stage, not just the change step. | Separate checkout and change fixtures, each with its own immutable intent key, order and explicit old/new references. Do not teach reusing one command identity for changed intent. |
| R04 High | Primary reproduces a 12-seat order/subscription/source grant while the effective-access sample still returns 7. Field examples also remain at their baseline values. | Derive every scenario-dependent sample from one scenario state. Distinguish invariant field illustrations from the current selected values, rather than displaying both as the same current record. |
| R05 Material ERD | D80 combines originating payment operation and `adjustments[].operationId`, but its 0..1 operation endpoint excludes one charge plus two separately approved partial refunds on the same payment. | Split the originating-operation link from adjustment-operation links, or label the combined relationship many-to-many. No new table or refund-policy choice is needed. |
| R06 Material provenance | Event grant points to `sourceItemKey:event_pass` but D109's event order supplies no such item; journal target `grant_base` differs from the related `grant_base_seats`; issuance operation is referenced but not shown. A70 drops grant identities/source items/scope/intervals and omits the AI grant referenced by the bucket. | Close the linked fixture and keep each source row recognizable. Repair mismatched item/journal targets; show referenced rows or explicitly label omitted external records. A list of grants is not one stored grant row. |
| R07 Example completeness | Event Pass example demonstrates only event binding, not all of the independently purchased rights/units promised by the canonical product. `event_access` is absent from the shown capability definitions, and Studio's global premium masks what remains after Studio expires. | Clearly label the sample as an event-binding excerpt, or demonstrate the complete relevant registered/resource-scoped rights and allowance mapping. Do not invent new commercial terms or assume every Business limit requires a new shared grant key. |
| R08 Contract-sensitive omission | D50–51 imply a permission-to-revision relationship, but permission target uses only a logical discount key and its snapshot cannot establish the originally advertised revision/percentage. | Pin the advertised revision/terms in this fixture or make logical-key resolution explicit and align the ERD. Authorizing future changed revisions is a real contract choice, not a silent editorial fix. |
| R09 Material placement | The chosen policy discussion places claim window and applied duration inside shared `usagePolicy`; examples put `appliedDuration` beside it in the dictionary and use `durationLabel` in the actual row. Renderer promotion omits the known original start; subscription stores a sentence instead of anchors. | Demonstrate both timing dimensions coherently, retain the known start and mark the unresolved cutoff semantics explicitly. Do not silently select calendar-versus-period meaning to repair placement. |
| R10 Material placement | Permission `usagePolicySnapshot` contains `neverPaidAtIssue:true`, while the source predicate is `population:never_paid`. A historical eligibility result is not the original rule. | Preserve the predicate shape in the snapshot; keep issue-time evaluation evidence separately and recheck at the already required lifecycle points. No new eligibility policy is needed. |
| R11 Material representation | Same claimed row has incompatible shapes: offer items are strings in ERD but objects in walkthrough; quoted totals have three names/locations; payment amounts and subscription item/interval fields flatten inconsistently; dotted `billing.*` fields become root properties. The panel calls all of these “one record.” | Choose one consistent illustrative stored shape. Label and derive any intentionally shortened projection; remove unowned duplicate aliases instead of treating summaries as a second schema. |
| R12 Wording/path | Discount target edge says `targets.offerKeys[]` while definition is a direct array; permission allegedly “funds” redemption; “order freezes the agreement” overloads subscription meaning; reverse relationship panels show counts without identifying their original endpoint direction. | Align the actual path, say “authorizes redemption” and “freezes accepted terms,” and describe each selected-row relationship in the correct direction. |

The eight-step JSON `flow` and complete `sampleRecords` are not used by the
renderer, which independently maintains a six-step narrative and generated
examples. They are only available in the download. This is a central source of
the competing representations above: use one fixture/narrative source rather
than maintaining parallel purported truths. It is not a reason for more billing
tables or a generalized content framework.

### Naming and next boundary

Everyday names remain **Order**, **Subscription**, **Entitlement grant** and
**Usage policy**. `billingPurchases`, `billingAgreements` and
`accountBenefitGrants` are not independently classified as violated accepted
renames: the current contract explicitly retains proposed physical names pending
schema approval. Clarify and consistently display the mapping; do not invent a
claim that those physical renames were already approved. Conversely, ambiguous
use of “agreement” for both subscription and accepted terms is a real wording
defect even without renaming a table.

Recommended next action is one coherent fixture/normalization/label cleanup and
semantic recheck, not more product brainstorming or implementation planning.
Most findings need no new Andrew policy decision. Exact permission-revision
behavior must not be broadened without agreement; known time/cap/mock contract
details remain as already recorded. This review changed only its evidence and
discussion record: **no source-model, renderer, published Site, provider, database
or product implementation changes were made.**

## Whole-model example cleanup and independent recheck — 2026-10-24

**Authorization and boundary:** Andrew says “Ok go” and requests the ERD Site
update after the whole-model review. This authorizes repairing the proposal,
fixtures, labels and private teaching Site, not approving exact database schema,
physical renames, billing implementation, new commercial terms or planning.
The version-3 review and its failing semantic evidence above remain historical.

### Single source and responsibilities

The canonical [model data](assets/261015-paddle-payments/interactive-erd/design-data.json)
now contains one `sampleRecords` inventory for all 25 collections and one
eight-step `flow`. Its publication copy is byte-identical. The pure
[scenario module](assets/261015-paddle-payments/interactive-erd/site/dist/scenario.mjs)
derives initial-paid and paid-change examples. The renderer does not maintain
its own field examples, abbreviated alternate rows or independent six-step
story. Each panel's field values and JSON come from the **same selected row**;
multiple rows use an explicit selector. Both views retain the current scenario.

The steps explain a completed paid snapshot, not a live timeline that creates
rights before payment. The final step explicitly selects a separate completed
paid-change snapshot. This distinction avoids teaching either premature grants
or reuse of the original checkout command for a new plan change.

| Review finding | Corrected teaching representation |
| --- | --- |
| R01 Accepted order | Complete selected line/item identities, per-unit rates, totals, resolved grant components, accepted policies/promotion, scope, consent and confirmed funding link. |
| R02 Offer components | Consistent arrays of identified numeric components, including fixed and quantity-multiplied items. |
| R03 Command identity | Checkout, change and separately authorized refund operations retain distinct intent keys and corresponding order/payment references. |
| R04 Conflicting quantities | One scenario computes order, subscription, source grants, effective projection and displayed totals; no separate seven-seat baseline in another view. |
| R05 Refund cardinality | Separate links for originating collection operation and embedded adjustment operations; the example includes two identified partial refunds. Collection count stays 25; relationship count becomes 55. |
| R06 Provenance | Order/line/item/component/occurrence references close, journal targets exist and all grants remain individual source records with identities and scope. |
| R07 Event Pass | Registered event access, relevant premium/upload/styling/card rights and two AI batches target the exact event. They remain independent from account-wide subscription and purchased-pack rights. |
| R08 Advertised revision | Personal permission pins this example's advertised discount revision and percentage. This does not authorize resolving future changed terms silently. |
| R09 Timing placement | Shared policy shows separate claim window and applied duration; accepted enrollment preserves its known start and explicitly unresolved cutoff semantics. |
| R10 Rule versus result | `usagePolicySnapshot` preserves predicates; separate evaluation evidence records historical checks. A no-promotion purchase has no fabricated promotion authorization. |
| R11 Competing row shapes | One shape per collection, exact individual field paths and derived effective-access labels; no parallel `tables[].example` or `fields[].example`. |
| R12 Wording and paths | Exact relationship paths, permission “authorizes” rather than funds, accepted terms distinct from subscription, and both named cardinality endpoints shown in either direction. |

Order snapshots, money facts, source grants, effective access and consumption
movements deliberately remain distinct. Immutable historical copies and derived
projections are not accidental normalization duplicates. No new/deleted
collection or real schema migration is justified by this cleanup.

### Independent checks and remaining boundary

The Astra recheck also tests the pure generator independently and catches
secondary fixture issues: the largest change must fit its own fictional bounds;
platform approval must not be attributed to a customer account Owner; accepted
Event Pass data must freeze its event target; default grants may have no command
operation; projection identity must include scope. These are fixture/ERD repairs,
not new paid features or policy decisions. The Event Pass payment-time start in
the illustration is teaching-only; it does not settle its unselected commercial
activation anchor. Fictional extra-seat/pack arithmetic does not choose live
pricing, bounds or expiry.

**Recheck verdict:** Astra confirms all twelve original findings and the
follow-up fixture/edge corrections are materially resolved. Its independent
execution covers 5/7/12 seats × promotion on/off × initial/change (12 scenarios),
including exact reconstruction of every bucket's allowance, reserved, consumed
and expired counters from movements. It finds no remaining material defect
requiring another collection, removal of valid snapshots or new architecture
decision. Both model JSON copies match.

The [semantic checks](assets/261015-paddle-payments/interactive-erd/semantic-check.mjs)
cover every integer seat choice from 5 through 12, promo on/off and initial/change:
32 scenarios. They verify reference closure, pinned revision/bounds, order and
payment arithmetic, source-component identity, scoped grant sums, one effective
plan, full replay of unit movements into bucket counters, independent resource
and purchased-pack sources, intent/effect uniqueness and bounded refund amounts
after the new payment. [Browser checks](assets/261015-paddle-payments/interactive-erd/browser-check.mjs)
compare actual rendered rows/fields in phone and desktop scenarios and exercise
the eight steps, selectors, search/filter/map modes and downloads. These tests
prove this teaching artifact—not the unimplemented BFF fulfillment system.

Publication and final verification outcome are recorded in the adjacent
[publication record](assets/261015-paddle-payments/interactive-erd/publication.json)
and [browser report](assets/261015-paddle-payments/interactive-erd/qa/browser-report.json).
The final phone/desktop run compares 2,028 rendered rows and 19,080 field values
without runtime errors or page overflow. The owner-private Site refresh succeeds
at 14:38 UTC, source `8c49b35b07d308aab40cdd15dff2143daa378938`, retaining the
same [Billing Atlas URL](https://tablecards-billing-atlas.glassyboot10.chatgpt.site)
and private audience. The current dictionary has 191 field paths and 74 baseline
example rows; these are illustrative proposal shapes, not implemented validators.
The known promo-time/cap/mock details and overall design/schema approval remain
separate gates before an implementation plan. No provider API calls, emails,
customer data, billing code, real schema migrations or BFF deployment/commit
are part of this cleanup.

## Current glossary, actual-name audit and review readback — 2026-10-24

**Historical glossary/publication checkpoint:** the October 25 accepted names,
merges and updated glossary supersede its 25-node inventory and intermediate
entitlement/balance/audit terminology. Retain the dated audit as evidence, not
as another current naming registry.

Andrew requests an in-Site glossary after asking why offer items and components
are separate, a check against the actual collection names, and a concrete account
of what the completed reviews/sandbox found. This authorizes the teaching copy
and documentation update, not database renames or billing implementation.

The private Atlas now has **Glossary & names**: 20 concepts/embedded structures
and every one of the 25 collection mappings. Labels/definitions come from the
same reviewed model; the glossary checks a fixed expected-name registry rather
than silently accepting an accidental spelling change. Detail panels link to
their glossary entry; entries link back to the ERD. Phone/desktop tests cover
the search, all mappings, aliases and round trip.

Core distinction: an **offer item** is priced/selected; its **components** specify
promised registered capability amounts. An accepted order line/item freezes
resolved amounts, and fulfillment creates **source entitlement grants**. One
priced item may grant multiple capabilities. Source rights, effective projection
and remaining units retain different meanings; no additional component table.
The illustrative extra-seat item does not acquire bonus AI units merely because
Andrew asks whether that is possible.

Read-only comparison with the actual source schemas establishes:

- All twelve existing shared names match exact schema keys: eight proposed
  extensions and four reused collections. Richer billing shapes are not built.
- All twelve proposed new collections remain absent from the implemented schema.
- The Business diagram node `tablecardsProjects` maps to physical **`projects`**
  in TableCards' separate backend. The earlier displayed `projects (TableCards
  backend)` is clarified as exact collection `projects` plus separate ownership
  explanation. The diagram's namespaced ID is not another collection.
- Eight wording differences are explicit, not silently called approved renames:
  Order/`billingPurchases`, Subscription/`billingAgreements`, source entitlement/
  `accountBenefitGrants`, effective rights/`accountAccessGrants`, source unit
  balance/`accountUnitBuckets`, unit movement/`accountUnitEntries`, operation
  audit/`operationJournal`, checkout handoff/`checkoutAttempts`.
- Historical candidates such as `billingOrders` and `accountEntitlementGrants`
  stay unapproved. `purchaseId` means order reference; `agreementId` means
  subscription reference—not consent or quote acceptance.

Readable labels are tightened without physical changes: Account invitation,
Account offer/discount permission, Order, Usage reservation, Unit movement entry
and Operation audit entry. The old researched glossary remains historical where
it describes obsolete shapes or future non-subscription scope.

The Site's evidence view now distinguishes completed four-lens reviews and
resolved twelve-finding ERD review from provider proof and remaining local
integration tests. It explicitly reports the consequential native-update,
checkout-tampering, deferred-quantity, refund and promo-preview discoveries,
cleanup, and unproved elapsed renewals/past-due/lost-response/BFF guarantees.
Legal/commercial activation checks are not blanket clearance or new policy
questions.

Andrew additionally requests comparing change-route **fees**, not automatically
selecting the cheapest route. [Dated fee research](../../docs/research/261015-paddle-payments.md#change-route-fee-comparison--2026-10-24)
checks official pricing, retained gateway/refund costs and account-contract limits.
The Site explains that money movements/amounts—not subscription count—drive the
comparison. Native prorated existing-subscription increases and downgrades are
explained as alternatives, **not adopted policy changes**. “Two states” means
current paid rights and an accepted future target: five seats through May 10,
then a scheduled three-seat configuration, not two active local plans.

The private refresh succeeds at 15:41 UTC, source
`3fe547dd199ff116841a068b7d2f3ab9afca94e1`, retaining the same audience and URL.
All 25 name mappings and 20 concepts, glossary search/detail-to-map round trip,
review result cards and phone/desktop layouts pass alongside the 32 semantic
scenarios and 2,028 rendered-row/19,080-field comparisons.

**Subsequent discussion, not a decision:** Andrew questions the economics and
customer experience of restarting a whole thirty-seat plan to add one seat.
Primary explains the native existing-subscription alternative: charge the
proportional increase for the remainder, keep the renewal date, then bill the
new configuration at renewal. It may have lower fee exposure, but exact actual
fees are not proved and coverage periods differ. This reopens increase timing
without silently adopting a new rule. Prefer deciding seat/quantity changes
explicitly before broadening that decision to every plan/capability switch.

## Unified native subscription-change impact review — 2026-10-24

**Direction:** Andrew requests proceeding with the same native
existing-subscription change mechanism for both plan switches and seat quantities,
avoiding separate restart/replacement defaults. A delegated current-model impact
review completes read-only; primary verifies material official sources. No actual
billing implementation, provider calls, schema change or exact allowance policy
follows from this direction alone.

### Proposed consistent contract

Resolve complete desired configuration, preview immediate proration and next
bill, record acceptance, update the existing subscription, verify accepted
financial outcome, and apply local rights once. Base-plan swaps and quantities
use the same update/preview endpoints. Same-interval changes keep billing dates.
Current scope does not add annual billing or assume interval changes are identical.
[Plan changes](https://developer.paddle.com/build/subscriptions/replace-products-prices-upgrade-downgrade/),
[quantity changes](https://developer.paddle.com/build/subscriptions/add-remove-products-prices-addons/),
[preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/).

Use explicit `on_payment_failure: prevent_change` for immediate collections;
retain unknown-outcome reconciliation and local evidence checks. Legitimate
zero-due or provider-credit-funded changes do not require fresh positive cash.
Negative proration may create customer credit rather than cash refund: never
also refund the same unused value independently. Keep one effective plan, source
identity, immutable quotes, original discount anchors, no-op behavior, immediate
mixed-change usage-fit checks and decrease-only at normal renewal. Deferred
billing alone does not defer provider item changes; current paid rights and the
accepted future target remain separate facts.
[Update API](https://developer.paddle.com/api-reference/subscriptions/update-subscription/),
[proration/credit](https://developer.paddle.com/changelog/2024/proration-improvements/).

### Dependent decisions — accepted

1. **Extra periodic units on upgrade — accepted:** Andrew selects proportional
   extra units, **rounded up in the customer's favor**. Apply the remaining-period
   fraction to the increase, then round the incremental product units up:
   `ceil(increased periodic allowance × remaining-period fraction)`.
   Example: 10→30 halfway adds 10; a calculated 2.3-unit increment grants 3.
   Preserve existing credit/spending/reservation history and original period end;
   do not refill the entire allowance or expire it on a seat-only edit. A replay
   cannot repeat the increment or rounding. Repeated legitimate configuration
   changes and source/target attribution still require validation; no new
   anti-abuse restrictions or monetary-rounding rule is adopted here.
2. **Tiny positive charge — accepted:** Paddle documents immediate-update balances below
   its minimum, including after discounts or credits; the USD example has a
   70-cent minimum. Zero-due/fully credit-funded outcomes are different. Andrew
   accepts native deferral to the next regular bill and immediate upgrade after
   the accepted provider update. If cancellation leaves those tiny amounts
   uncollected, accept that loss; do not add bespoke collection/debt-recovery
   handling for them. Preserve ordinary operation/provider references and truthful
   unpaid/deferred outcomes, not a fake paid transaction. Do not introduce a
   minimum surcharge, round money up to the collection minimum, restart the
   period, or generalize this to ordinary unpaid balances.
   [Minimum-charge error](https://developer.paddle.com/errors/subscriptions/subscription_update_transaction_balance_less_than_charge_limit/).

   **Discussion leading to that acceptance:** Andrew initially says
   deferring a tiny charge sounds acceptable, then asks whether it creates debt,
   who carries it, and whether immediate changes should instead have minimum
   pricing. Do not infer approval to round a 10-cent payable amount up to 70
   cents. He requests checking what best fits Paddle. Official docs explicitly
   recommend the next-billing-period mode for this minimum-charge error;
   `prorated_next_billing_period` calculates now and schedules the amount on
   the next renewal. Primary therefore recommends native deferral of an accepted
   tiny charge, rather than a new platform minimum-price/surcharge rule. Paddle
   owns the pending billing calculation/collection; BFF retains exact accepted
   quote, provider references, deferred financial status and once-only access
   effects. No home-grown wallet or manual addition of the same amount again.
   Checkout must disclose the upgrade is active now and the amount is due next
   renewal. This accepts limited unpaid exposure if adopted, not guaranteed
   collection after cancellation/payment failure. Verify repeated changes,
   cancellation/pause and actual next-invoice collection before declaring proof.
   Monetary collection/fee limits are distinct from the accepted upward rounding
   of extra product units, and from the separate sub-$10 pricing negotiation.
   [Native billing modes](https://developer.paddle.com/concepts/subscriptions/proration/),
   [next-invoice preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/).

**Added-seat promotion confirmation — 2026-10-24:** Andrew explicitly approves
writing the rule: two added eligible seats receive the existing 50% promotion,
subject to its maximum saving, and only for the time left in the original
promotion. This confirms current-quantity eligibility rather than original-seat
cohorts; it does not restart duration, remove eligibility or reset the configured
cap. It does not settle the separate calendar-month/billing-period definition or
per-payment versus cumulative cap arithmetic by implication.

The existing promo-time meaning, cap arithmetic and mock-after-paid isolation
details also remain. Andrew asks for recommendations slowly, one topic at a time;
he is driving and cannot inspect the Site. Explain verbally without requiring
screen review. No individual recommendation is approval of the overall design.

### Reconciliation inventory — not implementation planning

| Artifact | Required correction before claiming revised consistency |
| --- | --- |
| Current contract/order/subscription/operation explanations | Same subscription and dates by default; accepted financial outcome rather than full new-period cash payment plus old cash refund. Historical policy reasoning remains with supersession pointers. |
| Order/payment data | Separate complete target recurring rate from signed remaining-period lines, credits, net immediate due and next bill. A monthly configuration total is not today's prorated collection. |
| TableCards product economics | Reconcile the older fresh-allowance/refund warning once incremental-unit and minimum-charge policies are chosen. |
| Research/provider evidence | Date the new direction, preserve tested replacement/refund facts as historical fresh-period evidence, and do not claim actual fees or BFF behavior were proved. |
| ERD JSON and mirrored Site copy | Revise flow step 8, operation/order/subscription/bucket rows, decisions, notes and open details together. No new collection or physical rename implied. |
| Scenario generator and semantic/browser checks | Same agreement/anchor; no automatic old-bucket expiry, new 30-unit bucket or two unused-period refunds. Assert preserved spend/reservations, delta funding, repeated updates and immediate versus recurring totals. |
| Site/glossary/README/publication | Explain change versus renewal and revised totals. Version 5 still illustrates the former restart policy; its prior passing checks do not prove the new native-flow semantics. |

Additional bounded integration proof must cover native base-plan replacement,
same-subscription promo continuity, tiny positive/zero/credit-funded/mixed changes,
near-renewal and past-due restrictions, repeated updates and allowance preservation.
Provider tests alone do not prove BFF authorization, account isolation, immutable
consent, source cutover, replay-safe fulfillment or usage concurrency. Current
work remains design/reconciliation, not an accepted implementation plan.

## Discount cap across subscriptions and one-time purchases — 2026-10-24

**Historical recommendation.** The [December 3 decision](#optional-discount-cap-per-billing-period--2026-12-03)
supersedes the per-order recommendation below. The provider evidence still applies.

Andrew asks for a recommendation explicitly covering both subscriptions and
one-time prepaid AI credit packs. **Proposed, not accepted:** cap the saving per
accepted order/quote, shared by all eligible items in that order. A standalone
pack purchase, a subscription renewal and an accepted mid-period change each
have their own cap. It is not a separate cap for every seat/component and not
a cumulative monthly or promotion-lifetime budget. A replay is the same order,
not another cap. Separate legitimate orders can receive further savings if
eligibility/reuse permits; that trade-off must be explicit.

This is simpler than tracking a cross-order rolling/monthly/lifetime saving
budget and works with one-time Businesses that have no billing period. The
comparison remains available: a period-wide cap limits repeated changes but
needs aggregation and a separate one-time scope; a promotion-wide cap needs
remaining-savings accounting. No scope or monetary rounding is approved merely
because the user asks for a recommendation. Upward rounding of product units is
a different accepted rule.

**Provider-mapping constraint:** official Paddle discount creation documents
percentage, flat and per-seat amounts, usage/redemption limits and recurring
intervals, but no monetary maximum-saving parameter. Transaction-scoped native
discounts must not be claimed to implement a cap per local quote automatically.
The subscription next-transaction contract includes unbilled prorations and
one-time charges along with renewal: a later provider payment can settle several
local accepted orders. The earlier diagram's one `purchaseId` per payment
assumption therefore needs explicit review; bounded order/amount attribution
is a candidate, not an approved schema change or a reason for a new table.
Prevent double discounting deferred changes and double return of old discounted
value in signed prorated credits. Exact native mapping needs proof before an
implementation-ready contract; do not promise a capped recurring percentage is
already supported by one provider field.
[Discount rules](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/),
[discount creation](https://developer.paddle.com/api-reference/discounts/create-discount/),
[subscription/next transaction](https://developer.paddle.com/api-reference/subscriptions/get-subscription/),
[preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/).

### Requested Paddle confirmation — complete, 2026-10-24

Andrew asks to confirm provider possibilities and discuss later, not to approve
the recommended cap scope. Primary official-doc checks and independent Astra
review agree: native ordinary percentage/fixed/per-unit discounts, recurring
billing-period limits and product/price restrictions exist; no documented native
maximum monetary saving for a percentage exists. Custom/non-catalog mode does
not add that calculation. A locally calculated flat discount is a candidate for
a known standalone pack quote, not a demonstrated recurring-cap implementation.

Paddle creates renewals already billed, including deferred charges, so waiting
for `transaction.created` to inject a cap is not a supported workaround. A fixed
discount or preconfigured custom price would need proof across future quantities,
signed proration credits, deferred settlement and promo expiry. Do not silently
remove caps, adopt a new scope, promise automatic renewal recomputation or replace
the accepted native subscription-change direction. Full findings and bounded
unproved cases are in the [research confirmation](../../docs/research/261015-paddle-payments.md#discount-capability-confirmation--2026-10-24).

No new provider actions, schema changes, billing code, Site publication or
implementation planning. Pause the policy conversation here as requested; this
research does not reopen settled choices or approve the remaining design.

## Naming groups and redundant-copy review — 2026-10-24

**Historical naming/copy checkpoint:** later accepted October 25 consolidation
and [October 26 message/config names](#accepted-conversation-message-lifecycle-and-config-suffix--2026-10-26)
control current names and owners. In particular, benefits/counters are merged,
checkout lives on orders and operator audit is removed. The table below records
the intermediate proposal, not a second active glossary or simple rename plan.

**Request and scope:** Andrew finds the number of names hard to remember and asks
to apply simpler names, not perpetuate “different wording” aliases. He explicitly
prefers Order over Purchase, Subscription over Agreement, `account…` for
account-owned records and `config…` for shared definitions. Primary inspects the
actual teaching rows and current schemas; independent Astra review checks roles
and duplicate values. The new names are selected for the design proposal. This
is not implementation or approval to migrate deployed collections now.

### Applied names, not alternate labels

| Earlier proposal / current physical name where applicable | Current proposed collection | Responsibility / migration boundary |
| --- | --- | --- |
| `businessEnvironments` | `configBusinessEnvironments` | Shared Business-environment configuration. Existing table: future migration required. |
| `billingOffers` | `configOffers` | Shared immutable offer definitions. Not implemented. |
| `billingDiscounts` | `configDiscounts` | Shared immutable discount definitions. Not implemented. |
| `billingPurchases` | `accountOrders` | Accepted account order, not a bill. Not implemented. |
| `billingAgreements` | `accountSubscriptions` | Ongoing recurring arrangement. Not implemented. |
| `billingPayments` | `accountPayments` | Actual provider transaction/adjustment evidence. Not implemented. |
| `billingDiscountRedemptions` | `accountDiscountRedemptions` | Account/order use of a discount. Not implemented. |
| `checkoutAttempts` | `accountCheckoutSessions` | Account checkout coordination, not auth session/card attempt. Existing table: future migration required. |
| `accountBenefitGrants` | `accountEntitlements` | Individually sourced rights with validity and state. Not implemented. |
| `accountAccessGrants` | `accountEffectiveAccess` | Derived answer, not another entitlement. Existing table migration or replacement by a query/cache requires exact design. |
| `accountUnitBuckets` | `accountUnitBalances` | Source/occurrence unit counters. Existing table: future migration required if retained. |
| `accountUnitReservations` | `accountUnitReservations` | Durable hold identity/lifecycle; current name already fits. |
| `accountUnitEntries` | `accountUnitTransactions` | Immutable product-unit transactions, not money payments. Not implemented; the interim Movements name is superseded. |
| `memberships` | `accountMemberships` | Person's membership in an account. Existing table: future migration required. Behavior reused; naming migration is not “already deployed.” |
| `billingProviderEvents` | `paymentProviderEvents` | Potentially unmatched payment-provider observations, not configuration. Not implemented. |
| `operationJournal` | `operationAuditEntries` | Append-only authority/transition evidence, not another executor. Not implemented. |

`accounts`, `accountInvitations`, `accountCommercialAuthorizations`,
`accountOperations`, person-oriented `businessUsers`, support `conversations` and
email operational names remain. The TableCards `projects` collection is outside
this shared naming change. General/unmatched operational records must not receive
`config` just because they are not yet linked to an account. No generic `billing`
collection prefix remains in the proposed model.

Priced item → Offer benefit is the applied reading pair. `benefits[]`,
`benefitKey`, `resolvedBenefits[]` and `sourceBenefitKey` replace components in the
proposed data. Offer benefit describes what the priced part provides; it is not
a separately priced sub-item. “Priced package → Included benefit” is an alternative
if avoiding “item,” but is less natural for one extra seat; no extra package
entity is introduced. “Offer sub-item” is not preferred because it explains
nesting without purpose. Matching references now use `orderId`, `subscriptionId`,
`entitlementId`, `balanceId` and `sourceEntitlementIds`; sample string IDs are
stable identifiers, not collection/type names.

### Five groups, not twenty equally important entities

1. What can be bought and what was agreed: definitions, orders, subscriptions,
   payments and checkout coordination.
2. What the account can use: source entitlements and derived effective access.
   The latter can be a query; a separate stored projection is not mandatory.
3. Unit accounting: balances, active reservations and movements. Balances can be
   derived or explicitly maintained counters; holds need durable identity and
   retry-safe lifecycle. The jobs are distinct, but the exact table split is not
   predetermined. Do not collapse unbounded history into one account document.
4. Who may claim a deal: policy, evaluation, account permission and redemption.
5. How work is carried out/proved: operation, provider event and audit.

The Site leads with these responsibilities, folds detailed definitions and
current-schema mappings behind disclosure, and makes each group link to the
same renamed ERD/examples. No independent extra grants are implied by a cached
effective answer. Existing runtime `accountAccessGrants` is not already the new
derived model: its transformation/migration remains unimplemented.

### Concrete duplicate-copy findings, not automatic removal

The guide reads the canonical baseline rows and tests the equality claims:

| Actual example paths | Finding / smallest direction |
| --- | --- |
| `configBusinessEnvironments[environment_tablecards].billing.activationRule.claimWindow` and `configDiscounts[discount_intro_r1].usagePolicy.claimWindow` | Identical configured rule; the activation rule already targets the discount revision. Prefer one policy owner, or document intentional override precedence. |
| `accountOrders[order_studio].promotion.appliedDuration` and `.policySnapshot.discount.usagePolicy.appliedDuration` | Same rule copied at the same accepted moment. Strong candidate to retain once, distinct from evaluated dates/provider extensions. |
| `accountSubscriptions[subscription_studio].items` and `accountOrders[order_studio].lines[0].items` | Entire array copied, including order-owned identifiers, labels, subtotals and resolved benefits. Ongoing quantities/status are necessary; review lean source references/current configuration rather than assuming this full blob is necessary. |
| Subscription `.acceptedPromotion` and order `.promotion` | Identical initial object with different potential lifecycle. Identify authority for original promo anchors; do not maintain independently editable copies. |

Offer→accepted-order is not automatically waste: one extra-seat benefit per unit
resolves to two accepted seats at quantity two. Catalog definition, accepted
promise and fulfilled entitlement are different facts. Frozen advertised terms
and accepted terms may also represent different moments. Provider evidence must
remain distinct from quoted amounts. These are legitimate evidence boundaries,
not permission to copy every whole object into every stage.

The current `lines[]` wrapper actually groups selected offers, while its nested
`items[]` contain the priced items. All three baseline orders contain one selected
offer. Explain it as “selected offer,” not a generic line; flattening the wrapper
is a real simplification candidate unless multi-offer orders are required.
No wrapper/field removal, cache persistence choice or new cap/settlement rule is
approved by this naming pass. Reconciliation of native deferred payment-to-order
attribution remains separate.

### Existing-data impact and verification boundary

No real schema/validator/index/API changed and no backfill or destructive action
ran. Before implementing the five existing physical renames, the exact plan must
cover data copying/reference remapping, callers/indexes, ownership and balance/
reservation preservation, validation and cutover. Names alone do not approve a
migration strategy. Keep actual current collection names in factual runtime docs.
Current proposed contract, canonical/mirrored teaching JSON, generator, glossary,
relationships and affected checks use the new names; historical review artifacts
and earlier reasoning keep their original identifiers.

Naming checks test 25 mappings, all 12 actual shared responsibilities, five
future-name migrations, five reading groups and the five example-copy comparisons.
Existing 32 semantic scenarios validate the renamed historical illustration,
not the accepted native-proration change policy. The Site now prominently marks
the latter mismatch rather than presenting the old restart/refill/refund scenario
as current proof. Full native-change teaching reconciliation remains pending.

Independent Astra recheck passes the naming scope and copy claims; its two
corrections—remaining component/bucket prose and missing downloadable-data policy
warning—are applied. Phone (390px) and desktop (1440px) checks compare all 2,028
rendered records / 19,080 field values, test five groups/copy comparisons,
search/navigation and future migrations, and report no browser errors/overflow.
Private version 6 publishes successfully at 18:14 UTC, retaining the existing
owner-private audience and URL; source commit
`4c679b2143e197b10518ff260ecb566cbf04f6be`. No BFF commit/push or production app
release. Next discussion: review the actual simplification candidates and
reconcile the native-change example, not repeat the naming decision.

### Unit transactions naming confirmation and browser name audit — 2026-10-24

Andrew explicitly selects **`accountUnitTransactions`**, superseding the interim
`accountUnitMovements` name. Unit transactions are immutable allocation,
reservation, consumption, release, expiry and correction records attributed to
their source balance/entitlement/hold. This is the same unit-accounting role and
once-only effect identity, not a new cash-payment table or a change to arithmetic.

Apply the name to the current contract, canonical and published JSON table IDs,
collection names, sample-record keys, edges/field paths, flow, generator, ownership
metadata, glossary groups, definitions and affected semantic/browser tests. Earlier
dated reviews and publication evidence retain old names only as history. Add
regression checks so retired collection/field names cannot return to the current
model, rendered examples, diagram labels, glossary navigation or actual JSON
download. The explicit current-schema mapping is factual technical reference,
not an alternative name the new model continues to use.

The actual shared schema still contains `businessEnvironments`, `memberships`,
`checkoutAttempts`, `accountAccessGrants` and `accountUnitBuckets`; their future
replacements must update schema validators/ID references, callers/indexes, tests
and setup/seed data together when implementation is approved. The new
`accountUnitTransactions` table itself does not exist and requires no migration
from an implemented movement table. Current scope remains the design Site and
documentation, not implementing the payments model.

Andrew clarifies that preserving disposable pre-launch/test data should not force
a complicated migration design: a bounded reset/reseed may be acceptable where
needed. Do not translate this into deleting whole deployments, repository records,
provider history, secrets, accounts or unverified data now. No reset or deletion
is needed for this teaching-data rename; exact targets and data disposability must
be verified before any future destructive operation. This clarification does not
claim the existing no-charge preview has never been deployed.

Verification completes: 32 semantic scenarios and desktop/phone comparisons of
2,028 rows / 19,080 field values pass. Every rendered diagram name matches its
current model entry; retired names are rejected in sample rows and the actual
download. Glossary→ERD→glossary and retired-name search checks pass. Private
version 7 publishes successfully at 20:02 UTC from source
`344405d1a70ac13b5a6b1e7aae41411a205a2817`, same audience and URL. A further
hosted-browser check at 1440px/390px, using existing owner-private service access,
confirms exact published JSON, all 25 names, transaction example and no old-name
ERD search results. It is not a visitor sign-in test. Evidence is in
[`qa/published-names-report.json`](assets/261015-paddle-payments/interactive-erd/qa/published-names-report.json).
No database reset, real schema/billing implementation or BFF release/commit follows.

## Table consolidation review — 2026-10-25

**Status: recommendations for discussion, not accepted schema changes.** Andrew
asks which ERD tables could be combined, particularly genuine one-to-one records,
status variants and similar data, with pros/cons. Primary reviews all 25 nodes,
55 edges and 74 baseline rows, the current contract and scenario generator;
independent Astra review challenges the candidates. Repository baseline remains
`33f411732739574dfd809d1f1baafeeba947359e`. The private Site is version 7; its
historical restart change scenario is not evidence for the accepted native-change
lifecycle. This review changes no diagram, JSON, website, backend or provider data.

### What counts as simplification

Prefer one owner for a fact, calculated answers instead of unnecessary storage,
and embedding bounded data with its actual lifecycle owner. Combining two
different row types can reduce physical tables without reducing the number of
concepts, validators or states. A status is appropriate when one thing progresses
through stages; it cannot replace several facts that need to coexist.

The model has only two edges drawn as optional/strict one-to-one candidates:
`accountInvitations.acceptedMembershipId → accountMemberships` (0..1 each side)
and `accountDiscountRedemptions.orderId → accountOrders` (zero/one redemption per
order). A sample containing one row on each side is not a cardinality guarantee.
Accounts have multiple context/resource access answers; a subscription has many
orders; an order may have multiple checkout handoffs. Current native deferred
collections also invalidate a universal one-order/one-payment assumption.

### Prioritized candidates and trade-offs

| Candidate | Simpler representation | Pros | Cons / prerequisite | Recommendation |
| --- | --- | --- | --- | --- |
| `accountEffectiveAccess` | Query applicable `accountEntitlements`, returning the same account/context/resource answer. | Removes a stored table and synchronization work; source rights remain attributable. | More indexed source reads; preserve restrictions, scope, validity and access-time checks. A cache may later be justified by measurements. | **Strongest first simplification.** Remove persistence, not the effective-access API/concept. |
| `accountCheckoutSessions` + checkout `accountOperations` | Bounded checkout transport state on the owning checkout operation. | Account/order/operation/quote identity already exists there; avoids duplicated fingerprints and another lookup. | Current order→sessions relationship is 1:N. Define one handoff per operation or another explicit bounded model; do not overwrite unresolved old provider references on refresh. Separate session lookup/expiry/retention can still justify the table. | **Good conditional embed.** Prefer operation ownership over copying execution state into the frozen order. |
| Consumable `accountEntitlements` + `accountUnitBalances` | One entitlement per actual source occurrence, with consumable counters embedded; its amount is the original allocation. | Removes duplicated account/context/scope/occurrence/source-validity fields and a second identity for the same credited source. | Current edge explicitly permits 1:N balances. Choose occurrence granularity first. Monthly histories cannot be overwritten; an enduring recurring right with multiple period balances cannot simply become one balance. Mixed frequently updated counters and rights can increase read invalidation/coordination. | **Strong genuine merge candidate after clarifying occurrence identity.** Keep independent source records, transactions and reservations. |
| `accountDiscountRedemptions` + accepting `accountOrders` | Bounded redemption state/effect identity under the originating order's promotion; continuation records reference that origin. | The current order relation is genuinely 0..1. Removes repeated discount/account/permission IDs and original promotion anchors. | Must support indexed, atomic per-account/discount reservation and usage checks. Draft orders must exist before reserving a use. Preserve original redemption across later orders; no growing continuation-ID array. | **Good conditional embed.** Prefer this over folding redemptions into personal permissions. |
| `accountUnitReservations` + `accountUnitTransactions` | One typed collection with mutable hold headers and immutable unit-effect rows; alternatively redesign logical usage transactions with a lifecycle. | One unit-accounting storage family and fewer cross-table types. A logical usage transaction can be easier to expose than separate hold terminology. | Does not remove hold identity, source allocations, expiry or historical effects. A single overwritten status loses reserve/consume/release evidence. A logical-transaction redesign must explicitly preserve needed transition evidence and once-only counter effects; not a mechanical rename. | **Possible, but lower priority.** Typed rows mostly reduce table count, not conceptual complexity. Keep the current split unless the full unit API becomes simpler. |
| `accountInvitations` + `accountMemberships` | An account-participation row can progress invited→active, with explicit expired/revoked/left records. | Natural lifecycle for a simple invitation; may remove the accepted-membership pointer and duplicate account metadata. | Invitation may identify only an email, not a user; memberships can exist without invitations. Old revoked invitations and current membership may coexist. Token privacy, resend history, role changes and seat counting need careful typed handling. | **Credible status-based alternative, not a billing-first win.** Assess auth footprint before adopting. |
| `configOffers` + `configDiscounts` | Shared typed configuration table with `kind: offer | discount`. | Shared version/publication/policy machinery; one physical definition collection. | Offer pricing/benefits and discount reductions are different shapes and coexist. Cross-targets, kind-scoped identity/indexes and validators remain; a generic optional-field object can admit invalid combinations. | **Do not prioritize.** Share rule/revision code without forcing the entities together. |

#### Concrete evidence for the strongest candidates

- `scenario.mjs` calculates effective amounts and `sourceEntitlementIds` from
  active same-scope entitlements. `accountEffectiveAccess` owns no additional
  purchased fact. Do not replace its table with an unbounded `accounts.access[]`.
- `accountCheckoutSessions[checkout_studio]` contains account/order/operation IDs,
  quote fingerprint, state and expiry. `accountOperations[operation_checkout]`
  already has those source references and quote identity. Expiring handoff state
  must not expire the durable provider-transaction→accepted-order binding or
  turn an unknown financial outcome into failure.
- Four consumable entitlements pair with four balance examples: monthly Studio,
  purchased pack, Event Pass and Free lifetime. The paid pairs duplicate account,
  context, occurrence, scope and validity, while amount equals allowance. The Free
  pair has a different entitlement `validFrom` and balance allocation date;
  preserve that distinction, for example as an allocation timestamp, rather than
  blindly dropping all apparently duplicate fields. The explicit 1:N edge must
  change deliberately if the occurrence-owned merge is selected.
- Under native proration, a seat-only edit does not touch the AI occurrence.
  Incremental AI grants stay proportional and attributable, with existing spend
  preserved. A merged consumable record must not reset old counters or overwrite
  separately purchased/default/resource-scoped sources when a plan changes.
- `accountOrders[order_studio].promotion` and
  `accountDiscountRedemptions[redemption_intro]` repeat discount revision,
  authorization and original anchor facts. Keep one original redemption owner;
  renewal/change orders reference it rather than counting another redemption.
  Public discounts may have no account-specific permission, which is another
  reason not to require a permission row as the redemption owner.

### Pairs that should stay independently identifiable

| Records | Why a common status or parent blob is not a sufficient replacement |
| --- | --- |
| Orders / subscriptions / payments | Accepted promise, ongoing recurring state and collected-money evidence have different lifetimes. One subscription survives many renewals/changes; one-time packs have no subscription; deferred changes can share one provider payment. Keep settlement attribution explicit, not a new 1:1 assumption. |
| Commercial authorizations / redemptions | A personal permission can target an offer without any discount, can remain unclaimed/revoked, and may authorize several uses. A public code can redeem without a personal issuance. Permission and a failed/released or active claim can coexist. |
| Unit balances / transactions | Current counters and append-only effects are not sequential statuses of one row. Embedding an ever-growing transaction history in a balance is not a simplification; deriving every spend balance from all historical rows needs a bounded/indexed cost strategy. |
| Operations / audit entries / provider events | Mutable authorized intent, append-only local evidence and untrusted/unmatched incoming observations have different authority, deduplication keys and retention. An event can predate matching and a single operation has multiple events/transitions. Typed storage is possible, but never treat received data as an authorized command. |
| Email deliveries / webhook receipts | One outgoing send can receive several asynchronous receipts/replays; an unmatched receipt can exist before resolution. Frozen sent content and incoming delivery evidence are different facts. |
| Users / accounts / memberships | A shared account has several people; a person can belong to several accounts. One owner in this example does not make customer identity and workspace a 1:1 relation. |
| Business configuration / offers and discounts | Catalog revisions grow independently and are reused by many accounts. Keep bounded configuration references, not an expanding catalog array inside one environment document. |
| TableCards projects / shared account rights | Product content and its counts are in the separate Business backend. An opaque resource scope is not permission to merge those databases or store project content in shared billing records. |

### Existing duplication to remove before counting tables

The prior copy review remains useful: activation-rule versus discount claim window,
two copies of the same applied-duration rule inside an order, full order-item
arrays copied into subscriptions, and duplicate full promotion blobs. Prefer
lean current subscription configuration/source references plus one accepted
historical promise, not several mutable copies. Keep frozen advertised/accepted
evidence when it describes different moments. The extra selected-offer `lines[]`
wrapper is also a simpler-shape candidate when multi-offer orders are not needed;
it is not another collection and should not inflate a table-reduction claim.

### Alternative packages for discussion, not a plan

**A — Lean ownership, recommended starting point.** Derive effective access;
embed checkout coordination and redemption state only after their ownership/index
conditions are agreed. Retain separate source balances until occurrence identity
is explicit. Leverages existing operation/order identities; relative effort
low-to-medium. Main risk is losing unknown-outcome references or usage-limit
enforcement through careless embedding, not lack of separate table names.

**B — Source-occurrence entitlements, promising extension to A.** Consumable
entitlements own their own counters; separate unit transactions and reservations
still explain changes and work in progress. Leverages existing numeric source
grants/occurrence keys; relative effort medium. Risk is confusing an enduring
recurring promise with one actual credited occurrence or losing date/source
semantics. This is my preferred substantive merge once that identity is chosen.

**C — Few typed collections.** Combine hold/effect, invitation/member or offer/
discount variants into typed collections with explicit kind/state validation.
Relative effort medium-to-high; fewer physical tables, not necessarily fewer
concepts or simpler code. Main risks are mixed mutable/immutable authority,
nullable identity fields, query/index complexity and silently lost history.
No universal event-store or one-growing-account-document design is recommended.

Convex supports nested objects and discriminated document unions, so embedding
and typed tables are technically possible; neither dictates good boundaries.
Indexed nested-field queries can support embedded redemption lookups. Documents
and arrays are bounded, and mutations can atomically update multiple records:
merging is not required merely to make balance/reservation updates atomic.
Official references checked 2026-10-25:
[schemas/unions](https://docs.convex.dev/database/schemas#unions),
[indexes](https://docs.convex.dev/database/reading-data/indexes/),
[data limits](https://docs.convex.dev/database/types#limits),
[atomicity](https://docs.convex.dev/database/advanced/occ).
These sources establish platform primitives; the recommendations above are our
design judgments from this repository, not provider instructions or benchmarks.

No new operational actions/interfaces are added by this review. If adopted,
repeatable configuration stays in validated operator automation, essential
readback in the dashboard, and customer checkout/usage actions in product-facing
interfaces. Final structure, affected existing data and reset/migration strategy
still require scoped approval; pre-launch disposable-data reset flexibility does
not change the lifecycle/cardinality reasoning. Nothing here changes the already
selected names, promotion economics, native-change policy or deferred-payment
proof boundary. No table-count target or overall implementation approval follows.

## Accepted benefits and balance merge — 2026-10-25

**Decision accepted in conversation; no implementation or publication yet.**
Andrew explicitly asks to nail down the merge after discussing types, credits,
source identity and optional expiry. He prefers plain “benefits” to unfamiliar
“entitlements,” and names the related history `accountBenefitTransactions`.

- Combine the proposed `accountEntitlements` and `accountUnitBalances` into
  **`accountBenefits`**. One record means one actual capability allocation from
  one source/occurrence in one account/context/scope—not an enduring subscription
  template with every month's balance overwritten.
- All three behaviors remain: permission uses numeric amount > 0, capacity stores
  a limit without spending it, consumable records track credited units and use.
  The action owner counts occupied capacity: BFF seats, Business project counts.
- Core proposed fields are account/context, capability key, behavior, numeric
  amount, source order/selected benefit identity, occurrence, scope, validity and
  state. Only consumables have bounded `unitState` with `consumed`, `reserved`
  and `expired`; available is calculated, not another independent counter.
  Amount 30, consumed 3, reserved 1, expired 0 means 26 available.
- Keep each monthly allocation, one-time purchased pack, Free lifetime source,
  incremental source and resource-specific allocation independent. Preserve
  accepted native proration/round-up behavior and spending history; no refill on
  seat-only changes. Allocation timestamp may differ from benefit validity, as
  the existing Free example demonstrates; do not silently lose that fact.
- **`accountBenefitTransactions`** replaces the proposed `accountUnitTransactions`
  name. It remains immutable product-unit allocation/reservation/consumption/
  release/expiry/correction evidence, not money payments. Record each transaction
  and corresponding benefit counter effects atomically and once. Capacity and
  permissions do not get spent merely because the name covers benefits.
- `validFrom` and optional `validUntil` describe when a benefit applies. An
  example book access may have no expiry; expiring access does not delete the
  accepted order/history. Book fulfillment is a hypothetical example only,
  explicitly not new physical/digital-book product scope.

Reservations remain an independent responsibility; neither merging them with
transactions nor renaming their collection has been decided. Effective access
remains a separate **derived answer**, not another benefit. The subsequent
stored-summary decision below selects `accountBenefitSummary`; the prior
persistence/query choice is no longer an open policy question.

Reconcile the future ERD relationships to one consumable benefit/counter record
per source occurrence, and transactions/reservation allocations to that source
identity rather than two competing entitlement/balance identities. Exact field
names, validators/indexes and implementation/reset details are still to review.
No actual database, source JSON, website, provider data or running app changed
in recording this decision; no deletion or broader consolidation is authorized.

### Stored benefit summary and preferred name — 2026-10-25

Andrew points out frequent reads, including login, and favors a stored summary
rather than repeatedly calculating all source benefits. He describes it as a
cache and prefers **`accountBenefitSummary`**. Use that term instead of the older
`accountEffectiveAccess` and the unselected `accountBenefitsCache` suggestion.
This revises the earlier recommendation to initially derive access without
persistence; exact shape, indexes and refresh protocol remain to design.

The summary contains calculated current answers, not a second independently
editable source of benefits or a full copy of every source record. Scope/context
must remain explicit: account-wide and exact-resource answers cannot be merged
indiscriminately into one account-global row. Benefit changes, revocation and
time expiry must be respected; rebuildability alone is not a freshness guarantee.
Consumable spending checks/updates authoritative benefit counters atomically
with transactions, not a potentially stale summary balance. No new capacity
tracking owner, general authorization bypass or benchmark claim follows.

This records the naming preference and stored-summary direction only. The Site,
example data and real schema are unchanged; no unrelated merges are accepted.

**Workload assumption:** Andrew expects many benefit/access reads and relatively
few benefit-definition/allocation changes most of the time. Treat this as the
working reason to keep a summary, not a measured performance result. Consumable
reservation/spending can be write-heavy even when purchases and permissions
rarely change; do not assume every credit counter update must rewrite an entire
account-wide summary. Exact cached fields/invalidation still need design, and
authoritative balances remain the basis for spending.

## Checkout state on the order — 2026-10-25

**Accepted design direction; no schema or Site change yet.** After reviewing
the original short-lived `checkoutAttempts` implementation and the proposed
order/session/operation identities, Andrew rejects maintaining a separate
checkout table merely for tracking. Keep bounded current checkout/handoff
details on `accountOrders`; use the appropriate business/audit events for
historical observations rather than a standalone `accountCheckoutSessions`
tracking collection. This supersedes the earlier candidate to embed checkout
state in `accountOperations` instead. Exact fields/indexes remain to design.

An order records the accepted commercial promise. Its checkout state describes
the temporary route to pay, not a screen impression or proof of payment.
`accountOperations` still records intended actions such as preparing checkout
or requesting a refund; it is not the owner of every checkout/order lifecycle.
`accountPayments` retains distinct provider-transaction identity and outcomes.

Do not replace operational safety with analytics: preserve idempotent retries,
trusted routing, quote binding, expiry and any unresolved provider references
needed for recovery in authoritative durable records. Expiring or replacing a
checkout link does not prove that an earlier payment failed. Avoid an unbounded
embedded session history; historical tracking alone does not justify another
domain table. Business events do not authorize payment or fulfillment.

Reconcile the ERD, glossary and sample rows to this direction before planning.
The actual `checkoutAttempts` table currently serves the no-charge mock flow;
its migration/removal requires a scoped implementation plan that preserves
those contracts. Recording this decision deletes no data and changes no real
schema, provider state or published example.

**Final consolidation gate:** Andrew explicitly confirms the order/checkout
merge and requests a final review of all selected merges before planning.
Trace each removed collection back to its original intended row identity,
lifecycle, authorization, idempotency/effect claims, concurrency, expiry,
retention and recovery requirements—not just its latest display name. Identify
where each responsibility now lives, and flag any material lost requirement
that would justify revisiting a merge. Do not reopen settled preferences merely
because the older model used more tables. This check is still pending.

## Support proposals, decisions and outcomes review — 2026-10-25

**Review evolution:** the initial recommendation below preserved broad operation
audit. Andrew's subsequent operator/domain separation and audit-consolidation
decisions supersede that recommendation; evidence findings about current drafts
and scoped history remain factual. Do not restore its old table recommendation.

**Exploration requested; no additional merge accepted.** Andrew asks for a
delegated review of the simplest model connecting a support ticket, multiple
bot/human action proposals, rejection/revision/approval, execution and confirmed
outcomes. For example, two rejected refund amounts and a different final human
action must not overwrite one another or imply that all proposed refunds were
paid. Preserve what the bot originally suggested versus what actually happened
for investigation and improvement, not only aggregate statistics.

Ground the review in existing support storage: `conversations` is one thread
(kind `support` or `helper`), not one message; `conversationEntries` contains
individual messages/timeline entries, and `botRuns` identifies individual bot
runs. These are implemented in `platform/bff/service/convex/schema.ts`; the
proposed ERD's abbreviated support nodes do not replace that real model.

Compare bounded operation fields and existing support evidence with separately
linked append-only operation history. Inspect the original audit/effect-claim
responsibilities before recommending removal or reuse. Future support context
must distinguish requests, suggestions, rejected/superseded actions and verified
payments/refunds across authorized account tickets; frequency of requests alone
is not evidence that money was refunded or of abuse. Preserve scoped access,
exact approved inputs and safe retries. No new generalized bot memory, automatic
refund authority or analytics collection is approved by this request.

Astra read-only review `support_operation_history_review` completed; findings
and primary verification follow. No real schema, provider writes,
implementation or Site update is authorized by this review.

### Review findings and alternatives

The actual support system intentionally has one mutable `currentDraft` and no
draft-version archive (`docs/architecture/operator-work.md`, structured fields
and support storage section). Primary verification confirms that `createDraft`
patches that field (`platform/bff/service/convex/lib/operationsCore.ts`), support
`completeRun` keeps a pending ID instead of an immutable output entry
(`operationsState.ts`), and `saveDraft` appends a change marker rather than the
replaced text (`operations.ts`). Therefore the original bot reply can be lost
after replacement; a run reference alone cannot reconstruct it. Preserving
original proposed replies would be an explicit extension of this contract,
not an already implemented feature. The new financial operation model itself
is also proposed, not implemented.

Existing bot context is bounded to its current conversation's eligible
customer-visible messages; it does not automatically read all account tickets
or authoritative refund history. Future history access needs a scoped factual
reader, not assumptions that every internal note is already visible to the bot.

**Option A — Exact proposed actions in operations (recommended).** Approach:
one `accountOperations` row per distinct exact proposal/intended action, with
linked `operationAuditEntries` for decisions, transitions and effect evidence.
Leverages the original N09/N11 design and existing conversations/entries/runs.
Constraints: immutable action inputs, attributed decisions, safe unknown-outcome
reconciliation; no ever-growing history array. Effort medium; risk lowest of
these options, but requires retaining evidence beyond mutable current drafts.

**Option B — Typed proposals in conversation entries.** Approach: retain exact
action proposals/decisions in typed support entries and create operations only
after approval. Leverages existing append-only ticket timeline. Constraints:
exact approved identity crosses two stores; non-ticket actions still need
operations. Effort medium–high; risk is duplicated lifecycle logic and treating
discussion text as executable authority. It saves no existing table by itself.

**Option C — Reuse business events for operation audit.** Approach: extend the
existing event store with authoritative typed decisions/transitions/effect
claims. Leverages existing registered event ingestion/readback. Constraints:
trusted-writer separation, atomic effect claims, retention and recovery indexes
must all be established; current product analytics events are not this contract.
Effort high; risk is confusing telemetry or untrusted observations with authority.
One fewer collection would not remove any of those responsibilities.

### Concrete example and recommendation boundaries

One ticket requests a $100 refund. Bot proposal P1 for $100 is rejected; P2 for
$60 is superseded; a human prepares and approves P3 for $40. Keep three exact
operation identities with revision links and decision reasons, not one mutable
amount. Audit entries explain decisions and attempts. Only a verified payment
adjustment establishes the actual $40 refund; approval or an outgoing message
does not. Retrying P3 must retain its effect/adjustment identity; a timeout is
unknown, not safe evidence to issue another refund. The original state-list
example needs explicit rejection alongside supersession, failure and expiry.

Recommendation, not acceptance: preserve relevant original reply proposals as
bounded typed `conversationEntries` linked to the run/revision, keeping
`currentDraft` only as editing convenience. Financial action parameters live
once in their operation; the readable ticket timeline references them. Do not
record hidden reasoning or create separate proposal/refund/reputation tables.

A later bot should receive bounded verified facts distinguishing requests,
rejected/superseded proposals, pending effects and confirmed refunds. Scope by
verified environment/account/provider mode; do not match private histories by
email alone or reveal other members' private messages. Include coverage/time
so truncated history is not interpreted as no prior refunds. Count distinct
cases/adjustments, not revisions or repeated messages; frequency alone is not
abuse evidence. Approval is human judgment, not automatic proof of bot quality.

Operational ownership: validated operator CLI for inspect/reconcile/prepare and
bounded investigations; backoffice for readable revisions/outcomes and explicit
human decisions; product interface for requests and truthful customer-visible
outcomes. Bots read scoped facts and propose predefined actions, not execute
discretionary refunds. Execute and Send remain separate.

Material choices still needed: accept the proposed operation/audit separation
or explicitly relocate its safety responsibility; decide which original action/
reply proposals must be retained versus the current no-draft-version contract;
define permissible cross-ticket bot facts and retention/coverage. No such merge,
history-access expansion or reply archive has been accepted yet. The final
review of all accepted merges against original responsibilities remains pending.

## Operator work versus domain execution — 2026-10-25

**Accepted responsibility boundary; exact schema/names not selected.** Andrew
clarifies that the operation under discussion means operator/support work:
what action was proposed/requested, its exact parameters, decision/authority,
and current/final outcome. Support needs to know whether that action happened,
failed or remains unresolved, with references to the owning domain's records.
It does not need to own technical payment attempts or every click.

Refund execution, refundable-capacity concurrency, retries/idempotency,
provider observations, disputes and confirmed financial facts belong to the
payment area and its authoritative records/logic. Other domains likewise own
their own execution. Preserve a clear code/module boundary as well as data
ownership; this does not require a separate deployed service or a new physical
table for each concept. Support may reference a payment adjustment/execution
identity and read its truthful outcome without copying its whole technical log.

This revises the earlier broad N09 intended-workflow interpretation and the
review recommendation insofar as they put generic domain orchestration and
technical transition/effect history into the support/operator operation. It
does not remove exact proposal versions, approval binding, once-only execution,
or unresolved-result recovery; relocate these responsibilities to explicit
owners rather than dropping them. In particular, unknown is not failed and
approval is not proof money moved. Customer-initiated or automatic domain work
must not acquire a fictitious support case merely to execute safely.

At this point no decision to merge/remove `operationAuditEntries` followed; the
later accepted audit consolidation below now controls. Reassess what
operator decision evidence genuinely needs separate storage after separating
domain effects/attempts from support history. Existing business analytics events
are not automatically an authoritative financial or approval log. Exact reply
draft retention and cross-ticket bot history permissions remain separate open
choices, not implicit authorization from this boundary.

Read-only Astra follow-up requested to trace original intentions and actual
code boundaries, then recommend minimal ownership without a universal executor
or gratuitous new tables. Financial operations are still proposed; do not claim
the current no-charge implementation already meets this future separation.
No schema, provider state or Site changes made.

### Completed boundary follow-up — 2026-10-25

Astra confirms its initial recommendation retained too much of N09's broad
workflow scope. Prefer bounded decision evidence per immutable operator-action
revision and a domain execution reference; separate operator decision entries
remain an option only if distinct later decisions require them. Do not preserve
the original generic audit table unchanged just to preserve its mixed duties.
Domain adjustment status/recovery/effect evidence still needs an explicit home;
provider receipt deduplication alone does not deduplicate the resulting effect.

Actual precedents are limited but useful: `checkouts.ts` owns mock checkout
authorization/idempotency/completion without a support ticket; `unitLedger.ts`
owns unit reserve/commit/release. Approved outgoing content and `emailDeliveries`
separate decision from delivery execution, but mail attempts and reconciliation
are still mixed with conversation/bot logic in `operationsState.ts`. Existing
email delivery also requires a conversation. These facts do not establish a
finished payment-domain boundary or justify a fake ticket for automatic renewal.

At the typed handoff, trusted code validates the exact approved action, and the
domain accepts it idempotently, returning the same domain reference on retries.
Support may show a bounded observed outcome with its source/time; it does not
independently establish financial success or schedule provider retries. A new
amount requires a new proposal/decision, not reuse of the prior approved intent.

## Subscription changes, orders and benefit effects — 2026-10-25

**Active design exploration, not an accepted schema or implementation plan.**
Andrew asks to work through increases, decreases and separate credit packs while
he is away, including how the revised database drives benefit generation. He
currently favors keeping `accountDiscountRedemptions` separate because multiple
orders can continue one claim; he explicitly says the merge is not decided.

### Distinct facts and proposed responsibility ownership

| Record/responsibility | Meaning in a change | Must not mean |
| --- | --- | --- |
| `configOffers` | Immutable supported offer revision, selectable priced items and benefit definitions | Per-account subscription or current remaining credit balance |
| `accountSubscriptions` | Account's current accepted/effective recurring configuration, billing interval and bounded future target | A complete growing order/payment history or proof the next period is funded |
| `accountOrders` | One accepted initial purchase, change or renewal; frozen selected target, agreed charge/policy and effective timing | Editing the previous order, a second subscription, or instructions to issue the full target again |
| Payment-domain records | Accepted command/result, provider collection/adjustments, deferred attribution, evidence and once-only fulfillment/recovery | Support/operator execution machinery or an automatically paid state for deferred charges |
| `accountDiscountRedemptions` | One discount claim/reservation with stable identity and original duration/eligibility evidence, referenced by continuation orders | A fresh claim for every monthly bill or every added seat |
| `accountBenefits` | Actual source/occurrence/scope allocations and authoritative consumable counters | The whole current subscription configuration copied into every order's full allowance |
| `accountBenefitTransactions` | Once-only source-specific consumable accounting effects | Monetary charges or a second independently editable balance |
| `accountBenefitSummary` | Rebuildable current answers from applicable benefits | Independent grant authority or permission to spend stale credits |

Exact fields are provisional. Prefer references to immutable offer revisions and
source decisions plus the bounded accepted quantities/prices/effect evidence
needed to reconstruct the promise. Do not copy the entire offer/configuration
blob into every owner. A current subscription projection and a historical order
snapshot answer different time-based questions, but labels and redundant totals
need one clear owner. Keep complete desired recurring price distinct from
today's prorated charge, any credit, deferred amount and next renewal total.

### Working flow and invariants

1. Resolve a complete desired configuration from trusted offer definitions and
   the subscription's expected current revision. Compare registered capability
   amounts, not price alone. No-op creates no benefit effect. Preview/acceptance
   fixes the selected target, relevant prior revision, timing and pricing; later
   definition edits cannot change that accepted meaning.
2. The accepted change is a new order tied to the same subscription. The prior
   order remains historical. Pure decreases target the next renewal; ordinary
   same-interval increases retain the current anchor. Current access and a future
   request are different facts even if provider item state changes before then.
3. The payment domain owns provider execution and verifies the accepted outcome.
   Immediate collection failure does not grant an unaccepted change. Pending or
   unknown evidence is not success. A legitimate zero/credit-funded completion
   or the accepted tiny-charge deferral is not blocked merely for lack of a
   fresh positive payment. Deferred collection stays explicitly deferred, with
   attribution for its later renewal rather than a fake paid transaction now.
4. Apply **the resolved benefit effects**, not the full target as another additive
   allocation. Bind effects to stable order/item/benefit/occurrence/scope identity;
   callbacks, request retries and summary rebuilds do not generate new rights.
   Exact authoritative effect-claim storage belongs to the domain and remains
   to design under the operator/domain separation.
5. Keep the accepted commercial snapshot immutable while appending the verified
   application/outcome evidence. Current projections are guarded by expected
   revision/order; old events cannot overwrite a newer accepted configuration.
   If two changes compete, stale previews must be requoted or reconciled, not
   independently apply two deltas against the same old configuration.

The effective time is the trusted accepted/provider-confirmed change time, not
simply when a delayed webhook arrives. If completion crosses a period boundary
or differs from the quote, reconcile the actual interval before applying a
remaining-time calculation. A delayed event must not create a second allowance
in the next period.

### Capacity and permission effects versus consumable effects

For non-consumable subscription benefits, two representations remain plausible:

- **Replace the subscription-owned effective slice (preferred starting point):**
  end only the previous subscription capacity/permission allocation at cutover
  and create the resolved target amount for the remaining interval. Original
  order and amount stay historical, with attributed termination/application
  evidence. At any instant one applicable base slice contributes; other valid
  independent sources remain additive. No max operator is introduced.
- **Additive capacity increments:** retain five seats and add two. This can work
  for pure increases, but subsequent mixed reductions/plan swaps need explicit
  source selection and reduction handling; do not add a seven-seat target to
  five existing seats or introduce unexplained negative permissions.

The storage choice is not accepted yet. It must preserve sum-only applicable
sources, exact resource scope and historical provenance. Separating an original
promised validity interval from attributed early termination avoids rewriting
what the earlier order originally promised. Replacing capacity does not replace
all consumable benefits from that same subscription or touch purchased packs.

Consumable upgrade effects preserve old counters/reservations and original
expiry. If the periodic allowance increases, grant only the accepted rounded-up
proportional increment as an attributable source, not the new full monthly
allowance. A seat edit that does not change an AI allowance grants zero AI units.
At normal funded renewal, allocate the new period's full selected allowance once;
old periodic sources expire normally, while purchased packs follow their own
terms. Reservations pinned to old sources still need correct commit/release
semantics; expiry does not make them available again.

### Worked teaching fixture (not TableCards pricing or newly accepted offers)

Use UTC intervals `[start, end)` and illustrative capabilities; current Studio
still has five members and thirty monthly AI batches. Adjustable rates/bounds
and pack terms are not chosen. To demonstrate a changed allowance, this fixture
uses a configurable five-seat/ten-batch starting point, not a new public plan.

| Event | Orders/subscription | Benefit result |
| --- | --- | --- |
| November 1, period through December 1 | O1 accepts five seats and ten monthly batches; S1 current target matches | Capacity 5; consumable B1 amount 10, consumed 3, reserved 1 gives 6 available |
| November 16, halfway upgrade to seven seats and thirty batches/month | O2 accepts change on S1; billing end stays December 1; verified applicable domain outcome | Capacity target is 7, not 12. Keep B1 unchanged; B2 adds `ceil((30-10) × 15/30) = 10` batches through December 1. Available total becomes 16, not a fresh 30 |
| November 18, separately buy twenty batches | Independent one-time O3; no second subscription or change to S1's recurring target | Separate B3 amount 20; total available becomes 36 assuming no further consumption. Pack expiry/access/pricing follow its own still-unselected terms |
| November 20, request six seats next renewal; monthly batch target remains thirty | O4 records an accepted future change; S1 current remains seven, future target six | No current capacity or consumable effect; B1/B2/B3 unchanged |
| December 1, successful renewal with that future target | Renewal O5 references S1 and the accepted future request; current target becomes six | New period capacity six and full selected thirty-batch allowance once. B1/B2 no longer spendable after expiry; B3 survives unrelated renewal if valid under pack terms |

The final renewal must not fulfill O4 and O5 as two separate capacity/allowance
allocations for the same occurrence. The future request is authority for the
target; the funded renewal/accepted outcome authorizes one period's application.
Exact linking and state names are design work, not a reason to introduce another
generic agreement or support workflow. A failed renewal is not a funded period;
existing recovery/fallback policy still applies.

If O2 only adds seats and the AI allowance stays ten, there is no B2 and no reset
of B1. A replay of O2 likewise has no new effect. A later order continuing an
accepted promotion references its original redemption/anchors and records only
its own allocated saving. An independently purchased pack must pass its own
discount targets/eligibility; the existence of an active subscription promotion
does not make every pack eligible or settle the still-open cap/reuse scope.

**Independent stress-test distinction:** after O2 the recurring allowance target
is thirty but this period's credited amount is twenty (ten initial plus ten
incremental), not thirty. A subsequent increase compares the effective recurring
target, not the smaller credited amount or a future requested target. A scheduled
six-seat decrease must not make an intervening increase calculate from six while
seven is still effective; canceling that decrease back to seven grants nothing.
Primary arithmetic checks confirm the half-period increment, preserved counters
and pack total above; these are fixture calculations, not provider/DB tests.

### Material gaps identified here — subsequent decisions control

- Repeated legitimate allowance changes: rounding each increment versus
  cumulative rounding can differ. Retries must never round/grant again. Mixed
  reductions then increases also need an explicit credited-allowance baseline
  so retaining old credits does not accidentally create another full allocation.
  The later per-change decision accepts independent rounding generosity; do not
  add cumulative caps, clawbacks or anti-abuse restrictions during reconciliation.
- A pending downgrade followed by an immediate increase is settled below:
  explicitly supersede the future downgrade in the accepted upgrade confirmation.
  Never silently restore its outdated target or cancel it on mere quote preview.
- Exact decrease execution/usage-fit behavior and concurrent reservations at
  cutover need consistency with accepted restrictions; local future rights
  cannot be inferred from provider billing deferral alone.
- Payment/order attribution is not universally 1:1: deferred change amounts can
  join a renewal. The old single `accountPayments.orderId` teaching constraint
  and support-owned fulfillment references must be reconciled without counting
  the later collected change twice.
- Current `unitLedger.ts` selects one unit grant and rejects ambiguity. Multiple
  periodic/incremental/pack sources and multi-source holds therefore require real
  implementation changes, not a field rename. Source-spending priority and pack
  expiry/eligibility remain unselected TableCards terms.

No real schema, API calls, executable scenario or published Site updated here.
Older `scenario.mjs` still uses replacement subscription/full allowance expiry
and refill; it is historical, not proof of this flow. Final consolidation must
map all removed-table safety responsibilities and verify replay, stale events,
expiry, exact scope and current-versus-future state before planning.

**Independent stress test completed:** Astra confirms the separation of complete
target, actual benefit effects and current/future subscription state. Concrete
rounding counterexample at half-period: separate 10→11 and 11→12 allowances
grant one plus one under per-change ceiling, while direct 10→12 grants one.
These are different accepted changes, not an idempotency replay. The subsequent
per-change decision accepts the generosity, not cumulative rounding.
Similarly, legitimate immediate mixed down/up changes can retain earlier credits
and produce another positive increase. No high-water cap/clawback adopted.

Additional representation simplification: continuation orders point to the
original redemption; do not maintain an ever-growing `continuationOrderIds[]`
on that claim. The current teaching dataset still contains such an array, the
old separate benefit/balance/session records and a single-order payment link.
These are reconciliation targets, not new accepted tables or proof of correctness.
Only independent review and fixture arithmetic were performed; current order/
benefit flow is still recommended design awaiting the remaining choices.

## Build-wide glossary and support naming — 2026-10-25

**Historical scope addition; October 26 selects the message/config names and
bot-run merge [below](#accepted-conversation-message-lifecycle-and-config-suffix--2026-10-26).** Andrew requires a
maintained glossary in this build, with old-to-new terminology mappings and
verification that the actual affected code uses selected new names rather than
leaving old implementation names behind display-only aliases. Reconcile the
ERD/Site, examples, schema, references, API/tool contracts, tests and useful
documentation against that mapping within the build's affected scope. Clearly
distinguish historical mentions/migration mappings from stale active names;
preserve historical records rather than globally replacing old prose. This is
work for the future scoped build, not authorization to rename live schemas now.

The discussion exposed a concrete explanation gap: `conversations` and
`conversationEntries` are **two separate tables**, not a parent document with
an embedded messages field. A `conversations` row is one thread, with
`kind: support | helper`; a `conversationEntries` row is an individual message
or timeline item referring to it via `conversationId`. Therefore renaming the
shared table to `supportTickets` or `tickets` without addressing helper chats
would misdescribe its actual contents. Entries also include private notes and
status/tool evidence, not only customer messages.

Andrew suggests clearer ticket/message/action terminology, then explicitly
recalls the helper-chat use case. No exact table rename, support/helper split,
entry narrowing or operation/message 1:1 relationship is accepted. Continue the
discussion with that actual dual use visible; do not treat tentative spoken
name suggestions as an approved schema migration. The glossary must explain one
row's meaning, ownership and links in plain language, not merely expand aliases.
One ticket may have many entries and many proposed actions; several actions can
originate from one entry, and direct operator actions need not invent a ticket.

Structural name changes still require precise affected targets, compatibility/
existing-data impact and Andrew's confirmation. Current prototype/reset latitude
does not authorize deleting shared support/helper history or unrelated records.
No code, schema or published Site changed while recording this scope addition.

## Operator audit consolidation — 2026-10-25

**Accepted design direction; no real schema change.** Andrew confirms the
understanding that, after separating domain execution/retries, a standalone
operator audit table is unnecessary. Remove proposed `operationAuditEntries`
from the selected operator model, rather than retain it just to duplicate an
operation's proposal, approval and outcome. This supersedes the initial review
recommendation to keep the original mixed N09/N11 arrangement.

`accountOperations` preserves each exact proposed/requested action, its origin
(human/bot/run), optional conversation and originating-entry links, immutable
arguments/revision linkage, human decision with actor/reason/time, domain work
reference and bounded truthful outcome readback. Proposal origin, decision state
and execution outcome are different dimensions, not interchangeable statuses.
Changed intent becomes another linked proposal; rejected/superseded records do
not disappear. Exact field/state names are still to select; no exhaustive enum
or unlimited embedded transition history is approved.

Our **payment domain**, not merely the external provider, owns authoritative
payment/adjustment state, accepted-command identity, capacity commitments,
provider calls/observations, reconciliation and required recovery/effect
evidence. Existing proposed `accountPayments` adjustments and
`paymentProviderEvents` offer homes for relevant financial facts; exact storage
of remaining status/effect evidence must be reconciled explicitly. Do not imply
that every responsibility needs another table or that Paddle alone retains all
locally required evidence. Other executing domains likewise own their effects.

The final consolidation gate must trace every old N11 responsibility to its new
owner, including approval binding and once-only effect claims, before planning.
Removing the generic operator audit table must not remove those guarantees,
turn analytics events into execution authority or force domain work through
support tickets. If a material requirement cannot fit the selected model, bring
that concrete issue back rather than silently reintroducing the old collection.

No existing financial operation/audit table is implemented, so this decision is
a proposed-model removal, not a live deletion/migration. Current teaching JSON,
Site and glossary still need reconciliation, as do earlier general statements
that audit entries are the final owner of payment status/effect history.

### Requested evidence-ownership follow-up

Andrew explicitly requests a delegated read-only review of the tables/data
needed outside operator audit to preserve all removed responsibilities,
particularly in the payment domain. Astra `support_operation_history_review`
completed its review of original N11 and technical N09 duties against current domain
records: exact command acceptance, provider receipt versus once-only effects,
pending/unknown refund capacity, adjustment aliases/status/corrections, durable
recovery and fulfillment acknowledgment. Compare minimal bounded embedded
records with separate domain-owned execution/evidence records only where their
identity, lookup or retention justifies them. Do not simply rename the old
universal audit table, drop financial safeguards or introduce click tracking.
The [completed mapping](#completed-payment-evidence-ownership-review--2026-10-25)
now records the result. No schema/provider writes followed; current documentary
and teaching-copy corrections are separately authorized, not payment implementation.

## Discount redemption stays separate — 2026-10-25

**Accepted decision.** Andrew explicitly says to lock in keeping
`accountDiscountRedemptions` separate from `accountOrders`. This supersedes the
earlier embedding candidate and later tentative preference. One original claim
can be referenced by eligible subscription change/renewal orders without
creating another use or restarting the promotion. Orders refer to that identity;
do not grow an unbounded continuation-order list on the redemption.

Separate one-time packs still pass the actual promotion's targets and reuse
terms; they do not automatically inherit a subscription discount. Claim count,
applied duration and savings cap remain different rules. This storage decision
does not settle the still-open duration/cap details or approve exact fields,
indexes, implementation or provider behavior. No schema/Site changes made.

## Per-change allowance rounding — 2026-10-25

**Accepted decision.** After the explicit split-versus-combined example, Andrew
chooses the easy option: apply upward rounding independently to each genuinely
accepted periodic-allowance increase. Compute the proportional positive increase
for the remaining interval and round that change's units up once. Accept that
two half-unit increases can grant two units while one combined increase grants
one. Do not add a cumulative rounding cap or high-water allowance rule merely
to make paths yield the same total.

Retries, replayed events and repeated fulfillment of the same accepted change
are not separate increases and must return the same effect without granting
again. Use the effective recurring configuration as the comparison baseline,
not remaining credits, already credited totals or an unactivated future target.
Seat-only edits with no allowance increase still grant zero extra credits.
Preserve existing credit counters/reservations and original period expiry.

This supersedes the earlier open choice of per-change versus cumulative
rounding. It does not approve deliberate oscillation/clawback policies, a change
to decreases-at-renewal, monetary rounding or a new anti-abuse system. Mixed
immediate down/up allowance attribution and a pending downgrade followed by a
new edit must still follow an explicitly accepted effective configuration.
No schema, code or Site changes made.

## Upgrade supersedes a scheduled downgrade — 2026-10-25

**Accepted decision.** Andrew approves the explicit example: current seven seats,
five scheduled for the next renewal, then an accepted immediate upgrade to eight.
The new confirmation clearly cancels/replaces the old five-seat future request;
do not unexpectedly apply that stale downgrade at renewal. The accepted new
configuration controls subsequent renewal unless another change is accepted.

Quote preview, a bot suggestion or an unaccepted selection does not supersede
the scheduled request. Preserve the earlier request as historical evidence with
an attributed supersession link rather than deleting/rewriting it. Apply the
replacement coherently with the domain-verified upgrade outcome; a failed or
unresolved immediate update must not be mistaken for a successful eight-seat
configuration or silently erase the prior effective schedule. Guard against
stale delayed events restoring the superseded target.

This settles the pending-downgrade/intervening-upgrade choice discussed above.
It does not change pure decreases at renewal, native anchored proration,
per-change rounded-up allowance increments or independent purchased sources.
Exact state fields, transactional handoff and provider reconciliation remain
design work; no schema, code, provider state or Site changed.

Earlier open tracks for redemption storage, per-change rounding and intervening
upgrades are now settled by the October 25 decisions above. Remaining time/cap/
mock/settlement proof boundaries are classified in the reconciled register
below. Other table unions such as reservation/
transaction or invitation/membership remain weaker recommendations, not required
merges or accepted scope. Reconcile selected names/examples and original safety
responsibilities before presenting readiness for planning; do not reopen settled
decisions or require commercial launch settings as an extra design round.

**October 26 supersession:** the reservation/transaction union described as a
weaker recommendation above is now explicitly accepted and published; see the
[accepted merge](#accepted-reservation-and-transaction-merge--2026-10-26).
Invitation/membership consolidation remains unaccepted.

## Completed payment evidence ownership review — 2026-10-25

Astra's requested read-only follow-up is complete. Primary cross-checks it
against original N09/N11 and the adjustment/fulfillment contracts. No identified
requirement forces restoring `operationAuditEntries`. Its former duties map as
follows; these are conceptual owners, not newly approved table shapes:

| Responsibility | Selected/proposed owner |
| --- | --- |
| Original exact proposal, origin/run, revision link and attributed human decision | Preserved `accountOperations` revision |
| Accepted authority, immutable input fingerprint, idempotent domain-command identity and preconditions | Owning order/change or refund adjustment; customer/system authority need not invent an operator action |
| Refundable-capacity commitment before dispatch, pending/unknown work and stable local/provider-qualified adjustment alias | Payment-domain adjustment under its original payment |
| Verified safe provider receipts, deduplication and unmatched observations | `paymentProviderEvents`, independently of support or whether correlation is already known |
| Current recovery state, due work and sanitized unknown/failure evidence | Bounded domain-owned order/adjustment state; linked work only if independent lookup/lifecycle justifies it |
| Financial identity/state and confirmed corrections | Original payment/adjustment, with explicit material domain history rather than silently overwritten facts |
| Once-only local benefit effect and consumable accounting | Stable source/occurrence/effect identity on `accountBenefits`; product-unit effects in `accountBenefitTransactions` |
| Remote Business fulfillment token and acknowledgment | Domain-owned order/source fulfillment state, with receiver-side deduplication; local claim alone is not proof of remote completion |
| Support-facing result | Reference plus bounded reported outcome/time; authoritative facts remain in the domain |

Receipt identity, accepted-command identity and fulfillment-effect identity
remain separate. A refund timeout keeps its local adjustment and capacity
commitment; a later verified provider alias updates that same adjustment, not a
second refund. Another observation cannot initiate another refund or grant.
Missing webhooks still require discoverable unresolved work. Analytics/logs or
a closed ticket cannot substitute for durable financial/recovery identity.

The residual engineering choice is material **domain history**, not another
operator audit: bounded significant evidence/milestones may fit on the owner,
while genuinely growing correction/status evidence needs separately indexed
domain records and independent retention. Do not call an unlimited history
array bounded, assume embedded adjustment IDs are already globally indexed, or
require every network retry to become a record. Decide exact lookup/uniqueness/
due-work/retention shape during design with real limits, not a new broad policy
vote. Any additional structural shape still requires scoped schema review.

The actual system has no implemented real payment/subscription/provider-event
domain. Existing unit and mail records provide partial patterns only. This
review does not validate an implemented flow or authorize schema/API/Site work.

## Reconciled open questions — 2026-10-25

Andrew asks to identify only what remains genuinely undecided, after pointing
out the repeated discount-clock question. This register supersedes earlier
open lists where later accepted decisions control. It does not turn silence or
a previously asked question into approval of an unselected technical detail.

### Settled — do not ask again

- Benefit/balance merge into `accountBenefits`; product-unit history named
  `accountBenefitTransactions`; stored derived `accountBenefitSummary` favored.
- October 26: reservation headers and immutable source-effect rows share
  `accountBenefitTransactions`; no separate proposed reservation collection.
  This is accepted model consolidation, not a completed runtime migration.
- Checkout state on the order; no separate checkout-tracking collection.
- Operator decision/proposal/outcome references separated from domain execution;
  no standalone `operationAuditEntries`; preserve evidence in the correct owner.
- Separate `accountDiscountRedemptions`, one original claim shared by eligible
  continuation orders, not another redemption on every renewal/change.
- One recurring plan/account, configurable items and independent one-time packs;
  native same-subscription same-interval changes keep the anchor. Ordinary pure decreases
  wait for renewal; a newly accepted upgrade explicitly supersedes a pending
  downgrade, without silent cancellation on quote preview.
- Preserve existing periodic spending/reservations; proportional positive
  allowance increments rounded up per independently accepted change. Accept the
  resulting split-change generosity; a replay never grants again.
- Configurable discount duration, separate claim window and applied duration,
  eligible added quantities use the remaining original promotion and cap, no
  clock restart. Do not re-ask these broad questions. Tiny-charge native deferral
  and accepted tiny loss on cancellation also remain settled.
- December 3: a monetary cap is optional. When configured, eligible orders on a
  subscription redemption share it per billing period. A new period can refresh
  the cap within the original active promotion. Expect mainly one-time use, with
  no one-time-only requirement. Provider enforcement is a technical check.
- Build-wide glossary/old-to-new mapping and affected actual code reconciliation
  are in scope; the current shared conversation tables hold helper and support
  threads, so no automatic ticket-only rename or split was approved.
- October 26: retain `conversations`; use `conversationMessages` (not generic
  `messages`) for separate message rows, including planned outgoing messages
  with their bot execution state. Remove the separate proposed bot-run table.
  Shared definitions use `offerConfigs`, `discountConfigs` and
  `businessEnvironmentConfigs`; reference fields follow the selected target
  names. Do not re-ask these choices as naming or merge alternatives.

### Genuinely open policy questions, only when needed

- **Specific mock-after-paid experience:** test isolation is mandatory and
   truthful provider provenance is settled. The exact secure same-account test
  experience needs a concrete proposal for designated all-test accounts. The hosted
  no-charge checkout currently denies mock writes for accounts with provider-backed
  grants. An explicit authorized test context is a design candidate. Keep ordinary
  requests real and pin in-flight work to its original context. Protect paid
  rights, balances and reservations from simulated ones. Bring Andrew only a
  meaningful user-visible choice after working through that scenario.

### Technical completion, not a fresh broad policy interview

- Verify enforcement before offering capped discounts. The settled scope is per
  billing period for subscriptions. The reviewed Paddle API does not document
  a native capped-percentage rule. Confirm period attribution for deferred
  changes that settle with renewal. Keep unverified configurations out of offers
  and avoid turning this optional feature into a separate build requirement.
- Finish exact domain evidence/recovery storage from the completed mapping,
  payment-to-order deferred attribution, benefit source cutover, revision guards,
  reservation/expiry semantics, summary freshness and current/future state.
- Translate the configurable accepted discount promise into provider behavior.
  Calendar months versus native billing periods and exact pause/boundary rounding
  were recommended but not explicitly accepted in the original notes. Do not
  falsely label every boundary settled, yet do not re-ask the already repeated
  three-month explanation. Verify the narrow actual discrepancy and customer-
  favorable implementation first; return only a material remaining choice.
- Exact original action proposals and human decisions must remain investigable.
  Current reply drafts can be overwritten; retaining *every original reply text*
  is an additional unaccepted retention detail, not a blocker that justifies
  reopening action history or silently adding an unlimited draft archive.
  Cross-ticket bot context needs bounded authorized financial facts, not blanket
  disclosure of other people's private messages or inferred abuse labels.
- The [October 25 cleanup](#whole-model-consistency-fixes-and-private-publication--2026-10-25)
  reconciles the current glossary, sample data, native-change teaching scenarios
  and private ERD Site, with the original-responsibility review. Exact schema
  design remains separate. Historical passing tests do not prove later changes. Unproved
  provider/built-app cases remain proof tasks, not supposedly finished policy.
- Andrew approved planning on December 3. Exact field/index/schema and migration
  impact still need review and confirmation before structural changes. See the
  [implementation plan](../plans/261203-paddle-payments-tablecards-development.md) for phase gates.

### Launch settings / optional simplifications, not forced pre-plan questions

Eligible plans, campaign targeting, claim/reminder settings, recipient permission
and suppression, seat prices/bounds, pack terms, discounted fees and upgrade AI
economics, and legal/operator/domain/payout readiness remain commercial activation
requirements as applicable. Exceptional refund routes still need account-specific
verification where applicable. Invitation/membership
or offer/discount physical unions remain unaccepted alternatives; neither is a
required merge. Reservation/transaction consolidation is no longer on that list:
the [October 26 decision](#accepted-reservation-and-transaction-merge--2026-10-26)
explicitly accepts it. Do not reopen that merge or confuse it with schema approval.

## Whole-model consistency fixes and private publication — 2026-10-25

**Completed for the authorized documentation/teaching-site boundary.** Andrew
requests a fresh Astra inconsistency/gap review, then explicitly authorizes
fixing the documents and explanatory Site, including a usable glossary and
old-to-new naming convention reference. This is not approval of the complete
billing schema, implementation plan or paying-customer launch.

### Reviewed and corrected

Primary reconciles the current contract/inventory/cardinalities and canonical
TableCards product/application/roadmap explanations. A separate asset agent
repairs actual JSON/scenarios/glossary/tests, and a fresh Astra reviewer checks
the model independently, then rechecks corrections. Meaningful fixes include:

- Merged source benefits/counters and renamed product-unit transactions, stored
  derived summary, order-held checkout, removed operator audit and separate
  original discount redemption are reflected in actual teaching records.
- Native anchored changes replace the old subscription-replacement/refund/full-
  allowance example. Historical commercial snapshots remain unchanged; current
  target and today’s prorated effect are different facts. Packs, Free lifetime
  state and exact event scope remain independent.
- Source selection now checks account, context, exact registered scope, validity
  and attributed cutover; foreign/mock/future/expired/revoked sources cannot leak
  into the summary. Resource identity ignores irrelevant JSON property order.
- Actual access grants contain authoritative templates: the migration reference
  requires truthful source reconstruction from grant/bucket/reservation evidence
  before deriving summary. No invented historical payments or simple cache rename.
- Automation uses activated rule/revision authority; human issuance has optional
  operator origin. Provider observations may be unmatched. Non-stacking stays
  one accepted promotion per order/quote; combined settlement cannot discount it
  again. Cap mapping remains unproved rather than silently selected.
- Existing threads, separate message entries and bot runs are visible. The
  refund proposal chain preserves rejected/superseded/approved amounts, with only
  the approved instruction referencing the actual adjustment. Direct operator
  actions no longer point to later customer messages; multiple refund actions
  per payment have the correct cardinality. An internal note is not a fabricated
  sent reply with missing delivery evidence.
- TableCards project account/creator references use BFF public IDs in the separate
  database, and unaffected project fields reflect the actual schema excerpts.
- The glossary provides five responsibility groups, twenty terms, twenty-four
  selected collection mappings and eight explicit historical→current reference
  mappings. Old names remain reference/history only, not active ERD aliases.
  Ten stale canonical-document heading links were repaired. Running backend
  names are distinguished from future build migrations rather than falsely
  described as already changed.

### Verification and publication evidence

- `verify.mjs` / `semantic-check.mjs` pass: 24 nodes, 53 relationships, 12 fixture
  scenarios, 264 source checks, seven negative isolation cases, resource identity,
  proposal/financial-reference and causal-timeline checks. Astra independently
  checks 32 seat/promotion/snapshot combinations and finds no further material
  model defect after correction.
- Reports label fixture reducers/projections, reference checks, illustrative
  future-state objects and deferred-attribution arithmetic honestly. They do not
  prove actual refund execution, provider concurrency or a built billing adapter.
- Local browser readback passes at 390/1440 pixels: 1,896 rendered rows and
  19,656 field values match the unified source, including glossary/reference
  navigation and actual download; no script errors or page overflow.
- 280 local Markdown path/heading references checked; no remaining missing
  targets in the affected canonical documents. `git diff --check` passes.
- Owner-private [Billing Atlas](https://tablecards-billing-atlas.glassyboot10.chatgpt.site)
  version **8** deploys successfully at **2026-10-25 20:19:51 UTC**, Site source
  **`5d63e766ca362e5dccdb2d757d40684dbc22c4e8`**. Hosted 390/1440 readback confirms
  exact local/published JSON, all selected names, benefit-transaction examples,
  glossary round-trip, retired-name search and no overflow. Current audience
  still has one owner and zero external visitors; sharing is unchanged.

Evidence: [publication metadata](assets/261015-paddle-payments/interactive-erd/publication.json),
[local browser report](assets/261015-paddle-payments/interactive-erd/qa/browser-report.json),
[hosted readback](assets/261015-paddle-payments/interactive-erd/qa/reconciled-published-names-report.json),
and [source/run guide](assets/261015-paddle-payments/interactive-erd/site/README.md).
Older publications and dated reasoning remain preserved, not deleted or
misrepresented as current proof.

The [open register](#reconciled-open-questions--2026-10-25) still controls genuine
remaining choices. Fresh [Paddle documentation research](../../docs/research/261015-paddle-payments.md#discount-documentation-recheck--2026-10-25)
confirms the capped-percentage capability gap; it does not choose cap scope or
prove a custom adapter. Exact mock-after-paid journey, domain recovery/history/
indexing, source-cutover schema and implementation verification remain design
work. No real billing code/schema/data, live provider state or BFF production
deployment changed; no BFF commit/push performed. Only the independent teaching
Site source was committed/pushed by its required publication workflow.

## ERD responsibility grouping — 2026-10-26

Andrew asks for the teaching ERD to be divided by major responsibilities, as if
viewing service/module boundaries. This is a presentation of owners, not approval
to create deployed microservices or to change running schemas. Baseline remains
`33f411732739574dfd809d1f1baafeeba947359e`.

Every one of the 24 tables has exactly one owner in the unified teaching JSON:

| Responsibility | Collections |
| --- | --- |
| Identity & accounts | `configBusinessEnvironments`, `businessUsers`, `accounts`, `accountMemberships`, `accountInvitations` |
| Offers & promotions | `configOffers`, `configDiscounts`, `accountCommercialAuthorizations`, `accountDiscountRedemptions` |
| Orders & subscriptions | `accountOrders`, `accountSubscriptions` |
| Payments & providers | `accountPayments`, `paymentProviderEvents` |
| Benefits & usage | `accountBenefits`, `accountBenefitSummary`, `accountUnitReservations`, `accountBenefitTransactions` |
| Support & bots | `conversations`, `conversationEntries`, `botRuns`, `accountOperations` |
| Email delivery | `emailDeliveries`, `emailWebhookReceipts` |
| TableCards content | `tablecardsProjects` (the separate Business database's `projects`) |

These groups replace broad map lanes that previously mixed payment events,
operator work and email evidence, or placed product content beside benefits.
Provider references on an order/subscription do not transfer ownership of the
accepted commercial state into payment evidence. Configuration/account/person/
evidence badges remain a separate ownership dimension. The five glossary reading
families explain related concepts, not alternate service assignments.

The Site has eight responsibility cards, matching filter options and grouped
lanes; record details and collection glossary show the same owner. Filtering
retains relationship links to other responsibilities. Selecting an outside table
reveals its group rather than selecting a hidden node. Mobile uses compact cards
and an automatic scroll to the focused map explanation; full ownership boundaries
remain visible in that explanation. No table name, sample financial fact or
relationship cardinality changes in this update.

Clarification from the preceding discussion: reservation/history consolidation
is still a candidate, not an accepted merge. The proposed pair is
`accountUnitReservations` and `accountBenefitTransactions`. An incorrect local
reservation-only rename was reverted before publication; it was never deployed.
Do not infer approval for either rename or merge from this grouping change.

Local verification passes all eight responsibility filters, every one-owner
assignment, retained cross-boundary links/navigation and empty-search recovery
at 390/1440 pixels. Existing 12-scenario readback still compares 1,896 example
rows and 19,656 field values without script errors or page overflow. Semantic
checks remain 24 nodes/53 relationships, 264 source checks and seven negative
isolation cases; these are teaching-fixture checks, not provider execution.

Owner-private publication version **9** succeeds **2026-10-26 05:37:05 UTC**,
Site source **`56cd96316949b4f8aaa8e9c4a268069dd7eec2ac`**. The same
[Billing Atlas URL](https://tablecards-billing-atlas.glassyboot10.chatgpt.site)
and one-owner/zero-external-visitor audience are retained. See
[publication metadata](assets/261015-paddle-payments/interactive-erd/publication.json)
and [source/run guide](assets/261015-paddle-payments/interactive-erd/site/README.md).
Only the teaching Site source was committed/pushed by its publishing helper;
no BFF commit/push, application deployment, billing schema or provider write.

Hosted readback at **2026-10-26 05:37:44 UTC** passes at 390/1440 pixels:
exact hosted/local JSON, eight filters with one owner per table, retained outside
relationships, cross-boundary navigation, current names and glossary round-trip,
with no page overflow. Evidence is the current
[hosted readback report](assets/261015-paddle-payments/interactive-erd/qa/reconciled-published-names-report.json).

## Accepted reservation and transaction merge — 2026-10-26

**Accepted for the proposed ERD/examples/glossary and private teaching Site.**
Andrew explicitly confirms combining `accountUnitReservations` into
`accountBenefitTransactions`, retaining credit holds and spending history.
This supersedes the earlier “unaccepted candidate” note, not the running schema.
Baseline remains `33f411732739574dfd809d1f1baafeeba947359e`; overall schema,
migration and implementation approval are still pending.

One collection has two deliberately distinct row types:

- `recordType: reservation`: a work-hold header with initiating user, stable
  public identity, trusted environment/account/context, registered capability,
  exact scope, input-bound `workKey`, quantity, pinned source allocations,
  state and creation/update/lease-expiry timestamps.
- `recordType: effect`: immutable source-specific accounting evidence with
  `benefitId`, optional `reservationId`, kind, quantity, once-only effect key
  and timestamp. The reservation reference targets a header in the **same**
  collection, never another effect. Only effect rows enter the accounting tally.

The old hold IDs and all nine example effects survive. Three example headers
join those effects as twelve rows in one collection; there is no renamed
reservation table or hidden second active collection. The record picker labels
Hold versus Effect so a user can inspect both without confusing their lifecycles.
The proposed model now has **23 nodes / 55 typed relationships / 204 field paths
/ 74 baseline rows**. Two extra relationships make initiating person and trusted
environment explicit. Benefits & usage has three collection nodes instead of four.

Source consumable counters remain authoritative in `accountBenefits`. Hold
completion converts reserved units to consumed units, not a second debit.
Hold TTL expiry releases the reservation; it is **not** source-credit expiry.
Release must not revive an invalid source. Any eventual expired-counter adjustment
requires its own once-only source effect. Correction remains part of the accepted
accounting responsibility; its precise typed representation is future engineering
work, not silently dropped by the illustrated effect subset.

Retry identity is environment/account/workKey. User, context, capability,
quantity and exact scope are bound inputs: changing them on a retry is rejected.
Terminal retry returns the original hold and creates no additional effect.
Multi-source holds retain each allocation and source-specific effects.

### Responsibility and migration boundary

This merge remains inside Benefits & usage. Product work requests/resolves a
hold through the eventual validated Business API; it does not edit raw records.
Codex/operator CLI owns any later reviewed migration and repair; a read-oriented
dashboard can inspect holds, source effects and reported outcomes. No new web
operator controls or provider-payment responsibilities are introduced here.

No real schema/data is removed or recreated. A later migration must preserve
existing public IDs, owner, retry inputs, state and lease times, reconstruct source
allocation identity from trustworthy period/bucket evidence, and reconcile source
counters before switching readers/writers. Current terminal status alone cannot
truthfully generate missing accounting history. Required indexes/type guards,
authorization, atomic settlement and expiry recovery must be implemented and
verified later, not inferred from this Site.

### Bounded review and verification

Independent Astra reviews the real reservation schema/ledger responsibilities
and the merged teaching assets. No material blocker is found. Primary fixes the
two wording details it identified: preserve correction responsibility and describe
retry identity consistently. Pure checks cover 12 snapshots, 264 source checks,
seven existing isolation cases, three terminal outcomes/replays, eleven added
negative cases, typed self-references, input-bound retries and multi-source
settlement. Source-expired releases remain unavailable. These are single-process
teaching fixtures—not proof of production auth, database atomicity or concurrency.

The current glossary distinguishes historical/runtime names from active proposed
collections. `accountUnitReservations` may appear in the collapsed old-name and
future-migration reference because the actual backend still uses it; it is absent
from the active ERD, all actual sample rows and the downloadable proposed model.

Local browser readback passes at 390/1440 pixels: **1,896 rows / 23,616 field
values**, Hold/Effect record selection, no active old-name search result, all
eight responsibility filters, cross-boundary navigation and glossary/download
consistency; no script errors or page overflow. Owner-private Site **version 10**
publishes successfully **2026-10-26 06:08:54 UTC**, source
**`dfe2a55e3490160931b652ed34336c9b23a64759`**. Hosted readback at **06:09:24 UTC**
matches the exact local JSON and confirms the three-node Benefits & usage group,
both merged row types and absent separate reservation node at both sizes.
Audience remains one owner/zero external visitors. Evidence:
[publication metadata](assets/261015-paddle-payments/interactive-erd/publication.json),
[local browser report](assets/261015-paddle-payments/interactive-erd/qa/browser-report.json),
[hosted readback](assets/261015-paddle-payments/interactive-erd/qa/reconciled-published-names-report.json).
Only the teaching Site source is committed/pushed by its required publishing
helper; no BFF commit/push, application release, real schema/data or provider write.

## Accepted-agreement propagation audit — 2026-10-26

Andrew requests checking what was already agreed but not carried into the
brainstorm, glossary or ERD website. Scope is correcting those artifacts and
their actual example data—not approving new product rules, table alternatives,
backend implementation or provider writes. Baseline remains
`33f411732739574dfd809d1f1baafeeba947359e`; the previous published boundary is
owner-private Site version 10 with the accepted reservation merge.

Primary compares the current contract, reconciled open register and latest
decision notes with the unified teaching JSON, rendered decision summaries,
glossary mappings and example generator. Astra independently audits accepted
decision propagation; a second read-only reviewer checks naming/example data.
The 23-node/55-edge model is already aligned; the misses are stale current prose,
incomplete historical lookup and absent/ambiguous explanations, not another
unapproved merge or a reason to change running schemas.

### Checked agreements and corrections

| Accepted track | Audit disposition |
| --- | --- |
| Source benefits/counters, stored summary and typed reservation/effect union | Model/examples were aligned. Fix the current open register that still listed the reservation merge as unapproved, add it to settled decisions, update the merges card and retain a dated supersession pointer beside the old recommendation. |
| Checkout on orders, no separate operator audit, independent redemption | Already aligned across actual example rows and glossary; no further merge or universal executor added. |
| Config/account prefixes, Order/Subscription, priced items/benefits | Current names and fields were aligned. Complete historical lookup for earlier catalog/payment/provider/source/journal names; distinguish responsibility migrations from a physical rename. |
| Conversations, separate entries, bot runs and operator proposals | Already reflect both support and helper threads; no ticket-only rename, embedded messages, forced conversation parent or operation/message 1:1 introduced. |
| Native same-interval plan/quantity changes and existing billing dates | Already aligned. Explicitly teach ordinary decrease-only changes at renewal while preserving separately reviewed mandatory immediate-remedy exceptions. |
| Proportional positive allowance increments, per-change upward rounding, replay safety | Already represented by the accepted contract, card and pure fixture tests. Preserve existing counters, spend, holds and separate packs; no whole-period refill or monetary-rounding change. |
| Accepted upgrade replaces pending downgrade; quote alone does not | Already explicit in the provider-review explanation and fixture boundaries. Preserve attributed supersession rather than erasing history. |
| Tiny native deferred charges and limited cancellation loss | Add the missing dedicated decision explanation and clarify the payment glossary: accepted update activates access, provider collects the tiny amount next bill, local status remains deferred—not paid. No surcharge or bespoke debt recovery. Binding summary must allow explicitly accepted deferred/zero/credit-funded changes, not demand positive collection universally. |
| Configurable promo duration, original clock, eligible added quantities, cap and customer-favorable limitations | Fix the ambiguous promotion card and metadata to distinguish settled policy from unproved exact provider cutoff. Do not choose calendar/pause/cutoff mechanics or cap scope. Explicitly record any customer-favorable extension without restarting the clock. |
| Free fallback/lifetime use, independent one-time packs and exact Event Pass scope | Already aligned in actual sources/projections and reading families. Expand summary wording only; do not add Free to paid limits or erase pack/lifetime history. |
| No automatic deletion and shared over-seat recovery | Expand existing notes and add an explicit accepted-decision card: keep people/data, restrict ordinary use for all including owner, preserve narrow existing-power Owner/Admin recovery, restore once the account fits. This is the seat rule, not a universal product-content limit rule. |
| Business/product/platform/legal-operator distinction | Add the missing glossary definition: Business is a product/venture, TableCards the product, Tofler the platform brand, BFF internal, KooMasha Solutions sole reported legal operator in this arrangement. Exact registered wording and documents remain verification work; no new company or legal finding. |
| Configurable guarantees and required remedies | Clarify existing refund glossary explanation: preserve published accepted promises, support-requested execution and separate market/legal review. No universal guarantee duration or autonomous refund is invented. |
| Marketing-ready codes/private links, several predefined email offers, selected example 50%/three months, at-most-seven-day claim and one reminder | Already in current scope/flow/policy examples. Exact reminder lead time, send delay, permissions and real campaign activation remain launch settings. Contextual learning remains deferred; no tracking/model is activated. |
| Four public TableCards plans/prices and adjustable-seat/AI-pack examples | Existing public promises are unchanged; extra-seat prices/bounds and pack commercial terms stay explicitly fictional/unselected. No additional subscription plan, member tier or live offer is added. |
| Test isolation, provider observations and technical evidence | Existing fixture/context/type checks remain. Sandbox-only findings are not production billing proof; mock-after-paid journey, cap mapping, exact domain schema/migration and overall design approval remain open as recorded. |

The current header no longer says the published restart-policy example needs
revision. Remove the obsolete “twelfth table” note and a duplicated authoritative-
grant phrase. Historical dated diagrams/reviews/counts are preserved, not treated
as the current inventory or blindly renamed. The glossary now has **21 concepts**,
five reading families, 23 current collection mappings and **15 grouped historical
name chains**. Old names remain reference/migration material, never active aliases.

### Recheck boundary

Add assertions for the missing accepted explanations, complete historical lookup,
legal-operator definition, and exact rendered decision readback. Keep the existing
all-example/source/relationship tests and local/hosted phone/desktop checks.
Astra's narrow recheck catches three wording risks, all corrected: ordinary
decreases versus mandatory remedies; over-seat versus every capacity limit; and
verified financial outcome versus a false universal positive-cash requirement.
No new policy is selected by this audit and no provider proof is upgraded.

**Completed:** local 390/1440 checks pass, including 1,896 example rows / 23,616
field values and the new accepted-decision/historical-name assertions. The
owner-private Site **version 11** publishes successfully at **2026-10-26 06:24:56
UTC**, source **`02aafe9045b66b5cab527b06d480777d8e350369`**. Hosted readback at
**06:25:23 UTC** confirms exact data, every decision card, 21 glossary concepts,
15 historical mapping groups, eight formerly missing lookup cases, current merged
table names/types and eight responsibility filters; no overflow at either size.
Audience remains one owner/zero external visitors. Current evidence:
[publication metadata](assets/261015-paddle-payments/interactive-erd/publication.json),
[local report](assets/261015-paddle-payments/interactive-erd/qa/browser-report.json),
[hosted report](assets/261015-paddle-payments/interactive-erd/qa/reconciled-published-names-report.json).
No BFF commit/push, application deployment, runtime migration or provider write.

## Accepted conversation-message lifecycle and config suffix — 2026-10-26

**Accepted for the proposed model, example data, glossary and private teaching
Site.** Andrew explicitly requests a sub-agent to
apply these changes everywhere in the design artifacts, including reference
fields. Repository baseline remains `33f411732739574dfd809d1f1baafeeba947359e`;
the starting published teaching Site is version 11. No running backend schema,
API, provider state or customer data is changed by this documentation/Site work.
Overall design and exact migration/schema approval are still separate.

### Selected names and row identity

| Previous proposed/runtime term | Selected proposed name | Meaning and boundary |
| --- | --- | --- |
| `conversationEntries` | `conversationMessages` | Separate message rows belonging to a thread, not an embedded array and not the generic name `messages`. Customer input, intended outgoing messages and explicitly private notes/diagnostics retain their visibility and actor. |
| `botRuns` | Execution state on the intended outgoing `conversationMessages` row | Begin the planned message before text exists. Preparation, generation failure, draft and no-reply outcome can be states of this entity rather than a second run table. This does not merge an incoming customer message with the outgoing reply. |
| `configBusinessEnvironments` | `businessEnvironmentConfigs` | Shared Business-environment configuration, not account data; actual runtime currently calls this `businessEnvironments`. |
| `configOffers` | `offerConfigs` | Immutable offer revisions, with bounded priced items/benefits; no revision or selected snapshot is discarded by moving the suffix. |
| `configDiscounts` | `discountConfigs` | Immutable discount revisions/policies, distinct from account permissions and claimed redemptions. |

Shared proposed references follow their targets: `businessEnvironmentConfigId`,
`offerConfigId`, `discountConfigId`, `triggeringMessageId` and `sourceMessageId`
replace the older environment/revision/entry/run wording where those are genuine
shared-model references. A config ID still identifies the exact immutable
revision, not an editable latest-offer pointer. `conversationId` continues to
reference the whole thread. A source message is the planned outgoing proposal
that produced an action; the triggering message is the input that prompted it.
Keep real Business-owned public-ID fields and explain their cross-deployment
mapping rather than pretend that the separate TableCards schema was renamed.

`conversations` remains one row per support or helper thread. It is not renamed
to tickets. `accountOperations` retains its name and optional conversation/
message links: a direct operator action can exist outside a conversation. One
message may suggest multiple exact operations, with independent decisions and
domain outcomes. Payments owns financial execution/evidence, not these message
or operator records. `emailDeliveries` still owns actual delivery attempts and
outcome; a prepared message does not prove sending or receipt.

### Lifecycle consolidation, not lost responsibilities

Andrew's design preference is to model the **same entity at different stages**
in one table, especially invariant one-to-one lifecycles. Separate tables remain
appropriate for distinct responsibilities or independently multiple entities.
This is a preference to test against real row identity, not a rule that every
linked table must merge or that current entries/runs are universally one-to-one.

The accepted message-first alternative deliberately changes the former model:
one intended outgoing message owns its generation work. Its bounded execution
evidence retains model/configuration provenance, stable retry identity, attempts,
pending tools/resume data, safe failure facts and stale-result guards. Retries
resume that same intended message; choosing no reply is not a failed delivery.
Incoming messages and separately needed private notes/diagnostics remain their
own message rows with explicit links/visibility. No hidden reasoning is stored.

Customer-visible message **projections** still exclude internal execution,
private tool/error evidence and approval metadata. `visibility: customer` is not
permission to serialize the entire merged row. The actual helper-history route
currently returns selected message fields and a bounded active-work projection;
preserve that boundary when its storage changes. Operator-only teaching examples
can display synthetic internal fields without making them a customer API shape.

Generation state, human decision and transport/delivery state are separate
dimensions; they cannot be one ambiguous status or independent duplicated
copies. In the teaching shape, `execution.state` owns generation and
`draft.reviewState` owns draft readiness; `messageState` names the message's
lifecycle, while any delivery status is a reported view of the email domain,
not sending authority. Preserve existing retry limits rather than increase
them as a side effect of consolidation. Preserve the operator's exact
approved version and avoid stale completion overwriting a newer human draft.
Bot-first intent means humans intervene when needed, **not** new permission for
autonomous substantive support Send or financial execution. Existing explicit
approval requirements remain until separately changed.

### Current implementation and later migration

The inspected runtime still has `conversationEntries` and `botRuns` plus a
mutable conversation `currentDraft`. A helper completion creates an answer;
support completion updates a draft; failure may add an internal diagnostic;
failed helper retry reuses the run and its attempts. Thus this is not a safe
blind table rename or zip of every message/run. A future scoped migration must
preserve incoming and sent messages, unresolved/failed generation identity,
support drafts and approvers, configuration/skill provenance, tool continuation,
operator proposal sources and mail correlations. Missing historical draft text
or execution evidence must not be invented. For example, current Send creates
an immutable outgoing entry without copying the draft's source-run reference;
some old sent-message provenance cannot be recovered exactly from the remaining
rows. Never infer a missing link solely from nearby timestamps. Feedback,
attachments and mail references outside this teaching inventory also require
target-aware migration. Current-runtime documentation keeps
those actual names explicitly separated from the selected proposal.

### Reconciliation and verification boundary

The implementation agent owns the teaching data/generator/glossary/app and
pure checks. Primary owns this decision record/current contract, cross-document
consistency, private Site source/publication and actual phone/desktop readback.
Verify that retired tables are absent from active nodes, examples and downloads;
old names remain only in labeled historical/migration lookup. Check reference
targets, planned-message/no-reply/failure examples, proposal origins and unchanged
human approval boundaries. A later independent review must test lost original
responsibilities, not reopen the already accepted merge/name choices without a
concrete material problem.

Andrew also explicitly repeats the decision-management requirement: before any
future open-question summary, compare with this log and the reconciled register.
Do not ask an answered choice again because another artifact still has old prose.
Only genuinely unresolved issues or new evidence changing accepted assumptions
come back to him. The October 26 message update made no discount or mock decision.

## Optional discount cap per billing period — 2026-12-03

Andrew selects a monetary cap **per billing period** when one is configured.
The cap is optional. For a subscription, all eligible savings linked to the
same redemption in the same billing period share that maximum. The allowance
refreshes in a new billing period while the original promotion is active. The
redemption and its expiration stay the same. For example, a $20 cap used up by
renewal leaves zero savings for a seat upgrade that period. The next eligible
renewal can use up to $20 again.

For an ordinary one-time redemption, the single purchase is where the optional
maximum applies. Andrew expects that to be the most common use and explicitly
rejects a rule limiting caps to one-time offers. He prefers to avoid custom
tracking machinery for this optional feature. Use the existing discount rules,
redemption and order savings records. Exact provider enforcement still needs
verification before a capped offer is published. This discussion approves no
new table, campaign or billing implementation.

This settles the scope choice and supersedes the earlier per-order recommendation
and the intermediate suggestion of a single total across the entire promotion.

### Add-on example: limit how many units get the discount

Andrew clarifies the cost-control use case with a one-time purchase of extra
podcast generations. The business chooses to give 50% off up to ten extras in
that purchase and sells any further extras at regular price. At $4 per podcast,
a purchase of twelve would cost $28, with ten units at $2 and two at $4. A customer
can make that one-time purchase even if they also have a monthly subscription.

This example distinguishes the number of units sold at a discount, the maximum
monetary saving, and the number of times a promotion can be claimed. It also
distinguishes discounted quantity from a purchase or consumption limit. The
podcast product, quantities and prices are illustrative. The product owns the
pricing rule and determines the two quantities in its quote. The payment provider
collects the agreed total. Sharing a quantity allowance across multiple orders
would be a separate policy choice. The example itself uses a single order.

## December 3 Billing Atlas publication

[Billing Atlas](https://tablecards-billing-atlas.kabytaa.chatgpt.site) version 12
published at 07:18:14 UTC. The previous address redirects to the current one and
the Site retains one owner and zero external visitors. The published model has
22 table nodes and 58 relationships. It includes the October 26 message and
configuration decisions, the optional period cap and the one-time add-on quote.

Local 390 and 1440 pixel Chromium checks compare 1,992 rendered rows and 25,536
fields. Hosted readback at 07:19:20 UTC confirms an exact model match, all eight
responsibility groups, current decision cards and historical name lookup at both
widths. Those checks cover the teaching artifacts. The provider and schema still
have their own verification and approval gates. [Publication evidence](assets/261015-paddle-payments/interactive-erd/publication.json).

## December 3 independent consistency review

Andrew requests an independent Astra review and fixes before reviewing the full
design. Astra checks the current contract, diagram, glossary and examples. The
optional cap, one-time quote, message lifecycle and approval boundary agree
across the artifacts. The review finds no new product-policy choice. The paid-
account test purchase still needs a concrete design. Provider enforcement, exact
schema and migration retain their existing verification and approval gates.

The diagram now shows at most one latest customer message per conversation.
The Atlas shows current decisions first and keeps supporting checks and historical
provider results in an expandable section. Open work appears once, with its stage
identified. The brainstorm directs readers to one open register and marks the
October naming research as historical. The handoff points to those sources and
the publication record. The original decision history and evidence are retained.

Version 13 published at 07:24:27 UTC. Hosted readback at 07:24:48 UTC matches the
checked source and confirms the corrected diagram, decision wording, expandable
evidence and glossary at 390 and 1440 pixels. Anonymous access is denied.
[Publication evidence](assets/261015-paddle-payments/interactive-erd/publication.json).

## December 5 follow-up — One Paddle setup for future Tofler products

Andrew chose a Tofler Studio product directory under KooMasha Solutions.
Customers find the plans, terms and purchase entry on each product's own site.
Studio displays product-owned public listings, and TableCards is the current
listing. The shared checkout at `auth.tofler.app` can serve eligible products
from the same supplier. The proposed alternative was a Studio sales storefront
that starts orders for every product. Andrew preferred that each branded product
site own its buying journey. [Studio release](../plans/261205-tofler-studio-site.md#december-5-directory-and-policy-revision).

Checkout-host approval and selling-URL disclosures remain separate. A single
Paddle account and shared checkout reduce repeated integration work. The
supplier agreement still requires accurate product information and approved
selling URLs. The provider's treatment of a site that solely refers visitors
remains unverified. Andrew chose to use Paddle's published guidance for this
assessment. [Provider research](../../docs/research/261015-paddle-payments.md#december-5-multi-product-checkout-and-policies-recheck).

Publish offers through the validated operator workflow. Keep account checkout,
order verification and refunds in their existing payment area. Website review
belongs in the Paddle dashboard. Verify the default payment link against
Paddle's payment-method email flow before registering it in Live.
[Paddle default payment links](https://developer.paddle.com/build/transactions/default-payment-link/).

For the business description, KooMasha Solutions develops digitally delivered
products under the Tofler Studio brand, including web software and mobile
apps. Its current product, TableCards, turns a guest list into printable
place cards delivered as a PDF. The other product ideas discussed were internal
examples for reviewing the scope of the common policies. [Studio policies brainstorm](261205-tofler-studio-policies.md).
