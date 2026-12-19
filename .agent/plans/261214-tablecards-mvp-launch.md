# TableCards MVP launch — organic search, usage, alerts and payments

> **Status** — In progress. The Free release went live on December 19. Paid cutover remains separate.
> **Created** — 2026-12-14
> **Last updated** — 2026-12-19
> **Repository baseline** — Remote main `7952635`, released code `3728667`. Local checkout `fc9f995` contains earlier work. Use the reviewed main baseline for implementation and preserve local changes.
> **Direction** — Andrew requested this narrow launch plan on December 14. It draws on the [Monitoring and Business Development brainstorm](../brainstorms/261206-monitoring-marketing.md) and his December 12–13 _BFF Product and AI Plan_, sections 01–03. The broader agent workspace remains exploratory.

## The launch decision

A US event planner should be able to find TableCards, preview a guest list and get a printable PDF without talking to Andrew. We need to see where people stop, which errors need action, and whether anyone buys. Optimize for time to useful evidence. No paid ads, paid keyword calls, outreach campaign, new dashboard app or agent platform.

**Recommendation** — Prepare search, measurement and alerts together while completing Paddle setup in parallel. Let Google index the public TableCards homepage once monitoring and measurement work. This changes search visibility only. Pricing, plan limits, sign-in and project permissions stay the same. Enable paid offers once their separate checks pass.

| What Codex will deliver                   | What success looks like                                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Make the public homepage discoverable     | Google can fetch its real content and follow the Create link. Private and development routes stay excluded.         |
| Connect PostHog and existing BFF outcomes | We can locate drop-off from landing through preview, sign-in and export. Paid success comes from verified payments. |
| Configure monitoring and Telegram         | Andrew gets one daily summary, distinct failures and recovery notices without customer content.                     |
| Give Bob a daily update                   | Bob can see results, missing data and the last experiment without access to customer records.                       |
| Connect Paddle Live                       | A verified payment grants the right access once. The website and Studio agree on which offers are available.        |
| Release and learn                         | Check the real customer flow on phone and desktop. Pick the next fix from actual results.                           |

### Andrew's shortest list

1. **Search** — Confirm the intended Google owner account for the TableCards-only [Search Console property](https://search.google.com/search-console). Bob added the CNAME and public DNS matches Cloudflare. Ownership remains unverified. Keep Bob’s access scoped to this property. After ownership verification, submit the [production sitemap](https://tablecards.tofler.app/sitemap.xml).
2. **Paddle** — A [manual review](#december-19-checkout-domain-review) was requested after the second reachability notice. Await Seller Support and check [Website Approval](https://vendors.paddle.com/settings/website-approval) before another submission. Complete [payout setup](https://vendors.paddle.com/payouts) privately and approve the [sub-$10 request](#5-configure-paddle-live-in-parallel) before anyone sends it. Authorize the controlled real purchase separately before paid cutover.

**Closed** — Andrew confirmed on December 14 that the physical print checks were completed repeatedly. No further print work. Andrew upgraded Convex to Professional and the shared team is back in normal usage status.

## December 19 launch handoff

[PR #10](https://github.com/kabytaa/bff/pull/10) merged and the [production release](https://github.com/kabytaa/bff/actions/runs/50484294629) passed. The [operations record](../../projects/tablecards/docs/operations.md#december-19-free-launch) covers the rollout, follow-up and limits of the evidence.

| Area | Verified state and next step |
| --- | --- |
| Search | The homepage is indexable. Private and development routes remain excluded. DNS resolves. Google ownership and submission are unverified. |
| Analytics | The EU [production dashboard](https://eu.posthog.com/project/397025/dashboard/1228111) uses project 397025. Keep 398853 for development. Exclude synthetic traffic. Give Bob only business-scoped aggregates. |
| Monitoring | Convex Professional restored capacity. Production uses full checks and private daily storage. [Heartbeat](../../.github/workflows/monitor-heartbeat.yml) passed. Telegram accepted the test alert and recovery. The production Worker sent its December 18 baseline to the private group at 12:30 UTC on December 19. The optional analytics reader and independent Bob access are unverified. |
| Paid checkout | Paddle reports `action_required` for the checkout host. Two reachability notices prompted a request for manual review. The parent domain remains approved. Live has no active prices, active client token, default payment link or notification destinations. The GitHub production **variable** `VITE_PADDLE_CLIENT_TOKEN` is absent. Leave paid checkout disabled for the Free launch. |

## December 14 baseline and boundaries

**Type** — Enhancement. **Complexity** — Medium overall, with higher risk at the payment boundary. Reuse the current React, Convex, Cloudflare and GitHub delivery paths. Keep product wording, measurement choices and offers in TableCards. Shared services handle bounded reporting, authentication and payment verification.

- The [handoff](../../STATUS.md) records the existing public release. The December 14 public HTTP check found `noindex, nofollow` on the homepage. Both crawler-file URLs returned the HTML application shell. Release checks enforce the old header.
- PostHog project 397025 was accessible. A read-only count returned zero events over the preceding 30 days. This says nothing about actual traffic. The main branch has no TableCards PostHog integration. BFF already records authenticated product activity.
- Paddle production readback showed completed onboarding, one approved parent domain, one active API key, zero client tokens, zero listed prices, no default link and no notification destinations. The key's installation and scope remain unverified. The old Sandbox renewal fixture was canceled.
- Cloudflare identity and GitHub configuration names were readable. Write permissions, the Search Console property, bot delivery and production secret readiness are unproven. No provider changes, new collection or submissions took place during initial planning.
- The [product document](../../projects/tablecards/docs/product.md#assumptions-and-learning-gates) previously put direct discovery first. Andrew's December 14 direction prioritizes organic search. Update the acquisition sequence in the product document and the relevant brainstorm sections during execution. Preserve historical pilot targets as separate research evidence. They are not a prerequisite for requesting indexing. No historical advertising budget is active.
- Apply [MVP Builds 6–10](../../docs/factory/mvp-delivery-plan.md#build-6--monitoring) and the [production delivery decision](../../docs/architecture/adr/0003-production-delivery.md). Keep owner-only financial authority, support approval, Free limits, permissions and pricing unchanged.

## Implementation and verification

Tasks 1–4 can proceed alongside 5. If the Paddle domain or credentials are pending, use task 6 to release the homepage search change first. New paths below are proposals. All existing paths and line numbers refer to the inspected main baseline.

### 1. UPDATE the public search entry

- In `projects/tablecards/workloads/web/public/_headers:1–8` keep the default exclusion. Use [Cloudflare host-specific header rules](https://developers.cloudflare.com/workers/static-assets/headers/) to detach only the robots restriction on the production homepage and crawler files. Preserve CSP, framing and cache rules. Check actual responses for duplicate or inherited restrictions. Keep development, account, invitation, project, feedback, auth, billing, unknown routes and backoffice excluded. Access control is independent of indexing.
- Create `robots.txt` and `sitemap.xml` in that public folder with the canonical production homepage as the sole sitemap entry. Make sure both are real static assets above the SPA fallback. Keep crawlers able to see exclusion headers. Avoid a canonical pointing every SPA route to the homepage.
- Update `index.html` and `src/pages/landing-page.tsx:41–106` under the same web project. Use one useful page for “printable wedding place cards from a guest list.” Show a short spreadsheet example, supported inputs, PDF-only output, Free limit of 25, and the existing Create action. Set the canonical only on the production landing route and remove it on navigation. Verify rendered HTML using [Google's JavaScript guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics). Pre-render the entry only if inspection shows it is needed.
- Change `tools/production-delivery/src/smoke.ts:91–95,127–128,466–474`, `smoke.test.ts` and `workflow.test.ts:34–53` in that directory. Require the precise production exception, validate crawler file content types and contents, and fail if other surfaces lose their restrictions. Update `projects/tablecards/e2e/src/production-smoke.spec.ts:121–126` for the reviewed wording and offer availability. Check phone and desktop navigation.
- Use the existing verification record for the TableCards-only property once the intended owner is confirmed. After release inspect the live URL, submit the sitemap and [request indexing once](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl). Confirm Google sees the title, content and action. Record eligibility separately from actual indexing, impressions and visits. Google controls timing and rankings.

### 2. ADD the missing usage measurement

- Before collection, check project ownership, EU region, retention, cost limits and the applicable notice and choice flow. Keep test activity in fixtures or a separate development project. Review `projects/tablecards/workloads/web/src/pages/policy-page.tsx:32–60` and the shared disclosure in `projects/tofler-studio/src/site.tsx`. Test refusal, withdrawal, return visits and normal use with tracking blocked. Leave analytics off if the privacy or spending boundary is unresolved.
- Add a small optional adapter and tests under `projects/tablecards/workloads/web/src/analytics.ts` and `analytics.test.ts`. Use the current PostHog browser package with [explicit collection controls](https://posthog.com/docs/privacy/data-collection). Disable automatic events, replay, page snapshots and personal profiles. Use a strict allowlist before transmission. No guest values, DOM text, sheet names, artwork, full URLs, query strings, auth fragments, identities, payment details or raw errors. Use a short-lived random visit identifier and coarse source category only where allowed. A missing setting or blocked tracker must leave the app usable.
- Wire public project configuration through `src/config.ts`, `src/main.tsx:25–45`, `project.json` build inputs, `tools/production-delivery/src/build-surfaces.ts:110`, `tools/production-delivery/src/config.ts` and `.github/workflows/ci.yml`. Restrict CSP to the required ingest origin and bundle the client locally. Keep administrative keys out of browser configuration. Verify environments cannot send to one another.
- Measure the landing and Create click, import success or safe failure category, first preview, sign-in start and return, export request, PDF ready and download click separately. Observe checkout intent, handoff and failure, including direct entry from pricing. See `src/app.tsx:283–396,1355–1377,2229–2236`, `src/pages/landing-page.tsx:127–139`, `src/auth-navigation.tsx` and `src/pages/checkout-section.tsx:171–178`. Allow returning users to skip steps. Deduplicate remounts, retries and restored exports. Preserve permitted attribution through sign-in on the product origin only. Missing attribution stays unknown.
- Follow actual outcomes from `projects/tablecards/backend/convex/operationEvents.ts:45–55,117–132` to `platform/bff/service/convex/lib/operationsHttp.ts:498–528` and `operationsState.ts:2588–2712`. Confirm a labeled test export arrives exactly once and stays outside customer totals. Expose missing configuration and exhausted retries as reporting failures without interrupting exports. A ready PDF cannot prove printing.
- Count new users at first provisioning in `customerAuth.ts:289–296`. In `paymentEvents.ts:288–310,359–371,415–434`, separate verified Live collections, fulfilled first purchases, access failures, renewals, changes and refunds. Never infer payment from a browser return. Compare aggregate outcomes separately when they cannot be reliably joined.
- Configure one PostHog funnel for observed visits through first preview and export, plus a separate checkout branch. Inspect sanitized requests using synthetic data, then verify the project receives exactly the expected sequence. Confirm no request on refusal and successful export during a simulated analytics outage. Use Search Console for queries and clicks, without assigning search keywords to individuals.

### 3. ADD minimal alerts and a daily Telegram message

- Reuse `platform/bff/service/convex/schema.ts:208–245,341–367,472–490`, `lib/paymentSchema.ts:293–328,550–591` and the existing scoped KPI definitions in `projects/tablecards/support/operator-work.full-reference.ts:129–153`. Add internal aggregate queries in a proposed `platform/bff/service/convex/monitoring.ts`. Expose only fixed, read-only summaries through `platform/bff/service/convex/http.ts:74` with dedicated server authentication, permitted environments, bounded time ranges and rate limits. Reject cross-environment and unauthenticated requests. Return counts, freshness, release, completeness and safe reason codes. No raw records.
- Query one completed day using the occurrence index and bounded pages. Count distinct active users separately from exports. Use bounded creation-time reads for new Business users and newly recorded Live payments, filtering environment and excluding designated tests, simulations and mismatches. Label by recording day and reconcile late events. Do not copy the capped seven-day overview in `operations.ts:166–200`. On missing, stale or truncated input show unavailable or incomplete. Never scan all history. No new Convex tables or indexes are proposed.
- Proposed low-overhead deployment under `platform/bff/monitoring/` with `src/index.ts`, `src/index.test.ts`, `project.json` and `wrangler.production.jsonc`. Use one scheduled [Cloudflare Worker](https://developers.cloudflare.com/workers/configuration/cron-triggers/) independent of Convex execution. Reuse Worker deployment patterns from `platform/bff/ai-provider/wrangler.production.jsonc`, with no public receiver. Check permissions, resource limits and costs before provisioning. Verify the deadline and delivery status of every active check in the existing operator workflow. Share a single heartbeat across Businesses and store only short-lived health and delivery markers in [Workers KV](https://developers.cloudflare.com/kv/concepts/how-kv-works/). Eventual consistency allows a rare duplicate. Use one writer, stable incident identifiers, bounded retries and a single digest key per day. Keep technical logs with the provider.
- Suggested defaults are a five-minute check, two consecutive failures before a reachability alert, one recovery message, and one daily report at 07:00 UTC for the prior UTC day. Reuse public checks from `tools/production-delivery/src/smoke.ts:197,395–430` for the homepage, shared sign-in, service health and session gateway. Its signed-out 401 is expected. Group shared failures. Surface repeated unexpected PDF errors and overdue payment or support deliveries. Exclude ordinary denials. Send only environment, release, affected service, timing, safe reason and a protected operator link via the [Telegram Bot API](https://core.telegram.org/bots/api#sendmessage).
- Each daily Business section shows new signups, active customers, PDFs ready or the equivalent outcome, confirmed payments, distinct errors and source health. Add visits and previews only with a tested read-only PostHog connection. Until then link to the private funnel. Include leads only from a real source. Verify a quiet day and an unavailable source look different.
- Prove outage, repeat suppression, recovery, a redacted error and stalled delivery in isolation. Verify Telegram phone receipt on the authorized destination and make delivery failures visible in Worker diagnostics. A shared Cloudflare outage can silence this monitor. Include a separate GitHub scheduled heartbeat check with native failed-run notification, testing that a missing heartbeat is noticed. No AI service is required for delivery.

### 4. GIVE Bob the evidence for each run

Reuse the daily report. Save a dated, machine-readable summary for each Business in its private workspace. Andrew gets the combined Telegram report. Bob reads only the authorized Business summary and brief, then updates a short experiment journal. Keep the existing backoffice for investigation. No new customer screen or agent platform.

| Bob needs              | What to provide                                                                                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goal and current offer | US organic discovery through a first useful PDF. Include release, changes since the last run, actual offer availability and the start of customer measurement. Exclude prior testing.   |
| Search demand          | Search Console impressions, clicks and relevant queries for the latest complete period. Label delayed data and compare equivalent periods.                                              |
| Customer journey       | Consented PostHog visits, import results, previews, sign-in returns and export steps. Show the separate checkout path. Report counts and comparable samples.                            |
| Outcomes and errors    | BFF registrations, distinct first exporters, total exports, confirmed purchases, access failures and grouped service or support issues. Show source health and last successful refresh. |
| What was tried         | A dated journal with a stable run ID, observation, hypothesis, action, result and next review. Preserve previous experiments.                                                           |

**Example** — If visits stay steady but imports fail on phones, Bob should flag the mobile import step with evidence. If reporting failed, flag the gap first. An unavailable offer, a delayed source and zero purchases are different states. Avoid recommendations from a handful of test visits.

**Verify once before relying on automation** — Read the summary from a fresh Bob session with its own scoped access. Test a quiet day, a real decline in synthetic data and a disconnected source. Repeat a run without duplicating journal entries. Deny cross-Business access. Keep customer data, admin credentials and raw logs out of the handoff. No spending, outreach or code changes are authorized by this report.

**Subscription check** — The December 14 review found no reason to upgrade for the pilot. [PostHog](https://eu.posthog.com/project/397025) had all one million included monthly analytics events available and a zero-dollar analytics spending limit. Keep the [existing plan](https://posthog.com/pricing). Use explicit events and daily aggregates. The December 19 upgrade supersedes the earlier decision to defer [Convex log streaming](https://docs.convex.dev/production/integrations/log-streams/). Send only scheduler and concurrency statistics.

Check [shared Convex capacity](https://dashboard.convex.dev/t/andrew-tofler/settings/usage) before opening traffic. Development and production share the allowance. Exclude development from demand forecasts. Continue to check the shared allowance before a broad hosted run. Confirm [Worker](https://developers.cloudflare.com/workers/platform/pricing/) and [KV](https://developers.cloudflare.com/kv/platform/pricing/) quotas before enabling the monitor. Cloudflare billing access was unavailable.

### 5. CONFIGURE Paddle Live in parallel

- [ ] **Ask Paddle to allow live payments below $10 USD** on the shared account. Include the [TableCards offers](../../projects/tablecards/libs/core/src/catalog.ts) of $5 for a one-time Event Pass and $9 per month for Planner Pro, including renewals. Confirm how discounts affect eligibility and record Paddle’s response before enabling affected offers. This can proceed independently of the Free launch.

- Check domain status in Paddle MCP. Prepare the Live price mapping from `projects/tablecards/libs/core/src/catalog.ts` with the existing `paymentSetup.ts:263` offer publisher. Verify amount, currency, interval, tax treatment and enabled revision. Use the existing inline path for supported changes. Do not copy Sandbox identifiers or change terms or prices.
- Follow the [Live runbook](../../docs/operations/provider-accounts-and-secrets.md#paddle). Verify the scoped backend key and shared service credentials without printing their values. Configure the client token for the customer-auth production build and the Live notification destination at the production BFF Convex origin plus `/v1/billing/webhooks/paddle-live`. Store signing and handoff secrets separately. Check `platform/bff/service/convex/lib/paymentHttp.ts:616–628,713` and `lib/paymentConfiguration.ts:1–44`. Activate the connection last.
- Verify the implemented signed-in return path with a real Sandbox email before registering the [default payment link](https://developer.paddle.com/build/transactions/default-payment-link/). The development check reopened a pending transaction once. Verify the delivered link resolves the matching, authorized transaction server-side before issuing a fresh handoff. Keep the simulation separate. Reject expired, replayed and wrong-account requests. Prove normal and email entry in Sandbox before setting the approved Live URL.
- Verify one order, one collected payment and one correct benefit under duplicate confirmations in `platform/bff/service/convex/paymentEvents.ts:288–359`. Check cancellation through paid term, renewal, failed renewal and recovery including real provider links. Use a fresh provider fixture for native renewal evidence. Keep unverified recurring offers unavailable. If Event Pass is ready first, propose that limited cutover explicitly.
- Replace the hard-coded launch copy in the homepage and the flag in `projects/tablecards/studio-listing.ts:4,34` with the same product-owned availability source per offer. Keep the backend authoritative at checkout. Test unavailable and available states in Studio and TableCards. Open paid traffic only after an authorized controlled Live check proves the matching access.

### 6. VERIFY and release

- Use Node 24, pnpm 12.6.0 and Nx 23.2.1 per `package.json`. Check affected Vitest tests, integration fixtures and Playwright journeys. The existing generic end-to-end command does not cover every TableCards flow. Use isolated synthetic journeys and the repository's configured development targets.

```sh
pnpm exec nx run tablecards-web:test
pnpm exec nx run production-delivery:test
pnpm test:integration
pnpm check
```

- After deployment, use the [hosted test guide](../../projects/tablecards/e2e/README.md). Check shared Convex capacity before full acceptance. The default two signed-out checks alone do not prove release readiness.
- Cover empty, refused, repeated, blocked and cross-environment telemetry. Check Google sign-in, project access, export, support email reply into the same case, and the relevant payment paths. Confirm private data is absent from analytics and Telegram. Do the focused policy, support, recovery and maintenance reviews in this pass. Record material gaps. No cosmetic redesign.
- On the authorized release candidate, validate CI, deploy through the existing production workflow and run the configured `pnpm production:smoke` plus the actual phone and desktop journeys. Record the deployed version, verified actions and remaining provider evidence in the TableCards review and handoff. Save a short sanitized walkthrough of the real experience.
- If discovery misbehaves, restore the homepage exclusion and its smoke assertion. If analytics breaks, disable collection and retain server outcomes. If billing fails, pause new purchases and keep servicing existing payments and access. Use the last verified release for app regressions. Confirm recovery after rollback.

## What to learn after launch

Review the [Search Console performance report](https://support.google.com/webmasters/answer/7576553?hl=en) weekly alongside the measured product steps. Use the US filter and separate branded searches. Keep unknown sources visible. Never merge unrelated counts into a user-level conversion rate.

| Observed evidence                      | Next investigation                                                          |
| -------------------------------------- | --------------------------------------------------------------------------- |
| No impressions                         | Check crawling and indexing first, then whether the page answers the query. |
| Relevant impressions, few clicks       | Improve the title and description around the printable result.              |
| Visits, few previews                   | Check the example and import flow on mobile.                                |
| Preview success, few exports           | Check sign-in return, restored drafts, limits and PDF failures.             |
| Checkout starts, no confirmed payments | Check provider status and access delivery before changing the offer.        |

Use the most frequent evidenced obstacle to choose one improvement, then check whether the next visitors succeed. Low volume means uncertainty. Save content ideas for questions people actually ask. Search ranking, a specific number of buyers and an automated lead system are not release gates.

## Acceptance and access

- [ ] Homepage eligible for indexing, crawler files valid, private routes protected, Search Console verification and submission status recorded.
- [ ] A representative visit and return produce accurate, privacy-bounded observations. Errors and recoveries reach the operator. Telegram shows one dated report across Businesses.
- [ ] Bob reads the scoped summary, recognizes missing data and records the next step once. Keep the first summary available for manual review if the agent connection is pending.
- [ ] Public pricing matches what can be bought. Payment, entitlement and subscription evidence is recorded for each released capability.
- [ ] Release smoke, support, privacy and focused operational checks pass. Remaining risks and follow-up are visible.
- [x] Physical print check closed on Andrew's confirmation. No repeat requested.

No further product decision is needed to prepare search and measurement. The monitoring provider choice, timing and thresholds above are proposed defaults. Verify account permissions and zero-spend limits before enabling them. For the independent heartbeat check, add a read-only scheduled workflow under `.github/workflows/` with a bounded freshness check and no production deployment credentials. If access or limits prevent setup, report the specific dependency and avoid purchasing new tools.

## Development evidence — December 14

[PR #10](https://github.com/kabytaa/bff/pull/10) covers the development release. The [dev homepage](https://tablecards-dev.tofler.app/), private routes and shared billing page return `noindex`. The sitemap contains only the production homepage. Search Console submission stays with the production release.

- The [development dashboard](https://eu.posthog.com/project/398853/dashboard/1209423) received all nine consented landing-to-download steps in a single visit on both desktop and mobile, plus checkout start and provider handoff events. The hosted tests used synthetic accounts and a development sign-in adapter.
- A pending Event Pass link reopened the original Paddle Sandbox transaction. A test payment unlocked the project once. Reopening the link after fulfillment could not start a second checkout. Incoming email delivery, automatic renewals and live payments need separate evidence.
- The [scheduled monitor](../../platform/bff/monitoring/README.md) runs every five minutes and writes private captures in development. A burst of 106 background jobs without a failed delivery exceeded the initial 100-job check. The revised check handles 400 and flags incomplete evidence beyond that. The scoped report export and journal are ready for a private reader.
- The December 14 run left Telegram and the heartbeat unverified. See the December 19 launch handoff for production evidence. Automated PostHog read access and an external Bob session remain unverified. Keep links and missing data explicit until these are connected. Exclude synthetic test traffic from launch decisions.

## Convex usage follow-up — December 15

Verified payment notifications still trigger immediate processing. When a provider lookup is unavailable or a matching record is missing, the same mutation that records the next attempt schedules it for one minute later. This includes renewals awaiting an earlier period. The existing 30-minute review cutoff remains. Retries look up payment evidence and never initiate a charge.

An hourly sweep recovers missed work, up to ten due events per pending state. At the observed development read size of about 15.7 kB per idle sweep, 24 instead of 1,440 daily sweeps would use about 11 MB instead of 680 MB over 30 days. This estimate excludes active processing and other jobs. All 315 BFF integration tests and a local Convex deployment passed. Hosted regression remains paused while the shared allowance is exhausted.

## Document history

| Date       | State       | Change                                                                                                                                                                                                                 |
| ---------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-14 | Draft       | Andrew selected SEO-first acquisition, no paid marketing, minimal monitoring and PostHog, and confirmed the previous print checks. Codex owns available setup and verification.                                        |
| 2026-12-14 | Reviewed    | Added the daily handoff for Bob and checked subscription needs. Andrew confirmed that prelaunch tests should be excluded from launch demand estimates.                                                                 |
| 2026-12-14 | Development | Andrew authorized implementation and dev rollout. Reserve PostHog 397025 for production and use new EU project 398853 for synthetic development traffic. Deploy the search rules to development with indexing blocked. |
| 2026-12-15 | Development | Andrew approved per-event payment retries and an hourly recovery sweep to reduce idle Convex reads.                                                                                                                    |
| 2026-12-19 | Planning    | Andrew added a request for Paddle to allow payments below $10 USD.                                                                                                                                                     |
| 2026-12-19 | Handoff | Reconciled Bob’s DNS and domain submissions with the Live API, deployment workflow, hosted headers and missing production configuration. |
| 2026-12-19 | Release | Andrew authorized production launch. Keep paid checkout disabled and use uptime-only checks on both lanes while the shared Convex allowance is exhausted. |
| 2026-12-19 | Production | Free launch passed. After Andrew upgraded Convex, enable private daily reports, production business checks and filtered PostHog Logs. Keep development uptime-only. |
| 2026-12-19 | Telegram | Andrew selected a private group for production alerts and the daily report. The API accepted both tests and the scheduled report. Development delivery stays isolated. |

### December 19 checkout domain review

Paddle could not reach the submitted checkout host. We verified a trusted
certificate and HTTPS 200 but reproduced an empty HTML shell without
JavaScript and an expired sign-in error with JavaScript. The exact cause
of Paddle’s result is unknown. HTTP also served the page directly.

The [customer auth surface](../../platform/bff/customer-auth/README.md#public-entry-point)
now includes a public entry explaining sign-in and checkout with Studio links
for products, pricing and policies. It preserves the protected handoffs,
search exclusions and bot protections. A host-specific Cloudflare rule
redirects HTTP to HTTPS. Keep domain review separate from enabling Live.
If another review fails, request the exact URL, UTC timestamp and response
from Paddle before changing any security controls.

[Release 9bebc8a](https://github.com/kabytaa/bff/actions/runs/50491242166)
passed hosted smoke. Desktop Chromium and mobile WebKit showed the public
content with JavaScript enabled and disabled. All five Studio destinations
worked without JavaScript. Malformed sign-in and checkout paths continued
to reject missing credentials. The second reachability notice arrived after this release.

[Release 4127867](https://github.com/kabytaa/bff/actions/runs/50492179476)
also fixed the Google sign-in button. A validated sign-in now supplies
only the origin as the referrer. The production TableCards login challenge
and Google button both returned HTTP 200. The button was visible and the
transaction was absent from the referrer. Testing stopped before signing in.
The public page and all five links passed again on the final release.

Following the second notice we reproduced the expired sign-in error on
tracking links. Both sitemap paths and the favicon also returned application
HTML. [Release 727ea8f](https://github.com/kabytaa/bff/actions/runs/50501826378)
keeps tracking-only visits public, serves XML and a real icon, and checks
the sitemap contents during release. The 48 authentication and 73 delivery
tests passed. The deployed page passed desktop Chromium and mobile WebKit
with and without JavaScript, including tracking links, XML, the icon and all
five Studio destinations. Protected links retained validation. The local
challenge tests used synthetic sign-in data.

Cloudflare recorded [Browser Integrity Check](https://developers.cloudflare.com/waf/tools/browser-integrity-check/)
blocks for our default Python client at 15:04 UTC (HTTP 403, error 1010).
The same client with a descriptive user agent received HTTP 200. No recorded
block or request could be attributed to Paddle’s second attempt. Keep
protections enabled. At 15:05 UTC we emailed [Paddle Seller Support](https://www.paddle.com/help/start/intro-to-paddle/how-do-i-contact-support)
for manual review and request details if the error recurs. Sent mail was
verified. Approval and paid checkout remain separate.
