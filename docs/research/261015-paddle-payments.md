# Paddle payments — needs, data and reliability research

Created: 2026-10-15
Last updated: 2026-12-06
Status: Research for a subsequent joint brainstorm; not an accepted architecture or implementation plan
Repository baseline: `33f411732739574dfd809d1f1baafeeba947359e`

## Discount documentation recheck — 2026-10-25

A focused source-collection agent and primary recheck confirm the earlier
capability boundary. This is fresh official-document verification, not an
authenticated sandbox experiment, policy selection or implemented adapter.

- The [discount request schema](https://developer.paddle.com/api-reference/discounts/create-discount/)
  offers percentage, flat and flat-per-seat reductions, product/price targeting
  and recurring billing-period counts. No maximum monetary-saving field appears
  in the reviewed schema. `custom` describes catalog treatment, not another
  discount formula. `usage_limit` is a global redemption count, with documented
  simultaneous-checkout overshoot; it is neither a per-account quota nor a cap
  on money saved. Recurring subscription renewals/changes do not consume another
  redemption. Local authorization/claim rules still need enforcement.
- The [discount guide](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/)
  documents the recurring discount applying to changes during its configured
  billing periods. Retaining an existing eligible discount on a native item
  change is the documented baseline; do not claim item edits inherently remove
  it. Replacing/reapplying it to simulate a capped percentage is a different,
  unverified integration.
- The [subscription update request](https://developer.paddle.com/api-reference/subscriptions/update-subscription/)
  accepts a discount ID and immediate/next-period application, or null removal.
  Its response exposes start/end times, but the reviewed request does not accept
  an arbitrary original start, cutoff or fractional remaining duration. Custom
  recurring prices exist; they do not establish automated capped-percentage
  recomputation or preserve a replaced promotion's clock by themselves.
- The [renewal sequence](https://developer.paddle.com/webhooks/simulator/subscription-renewed/)
  creates the recurring transaction already billed, including deferred proration
  and one-time charges. The ordinary [transaction update](https://developer.paddle.com/api-reference/transactions/update-transaction/)
  financial-edit route is for draft/ready transactions. A created webhook is
  therefore not an editable renewal-pricing hook.

Native percentage/fixed promotions are documented. An exact standalone capped
quote may be expressed as a precomputed flat amount, but a complete recurring
cap adapter across signed proration, deferred charges, quantity changes and
expiry remains unproved. Fixed discounts, bounded quantities or scheduled custom
prices are materially different promises/approaches, not silent replacements.
Absence of a documented field is not a claim that every custom approach is
impossible. The cap's per-order/period/promotion scope remains Andrew's choice
after a viable approach is established. Do not reopen the accepted no-restart
clock or invent calendar-cutoff support from read-only response fields.

## Discount capability confirmation — 2026-10-24

Andrew requests confirmation of what Paddle supports, then discussion later.
Primary checks current official request schemas and renewal behavior; independent
Astra review agrees. This is documentation research, not new sandbox proof,
approval of a cap scope, or an implemented adapter. No provider writes occur.

| Requirement | Documented support / boundary |
| --- | --- |
| Ordinary percentage, fixed amount, amount per purchased unit | Native `percentage`, `flat`, `flat_per_seat`. A per-unit discount follows quantity; it is not one saving shared across an order. |
| Introductory recurring discount | Native `recur` and `maximum_recurring_intervals`, measured in subscription billing periods. This does not by itself settle our separate calendar-month promise. |
| Codes, claim expiry, eligible catalog items | Native `code`, `expires_at`, `restrict_to` product/price IDs. `usage_limit` is a global redemption limit, not a monetary cap or a per-account counter. BFF still enforces its own eligibility/consent rules. |
| Percentage with maximum monetary saving | No such parameter in the reviewed create-discount schema. `mode: custom` changes catalog treatment, not supported discount mathematics. Do not describe the desired cap as native or proved. |
| Known standalone AI-pack quote | Create-transaction accepts an inline non-catalog `discount` or an existing `discount_id`. Computing the intended saving locally and submitting a flat amount is an adapter candidate, not evidence of automatic capped renewals. |
| Existing-subscription change | Native update accepts complete items/quantities, proration mode and a discount ID with immediate/next-period timing. Custom recurring prices also exist, but neither is a capped-percentage expression. |

Sources: [create discount](https://developer.paddle.com/api-reference/discounts/create-discount/),
[discount guide](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/),
[create transaction](https://developer.paddle.com/api-reference/transactions/create-transaction/),
[update subscription](https://developer.paddle.com/api-reference/subscriptions/update-subscription/).

**Renewal constraint:** Paddle creates the automatic renewal transaction already
`billed`, including deferred prorations and one-time charges. There is no supported
editable `transaction.created` handoff in which we can inject a freshly calculated
cap. Financial terms must already be configured before billing; receiving a
webhook is not an opportunity to rewrite a billed renewal.
[Renewal event sequence](https://developer.paddle.com/webhooks/simulator/subscription-renewed/),
[transaction lifecycle](https://developer.paddle.com/build/transactions/create-transaction/).

**Why a flat amount is not a universal replacement:** mathematically, 50% capped
at $20 saves $20 on $100 but only $10 on $20. A permanent $20 flat discount does
not express both. Prorating two capped full-period prices is also not generally
the same as applying a fresh cap to their remaining-period difference. These are
arithmetic inferences, not results of an unperformed Paddle experiment.

**Deferred settlement and credits:** under the proposed, unapproved per-local-order
scope, two change orders and a renewal may each have accepted savings while one
Paddle transaction collects them together. Do not apply one new cap to the merged
total or discount previously discounted charges again. Keep signed old-period
credits distinct from new purchases and do not also cash-refund that credited
value. The proposed payment-to-order attribution still needs reconciliation;
no table/field change is approved here.
[Preview](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/),
[proration credits](https://developer.paddle.com/changelog/2024/proration-improvements/).

**What remains unproved:** an exact capped standalone quote; an automated renewal;
an immediate prorated change; two deferred changes combined with renewal; and a
negative-credit case where the promotion ends before collection. These must retain
eligible-item allocation, currency/tax rounding, original promo timing and once-only
settlement/fulfillment. Custom flat discounts or custom recurring prices may express
some fixed configurations; they are not a verified generic solution. Research is
complete for this request; policy discussion and any new bounded provider test wait
for the next conversation. Existing teaching Site is not republished or claimed to
demonstrate these unresolved semantics.

## Latest evidence: bounded sandbox proof — 2026-10-24

**Completed, with explicit limits.** Andrew authorizes an inventory followed by
actual sandbox API/browser testing by a separate current-model agent. Four Astra
reviews and the later email-rule follow-up are synthesized in the
[brainstorm](../../.agent/brainstorms/261015-paddle-payments.md#cross-disciplinary-review-and-filtered-outcome--2026-10-24).
This proof is not product implementation, approved schema or a paying launch.
Earlier no-provider-execution statements describe the initial research checkpoint.

Start with the [15-scenario matrix and evidence](../../.agent/brainstorms/assets/261015-paddle-payments/sandbox/README.md)
and [final verdict](../../.agent/brainstorms/assets/261015-paddle-payments/sandbox/00-final-verdict.json).
Primary checks representative evidence and cleanup readback. All amounts below
are fake sandbox USD cents; no private credential is part of these artifacts.

| Material assumption | Actual result | Consequence for the proposal, not an implemented fix |
| --- | --- | --- |
| Full immediate update renews the whole plan | Seat increase bills only the changed item and keeps the anchor; combined item/date edits fail. A separate full charge plus no-bill edits retains the old native period start. | Do not implement our whole-plan renewal as a generic `full_immediately` update. |
| Paid replacement gives a strict fresh period | New payment completes before old cancellation/refund; the new native period starts at capture, with zero provider credit. | Tested candidate for the adapter; guarded local cutover/recovery and old/new provider references remain required. It does not permit two effective BFF plans. |
| A server-created transaction freezes its terms | Browser edits change quantities/amount and overwrite `custom_data` on the same transaction. | Bind transaction to immutable local order/account and validate collected facts. A signed event or returned order ID is not authorization. |
| Deferred collection defers provider configuration | `full_next_billing_period` changes item quantities immediately, with no scheduled item target. | Keep paid coverage and the accepted future configuration locally; do not copy provider items directly into current rights. |
| Refund requests are final/retry-safe | Pending approval blocks another adjustment on that transaction; sequential partials approve. References survive reason/API/list/event lookup. An extra cent after full refund is rejected. | Serialize refundable capacity; retain pending/owed states and reconcile unknown writes instead of resending. |
| Preview proves promo eligibility/exact carryover | Expired transaction creation is rejected although preview still calculates a saving; applied benefits survive claim expiry. Replacement needs explicitly derived remaining duration. | Preview is not redemption authority; preserve original promo anchors and record customer-favorable extensions. |

Four nonzero test transactions complete (6,290 cents). Three refunds totaling
3,650 cents are approved, none pending. This establishes provider refund status,
not receipt of real cash by a bank. Other evidence covers noncatalog quantities,
eligible-product discount previews, one-time purchase without subscription,
declined/3DS/captured attempts, genuine signed webhook retry/replay and separated
signed simulation traffic. Active zero-value payment-method checkout exposes no
old card/history/portal links under tested settings; BFF Admin scope and past-due
collection remain unproved.

Not established: three elapsed monthly renewals and later normal price; natural
past-due recovery; arbitrary lost-response guarantees; BFF roles/account isolation,
source credits, allowances, usage-fit concurrency and once-only fulfillment; all
cap/tax/currency/legal cases; actual 50% campaign configuration. The 30% fixture
tests mechanism, not Andrew's campaign. Replacement extends the original promo
cutoff by 702,742 ms in this minutes-apart fixture, not an approved rounding rule.

Cleanup at 12:31 UTC restores null checkout URL, revokes the created client,
disables both test destinations and cancels both test subscriptions. Temporary
routes, receiver and timer are removed/inactive. Original HTTPS routing exactly
matches the independent pre-handoff hash and the host returns HTTP 200. Only
prefixed test history/fixtures remain. The supplied sandbox key remains private,
not revoked. No live account, application, schema or production release changed.

## Change-route fee comparison — 2026-10-24

Andrew explicitly asks whether different change approaches have different fees;
the cheapest route is not automatically the chosen behavior. Official sources
are rechecked on this date. This extends commercial research, not sandbox proof,
account access or approval to change the agreed full-period-renewal rule.

Public Checkout pricing is **5% + $0.50 per transaction**, with bespoke pricing
for low-value transactions. This does not establish KooMasha Solutions' actual
rate, its applicability to renewals/one-time subscription charges, or the
sub-$10 calculation for discounted/prorated collections.
[Paddle pricing](https://www.paddle.com/pricing).

The current public MSA allows account/commercial-document fee schedules and
refund processing expenses. Its applicability to this account still needs
verification. The reconciliation documentation explicitly exposes retained
refund gateway costs; no universal numeric retained-fee formula was established.
Do not assume all original fees return, or all original fees are retained.
[Paddle MSA](https://www.paddle.com/legal/terms),
[payout reconciliation](https://developer.paddle.com/build/reports/payout-reconciliation/).

| Candidate route | New money movements at this change | Fee-comparison boundary |
| --- | --- | --- |
| Existing-subscription prorated increase, retaining renewal date | Collect the incremental amount for the remaining period | Typically smaller collection, but does not deliver our selected whole new period. A prorated negative balance may become future credit, not cash refund. |
| Existing-subscription full one-time charge plus no-bill configuration/date edits, then old-payment cash refund | One full new-period collection and one old-payment refund | The tested workaround kept the old native period start. No-bill edits are not themselves extra captures. |
| Paid replacement, then old cancellation/refund | One full new-period collection and one old-payment refund | Can have the same count/amount of new captures as the workaround. A new subscription ID does not inherently mean two new transaction fees. Replacement proved native fresh-period start. |
| Decrease at normal renewal | No immediate collection/refund; lower normal renewal charge later | Implements the accepted decrease-only timing; provider item state must not prematurely revoke current paid coverage. |

Illustrative arithmetic only: assume an old $100 month, new $140 month, exactly
half the old period remaining, public pricing, and no tax/discount/FX or special
account terms. A $20 prorated incremental collection has a $1.50 gross new-capture
fee; a full $140 collection has a $7.50 gross new-capture fee and a separate $50
unused-old-period refund. The $6 difference is **only the new-capture fee
component**, not total net cost or like-for-like coverage: the full route starts
a new month, while the incremental route keeps the old renewal date. The
same-subscription full-charge workaround and replacement both have $7.50 here
if the amount/rate is the same. Old-fee adjustments, refund expenses, FX and
actual contract terms remain unknown. No actual prices or policy change follow.

Before real economic approval, verify rate coverage by transaction type,
low-value threshold basis, partial/full-refund credits and retained amounts,
any separate refund fees, FX reversals/payout currency and frequent early-renewal
refund treatment. Review actual payout/balance movements, not sandbox amounts
or overlapping fee fields added indiscriminately. This is a bounded commercial
gate, not another billing subsystem.

Native alternatives were explained at Andrew's request without changing the
accepted rule: an existing-subscription item update can prorate the remaining
period while retaining the renewal date. Native downgrades can generate future
credit rather than automatic cash repayment; deferring collection alone did
not defer provider quantity changes in the sandbox. Current paid rights and
the requested future configuration therefore remain distinct facts.
[Update items](https://developer.paddle.com/build/subscriptions/add-remove-products-prices-addons/),
[proration](https://developer.paddle.com/concepts/subscriptions/proration/),
[credit processing](https://developer.paddle.com/changelog/2024/proration-improvements/),
[billing dates](https://developer.paddle.com/build/subscriptions/change-billing-dates/).

## Tiny prorated upgrade: native deferral versus minimum pricing — 2026-10-24

At Andrew's request, primary rechecks official Paddle documentation for the
subscription-update-compatible choice. The minimum-charge error documentation
explicitly suggests replacing an immediate proration mode with its next-period
equivalent. The proration and preview contracts say Paddle calculates the
proration now, schedules it for the next renewal and includes it in the next
transaction preview. This is documented provider behavior, not a newly executed
sandbox test.
[Minimum-charge troubleshooting](https://developer.paddle.com/errors/subscriptions/subscription_update_transaction_balance_less_than_charge_limit/),
[billing modes](https://developer.paddle.com/concepts/subscriptions/proration/),
[preview contract](https://developer.paddle.com/api-reference/subscriptions/preview-subscription-update/).

Recommended fit: retain one update workflow, normally immediate prorated
collection, with explicitly accepted native deferral when a tiny positive amount
cannot be collected. Paddle carries the charge; BFF must not independently add
or collect it again. BFF still records consent, quote/remote references, deferred
financial state and once-only access effects, and reconciles later outcomes.
No automatic full-period restart or additional minimum fee is implied. Applying
the upgrade before collection is a bounded product decision, not proof of payment.

A minimum **payable price** above the actual prorated value would be our own
pricing rule, not Paddle's collection limit, and would need explicit customer
terms/quote and separate validation. Prefer the native deferral recommendation
over introducing that extra pricing mechanism. Andrew has requested the check;
Andrew subsequently accepts native deferral, immediate upgrade and the risk of
losing those tiny amounts if the customer cancels. Do not build bespoke recovery
for those amounts; ordinary payment/operation evidence stays truthful. This does
not authorize a minimum surcharge or forgiveness of ordinary unpaid balances.

Before claiming integration proof, verify actual next invoice, successive
changes, zero/credit-covered outcomes and cancellation/pause before collection.
The preview contract can return no next transaction for a scheduled cancellation
or pause; do not promise the amount is always eventually collected. Keep tiny
payment limits separate from sub-$10 negotiated processing prices. No provider
writes, real charges, terms activation or application changes occurred here.

## 1. Purpose and evidence boundary

Andrew requested needs-first research before deciding how to build real payments,
and explicitly required idempotency. He reports that his wife's self-employed
business has created a Paddle account. This is useful progress, not verified
evidence of seller/domain approval, live API access, payout readiness or a special
fee agreement. No merchant account, identity documents or credentials were
inspected for this research. No provider configuration, payment, refund, schema,
application code or production setting was changed.

This is shared BFF payment research, using TableCards as its first concrete
caller. Its product facts remain canonical in
[TableCards Product](../../projects/tablecards/docs/product.md#offers-and-working-prices)
and [Build 4](../factory/mvp-delivery-plan.md#build-4--payments).
It does not reopen prices, approve new features or replace those sources.
The existing production checkpoint is a no-charge preview with test-user checkout,
real support email and Gemma/Jev, not real billing.

**Subsequent discussion — 2026-10-15:** the
[active brainstorm](../../.agent/brainstorms/261015-paddle-payments.md) accepts
moderately provider-neutral history and configurable combinations of one-time/
recurring charging with resource/access/time/consumable benefits across Businesses.
Included/prepaid funding for the same unit and future postpaid billing are desired
model capabilities; their policies, provider support and initial delivery remain
undecided. This updates the discussion context, not the existing
TableCards offers or this report's historical implementation snapshot. No cash
wallet or immediate implementation of all metered-billing modes is adopted.

Primary sources were checked on 2026-10-15. Two parallel researchers collected
Paddle commercial and technical evidence; an independent Astra review challenged
the repository-specific needs. Recommendations and inferred safeguards below are
ours, not promises made by Paddle. Paddle Billing documentation takes precedence
over old Paddle Classic recipes. A merchant-specific written agreement takes
precedence over illustrative fees. This report is not Israeli tax or legal advice.

### Executive findings

1. **We need payment history, not our own bank.** A durable billing journal,
   subscription state, payment-to-access evidence and reconciliation are justified.
   A general double-entry accounting engine or customer money wallet is not
   justified by today's offers.
2. **Existing AI units are not money.** Preserve their reserve/commit/release
   machinery. A failed generation releasing a batch is not a payment refund.
3. **Paddle fits the basic commercial shape:** one-time purchases and monthly
   subscriptions, with hosted checkout and much of customer billing management.
   It does not implement our event binding, project limits or retention policy.
4. **The public sub-$10 rate is not confirmed as 10%.** Paddle publishes
   5% + $0.50 and invites custom pricing for low-value transactions. Obtain the
   actual account quote for both $5 purchases and $9 renewals.
5. **Idempotency is more than webhook deduplication.** Purchase intent, outbound
   unknown outcomes, economic fulfillment and monthly allocations need separate
   safeguards. Do not assume an arbitrary `Idempotency-Key` header works.
6. **The existing mock is not almost a live billing system.** It lacks durable
   payment/subscription/refund evidence, and its clock-based renewal is explicitly
   unsuitable for real paid allowances.
7. **Several product choices genuinely need the later brainstorm:** refund/access
   consequences, overdue grace, plan-change timing and payer/ownership transitions.
   They should not be decided silently while connecting an SDK.

## 2. Our needs before looking at Paddle features

### Accepted product and authority requirements

| Need                       | Existing requirement                                                              | Payment implication                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Free                       | 25-card export, one active project, one lifetime welcome AI batch                 | No zero-dollar recurring subscription needed merely to represent Free; never reset the welcome allocation on purchase or return to Free. |
| Event Pass                 | $5 once; exactly one event for 90 days; two AI batches; premium/event artwork     | Identify the actual purchase, its event binding and expiry. No subscription renewal.                                                     |
| Planner Pro                | $9/month; 25 active projects; ten monthly AI batches                              | Maintain verified subscription/payment periods, not calendar-based refills.                                                              |
| Studio                     | $19/month; 100 active projects; five members; thirty shared monthly AI batches    | Charge quantity one for a workspace plan, not five per-seat charges. Membership and billing remain different concepts.                   |
| Account ownership          | The workspace owns access/allowance; only its Owner starts checkout               | Resolve identity/account on the server. A buyer email, Admin role or support message does not authorize financial changes.               |
| Voluntary downgrade        | Reject until usage fits the lower offer                                           | Check projects, members, pending invitations and role compatibility before requesting a plan change.                                     |
| Involuntary expiry/failure | Preserve members/data and Owner/Admin remediation access                          | A lower plan cannot be applied by deleting members or blindly reusing the voluntary downgrade setter.                                    |
| Subscription end           | Read/export for 30 days, then inaccessible for 60 more days, then warned deletion | Maintain explicit effective-end/access/retention boundaries; Paddle does not perform application retention.                              |
| Test purchases             | Designated test Owner and all-test workspace; no provider-grant overwrite         | Preserve `test_mock`; never interpret it as paid revenue or silently migrate it into a live charge.                                      |
| Provider truth             | Real paid access only from verified provider evidence                             | Checkout UI success, redirect parameters and the passing of time cannot grant or renew paid access.                                      |

These are accepted requirements, not proof of current billing implementation.
The [catalog](../../projects/tablecards/libs/core/src/catalog.ts) contains the
offers/limits; the product specification additionally requires Event Pass binding
and lifecycle behavior which the current mock does not deliver.

### Required capabilities versus optional interfaces

- **Needed for real selling:** secure checkout; payment/subscription correlation;
  verified fulfillment; renewal and failure handling; cancellation; financial
  adjustment ingestion; billing status/invoice access; reconciliation; scoped
  evidence; notices and sandbox/live separation.
- **Refund capability is needed, but a custom refund console is not automatically
  needed.** An initial human process in Paddle's dashboard can be adequate if BFF
  consumes its outcome, shows it accurately and applies the decided access policy.
  A refund button in backoffice would need its own reviewed approval/audit flow.
- **Business decisions still needed:** voluntary refund eligibility/window,
  partial refunds, access after refund/dispute, overdue grace, upgrade/downgrade
  timing, payer change and purchase overlaps. Provider support alone does not
  answer these questions.
- **Not needed for the accepted MVP:** annual offers, per-seat billing, a cash
  wallet, purchased credits, automatic top-ups, postpaid metering, usage-based
  charging, custom card collection, custom tax engine or accounting ERP.

This research does not reintroduce the deferred per-user AI-provider spending
dashboard or application budget-counter table. Financial purchase evidence is
a different requirement from measuring our model-provider costs.

## 3. Existing repository: reuse and real gaps

| Implemented record/contract                               | Reuse                                                                                            | What it does not establish                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `accounts`, `businessUsers`, memberships and auth context | Environment/account identity, Owner authority and test designation                               | The payer's legal billing identity, a Paddle customer or a paid subscription.                                             |
| `accountAccessGrants`                                     | Current provider-neutral offer/features/limits projection; `provider` source already exists      | Durable purchase history, money, subscription state or proof of a successful payment.                                     |
| `checkoutAttempts`                                        | Owner/service-authenticated, fingerprinted, locally idempotent handoff and registered return URL | A durable financial journal: attempts are short-lived and cleaned after expiry. Completion currently writes a mock grant. |
| `accountUnitBuckets` / `accountUnitReservations`          | Account-owned allocation and concurrent reserve/commit/release                                   | Currency balances, refunds, transaction fees or accounting entries.                                                       |
| `unitLedger.ts`                                           | Product-operation accounting and idempotency patterns                                            | A financial ledger despite its filename.                                                                                  |
| Operator mail/event machinery                             | Proven ingress, async processing, scoped evidence and replay patterns                            | A payment webhook route or a reason to put Paddle events in an email-specific table.                                      |
| Business catalog + BFF SDK                                | Keep TableCards product details out of generic shared code                                       | Validated sandbox/live provider-price bindings or a live Paddle adapter.                                                  |

Source: [shared data-model explanation](../architecture/shared-bff-data-model.md),
[schema](../../platform/bff/service/convex/schema.ts),
[checkout implementation](../../platform/bff/service/convex/checkouts.ts),
[access resolution](../../platform/bff/service/convex/productAccess.ts),
[unit handling](../../platform/bff/service/convex/unitLedger.ts).

Two concrete gaps are easy to underestimate:

- **One grant is not a purchase history.** Current access is an overwritten account
  projection. Event Pass checkout has no event/project reference, and its fixed
  allocation key cannot distinguish separate paid events or repeat purchases.
  One-active-project enforcement is not purchase-to-event binding.
- **Mock renewal is deliberately simulated.** `resolveUnitGrantPeriod` advances a
  monthly anchor using the current clock. Real paid allocations must instead be
  tied to an evidenced, qualified provider period, without that automatic refill.
  Merely writing `source: provider` does not add the missing behavior.

There is also a policy gap: current seat/role setters correctly reject incompatible
voluntary reductions. An involuntary restricted account needs a state separate
from that setter, preserving its members and remediation capabilities.

The [historical credits idea](../architecture/future-ideas.md#usage-based-billing-and-account-credits)
remains deferred. Recording real purchases now does not adopt its wallet,
metering or top-up proposals.

## 4. Fees, taxes and cash flow

### Public pricing versus a merchant-specific quote

Paddle's current public standard is **5% + $0.50 per checkout transaction**.
Its FAQ directs products below $10 to bespoke pricing; it does not publish an
automatic universal 10% rate. Andrew's understanding may match a quote Paddle
will offer, but it is not yet a verified term for this account.
[Official pricing](https://www.paddle.com/pricing).

Illustrative USD calculations, with no tax, discount, FX, refund or payout cost:

| Offer / charge             | Standard fee | Net after that fee | Effective fee | Hypothetical approved 10%-only fee/net |
| -------------------------- | -----------: | -----------------: | ------------: | -------------------------------------- |
| $5 Event Pass              |        $0.75 |              $4.25 |        15.00% | $0.50 / $4.50                          |
| $9 Planner monthly payment |        $0.95 |              $8.05 |        10.56% | $0.90 / $8.10                          |
| $19 Studio monthly payment |        $1.45 |             $17.55 |         7.63% | Not assumed to qualify                 |

The hypothetical saving is $0.25 at $5 and $0.05 at $9. These are our arithmetic,
not a Paddle quote or profit forecast; hosting, AI, support, tax/accounting and
refund exposure remain outside these net figures. Fees recur on each paid renewal.

The MSA permits alternative account/email/commercial-document pricing, including
later changes. Its additional-service schedule also distinguishes Checkout
Recovery from ordinary processing. Do not confuse that service's 10% fee with a
microtransaction quote or enable optional recovery services without reviewing
their terms. [MSA §3](https://www.paddle.com/legal/terms).

### Tax and currency change the economics

Fees are not necessarily calculated only on our advertised pretax amount.
Paddle documents a fee component attributable to transaction tax. Example:
if $5 is tax-exclusive and illustrative tax is 20%, the buyer pays $6; applying
5% + $0.50 gives $0.80, leaving $4.20 after $1 tax, before other deductions.
This is a numeric scenario, not advice to apply a 20% tax rate.
[Adjustment fee explanation](https://developer.paddle.com/webhooks/adjustments/adjustment-updated/).

A $9 advertised price can cross $10 after tax. Ask whether a special rate's
threshold uses product price, discounted subtotal or tax-inclusive transaction
total, and how mixed carts, prorations and currencies are treated. Do not hardcode
our own guess into entitlement logic or customer price disclosures.

Current contract sale-to-balance FX margins vary by currency: 2% for
USD/EUR/GBP, 2.5% for CZK/DKK/NOK/THB and 3% for others when conversion is needed.
These are different from payout conversion and bank charges.
[MSA §7](https://www.paddle.com/legal/terms). USD pricing does not prove that an
Israeli bank will receive dollars without conversion or transfer charges.

### Refunds and disputes are not free by assumption

Paddle exposes retained gateway fees on adjustments; the full original fee must
not be assumed recoverable. This research did not establish a universal numeric
retained-fee formula or additional-refund-fee rate for this account. Confirm full,
partial, tax-only and FX treatment in writing.
[Retained-fee change](https://developer.paddle.com/changelog/2025/retained-fees-payout-totals/).

Its current Billing help lists a chargeback/pre-chargeback fee of 20 USD/GBP/EUR
or 40 CAD/AUD, depending on currency, alongside disputed funds. Winning a dispute
restores recovered funds, not that fee. Its automated defense process currently
does not accept extra seller evidence. This risk can outweigh many small
transaction-fee savings; clear naming/support and prompt issue handling matter.
[Chargebacks](https://www.paddle.com/help/manage/risk-prevention/understanding-chargebacks-with-paddle).

### Payout is not the same as a paid transaction

Paddle's published minimum payout threshold is $100/€100/£100. Below-threshold
balances carry forward. It forms monthly payouts on the first and sends them by
the fifteenth; bank arrival may take additional working days. A customer can be
paid and entitled while the seller has not yet received a payout.
[Payout timing](https://www.paddle.com/help/manage/get-paid/when-and-how-do-i-get-paid).

International SWIFT can cost $/€/£15, with possible bank charges; a different
payout currency may add up to 1.5% conversion. Confirm the exact Israeli bank or
Payoneer route, supported currency and threshold rather than assuming a free US
bank-transfer route.
[Payout fees](https://www.paddle.com/help/manage/get-paid/is-there-a-fee-taken-for-payouts),
[available payout currencies](https://www.paddle.com/help/manage/get-paid/can-i-be-paid-in-my-local-currency).

## 5. Do we need a ledger?

The word covers three different things:

| Meaning                                            | Needed?                     | Why                                                                                                                    |
| -------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Product-unit ledger                                | Already implemented; retain | Stops concurrent AI operations overspending included batches. Its amounts are batches, not dollars.                    |
| Durable billing journal and current projections    | Recommended minimum         | Explains purchases, paid periods, adjustments, fulfillment and discrepancies even when mutable current access changes. |
| Double-entry general ledger / customer cash wallet | Not justified for this MVP  | We do not hold/spend customer cash, sell fungible credits, split marketplace payouts or promise an accounting system.  |

Paddle remains authoritative for its transactions, taxes and settlement. BFF
remains authoritative for our workspace access, product allocations and evidence
that we applied a provider fact. An append-only record of meaningful financial
facts, with updateable subscription/access projections, is not a claim to have
implemented double-entry bookkeeping or full event sourcing.

### Credible alternatives for the later brainstorm

| Option                                       | Reuses                                                       | Benefit                                                         | Constraint / risk                                                                                                                                | Relative effort |
| -------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| A. Provider-led, minimal local billing cache | Paddle dashboard/reports + existing access                   | Least local financial duplication                               | Still needs durable ingress, fulfillment and intent deduplication. Weak local history and API dependence make debugging/refunds/recovery harder. | Lower           |
| B. Durable journal + bounded projections     | Existing grants/units, generic BFF workflows, Paddle reports | Auditable and reconcilable without building accounting software | More retained concepts and explicit state transitions; data minimization and reconciliation are essential.                                       | Medium          |
| C. Full accounting/credit platform           | Could project existing usage into a much broader system      | Useful only for a future actual wallet/complex financial caller | Large new scope, reconciliation burden and regulatory/accounting assumptions; no present product requirement.                                    | High            |

**Research recommendation: B**, with no automatic adoption of a table count,
schema or refund policy. Use provider reports for settlement and accountant
exports rather than replicating Paddle's accounting engine. Financial records
and raw webhook payloads need different retention policies; an audit journal is
not permission to keep all personal data forever.

## 6. Data we would need to understand and manage

These are **conceptual records and candidate fields, not approved tables or an
ERD/migration proposal**. Several concepts may share a table or remain native
provider/report data after planning. Provider IDs are references, not authority.

| Concept                               | Important data                                                                                                                                                                    | Purpose / ownership                                                                                                                                  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seller connection and catalog binding | Connection/seller reference, sandbox/live, Business environment, internal offer/revision, product/price IDs, currency, recurrence, quantity bounds and tax mode                   | Shared BFF validates provider bindings; Business supplies offer meaning and presentation. Credentials stay in native secrets.                        |
| Billing relationship                  | Workspace/environment, Paddle customer, authorized billing controller, minimal payer/contact references, ownership-change history                                                 | Do not identify an account by purchaser email or equate payer with every current Owner.                                                              |
| Durable purchase/action intent        | Local ID, scope, action kind, actor, target, request fingerprint, idempotency key, claim/fencing state, provider reference, result/unknown/failure, timestamps, approval evidence | Explains what we intended and whether a remote operation may already have happened. Survives the temporary checkout handoff.                         |
| Transaction and relevant line facts   | `txn_`, customer/subscription, offer/price/item IDs, quantity, origin, status, billing period, amount/currency, tax/discount, completed time, available provider fee/net evidence | Money and purchase attribution; preserve original facts and subsequent adjustments. No PAN/CVC/card credentials.                                     |
| Subscription projection               | `sub_`, account/connection, status, current items, current period, next billing, scheduled change, latest entity ordering evidence                                                | Current commercial state, distinct from payment and application access. Preserve effective end dates even when provider current period becomes null. |
| Purchase/period fulfillment evidence  | Transaction/line or subscription-period identity, grant/policy revision, allocation key, effective interval, applied/reversed/exception state                                     | Proves a payment's product effect was applied once; supports a rebuilt access projection without replenishing spent units.                           |
| Adjustments / disputes                | `adj_`, original transaction/items, action/type, amount/currency/tax-only flag, approval/status progression and reason                                                            | Full/partial refund, credit, warning, chargeback and reversal are not interchangeable.                                                               |
| Verified webhook inbox                | Connection/mode, `event_id`, `notification_id`, event/entity/time, digest or protected bounded payload, received/processed state, attempts/error                                  | Durable acceptance, deduplication and recovery; redact payloads/logs and define cleanup.                                                             |
| Reconciliation evidence               | Scoped cursor/window, last completed scan, counts/totals, discrepancy references, recovery result                                                                                 | Detects missing or inconsistent facts; not just a cron that silently overwrites state.                                                               |
| Settlement/report reference           | Remittance/report identity, period, currencies, protected export reference and checks                                                                                             | Supports accountant/payout reconciliation. A full locally mirrored payout subsystem is not automatically necessary.                                  |
| Notice/agreement evidence             | Applicable document/version, acceptance scope/time and actor where required                                                                                                       | Design with actual checkout/legal requirements; Google sign-in is not purchase agreement.                                                            |
| Business resource binding             | Generic purchase/grant public reference linked to TableCards event/project locally                                                                                                | TableCards owns event content; shared BFF need not contain TableCards-specific project fields or guest data.                                         |

For backoffice reporting, distinguish real collected amounts, refunds, tax/fees,
seller net and cash actually paid out. One-time Event Pass sales and test mocks are
not recurring revenue. Any MRR/customer-count display needs a stated definition
for overdue, canceled and trial states, not a sum of all current offer prices.

Use exact minor-unit integers/validated integer strings plus ISO currency, not
floating-point dollars. Keep transaction, balance and payout currencies separate.
Unknown provider fees remain unknown until supplied/reconciled; an estimate is
not an invoice fact. Do not total different currencies as if they were USD.
Paddle models amounts/related identities in its
[transaction API](https://developer.paddle.com/api-reference/transactions/create-transaction/).

An original completed transaction can stay completed after a refund. Store
adjustment facts rather than rewriting history into a fabricated `refunded`
transaction state. Paddle's
[adjustment guide](https://developer.paddle.com/build/transactions/create-transaction-adjustments/)
explains this separate relationship.

### Relationship sketch, not a proposed schema

```text
Business environment + workspace
  |-- billing relationship --> Paddle customer
  |-- purchase intent -------> Paddle transaction --> adjustment(s)
  |-- subscription ----------> paid period / qualifying transaction(s)
  |                                  |
  |                          once-only fulfillment evidence
  |                                  |
  +----------------------> effective product access + unit allocation
                                     |
                          Business-owned event/resource binding

Verified provider events feed reconciliation and these projections;
browser callbacks do not create paid grants.
```

### Payer and portal privacy

One login may own several workspaces; one workspace can change Owner. Reusing
one Paddle customer across unrelated workspaces/Businesses can expose the wrong
invoice history through a portal session. Keep a workspace-scoped **BFF billing
relationship**, but do not equate it with a separate Paddle customer: Paddle
requires unique customer emails and reuses the existing customer at checkout.
We cannot solve isolation by creating another customer with the same email.
[Customer mapping](https://developer.paddle.com/build/customers/create-update-customers/),
[duplicate-email error](https://developer.paddle.com/errors/customers/customer_already_exists/).
Several workspace relationships may therefore map to one Paddle customer; changing
that customer's email is not a private change to just one of those workspaces.

Portal subscription deep links are conveniences, not proven tenant-isolation
boundaries. `subscription_ids` selects generated links; do not assume it hides
all other customer history. Generate fresh authorized sessions, never store or
log their bearer URLs. Ownership transfer must not silently change the original
payer's legal details, reveal their history or promise their card can be charged
by the new Owner. This is a real design decision because ownership transfer
already exists. [Portal session contract](https://developer.paddle.com/api-reference/customer-portals/create-customer-portal-session/).

Candidate approaches include customer-wide portal access only for a separately
proven payer with authority over all exposed billing, or narrower BFF-managed
billing actions/views with explicitly verified provider behavior. Ask Paddle
whether a sufficiently restricted portal is available. Neither fake email aliases
nor separate seller accounts are an approved workaround. Even before checkout,
a duplicate-email response's customer ID must not be treated as permission to
retrieve or expose that customer's other records.

## 7. Idempotency and ordering — a first-class requirement

**Goal:** repeated requests and deliveries do not create a second financial
action or product grant for the same intended operation. This is not a promise
that an external service can execute exactly once under all network failures.

### Paddle's actual API limitation

The specific SDK documentation says arbitrary operations do not support
client-supplied idempotency keys, and a timed-out create may already exist.
Its introductory overview makes a conflicting general reference to keys.
Use the specific API/SDK contract; no supported universal header was established.
[SDK retry guidance](https://developer.paddle.com/sdks/libraries/),
[contradictory overview](https://developer.paddle.com/get-started/how-paddle-works/).

Consequently, local idempotency can stop our duplicate intentions, but a lease
expiring cannot prove an in-flight Paddle call failed. A second worker must not
blindly resend an unknown create/refund after a restart. Reconcile or hold for
operator resolution; availability is less important than duplicate charges.

| Layer                            | Deduplication / consistency identity                                                            | Required behavior                                                                                                                                   |
| -------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repeated Buy / browser retry     | Environment + account + stable intent key + canonical request fingerprint                       | Same request returns existing state; changed payload with the same key conflicts. Do not generate a fresh key for every automatic retry.            |
| Different tabs / checkout starts | Account + commercial target / outstanding operation policy                                      | Separate keys must not accidentally create parallel subscriptions for one intended plan; a genuine later Event Pass remains a new purchase.         |
| Outbound create/change/refund    | Persisted action tied to intent or target, serialized claim/fencing state                       | Record before external work. Preserve response/provider ID. `unknown` is separate from failed. Local atomicity does not include Paddle.             |
| Webhook delivery/replay          | Provider connection + mode + `event_id`                                                         | Persist verified work and deduplicate; notification ID is delivery evidence, not the economic identity.                                             |
| Applying one purchase            | Connection + transaction/line + semantic fulfillment identity                                   | Paid/completed/subscription events cannot each allocate the same purchase. All writers, including reconciliation, share the same effect guard.      |
| Monthly allocation               | Subscription + relevant paid billing interval + unit type, with qualifying transaction evidence | One allowance per period. Duplicate events, plan refresh, payment recovery and resuming the same period cannot grant it again.                      |
| Upgrade / period changes         | Explicit target revision and defined allocation rule                                            | A proration invoice is not automatically a complete new monthly allowance. Mid-cycle consumed units cannot be forgotten.                            |
| Refund / dispute consequence     | Adjustment ID + status transition + original purchase/effect                                    | Pending and approved events cannot apply the same refund twice; a later valid reversal is a distinct effect.                                        |
| Cross-service fulfillment        | Stable operation/effect reference across BFF and the Business backend                           | Resource binding or other Business-owned work must also be repeatable and reconcilable; separate Convex deployments are not one atomic transaction. |
| Current entity snapshot          | Per-entity provider ordering evidence and conflict reconciliation                               | Old state cannot overwrite new state. Equal timestamps or ambiguity need a defined tie/reconcile rule, not arrival order.                           |

Paddle distinguishes events from notifications and delivers at least once,
potentially out of order. A replay can have a new notification ID for the same
event. [Event model](https://developer.paddle.com/webhooks/about/how-webhooks-work/),
[notification replay](https://developer.paddle.com/api-reference/notifications/replay-notification/).

**Critical distinction:** an old subscription snapshot may be stale, but an older
completed transaction may still be an unseen real payment. Do not discard every
older event using one global timestamp. Record its economic fact, then calculate
the correct current entitlement; a late payment for an expired period must not
create a fresh current-month allowance.

### Recovering an unknown outcome

Where a provider ID is known, read that entity and its relevant adjustments.
When a transaction-create response was lost, Paddle supports paginated filtering
by customer, creation/update time and origin, but no documented `custom_data`
query filter. Search an overlapping bounded window, inspect returned intent
metadata and exact items locally, and follow all pages. An empty immediate
response does not establish that an in-flight create never happened.
[List transactions](https://developer.paddle.com/api-reference/transactions/list-transactions/),
[list adjustments](https://developer.paddle.com/api-reference/adjustments/list-adjustments/).

Locally persist intent → remote-call claim → known result or unknown outcome.
Reconciliation resolves the latter before another financial attempt. A webhook
arriving before our create response must be retained for correlation, not lost or
granted to an account based only on unverified browser metadata. Concurrent
entity changes can also produce Paddle's
[`concurrent_modification`](https://developer.paddle.com/errors/shared/concurrent_modification/)
error; that does not replace local serialization.

Convex mutations make local reads/writes atomic. External HTTP work runs in
actions, where a lost response and remote side effect remain possible. Capture
intent transactionally, perform the external action and apply its verified
result through guarded mutations. Do not describe this as a distributed
transaction. [Convex actions](https://docs.convex.dev/functions/actions).

## 8. Mapping the lifecycle to Paddle

### Checkout and catalog

An uncomplicated candidate is three products with USD prices: 500 minor units
one-time, 900 monthly and 1900 monthly, quantity one. Free can remain local.
Price IDs and legal/product tax categorization are environment-specific
configuration; card limits and five-seat rights stay our product rules.
[Products and prices](https://developer.paddle.com/build/products/create-products-prices/).

Prefer a server-owned transaction tied to the frozen purchase intent and allowlisted
price/quantity, handed to checkout by transaction ID. A default payment page and
approved live domains are prerequisites. Opening checkout and returning from it
are not payment evidence.
[Pass a transaction to checkout](https://developer.paddle.com/build/transactions/pass-transaction-checkout/),
[default payment link](https://developer.paddle.com/build/transactions/default-payment-link/).

Use `custom_data` only for small non-secret references, not guest lists, credentials
or authority claims. Paddle.js can also supply custom data; the presence of a
valid Paddle signature does not prove those fields came from BFF. Resolve the
stored intent/transaction/customer/catalog binding, not email or metadata alone.
Initial transaction metadata can propagate into its subscription and later
transactions. [Custom data](https://developer.paddle.com/build/transactions/custom-data/).

### Money, subscription state and product access are separate

- `transaction.paid` is evidence of captured funds before all internal processing;
  `transaction.completed` includes finished processing. Using completed facts for
  our durable fulfillment is a reasonable simplifying recommendation, not a claim
  that paid means unpaid. [Paid/completed distinction](https://developer.paddle.com/changelog/2023/transaction-paid-event-status/).
- Subscription events describe commercial state and plan changes. They do not
  by themselves prove a new paid allocation. Paddle's sample access policy grants
  access during `past_due`; that is guidance, not TableCards' decided grace policy.
  [Provisioning guidance](https://developer.paddle.com/build/subscriptions/provision-access-webhooks/).
- Not every completed transaction is a renewal. Origins distinguish initial sales,
  recurring renewals, subscription updates and payment-method changes; some
  payment-method maintenance is zero-value. Qualify transaction purpose and period
  before allocating. [Payment-method updates](https://developer.paddle.com/build/subscriptions/update-payment-details/).

These three axes should remain independent: money collected, subscription state
and our product permissions. Reconciliation must use the same guarded fulfillment
rules as live webhooks, not a separate shortcut that can allocate again.

### Cancellation, overdue payment and retention

Period-end cancellation is scheduled while the current subscription can remain
active; cancellation is not a refund. Canceled subscriptions cannot simply be
reinstated. Returning may create a new subscription. Preserve paid access through
the relevant boundary rather than revoking at the cancellation click.
[Cancel subscriptions](https://developer.paddle.com/build/subscriptions/cancel-subscriptions/).

Paddle's current default live payment recovery can retry up to seven times over
30 days and cancel after exhaustion. Sandbox does not reproduce actual automatic
recovery. Do not invent a second independent payment-retry engine or assume
Retain is required for any retry. How TableCards restricts access and allowances
during arrears still needs a product decision.
[Default recovery](https://developer.paddle.com/changelog/2025/default-dunning-payment-recovery/).

The accepted 30-day read/export plus 60-day inaccessible retention needs explicit
clocks, warning evidence and safe restoration on returning payment. It must be
reconciled with overdue grace, refund/dispute policy and legal financial retention.
Never delete workspace members to downgrade. Keep account/billing remediation
reachable even when ordinary product operations are restricted.

The inaccessible phase must be enforced on backend reads/downloads as well as
buttons. Existing TableCards project reads currently check membership rather
than a real commercial lifecycle. Future deletion work must recheck current
entitlement/version immediately before removing data, so an old scheduled job
cannot delete a renewed or recovered account.
[Current project queries](../../projects/tablecards/backend/convex/projects.ts).

**Cancellation must not be trapped by the usage-fit rule for voluntary downgrade.**
A customer with five Studio members must still be able to stop future billing.
The resulting expired account can be restricted while retaining those members;
it need not become an immediately valid one-member Planner account.

### Upgrades, downgrades and the portal mismatch

Paddle's update API can replace subscription items with a chosen proration mode;
preview the actual immediate/next bill. `prorated_next_billing_period` postpones
the billing adjustment, not necessarily the plan's effective change. A genuine
end-of-period downgrade needs its own explicit effective-time design.
[Plan changes](https://developer.paddle.com/build/subscriptions/replace-products-prices-upgrade-downgrade/),
[proration](https://developer.paddle.com/concepts/subscriptions/proration/).

Default `on_payment_failure: prevent_change` and the alternative `apply_change`
have different consequences: an applied upgrade can exist with an unpaid update
transaction. Do not equate active subscription with payment for every upgrade.
[Failure behavior](https://developer.paddle.com/changelog/2023/payment-failure-behavior-update-subscription/).

Portal upgrades/downgrades are currently early access. Both change the plan
immediately; downgrade proration is billed next period. Those capabilities do not
prove a pre-change BFF hook that can enforce project/member-fit constraints.
Recommendation: use hosted invoice/payment-method/cancellation flows where safe,
but keep plan changes behind our validated workflow unless the exact configured
portal can meet our rules. Do not expose a portal change flow and try to fix a
forbidden downgrade by silently charging/upgrading back afterward.
[Portal plan changes](https://developer.paddle.com/build/subscriptions/customer-portal-upgrades-downgrades/).

General guides and endpoint-specific restrictions occasionally differ, including
pending scheduled changes. Check the exact allowed operation during later sandbox
verification; do not encode a blanket guide assumption.
[Scheduled-change API restriction](https://developer.paddle.com/errors/subscriptions/subscription_invalid_billing_mode_for_scheduled_change/).

## 9. Refunds, credits, chargebacks and application rights

Paddle supports full/partial adjustments and an approval lifecycle. A successful
create response may mean pending approval, not a completed refund. Partial
refunds identify original line items; credits against eligible invoices differ
from returning captured money. While an applicable refund is pending, another
adjustment can be blocked. Track authoritative outcome, not the button click.
[Create adjustment](https://developer.paddle.com/api-reference/adjustments/create-adjustment/).

| Provider fact                    | Meaning for our design                                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Requested / pending refund       | Preserve the request and show pending. Decide any temporary restriction explicitly; do not state the customer has been paid back. |
| Rejected refund                  | A failed request is not a settled reversal or automatic access removal.                                                           |
| Approved full refund             | Record financial effect; determine the specific purchase/period rights to revoke without deleting unrelated entitlements/data.    |
| Approved partial goodwill refund | A monetary adjustment need not remove the whole plan or an arbitrary fraction of projects/AI.                                     |
| Tax-only refund                  | Changes tax, not necessarily product consideration; do not revoke product access automatically.                                   |
| Chargeback / warning             | Treat as provider-originated even if no operator clicked Refund; follow the chosen risk/access policy.                            |
| Chargeback reversal              | Record restored funds; do not restore an independently canceled subscription or refill consumed units blindly.                    |

Approval/review updates and fee/tax fields are documented in
[`adjustment.updated`](https://developer.paddle.com/webhooks/adjustments/adjustment-updated/).
The original transaction and adjustment are separate, so polling only transaction
status is insufficient to detect refunds.

Refund and cancellation need independent treatment: do not infer that issuing
one universally performs the other. Confirm the actual subscription state and
apply our decided action. Already downloaded PDFs cannot be recalled; consumed
AI costs are not undone by refunding money. Keep consumption history and make
any future allowance/access change explicit.

Paddle can also initiate certain refunds under its seller agreement, including
its discretionary purchase/renewal window. An app-only approval policy cannot
prevent all provider-side adjustments.
[MSA §10](https://www.paddle.com/legal/terms). Our published refund wording must
fit provider terms and applicable law; neither an AI agent nor this report supplies
legal clearance.

## 10. Ingress, reconciliation and evidence quality

Verify `Paddle-Signature` using the **unmodified raw body**, the destination's
secret and timestamp validation before parsing/accepting work. Delivery signature
time is different from historical event time. Do not disable signature freshness
to make an old payload fixture pass.
[Signature verification](https://developer.paddle.com/webhooks/about/signature-verification/).

Paddle expects HTTP 200 within five seconds and documents live retries over three
days, with shorter sandbox behavior. Persist verified pending work durably before
acknowledging; do heavier provider calls/fulfillment asynchronously. If storage
fails, do not falsely acknowledge. Unknown/foreign bindings need a safe bounded
quarantine/recovery outcome, not a paid grant or accidental cross-Business copy.
[Delivery handling](https://developer.paddle.com/webhooks/about/respond-to-webhooks/).

Recommended reconciliation is scoped and bounded: recent/changed transactions,
subscriptions and adjustments with pagination, overlapping windows, stable effect
keys and visible discrepancy records. API failures must remain visible, not
silently interpreted as unpaid. Retain local known-good access/evidence subject
to explicit validity boundaries; do not grant indefinite access or mass-revoke
customers on a transient API outage.

Event/notification history is time-limited; list-events documents a 90-day
window. We cannot rely on Paddle replay forever as our only fulfillment history.
[List events](https://developer.paddle.com/api-reference/events/list-events/).

Payout reconciliation is a separate financial check: compare the report's balance
currency movements with the remittance, including refunds, tax, retained fees,
FX and other payout adjustments. Transaction-currency totals do not necessarily
sum to the actual payout. Export protected evidence for the accountant, not a
new custom general ledger by default.
[Payout reconciliation](https://developer.paddle.com/build/reports/payout-reconciliation/).

## 11. Shared code, Business content and operating interfaces

| Owner / interface               | Responsibilities proposed for discussion                                                                                                                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Shared BFF                      | Provider adapter, verified events, intent/action reliability, customer/account mapping, generic subscription/payment evidence, access/unit projection and permission checks. No TableCards-specific product constants in shared executable code. |
| Business code / registered data | Offer definitions, pricing presentation, product limits, branded notices, product resource/event association and pre-downgrade compatibility facts.                                                                                              |
| Validated Codex/operator CLI    | Repeatable catalog/webhook configuration, previews, scoped diagnostics, reconciliation and replay/recovery commands. Financial mutations need explicit operation authority and audit, not just possession of a deploy key.                       |
| Read-oriented backoffice        | Joined customer/account billing state, actual versus simulated revenue, purchase/refund timeline, pending/unknown operations and discrepancies. Human refund/remediation controls only if separately accepted and secured.                       |
| Customer product UI             | Choose offer and eligible account/resource, display real payable price/recurrence/tax context, clear pending/failure states, see current access and billing entry points. Owner financial actions remain distinct from Admin remediation access. |
| Paddle-hosted UI                | Card entry, authentication/payment methods, invoice access and suitable subscription management, subject to account/portal scope and our policy constraints.                                                                                     |
| Accountant / legal owner        | Seller bookkeeping, document/retention requirements and applicable commercial/consumer decisions; not delegated to an application ledger.                                                                                                        |

No support bot refund tool is implied. The existing support workflow can later
receive bounded billing context and suggest responses; today's mock/access facts
are not verified payment evidence. Financial action needs a separate
human-authorized workflow. BFF service credentials, customer sessions and operator
authority remain separate.

For one legal seller, Paddle allows several products/websites but uses common
seller-facing/descriptor settings. Multiple BFF Businesses do not automatically
become independent legal sellers or separately branded Paddle accounts. Keep the
provider connection explicitly scoped and confirm each brand/domain arrangement.
[Multiple websites/accounts](https://www.paddle.com/help/start/set-up-paddle/can-i-have-multiple-paddle-accounts).

### December 5 multi-product checkout and policies recheck

Paddle's published guidance calls for review of each host that launches
checkout. Its default payment link also serves payment-method update emails.
The shared BFF purchase flow uses a signed handoff, so verify the actual
email-linked entry before registering a Live default. Its implemented Live
provider routing was scoped to TableCards at this checkpoint.
[Domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification),
[default payment links](https://developer.paddle.com/build/transactions/default-payment-link/).

The supplier agreement separately covers registered selling URLs, accuracy of
the product information, and authority to supply each product. The classification
of a branded site that solely links to a shared checkout remains unverified.
The product-site purchase decision is recorded in the
[December 5 follow-up](../../.agent/brainstorms/261015-paddle-payments.md#december-5-follow-up--one-paddle-setup-for-future-tofler-products).
[Supplier agreement, sections 9–11](https://www.paddle.com/legal/terms),
[multiple products and websites](https://www.paddle.com/help/start/set-up-paddle/can-i-have-multiple-paddle-accounts).

The December 5 readback found Live onboarding in progress with zero checkout
domains and no default payment link. The subsequent Studio and TableCards
release made the publisher identity and Terms, Privacy and Refunds links
publicly discoverable. The observed onboarding state belongs to that readback.
[Studio delivery evidence](../../.agent/plans/261205-tofler-studio-site.md#december-5-directory-and-policy-revision).

## 12. Approval, testing, rollout and information still needed

### Seller/account prerequisites, not assumptions

Israel is not on Paddle's published unsupported supplier-country list. Sole
traders can use its identity/domain verification path; this does not prove this
particular business is approved. Do not request private identity/bank documents
in chat or repository files.
[Supplier countries](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle),
[account verification](https://www.paddle.com/help/start/account-verification/what-is-account-verification).

Live checkout domains need review. The page hosting shared checkout may be
`auth.tofler.app` as well as the Business origin, depending on the eventual
integration; confirm the actual approved origins/default payment link rather
than approving only a guessed domain. Site product/pricing, identity and policy
information must match the real seller and software.
[Domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification).

Paddle handles relevant customer sales-tax collection/remittance as MoR, not
every obligation of the seller. Its seller agreement expressly retains local
supplier accounting/document responsibilities. Her accountant must determine
Israeli treatment and documentation; reverse invoices are evidence, not a blanket
tax exemption. [Seller statements](https://www.paddle.com/help/manage/get-paid/what-statements-will-i-receive),
[reverse invoices](https://www.paddle.com/help/manage/get-paid/do-i-need-to-invoice-paddle-for-my-payout).

### Sandbox, mock and live are three different lanes

- Keep existing test-user mock checkout explicit and isolated from real revenue.
- Paddle sandbox has separate data/credentials and test payments. Different
  approval/retry behavior and no real automatic recovery mean it cannot prove
  every live lifecycle. [Sandbox](https://developer.paddle.com/sdks/sandbox/).
- Signed simulator events can exercise delivery/handlers without changing actual
  provider billing data. Do not let simulation-only traffic grant production
  access; use platform-only live notification destinations. A simulated success
  is not a paid transaction. [Simulator](https://developer.paddle.com/webhooks/simulator/test-webhooks/).
- Live smoke would require an explicitly authorized real charge and any refund,
  approved seller/domain, protected credentials and agreement on nonrecoverable
  fees. None is authorized or performed by this research.

### Evidence the eventual implementation should prove

This is a risk/test inventory, not an implementation sequence:

| Group                   | Important cases                                                                                                                                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purchase authority      | Wrong user/account/Business; non-Owner; modified price, quantity, return URL, currency or metadata; expired/replayed session.                                                                                        |
| Idempotency             | Repeat Buy; two tabs with different keys; same key/different payload; crash before/after provider success; lost create/refund response; webhook before response; worker/lease race; replay with new notification ID. |
| Paid effects            | Paid and completed plus subscription events allocate once; delayed historic payment is recorded but cannot refill the current period; zero-value payment-method transaction grants nothing.                          |
| Subscription lifecycle  | Paid renewal, failed renewal, late recovery, scheduled/effective cancellation, return after cancellation, pause/resume if supported, stale/equal-time state events.                                                  |
| Plan changes            | Same/different plan, insufficient seats/projects/roles, cancellation with excess usage, unpaid proration, consumed AI and mid-period upgrades, change near renewal.                                                  |
| Event Pass              | Specific event binding; repeated purchase distinct from replay; unavailable/deleted event at completion; 90-day expiry; pass/subscription coexistence; refund tied to the right purchase.                            |
| Adjustments             | Full/partial/tax-only refund; pending/rejected/approved; repeated events; duplicate refund operation; provider-issued dispute/warning; reversal after independent cancellation.                                      |
| Isolation and migration | Sandbox event against live; foreign price/customer; cross-Business portal history; Owner transfer; old mock/default grants; test user never overwrites paid access; no synthetic payment truth.                      |
| Recovery / retention    | Missing webhook, pagination, provider outage, restore/replay after backup, discrepancies older than provider event history, refund evidence surviving product-content deletion.                                      |
| Customer experience     | Mobile checkout/return, closed checkout versus paid-but-syncing, pending refund, clear next charge/cancellation, billing access while restricted, duplicate-click prevention without trapping recovery.              |

Existing test grants must not be charged or recast as verified paid purchases.
Likewise, an actual payment after local checkout expiry or initiating-Owner change
must remain recorded against its original workspace for explicit fulfillment or
reconciliation; it cannot simply disappear as an expired attempt. New financial
actions still require current authority.
New paid grants should reference actual completed provider evidence; historical
usage and default lifetime allocations remain spent. The exact migration of
legacy `development_mock`/`test_mock` access is a later explicit rollout decision,
not permission to delete or grandfather every account indefinitely. Financial
records, product content and authentication records need distinct retention rules.

The existing stack ADR calls for production backup/recovery suitability before
meaningful payment state, or an explicit accepted alternative. Reconciliation
with Paddle helps but does not recover missing local event binding, consent or
once-only fulfillment evidence by itself.
[Stack decision](../architecture/adr/0001-convex-first-bff-stack.md).

### Written questions for Paddle

These are research follow-ups, not messages sent to Paddle or Nirvana tasks:

1. Is this exact Israeli sole-proprietor account enabled for live selling and
   payouts, and what remains for TableCards/domain approval?
2. Will $5 one-time and $9 recurring payments receive **10% with no $0.50**?
   Does that cover renewals, tax-inclusive totals crossing $10, discounts,
   currencies, prorations and exactly $10? What applies to $19 and rate changes?
3. Which original/refund/FX fees are retained for full, partial and tax-only
   refunds? What applies when Paddle initiates the refund?
4. Which payout currency/route, threshold and bank/SWIFT/conversion costs apply
   to her actual Israeli receiving account? Which supplier documents are supplied?
5. Can the same seller serve the intended BFF Business brands and checkout domains
   with suitable legal names/descriptors and isolated customer billing history?
6. Which portal plan-change features are enabled, can incompatible changes be
   prevented before application, and what is the supported payer/ownership-change
   model? Confirm current API idempotency/recovery guarantees if they differ from
   the specific SDK documentation.

### Agenda for our later brainstorm — not decisions made here

1. Agree the smallest billing journal/projections and provider/account boundary;
   no full accounting ledger unless a concrete requirement justifies it.
2. Set Event Pass binding/start/overlap behavior and the paid-period AI rules.
3. Set refunds/disputes, overdue grace, access restoration and retention clocks.
4. Set upgrade/downgrade timing and which hosted portal flows are safe.
5. Decide payer/Owner transfer behavior and initial refund-operation placement.
6. Review a concrete schema/migration proposal only after those choices, then
   separately authorize implementation planning.

## 13. Current conclusion

Paddle remains a plausible provider for the accepted offers, and the new account
removes the earlier assumption that none exists. It does not remove commercial
confirmation or the engineering work. The recommended discussion baseline is
Paddle-hosted payment handling, shared BFF durable billing/effect evidence and
existing product-unit machinery, with Business-owned rules and resource binding.

The strongest reliability requirement is not “add a webhook and an idempotency
key.” It is: **know which operation and economic fact happened, apply its product
effect once, preserve uncertainty honestly, and reconcile the provider and our
own state without charging again or losing legitimate access.**

## 14. Refund policy follow-up — 2026-10-19

Andrew requests U.S.-focused practice/legal research for subscriptions, digital
purchases and physical goods, then chooses Business-specific refund policies.
Q07 is accepted at that ownership level; no global window is selected. This
follow-up uses official legal/regulator and merchant sources checked on
2026-10-19. It is a scoped comparison, not legal advice, a 50-state/global survey
or a statistical claim about what most merchants do. Launch wording and actual
customer/product classifications still need qualified review.

### 14.1. What fourteen days does and does not mean

A fourteen-day promise generally concerns requesting cancellation/refund within
that window, not a guaranteed refund beginning after two weeks. Separate
eligibility, stopping future renewal, reversing a payment, returning a physical
item and refund settlement time. A guarantee can be processed manually: operator
review need not mean that an eligible promised refund becomes discretionary.
Country/state, consumer versus business buyer, initial purchase versus renewal,
goods versus services/content and actual delivery/use can change the result.

### 14.2. United States: no universal online fourteen-day guarantee

The federal Cooling-Off Rule covers certain off-premises sales and excludes
transactions completed entirely online, by mail or telephone. It does not supply
a general fourteen-day change-of-mind right for online purchases.
[FTC cooling-off guidance](https://consumer.ftc.gov/articles/buyers-remorse-ftcs-cooling-rule-may-help).

For covered online negative-option transactions, ROSCA requires material-term
disclosure, express informed consent and a simple way to stop recurring charges.
That is not a universal refund of already-paid or unused subscription time.
[15 USC 8403](https://uscode.house.gov/view.xhtml?edition=prelim&num=0&req=granuleid%3AUSC-prelim-title15-section8403).

State rules also matter. California explains disclosure duties for restrictive
retail return policies and a possible thirty-day remedy when required disclosure
is missing; this is not an unconditional thirty-day SaaS refund rule. New York
expressly covers online merchandise refund-policy disclosure and a conditional
default remedy for nondisclosure. Do not generalize either to every product or
state. [California AG](https://www.oag.ca.gov/consumers/general/refunds),
[New York GBL 218-a](https://www.nysenate.gov/legislation/laws/GBS/218-A).

Defects, unauthorized charges and non-delivery are separate from buyer's remorse.
The FTC merchandise rule addresses shipping promises, delay consent and refunds
for unshipped goods; services are not simply subject to the same shipping rules.
Warranty remedies may involve repair/replacement rather than an immediate full
refund. [FTC merchandise guide](https://www.ftc.gov/business-guidance/resources/business-guide-ftcs-mail-internet-or-telephone-order-merchandise-rule),
[FTC warranties](https://consumer.ftc.gov/articles/warranties).

Currentness warning: the broad 2024 FTC click-to-cancel amendments were vacated
in 2025 and the prior rule restored in February 2026. The 2026 new rulemaking
is not an effective replacement. Other applicable laws remain relevant.
[October 2026 FTC notice](https://www.govinfo.gov/content/pkg/FR-2026-10-14/html/2026-20971.htm),
[March 2026 ANPRM](https://www.govinfo.gov/content/pkg/FR-2026-03-13/html/2026-04952.htm).

### 14.3. Actual merchant examples: policies differ by product

These illustrate available commercial approaches, not an industry-average policy.

| Category/example                                    | Verified published approach                                                                                                                                                 | Design lesson                                                             |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Adobe U.S. Creative Cloud individual month-to-month | Full refund when canceled within fourteen days of initial order; after that, the payment is ordinarily non-refundable and access continues through the month.               | Initial purchase and renewals need not have the same guarantee.           |
| Netflix cancellation                                | Stop renewal and retain access until the paid billing period ends.                                                                                                          | Cancellation alone need not immediately end paid access.                  |
| Steam games/software                                | Standard offer combines a fourteen-day request window with under two hours' play; its renewable-subscription policy instead uses a forty-eight-hour unused-cycle condition. | Product/time/use conditions can differ even inside one merchant.          |
| Apple U.S. physical products                        | Generally fourteen calendar days from receipt, with exclusions and return conditions.                                                                                       | A physical return window may begin at delivery, not payment.              |
| Target physical merchandise                         | Most unopened new Target-sold items have ninety days; most Target Plus partner items have thirty; category exceptions apply.                                                | A universal physical-goods duration cannot be inferred from one retailer. |

Sources: [Adobe U.S. terms](https://www.adobe.com/legal/subscription-terms.html),
[Netflix cancellation](https://help.netflix.com/en/node/407),
[Steam refunds](https://store.steampowered.com/steam_refunds/?l=english),
[Apple U.S. returns](https://www.apple.com/shop/help/returns_refund),
[Target returns](https://www.target.com/help/articles/returns-exchanges/returns).

### 14.4. EU/UK contrast: consumer rights and exceptions

EU distance-sale consumer withdrawal generally gives fourteen days: physical
goods from delivery, services from agreement. Personalized goods and specified
other categories can be excluded. Immediate digital-content supply can lose
withdrawal rights only with the required express agreement/acknowledgment; merely
calling a product digital or letting someone log in is not proof. Services begun
at the consumer's express request can instead require proportionate payment.
Classification and required disclosure/consent evidence matter.
[EU returns](https://europa.eu/youreurope/citizens/consumers/shopping/returns/index_en.htm),
[EU distance-selling obligations](https://europa.eu/youreurope/business/selling-in-eu/selling-goods-services/ecommerce-distance-selling/index_en.htm).

UK Consumer Contracts Regulations similarly distinguish goods, services and
non-tangible digital content, with information, express-request/consent and
acknowledgment conditions. Defective/nonconforming digital supply has separate
remedies; a valid change-of-mind waiver is not a general defect waiver.
[UK CCR 2013](https://www.legislation.gov.uk/uksi/2013/3134),
[UK digital-content remedies](https://www.legislation.gov.uk/ukpga/2015/15/section/42),
[EU digital-contract remedies](https://commission.europa.eu/topics/business-and-industry/contract-rules/digital-contracts/digital-contract-rules_en).

Do not present the UK's new subscription regime as already effective on this
research date. The August 2026 government announcement plans commencement in
January 2027, superseding an earlier spring-2027 estimate. Recheck enactment and
commencement before launch, not just a news date.
[UK implementation announcement](https://www.gov.uk/government/news/pm-starts-roll-out-of-everyday-fixes-on-the-cost-of-living-ending-rip-off-discounts-and-subscription-traps),
[DMCC Act](https://www.legislation.gov.uk/ukpga/2024/13).

### 14.5. Paddle constraints are not another Business-policy vote

Paddle's current policy does not globally guarantee every fourteen-day request:
its discretionary window is explicitly not guaranteed. Mandatory rights and
stronger supplier promises can prevail; provider country policies must be treated
as contractual evidence, not a substitute for checking local law.
[Paddle refund policy](https://www.paddle.com/legal/refund-policy).

As reseller, Paddle retains authority to issue qualifying refunds and requires
supplier-agreed transaction refunds to go through Paddle, not independent cash
repayment by the supplier. BFF cannot veto those provider-issued facts, but must
verify/correlate them and apply declared product effects. This does not make
every provider refund automatic or immediately settled at the bank.
[MSA section 10](https://www.paddle.com/legal/terms),
[adjustment states](https://developer.paddle.com/api-reference/adjustments/create-adjustment/).

Paddle expressly excludes physical products or products requiring physical
delivery. Those are valid general-business examples for our research, not
products we can silently sell through this integration. A physical-goods caller
would need a different eligible provider and separate fulfillment scope.
[Paddle AUP explanation](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle).

### 14.6. Accepted direction versus work still open

Andrew chooses a published policy per Business/offer rather than a global BFF
guarantee or blanket case-by-case default. Shared machinery needs a clear policy
version and factual evidence sufficient for the supported product/jurisdiction:
which purchase/period/items, actual paid amount, delivery/use, eligible customer
and applicable terms. Guarantees, required refunds and discretionary goodwill
must remain distinguishable even if an operator handles all initial requests.

Account exceptions cannot remove mandatory rights or stronger promises already
made. Unclear cases need qualified/operator review, not an AI legal verdict.
Exact windows, consumer wording, store-specific consent flows and initial modes
remain unselected. No legal rules engine, physical fulfillment, schema or billing
implementation is approved. Q08 still asks what a verified refund does to its
original benefits; Q09 handles operator execution. Six decisions remained open
at that 2026-10-19 discussion point; the live register is in the brainstorm.

## 15. Owner, billing and payer patterns — 2026-10-20

Andrew questions whether a separate payer/Owner workflow is needed initially
and asks how real applications behave. Two researchers collected official
workspace/developer-app documentation; the primary agent checked key claims
and Shopify, Spotify and Paddle sources. This is a representative comparison,
not evidence of what most applications do or legal advice about card consent.

### 15.1. Three concepts, not necessarily three roles

- **Billing authority:** the authenticated person allowed to manage an account's
  subscription/payment settings. It can use an existing Owner role.
- **Billing contact and invoice identity:** an email recipient and the invoiced
  person/company. These are data, not automatically login permissions.
- **Payment method and transaction payer:** provider-held payment details and
  historical payment facts. Their existence does not require a separately
  invited, independently authorized payer user in our app.

An Owner may arrange an authorized company payment without becoming the named
company/cardholder. None of the reviewed sources proves a universal requirement
that the logged-in Owner personally own the card. Conversely, ownership transfer
does not prove that old payment details were removed or new consent was obtained.

### 15.2. Documented examples

| Application            | Billing authority/contact pattern                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Transfer or scope caveat                                                                                                                                                                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slack self-service     | Workspace Owners and the member who upgraded manage billing. Additional billing contacts receive billing mail but cannot edit settings. [Billing](https://slack.com/help/articles/218915087-Manage-your-Slack-plan-and-billing-details).                                                                                                                                                                                                                                                                                                             | Its transfer guide recommends checking billing accuracy with the new Primary Owner; it does not promise automatic card removal. [Transfer](https://slack.com/help/articles/204401633-Transfer-ownership-of-a-workspace-or-org).                                                                                        |
| Notion                 | Workspace owners manage plans/billing; payment details are edited in billing settings. No mandatory independent payer login is established by these pages. [Billing](https://www.notion.com/help/billing), [payment methods](https://www.notion.com/help/payment-methods).                                                                                                                                                                                                                                                                           | The reviewed documentation does not establish a card-handover policy on Owner changes. Do not infer one or assume a billing email always receives invoices.                                                                                                                                                            |
| GitHub organizations   | Owners can handle billing, with optional separate Billing Managers who can manage payments/receipts without repository access. [Billing Managers](https://docs.github.com/en/organizations/managing-peoples-access-to-your-organization-with-roles/adding-a-billing-manager-to-your-organization).                                                                                                                                                                                                                                                   | Leaving/transferring ownership does not update the stored billing information; the new Owner or Billing Manager must address the old payment details. [Transfer](https://docs.github.com/en/organizations/managing-organization-settings/transferring-organization-ownership).                                         |
| Vercel teams           | Owners handle billing; an additional Billing role is available. Invoice recipient email is separately configurable. [Roles](https://vercel.com/docs/rbac/access-roles), [billing FAQ](https://vercel.com/docs/plans/pro-plan/billing).                                                                                                                                                                                                                                                                                                               | The Billing role is not simply a private external payer: it includes read-only project access. The reviewed transfer guidance does not promise automatic payment replacement.                                                                                                                                          |
| Trello                 | In workspace billing, workspace admins manage cards; the separate receipt contact need not be a member. Centralized billing instead uses Billing Admins, not every Workspace Admin. [Workspace billing](https://support.atlassian.com/trello/docs/how-billing-works-with-trello-premium-and-standard/), [contacts](https://support.atlassian.com/trello/docs/invoices-and-receipts-for-your-trello-subscription/), [centralized billing](https://support.atlassian.com/trello/docs/how-centralized-billing-works-with-trello-premium-and-standard/). | Different billing experiences must not be generalized into one permission rule.                                                                                                                                                                                                                                        |
| Shopify                | Owner authority and delegated finance permissions coexist; billing details/payment methods are managed as account settings. [Permissions](https://help.shopify.com/en/manual/your-account/staff-accounts/staff-permissions/staff-permissions-descriptions).                                                                                                                                                                                                                                                                                          | Its ownership-transfer checklist explicitly includes updating billing to the new owner's details. Store payout/bank transfer requirements are commerce-specific, not generic BFF requirements. [Transfer checklist](https://help.shopify.com/en/manual/your-account/manage-orgs-and-stores/change-transfer-ownership). |
| Spotify Premium Family | The plan manager is charged; other members are not. This illustrates a simpler manager-funded shared subscription. [Payments](https://support.spotify.com/us/article/payments-for-family-plan/).                                                                                                                                                                                                                                                                                                                                                     | It is not a business-workspace billing model and does not establish cardholder-identity checks or BFF ownership-transfer behavior.                                                                                                                                                                                     |

### 15.3. Research recommendation and subsequent Q10 decision

**Decision follow-up — 2026-10-20:** Andrew accepts the simple model below and
unchanged billing on ownership transfer with a clear warning, not mandatory card
review. He adds a narrow Admin ability to set a replacement payment method
without seeing existing card details. This does not add full billing/portal access
or a new role, and is not implemented yet. The
[brainstorm](../../.agent/brainstorms/261015-paddle-payments.md) owns the accepted
functional contract; provider-scoped exposure and past-due collection still need
verification. The following comparison-era reasoning is preserved as context.

Start with the existing account Owner managing its billing; do not introduce a
separate payer login, Billing Manager role or third-party sponsorship workflow
merely to store payment/contact details. Allow appropriate billing email/company
information as configuration/data, with provider-managed payment entry. Keep
our provider-neutral financial history and original customer/payment references;
this is distinct from maintaining an active payer permission role.

The existing BFF account has exactly one Owner, optional Admins and Members.
Owner controls checkout and protected ownership transfer. The comparison does
not approve multiple Owners, Admin billing powers or a new role. Sources:
[auth ADR](../architecture/adr/0004-business-customer-auth-and-accounts.md#accounts-and-policy),
[current roles](../../projects/tablecards/docs/product.md#teams).

Refinement after Andrew's request not to overengineer: add a clear transfer
confirmation that the account's billing/payment method continues unchanged,
not a mandatory card review, new-card form or billing-handover wizard. Update
or arrange replacement only where needed; preserve historical payment identity
rather than rewriting old purchases. A
company retaining the same authorized payment method and an unrelated new owner
replacing a personal card need not have identical flows. Exact keep/replace and
consent handling remains to agree/verify; do not promise mandatory card replacement
on every transfer or assume that an existing card can always continue charging.
Keep an operator-assisted recovery path for the former payer if needed.

Simpler app roles do not remove Paddle privacy constraints. Its authenticated
portal session is created for a customer and can expose history, payments and
subscriptions. `subscription_ids` generates deep links, not a documented
workspace-isolation guarantee. Check actual authorized scope before handing a
new Owner a portal session; never mutate shared customer details to fix one
account transfer blindly. [Portal session contract](https://developer.paddle.com/api-reference/customer-portals/create-customer-portal-session/).

This replaces the earlier recommendation to support an independent payer/Owner
workflow initially with a simpler Owner-managed approach, while preserving factual
payment provenance. Optional delegated billing can be added when a real Business
needs it. Q10 was Open at the research-recommendation stage; the later acceptance
above leaves three decisions open. No structural schema change, code, provider
action or implementation plan is approved.

### 15.4. Payment-update mechanics checked 2026-10-20

Paddle supports updating payment details for an existing automatically-collected
active subscription through Checkout; its guide describes a zero-value update
transaction with no charge due. For a past-due subscription, the update flow can
instead collect the overdue renewal, so never promise that every payment-update
journey is free of a charge. The updated method is used for future renewals.
[Payment-update guide](https://developer.paddle.com/build/subscriptions/update-payment-details/).

This is an optional payment-management capability, not proof that changing BFF
Owner changes Paddle's customer, payment authority, recipient email or financial
agreement. A same-company account handover can keep the existing billing setup
without a new payer role. Exact authorized account-scoped implementation still
needs provider verification; no customer-wide portal access is implied.

### 15.5. No-card-data BFF boundary — 2026-10-20 clarification

Andrew wants no card information in BFF, not an Owner-visible card store with
Admin restrictions. Paddle-controlled Checkout captures payment details;
our components launch that flow rather than rendering their own card inputs.
[Paddle overlay Checkout](https://developer.paddle.com/build/checkout/build-overlay-checkout/).
Keep required transaction/subscription references, amounts and verified financial
state, not card numbers/security codes/expiry or last-four/brand summaries.

Do not confuse this deliberate minimization with a claim that every provider
response excludes metadata: Paddle supports presenting saved methods and card
summaries to authenticated customers in its own flow.
[Saved payment methods](https://developer.paddle.com/build/checkout/saved-payment-methods/).
Request/retain only needed facts and redact unwanted metadata before durable
payload logging, storage, analytics and bot use. Verification of signed ingress
does not require retaining unnecessary card metadata indefinitely. The narrow
Admin replacement flow must still be checked for provider-side disclosure;
do not substitute an unrestricted customer portal. No card-management feature,
schema change, compliance certification or implementation is approved here.

## 16. Billing pages versus embedded components — 2026-10-20

Andrew asks whether central ready-to-use pages, like existing sign-in and mock
checkout, would be simpler than every Business assembling billing components.
He notes that BFF already holds customer product-unit balances/usage, which can
be shown directly on a shared page. This is not provider-dollar-cost reporting.

Repository inspection confirms a Business-aware shared auth surface and themed
no-charge checkout, plus provider-neutral SDK launch/registered-return handling.
The checkout record is [completed history](../../.agent/plans/260929-shared-mock-checkout.md),
not evidence of a live customer billing dashboard. Relevant source:
`platform/bff/customer-auth/src/checkout.tsx`; auth authority and transports are
in [ADR 0004](../architecture/adr/0004-business-customer-auth-and-accounts.md).

Comparison/inference: hosted pages minimize per-Business integration and centralize
UI fixes, but have bounded customization and redirect/trust/navigation needs.
Embedded components offer in-app layout control, but their integrations, themes
and consuming-app deployments need validation. Data stored in BFF works with
either; it does not imply that a Business must embed a component. Shared hosted
pages can themselves reuse components internally without a public SDK now.

Our revised recommendation, supported by a bounded Astra UX review, is a full
hosted default with optional small in-app counters or custom Business marketing
only when useful. Business supplies registered presentation/offer/counter data,
launches a scoped handoff and handles return; it does not build a billing page.
New domain counters BFF does not hold require an authoritative Business-backend
integration, not arbitrary browser values or embedded Business-specific code.
Do not initially build two complete billing products or assume every future
frontend/domain needs its own page. Andrew subsequently accepts this direction:
Q11 is closed, Q12 is current and two decisions remain. Business-specific plan
marketing remains optional; the shared page is BFF-hosted, not Paddle-hosted.

Paddle supports its own payment-entry overlay/inline Checkout and a separate
customer portal. Those are provider UI, distinct from where BFF shows plans,
usage and scoped actions. Do not confuse supporting Paddle's own embed with
embedding its entire customer portal, or treat portal deep links as account
isolation. [Checkout](https://developer.paddle.com/build/checkout/build-overlay-checkout/),
[portal](https://developer.paddle.com/concepts/sell/customer-portal/).

The user's wish to avoid card-data security handling is addressed by no BFF card
collection/storage/display. It is not a promise of zero platform security or
compliance duties: sessions, roles, handoffs, signed notifications and transaction
integrity remain ours. Paddle requires integration in line with its policies;
exact PCI responsibilities should be verified against the applicable provider
arrangement/responsibility matrix, not inferred from UI placement. We have not
read a gated responsibility matrix or issued a compliance determination.
[Paddle agreement](https://www.paddle.com/legal/terms),
[Paddle Trust Center](https://trust.paddle.com/).

## 17. Offers, discounts and promotion experience — 2026-10-20

Andrew asks to understand customer experience and monetization before selecting
promotion mechanics. A bounded Astra UX consultation informed examples in Q12;
the primary agent checked the sources below. These are proposals, not accepted
promotion values, duration, stacking rules or implementation scope.

- **Provider facts:** Paddle supports percentage/flat/per-unit discounts, codes
  or pre-application, and one-time/limited/ongoing recurring application. A billed
  transaction needs an adjustment rather than a newly applied discount. Its
  redemption cap is global, not per customer, and concurrent unpaid checkouts
  can overshoot it; private-offer eligibility must not be assumed from a code.
  Bonus product units remain separate benefits, not Paddle money discounts.
  [Discount guide](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/),
  [create-discount contract](https://developer.paddle.com/api-reference/discounts/create-discount/).
- **Original usability research:** Baymard recommends auto-applying applicable
  discounts and avoiding a conspicuous empty coupon field that prompts customers
  to leave checkout searching for a code. This is ecommerce checkout evidence,
  not a quantified conversion prediction for BFF's future subscription UI.
  [Baymard payment UX](https://baymard.com/blog/payment-ux).
- **Consumer guardrails:** FTC guidance requires truthful advertising, including
  sale-price comparisons; its dark-pattern report identifies false urgency and
  buried material terms as deceptive-design concerns. Keep the real later renewal
  price, duration, final total and conditions clear. Do not invent crossed-out
  reference prices or resetting deadlines. This is not a complete international
  legal review or a compliance determination for any selected campaign.
  [FTC advertising guidance](https://www.ftc.gov/business-guidance/resources/advertising-faqs-guide-small-business),
  [FTC dark-pattern findings](https://www.ftc.gov/news-events/news/press-releases/2022/09/ftc-report-shows-rise-sophisticated-dark-patterns-designed-trick-trap-consumers).

Our design assessment: lower entry cost addresses price hesitation; bonuses
address a need for more useful value while preserving the price, but can create
real service costs. Trials address uncertainty but add conversion/renewal rules.
No approach guarantees retention. Public website/email/link/code distribution
and human-approved private support offers are different journeys, not necessarily
different pricing engines. Referral attribution/rewards add separate complexity
and are not initial scope. Ordinary configured promotion redemption does not
give the support bot mutation or messaging autonomy.

## 18. Live purchase testing intent — 2026-10-20

Andrew clarifies that his own card buying from the family's Business would be
an intentional check of live integration, not a need for a test-account migration
feature. This supplements accepted Q13; it does not authorize a transaction now.

Paddle recommends sandbox for integration testing. Its current SDK documentation
distinguishes test-card/no-money sandbox activity from live real-card payments,
with separate data, credentials, notifications and payouts. Live testing may
affect reporting; sandbox cannot prove every live lifecycle or approval outcome.
[Sandbox](https://developer.paddle.com/sdks/sandbox/),
[Paddle checkout-testing guidance](https://www.paddle.com/help/start/set-up-paddle/how-do-i-test-my-checkout-integration).

Calling the buyer and Business “ourselves” does not make a live purchase a mock
or establish zero cost. Paddle explicitly exposes fees retained on refund or
chargeback adjustments; do not promise that refunding a test purchase recovers
every fee. Account-specific commercial terms remain unverified.
[Retained-fee documentation](https://developer.paddle.com/changelog/2025/retained-fees-payout-totals/).

The sources checked establish the sandbox/live distinction, not a universal
permission or prohibition for every own-card purchase. Check applicable provider
terms before a live purchase; do not import another processor's restrictions or
claims from community posts. No card details are collected/stored by BFF, and
no external charge, refund, account setup or provider setting was changed here.

## 19. Consistency-review provider-check matrix — 2026-10-20

Andrew requests a full gap review before overall brainstorm acceptance. Primary
review and an independent Astra review find coherent policy direction, not a
complete first-release design. Official sources were refreshed; no Paddle
account-management tool was connected, no account dashboard/sandbox was verified,
and no charge, refund or provider setting changed. Account creation is not proof
that approval or merchant-specific pricing is complete.

| Check                                            | What the public source establishes                                                                                                                                                                       | What still requires evidence                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Small-price economics                            | Public pricing is 5% + $0.50; below-$10 products are referred for bespoke pricing, with no published automatic 10%-only entitlement.                                                                     | The actual account's $5/$9 initial and renewal terms, tax/discount/currency thresholds and retained fees. [Pricing](https://www.paddle.com/pricing).                                                                                                                                                                                                                                                                             |
| Seller, domains and payout                       | Verification includes domain, identity and where applicable business checks; sole traders are not automatically required to incorporate. Live domains require approval.                                  | The family's actual account approval, seller identity, checkout domains, payout route/currency and payment permissions. [Verification](https://www.paddle.com/help/start/account-verification/what-is-account-verification), [domain review](https://www.paddle.com/help/start/account-verification/what-is-domain-verification).                                                                                                |
| Multiple Businesses                              | Multiple products/websites can use one account; legal/display name, bank descriptor and reporting are account-wide.                                                                                      | Suitable customer-facing identity and isolation for the actual brands/domains, not an assumption that every BFF Business is a separate legal merchant. [Multiple websites/accounts](https://www.paddle.com/help/start/set-up-paddle/can-i-have-multiple-paddle-accounts).                                                                                                                                                        |
| Q04 full new period and unused-value cash return | Billing-date changes support specified prorated/no-bill modes; refunds are separate adjustments. Those building blocks do not prove the combined requested workflow.                                     | The exact reset/full-charge/refund sequence, actual period boundaries, no duplicate credit/refund and recovery when only one operation succeeds. [Dates](https://developer.paddle.com/build/subscriptions/change-billing-dates/), [subscription update](https://developer.paddle.com/api-reference/subscriptions/update-subscription/), [adjustment](https://developer.paddle.com/api-reference/adjustments/create-adjustment/). |
| Admin replacement/privacy                        | Payment-update Checkout uses an active zero-value or past-due recovery transaction. A customer portal also exists, but that is broader access.                                                           | Complete saved-method/navigation/link exposure, account/subscription scope, clear overdue collection and no card metadata persisted/displayed by BFF. [Payment update](https://developer.paddle.com/build/subscriptions/update-payment-details/), [portal sessions](https://developer.paddle.com/api-reference/customer-portals/create-customer-portal-session/).                                                                |
| Personal/per-account discounts                   | Percentage/fixed/per-unit and recurring discounts exist; private direct application is supported. Provider redemption caps are global, not per-account.                                                  | Our eligibility/count/non-stacking enforcement across direct checkout, provider-side edits and concurrency. Not a request to configure a global quota. [Discount rules](https://developer.paddle.com/build/products/offer-discounts-promotions-coupons/).                                                                                                                                                                        |
| Refund approval and retry recovery               | Most live refunds are pending until Paddle approval; sandbox differs. SDK docs explicitly warn that arbitrary operations lack caller-provided idempotency keys and timed-out creates may have succeeded. | Genuine pending/rejected/unknown/completed state handling and reconciliation before retry; local deduplication is not proof that an external financial action failed. [Adjustments](https://developer.paddle.com/api-reference/adjustments/create-adjustment/), [SDK retries](https://developer.paddle.com/sdks/libraries/#idempotent-and-retried-requests).                                                                     |

The Q13 mock-after-real gap is in our code/experience, not an established Paddle
restriction: current `testCheckoutAvailable` refuses mock checkout when provider
access exists. The new accepted ability to choose both routes needs a concrete
safe paid/simulated-benefit design, not a migration project or silent removal of
that choice. Keep these findings and first-release scope explicit before build.

Research/technical verification is primarily Codex work. A merchant-specific
quote or seller/domain approval requires actual account/Paddle evidence; ask
Andrew only for concrete external steps if access or a seller decision is needed.
If a provider test makes the accepted commercial outcome infeasible, surface the
choice instead of silently substituting credit, weakening privacy or dropping
discount guarantees. No new product policy is selected by this review.

## 20. Original-payment refunds and overlapping disputes — 2026-10-20

Andrew clarifies that returning unused value means a cash refund against the
same original payment, with the goal of not reimbursing that amount again via
refund plus chargeback. This does not reopen the already-selected new full
period/charge/date on upgrade or allow substitute customer credit.

Paddle's adjustment API links a refund to `transaction_id` and the affected
original line items, and returns money to the original payment method. The
upgrade's new charge remains a separate transaction linked to the same upgrade
operation. Keep pending/approved/rejected and actual financial outcomes distinct;
do not label a submitted request as settled cash or blindly retry after timeout.
[Paddle adjustment contract](https://developer.paddle.com/api-reference/adjustments/create-adjustment/).

## 21. Who initiates renewal and local-record mapping — 2026-10-22

For normal automatically collected subscriptions, Paddle initiates scheduled
renewal and creates the recurring transaction. BFF does not request a new charge
every month. The documented scenario includes subscription-period updates,
transaction creation with `origin=subscription_recurring`, and paid/completed
events after successful collection.
[Paddle renewal scenario](https://developer.paddle.com/webhooks/simulator/subscription-renewed/).

Proposed BFF mapping: verified recurring-transaction evidence creates or finds
one renewal purchase and payment, linked to the known agreement/account and
billing period. Capture is established at `transaction.paid`; completion confirms
further provider processing. Deduplicated evidence then drives funded-period
and benefit effects. Do not require notifications to arrive in their illustrated
order or treat period advancement alone as collection proof.
[Paddle webhook lifecycle](https://developer.paddle.com/webhooks/about/how-webhooks-work/),
[subscription synchronization](https://developer.paddle.com/build/subscriptions/provision-access-webhooks/).

These are documentation-verified semantics, not a passed integration test. The
forthcoming sandbox proof must validate actual event correlation, replay,
recovery and local-record behavior. No provider call or billing code was added.

Correctly linking a refund is not proof that a bank dispute cannot be opened.
Adyen's official dispute documentation explicitly describes issuers opening
chargebacks after a transaction has already been refunded. This establishes
the general overlap risk, not a guarantee that Paddle has Adyen's identical
auto-defense, fee or settlement behavior. Stripe's official support likewise
describes disputes after full refunds or near-simultaneous processing, and
disputes for the original full amount after a partial refund.
[Adyen dispute handling](https://docs.adyen.com/risk-management/manage-disputes#adyen-auto-defense-for-disputes),
[Stripe refunded-transaction FAQ](https://support.stripe.com/questions/disputes-on-a-refunded-transaction-faq?locale=en-GB),
[Stripe partial-refund overlap](https://support.stripe.com/questions/dispute-for-full-charge-amount-after-a-partial-refund-was-issued).

Our required safeguard is no duplicate outbound reimbursement initiated by BFF,
plus verified original-payment correlation, remaining refundable amount checks,
once-only actions and reconciliation of refund/dispute/reversal outcomes. An
external double debit or dispute fee must be visible and escalated through the
provider when necessary; we cannot promise the bank never opens a case or that
Paddle always prevents every overlap. A partial refund also leaves an unrefunded
portion. Retain evidence without inventing authority to issue another refund,
silently rejecting bank facts or building an unrequested manual dispute-defense
workflow. No actual refund or provider write occurs in this clarification.

**Multiple partial refunds, clarified 2026-10-20:** Preventing duplicate action
execution is not a one-refund-per-transaction policy. Andrew explicitly requests
$20 then $50 refunds on a $100 original payment, leaving $30 if no other
adjustments apply. Record distinct refund operations against the same original
transaction/items, enforce cumulative remaining value and preserve history.
Paddle's adjustment contract explicitly prohibits creating another adjustment
while a refund on that transaction is pending approval; serialize/reconcile that
state rather than declaring sequential partial refunds impossible or blindly
retrying. The original payment's item/tax/provider state and disputes/reversals
must be considered, not just an unchecked arithmetic balance in the browser.
[Paddle adjustment contract](https://developer.paddle.com/api-reference/adjustments/create-adjustment/).
