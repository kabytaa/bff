# Business Factory Handoff

Updated: 2026-12-25.

## Current discussion

- Shared privacy and optional behavior analytics moved into the existing BFF TypeScript SDK; TableCards consumes the shared banner, settings, policy shell and analytics runtime with product-specific configuration. Existing consent choices stay scoped to each Business. The existing monitoring Worker can query completed-day Cloudflare aggregate traffic separately from the optional funnel; a zone-scoped Analytics Read token and configured paths are needed to activate the native report. Development web Worker version 81 (`9e0f631b-b6f0-4a06-92da-67d213f735cc`) deployed on Dec 25; live homepage, creator, Excel guide and privacy routes return the new build with noindex. Browser smoke confirmed decline, re-enable, sample list preview (6 cards / 2 sheets) and withdrawal; 269 local tests and scoped lint/typecheck passed. All four opt-in development smoke events were subsequently received. On Dec 25, Andrew approved stateless cookieless tracking in PostHog Dev only. Version 82 (`eba07195-3a2f-498d-b2f8-11629762c701`) adds standard public-only pageviews using a separate cookieless client, with query/fragment scrubbed and no private routes or user profiles. 260 SDK and TableCards tests passed; typecheck, lint and dev build passed. Version 82 had incorrect content types from the manual direct asset upload (HTML and new JS served as application/octet-stream); rolled back to version 81, verified recovery, then repaired deployment with correctly typed unique artifact bytes and JS revision suffix `-mime-r1`. Version 83 (`b450a48f-7014-4f8a-b2f2-a22ea2a3b205`) passed 22 exact SHA-256/MIME response checks at 0% traffic, then promoted to 100% and verified the homepage, six-card preview, privacy analytics off and Excel guide in-browser. Version 83 yielded three standard pageviews but the native overview was zero: all retained the unprocessed cookieless sentinel, without session or SDK metadata. Version 84 (`f9938614-135c-491b-b68f-5e6c94f1d6dc`) preserves the required SDK cookieless marker, validates the sentinel and strips client IDs/private fields. The pinned SDK integration test confirms the real marker and no client storage. 261 SDK/web tests, typecheck, targeted ESLint (Nx graph unavailable), build and 22 pre-promotion exact-content/MIME checks passed; live homepage, privacy consent off, guide and creator verified. Await ingestion/overview proof. Andrew also requested operational error reporting regardless of optional analytics consent. Version 85 (`395e54b0-f255-4d54-825a-b65e71e7145a`) introduces a separate Dev-only BFF SDK error path with fixed error codes, sanitized first-party bundle frames, consent-independent bounded reporting and no raw exception messages, user data or private routes. The actual SDK test with consent declined confirmed required cookieless/error fields and no client IDs, and one clearly labeled synthetic Dev smoke payload received HTTP 200 from the capture API. 262 SDK/web tests, scoped lint/typecheck, 22 MIME/hash checks at 0%, and browser homepage/privacy/creator six-card preview passed. PostHog ingestion warnings confirmed five cookieless events dropped for missing `$raw_user_agent`. Version 86 (`c59c6ef8-078a-4c42-8250-f030308f88e2`) preserves that mandatory SDK hash input in both public pageviews and sanitized exceptions, retaining provider server-side hash and no stored browser IDs. Corrected real SDK tests and 22 MIME/hash checks passed; live Privacy (optional analytics off), homepage and guide verified. One directly replayed, clearly labeled SDK-generated Dev error payload with required UA received HTTP 200; Native Dev results confirmed: explicit current-day Web Analytics showed 4 views, 1 visitor and 1 session; PostHog processed 3 actual TableCards pageviews and 1 auth-dev public root pageview with server session IDs and no stored raw UA. Error Tracking grouped the single labeled Dev smoke issue. Auth Dev version 19 (`03d35e37-d1ef-4a07-96e5-cbf399c91d34`) passed 11 public MIME/hash checks and preserved the protected shim 307, then browser public root and TableCards sign-in handoff loaded without capturing sensitive query. Studio/auth share the existing SDK for configured public origins and limited operational error reporting. Studio local production-token build has four public telemetry pages; auth production bundle assertion passed. Scoped tests/lint/typecheck across all five affected projects passed. Andrew authorized production merge only after release checks; production unchanged so far.

- [Production checks](https://github.com/kabytaa/bff/actions/runs/51514646523) passed for TableCards at `c6749b4`. Desktop and mobile verified the [Excel guide](https://tablecards.tofler.app/print-place-cards-from-excel), including the matching CSV and PDF, imports with a final line break and home page site-name markup. Compare US search impressions and first exports against the [December 23 review](projects/tablecards/docs/reviews/261223-search-and-ai-visibility.md#how-to-measure-progress) before adding more pages.
- [TableCards Free](https://tablecards.tofler.app/) now has the event film, public sample, artwork-aware layout and [optional analytics choices](projects/tablecards/docs/reviews/261220-optional-analytics.md#returning-visitors). [Release checks](projects/tablecards/docs/operations.md#december-20-homepage-release) passed on desktop and mobile WebKit. Physical iPhone playback and opt-in impact remain unverified. Paid checkout stays off.
- [Convex Professional](https://dashboard.convex.dev/t/andrew-tofler/settings/usage) is active. Continue [bounded checks](AGENTS.md). Production checks reporting and business errors. Development stays on uptime only. Both production services send scheduler and concurrency statistics to [PostHog Logs](https://eu.posthog.com/project/397025/logs).
- [Payment recovery](.agent/plans/261214-tablecards-mvp-launch.md#convex-usage-follow-up--december-15) keeps immediate webhook handling, schedules retries per event and checks for missed work hourly. All 315 BFF integration tests passed locally.
- [Launch handoff](.agent/plans/261214-tablecards-mvp-launch.md#december-19-launch-handoff) — Telegram accepted both test messages and the first scheduled report. Search Console ownership is verified. [Checkout host fixes](.agent/plans/261214-tablecards-mvp-launch.md#december-19-checkout-domain-review) passed production checks. Manual Paddle review requested. Await the reply before resubmitting. Payout setup and the sub-$10 request remain open.
- The physical print check is closed. Prior billing and release notes below describe their respective checkpoints.

- [AGENTS.md](AGENTS.md) now instructs contributors to check the relevant glossary before naming or renaming shared concepts. [Billing Atlas glossary](https://tablecards-billing-atlas.kabytaa.chatgpt.site/).
- [Tofler Studio](https://tofler.app/), [TableCards](https://tablecards.tofler.app/) and shared auth previously shipped `3728667` from [PR #7](https://github.com/kabytaa/bff/pull/7). Studio uses product-owned listings and identifies KooMasha Solutions. Both Studio hostnames and all 16 public TableCards checks passed. [Release evidence](.agent/plans/261205-tofler-studio-site.md#december-5-directory-and-policy-revision).

- [PR #4](https://github.com/kabytaa/bff/pull/4) released the Event Pass confirmation and passed 14 public production checks at that checkpoint. [Event Pass release evidence](projects/tablecards/docs/reviews/261203-payments-development.md#event-pass-production-follow-up).

- [TableCards development](https://tablecards-dev.tofler.app/) and its shared checkout were deployed from `fc9f995`. The requested reset preserved business, offer and discount configurations and Example development data. The three linked Sandbox subscriptions were canceled, including the January 3 renewal fixture. [Deployment and reset evidence](projects/tablecards/docs/reviews/261203-payments-development.md#december-4-development-deployment-and-reset).
- Andrew's fresh development workspace completed an Event Pass Sandbox purchase with one verified payment and project-scoped access. The development web follow-up shows the active pass and a link to the project on Account. Its 500-card limit and editor badge passed desktop and phone browser checks. [Event Pass evidence](projects/tablecards/docs/reviews/261203-payments-development.md#event-pass-confirmation-on-return-to-tablecards).

- The [PR #3](https://github.com/kabytaa/bff/pull/3) release includes the shared checkout and customer-screen changes. TableCards now has a shared Sandbox/Live code path, first paid checkout setup, and Owner stop-renewal. Live credentials, Paddle account setup, publishing live offers and deployment remain separate. [Configuration](docs/operations/provider-accounts-and-secrets.md#paddle) · [Schema](docs/architecture/261203-payments-development-schema-review.md#december-4-live-preparation).
- Repository lint, type checking, tests, builds, bundle assertions, secret scan and local browser checks passed. [Live candidate evidence](projects/tablecards/docs/reviews/261203-payments-development.md#december-4-live-candidate).
- Start prelaunch TableCards with fresh fixtures and an empty support inbox. Scope the support reset to TableCards and verify new case creation. [Release data decision](.agent/plans/261203-paddle-payments-tablecards-development.md#prelaunch-data-decision).
- The advanced-clock rehearsal passed in both modes with signed test events and mocked provider readback. A failed renewal and successful retry produced one funded renewal, and redelivery preserved it. A new Sandbox subscription and billing cycle are needed for native renewal evidence. [Renewal evidence](projects/tablecards/docs/reviews/261203-payments-development.md#renewal-rehearsal-with-an-advanced-clock).
- Both development backends support verified cancellation status. The local candidate adds self-service dispatch to the Account screen. The synthetic lifecycle test confirms retries reconcile the original request, a concurrent plan change is fenced, and the subscription retains its paid-through date. [Cancellation evidence](projects/tablecards/docs/reviews/261203-payments-development.md#cancellation-status-readback).
- BFF development `dev-payments-261204-a2371000ba7e` passed genuine Paddle redelivery with one payment and unchanged access. A separate Sandbox refund opened one internal operator case with no mail. Full local checks, Astra recheck and all 39 hosted journeys passed. [Payments evidence](projects/tablecards/docs/reviews/261203-payments-development.md#signed-sandbox-redelivery).
- Paid billing still needs a Live Paddle connection and native renewal evidence. [Release gaps](projects/tablecards/docs/reviews/261204-tablecards-customer-perspective-review.md#production-readiness-checkpoint-before-live-preparation).
- Reviewed the remaining customer screens and aligned the shared Tofler sign-in and checkout screens with the TableCards design. The local candidate also improves phone Designs and Contact and handles missing routes. The desktop and phone no-charge checkout journeys passed. [Customer screen review](projects/tablecards/docs/reviews/261204-tablecards-customer-perspective-review.md#customer-screen-design-review).
- Reviewed Account in the local preview for a Free Owner, Studio Owner and Studio Member. Usage fits in two columns on phones, with plan and team actions beside the relevant figures. Desktop and phone verified plan links, team permissions, checkout eligibility and workspace rename. [Account follow-up](projects/tablecards/docs/reviews/261204-tablecards-customer-perspective-review.md#account-follow-up).
- Reviewed TableCards as a first-time planner and invited Studio teammate. The local candidate puts the guest list and sign-in guidance up front, focuses the invitation, moves phone editor Help into the header, and prioritizes Open on saved projects. [Customer perspective review](projects/tablecards/docs/reviews/261204-tablecards-customer-perspective-review.md).
- Unified checkout is live in TableCards development at `e67f049`. TableCards shows the same checkout controls for eligible offers. BFF routes the purchase and the shared payment page displays the test-card notice. Hosted mobile `EVENT50` and desktop/phone no-charge checkouts passed. [Development evidence](projects/tablecards/docs/reviews/261203-payments-development.md).
- Completed and verified a requested single-workspace reset in TableCards development. The temporary cleanup functions were removed after verification.
- Published the TableCards and shared billing development Workers from `ffd6927` after Cloudflare reauthentication. Hosted mobile WebKit confirmed the scoped checkout notice, `EVENT50` payment, and funded project save. That workspace had active Sandbox checkout before the development reset above.
- The [payments brainstorm](.agent/brainstorms/261015-paddle-payments.md#current-proposed-erd-and-contract--2026-10-24) is the source for design decisions.
  The [independent consistency review](.agent/brainstorms/261015-paddle-payments.md#december-3-independent-consistency-review) is complete. Astra found one diagram correction and places to consolidate duplicate material. The fixes are published and no new product-policy choice emerged.
- [Billing Atlas](https://tablecards-billing-atlas.kabytaa.chatgpt.site) version 13 is owner-private. The 22-table diagram, glossary and examples passed hosted phone and desktop checks. Start with **Decisions &amp; evidence** for the current review. [Publication evidence](.agent/brainstorms/assets/261015-paddle-payments/interactive-erd/publication.json).
- [PR #3](https://github.com/kabytaa/bff/pull/3) is merged. The remaining paid billing checks are in the [payments plan](.agent/plans/261203-paddle-payments-tablecards-development.md). Both development backends carry the current checkout and change flow. Genuine Sandbox proof covers Event Pass, Planner Pro, public and private discounts, prepaid AI credits, an in-place Studio upgrade, a scheduled reduction, and an approved partial refund. [Development evidence](projects/tablecards/docs/reviews/261203-payments-development.md).
- The payment-method replacement now has an isolated zero-charge Paddle path for Owners and eligible Admins. The scoped claim is optional on existing subscriptions. Real hosted-development confirmation succeeded with a Studio Admin and left billing and access intact.
- Genuine Sandbox decline/retry, authentication, and cancellation-at-period-end readback passed. Inline previews for one-time extra quantities and monthly seats worked without Paddle catalog price IDs.
- Recorded walkthroughs use the real TableCards UI and Paddle Sandbox. Returning-account offers and failure notice capture passed integration tests. Native conversation messages and account memberships are active in TableCards development. The physical Business environment rename, same-account mock isolation and automatic renewal evidence remain open.
- [Paddle sandbox evidence](docs/research/261015-paddle-payments.md#latest-evidence-bounded-sandbox-proof--2026-10-24) records the completed test and cleanup. [TableCards product](projects/tablecards/docs/product.md) owns current commercial promises. The [family video record](.agent/artifacts/261030-bitzee-doghouse-hebrew/README.md) records its completed private delivery.

## Earlier October production checkpoint

- Andrew authorized review, cleanup, PR completion and production deployment.
  [PR #2](https://github.com/kabytaa/bff/pull/2) is merged. Operator work and
  test-user checkout are published. Final release b260092 passed CI, production
  deployment/smoke and public version readback on all checked surfaces.
  [Production evidence](projects/tablecards/docs/reviews/261014-operator-work-production.md).
- Production: [TableCards](https://tablecards.tofler.app),
  [backoffice](https://ops.tofler.tech), BFF exuberant-goldfinch-830 /
  TableCards clean-gerbil-451. Business Operator configuration revision 1;
  Gemma 4 + Jev, compact-v2, bot v6, mandatory basics/contact.
- Test checkout is operator-designated per Business customer, not a deployment
  switch: Customers → exact email/ID → Mark as test user. Requires a test Owner
  and all-test workspace; provider-paid grants are protected. Flag removal stops
  pending/new purchases but preserves access/data. Normal users cannot
  join/inherit test workspaces; legacy customer development-grant write is retired.
- Read-only support tools/assigned skills run automatically. Every substantive
  reply needs the operator's exact Send. Drafts are suggestions; Review is not Send.
- Eight approved shared Operator tables plus optional businessUsers.isTestUser
  and additive test_mock source are deployed. Missing flag=false; no backfill,
  old-user designation, deletion or new release-fix schema/index change.
- Shared machinery stays generic; TableCards owns content, branding, event/KPI
  definitions and evaluation fixtures. Customer events and overview trends,
  shared modern Help chat, Markdown, RTL and scoped themes are included.

## Verification and operations

- Full repository gate passes; 182 backend tests, 57 delivery tests, independent
  Astra safety/release reviews and fresh test-user desktop/phone journeys pass.
- 14/14 real production public browser checks pass. Two real helper answers have
  saved completed Gemma/Jev provenance. Actual Gmail intake, delivered receipt,
  private PNG regeneration and reply correlation pass: one case, two incoming
  messages, one receipt, no substantive reply sent. Production preview/designation
  deny anonymous callers; unsigned callbacks=403; signed self-sender is ignored
  before persistence. Development stores zero copies of these production events.
- Separate production gateway bff-operator-prod has verified global $3/day and
  $30/month fixed caps, including actual blocking proof/code2045 and exact
  restoration. Separate native runtime/event/mail secrets; no new credit purchase.
  Evaluation/experimental routes are absent from production.
- Mail: production help@tablecards.tofler.app; development
  help-dev@tablecards.tofler.app (revision9). Independent signed callbacks filter
  foreign/ambiguous routes before storage/fetch. Automatic receipts carry
  loop-suppression headers; permitted human replies remain supported.
- Generated caches were cleared and old ignored browser/build/test artifacts
  moved recoverably to /tmp/bff-release-artifacts-dhEMH7. Source/history and useful
  frozen paid-evaluation evidence are retained. No credentials/private state in Git.
- Development web was synced to the corrected contact/privacy wording. Production
  operator automation is explicitly disabled; no development identity was used.

## Remaining boundary

- This PR/release checkpoint is complete for the authorized no-charge preview.
  New roadmap work remains separate; Markdown-only handoff updates do not
  restamp the deployed b260092 release.
- Accepted quality checkpoint: 142/169 strict answers (84%); the 90–95% target
  remains unmet and improvement is deferred. Jev has no proven quality advantage.
  [Frozen comparison](projects/tablecards/support/evaluation-results/knowledge-matrix-2026-10-11T210245-209Z-summary.md).
- No-charge preview, not paying-customer launch. Personal-Google authenticated
  production journeys and physical launch checks were not newly performed.
  Native billing alerts remain unconfigured; concurrent cap overshoot is possible.
  Temporary setup/development credential rotation is recommended, not a missing
  access blocker. [Provider operations](docs/operations/provider-accounts-and-secrets.md).
- Payments, Monitoring and launch/legal acceptance remain later
  [roadmap stages](docs/factory/mvp-delivery-plan.md); rich logo/accent mail
  branding remains an unimplemented goal without an approved logo schema.
- On/after 2026-10-28, revisit Andrew's workplace-VPN reachability issue; obtain
  the exact browser/IT error rather than assuming domain-age blocking.

Product truth: [TableCards Product](projects/tablecards/docs/product.md).
