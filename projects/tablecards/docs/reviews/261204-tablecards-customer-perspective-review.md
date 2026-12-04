# TableCards customer perspective review

Created and updated 2026-12-04. Fix-and-verify on `build/paddle-payments-tablecards-development`, based on `968c206` in [draft PR #3](https://github.com/kabytaa/bff/pull/3).

The baseline used the published development frontend and synthetic development identities. The after pass used a locally built frontend served to Playwright at the registered development origin with the same development auth, account, project and PDF services. No frontend or backend release was deployed. The two customer perspectives come from the accepted product workflows. Actual marketing channels and customer behavior remain unvalidated. [Product](../product.md), [Application](../application.md), [previous app review](261006-tablecards-remediation-app-review.md), [development payments evidence](261203-payments-development.md).

## Observations and fixes

| Severity | Entry and outcome | What changed |
| --- | --- | --- |
| P2 | A first-time planner follows the landing page to a printable PDF. The early editor spent the first screen on padding, save status and a disabled preview. Review advertised export before explaining sign-in. | Brought the list input forward, show complete preview when there are guests, and explain the sign-in and draft return at Review. |
| P2 | A Studio teammate opens an invitation and expects to join the named workspace. Marketing actions competed with the invite and a rejected account had no direct recovery. | Made the invite the primary action, explained which email to use, and added a sign-out recovery on permission denial. |
| P2 | A teammate opens an existing project on a phone. Floating Help could cover a step tab or other editor controls. | Put Help in the phone editor header and kept the same support dialog and feedback access. |
| P3 | On Projects, a teammate wants to open the existing event. Open, Make a copy and Archive had equal weight. | Emphasized Open, with copy and archive still visible and usable. |
| P2 | Help used the invitation URL path as page context. That path contains the one-time token. | Send the invitation route name and use a router visit key for context changes. Only the invitation workflow uses the token. |

## What each person sees along the way

- The planner starts with names and wants printable cards. Landing makes the
  PDF and free entry visible. The creator now leads from the list to the design
  and preview, with the included design already selected. Review explains
  sign-in before the action. The return preserves the draft and the saved
  project presents the PDF and a path back to Projects.
- The teammate arrives with a link and wants the shared event. The invitation
  identifies the Studio, says which email to use, and asks them to explicitly
  join after sign-in. Projects shows the joined workspace and the shared
  event, with Open ahead of secondary actions. The saved editor leaves its
  step controls clear on phones. Team shows the roster and their Member
  role with read-only controls.

## Direct verification

| Check | Result | Evidence |
| --- | --- | --- |
| Planner journey on desktop Chromium and mobile WebKit | pass | Landing → guest input → Review → synthetic sign-in → restored draft → printed PDF download → project reopen. Decoded title, three names and one page. Archive and restore passed after the change. |
| Editor controls and layout | pass | Guest input and preview availability inspected before and after. Mobile opened and dismissed the preview and Help dialogs. Keyboard activation returned focus to Help. Rechecked the saved editor at 320 CSS pixels. |
| Invitation and workspace role | pass | Signed-out invite → synthetic sign-in → explicit acceptance → shared project and Member roster on desktop Chromium and mobile WebKit. Neither device showed the private workspace’s event in the shared list. A wrong-email desktop user was denied and could sign out while staying on the invitation. |
| Help context on invitation | pass | The intercepted outgoing request contained the `/invite` page key. The interception fulfilled the request locally before it could reach a provider. |
| Applicable repository checks | pass | All 140 web tests passed in the full one-worker run. The older-preset test also passed on its own after it timed out during the first concurrent run. Affected Prettier, ESLint, TypeScript, repository ownership boundaries and the local Vite build passed. |

Matched captures use the same synthetic journey and viewport within each pair. The planner pass used desktop 1280 × 900 and phone 390 × 844. The teammate pass used desktop 1280 × 900 and phone 390 × 664. Capture files are under `/mnt/data/tablecards-perspective-review` for this handoff. No token, credential, real guest name, or payment detail is included.

## Account follow-up

A Free Owner arrives from the Account tab looking for plan and usage limits.
A Studio teammate arrives looking for their workspace, role and roster. The
desktop and phone baselines showed plan and team actions below the stacked
usage cards and workspace form. Members saw **Manage team** even though their
roster is read-only.

The local preview puts the workspace and role under the Account heading.
The four usage cards use two columns on phones, with **View plans** by the
offer and the Studio team link by the seat count. Members see **View team**.
Owners and Admins see **Manage team**. Checkout still preselects the offer
from a paid-offer link. The Owner-only rename form reports its result nearby.

Matched screenshots used the same synthetic Free Owner, Studio Owner and
Studio Member sessions in desktop Chromium at 1280 × 900 and mobile WebKit at
390 × 844. Plan navigation, owner rename and persistence, team roster access,
permission-specific offer notices, and a designated Owner's checkout review
action passed on both devices. A 320-pixel reflow check passed. The checkout
review stopped before payment handoff. The local build, 143 web tests,
TypeScript, ESLint, formatting and ownership boundaries passed. Account captures
are under `/mnt/data/tablecards-account-review`.

## Customer screen design review

The broader review covers customer screens. It extends the earlier planner,
invitation, project and Account evidence with Designs, Team, Contact, Help,
Feedback, Terms, Privacy, the support survey, unknown routes, and shared
Tofler sign-in and payments. The browser check used desktop Chromium and
phone WebKit, synthetic identities and local candidate builds.

| Area | Finding and change | Verification |
| --- | --- | --- |
| Tofler order review and payment handoffs | The quote used generic auth styling and scattered the total, terms and actions. The TableCards palette now carries into the shared shell, with a grouped order summary, readable totals and a clear Paddle action. Mock checkout, renewal retry and card replacement use the same layout. | Matched desktop and phone captures use the same synthetic quotes. A real no-charge development journey canceled and completed from the local TableCards and Tofler builds on both browsers. The simulated Paddle completion waited for verified order status. |
| Sign-in and ownership confirmation | The TableCards mark and paper surfaces now match the product. | Both views rendered with synthetic Google challenges and a local provider-button fixture. |
| Designs | Phone layouts placed a long read-only catalog before reusable tools. The catalog is compact and eligible users can jump to artwork and presets. | Free and Studio states, mobile layout and keyboard access to the preset controls passed. |
| Contact and Help | Mobile Help overlapped the message input. It now sits in the header with Feedback. | Phone form entry, launching Help, closing it and restoring focus passed. |
| Missing routes | A mistyped address showed a raw router error. It now shows the branded recovery page and Home link. | Both browsers followed a missing link and recovered through Home. |
| Team, legal and survey | Existing controls fit their screens and Team reflected the current role. | Owner, Member and Free team views, Terms, Privacy, Help, Feedback and incomplete and active survey states rendered. The active survey response was intercepted locally. |

[TableCards paper tokens](../../../../platform/bff/libs/config/src/tablecards-paper.css)
are used by both builds. A matched comparison set is available under
`/mnt/data/tablecards-checkout-review` for the Tofler views and
`/mnt/data/tablecards-system-review` for the remaining TableCards views.
The payment screenshots were rendered with local responses and no provider
or card details. The combined comparison file is
`/mnt/data/tablecards-checkout-review/customer-screen-comparisons.pdf`.

The final serial runs passed all 143 TableCards web tests and all 17 shared
customer-auth tests. TypeScript, lint, formatting, repository boundaries,
local builds, and the customer-auth production bundle audit passed.

## Scope limits

Real Google sign-in, paid checkout or providers, physical printing and a complete assistive-technology audit are unverified in this pass. Earlier development and production evidence remains scoped to its own release. Marketing audience, messages and conversion assumptions need customer evidence. A broader decision about guiding customers at their active-project limit is still available for product review. This pass preserves their access to draft creation, copy, archive and existing limit handling.

## Production readiness checkpoint before Live preparation

2026-12-04. [PR #3](https://github.com/kabytaa/bff/pull/3) is open and draft.
GitHub validation passed for `968c206`. The customer-screen fixes are local.

Andrew selected a fresh start for the prelaunch TableCards support inbox. The
release procedure must clear the scoped test conversations before activating
the new inbox and verify a newly created case. Migrating those disposable
conversations is outside the release. [Prelaunch data decision](../../../../.agent/plans/261203-paddle-payments-tablecards-development.md#prelaunch-data-decision).

| Boundary | Status | Remaining evidence |
| --- | --- | --- |
| Production preview, with real payments disabled | Unverified for this candidate | Review the release diff, run full CI and hosted regression on the exact candidate, and verify production target guards. For replaceable TableCards test data, verify fresh provisioning and any needed fixture reset using the [prelaunch data decision](../../../../.agent/plans/261203-paddle-payments-tablecards-development.md#prelaunch-data-decision). After authorized deployment, verify live versions and smoke checks, including real Google sign-in and the changed customer handoffs. [Release procedure](../operations.md#production-release-and-recovery) |
| Live Paddle payments | Fail for the current candidate | The current [Paddle transport](../../../../platform/bff/service/convex/lib/paddleTransport.ts) targets Sandbox and only accepts a Sandbox key. Add the separate production connection and signed event handling. Verify merchant and checkout-domain approval, payouts and written low-price terms. Finalize purchase disclosures and prove native renewal, cutoff and recovery. Keep optional promotion shapes and same-account mock trials gated until their behavior is verified. [Development evidence](261203-payments-development.md), [Paddle go-live checklist](https://developer.paddle.com/build/go-live-checklist/) |
| Paying-customer launch | Unverified | Verify delivery of production alerts for payment and support failures, approved public policies, and the measured print check required by the accepted launch scope. [Delivery plan](../../../../docs/factory/mvp-delivery-plan.md#build-10--launch), [print requirements](../product.md) |


## December 4 production release

Andrew authorized deployment of the **no-charge production preview** and a
fresh TableCards data set. The production inventory found a known operator's
workspace, one project, four old conversations, and no payment or subscription
records. The scoped reset removed 32 TableCards BFF rows, two dedicated app
rows, and one attachment. The post-reset query found zero rows and files in the
selected TableCards scope. Other Business record IDs and configuration matched
the pre-reset fingerprint.

[PR #3](https://github.com/kabytaa/bff/pull/3) merged as
`06c5c41187aab19a5d8cc6257b6acc983ace13a2` with the same tree as the reviewed
`fc9f995` candidate. The [main workflow](https://github.com/kabytaa/bff/actions/runs/47376999698)
passed validation, deployment, and its production smoke checks. The public
TableCards and shared auth metadata and both Convex health endpoints report
the new release. Production still has no configured Live Paddle connection.

All 14 public production checks passed across desktop Chromium and mobile
WebKit after aligning smoke assertions with the current pricing and sign-in
copy and using touch input for phone step navigation. Both browsers opened
Google's actual credential-entry screen. The smoke stopped there. It did not
create a customer account, save a project or submit a support case. The live
production readback confirmed zero TableCards users, accounts, sessions,
projects, support conversations and subscriptions. [Browser suite](../../e2e/src/production-smoke.spec.ts).
