# Brainstorm: TableCards Monitoring and Business Development

> **Status**: Active discussion.
> **Created**: 2026-12-06
> **Last updated**: 2026-12-14
> **Repository baseline**: BFF remote main `7952635`. The shipped Studio and
> TableCards release is `3728667`. The working checkout retains earlier
> payments evidence.

## December 14 decision

The [MVP launch plan](../plans/261214-tablecards-mvp-launch.md) takes precedence for TableCards. Start with organic search and a measurable Free journey. Keep advertising and direct outreach deferred. Separate development and production analytics. One daily summary groups Businesses, with alerts sent separately. The broader agent workspace below is exploratory.

## Context and outcome

Andrew asks to explore Monitoring and Marketing together while he handles
Paddle verification. The existing roadmap owns Build 6 and Build 7. The
[October discussion](261007-remaining-mvp-priorities.md) records earlier
provider research and Andrew's choice of Telegram. It remains historical.

The common journey is a planner who starts with a guest list and gets a
printable PDF. Monitoring answers whether the service is working and who
needs to investigate. Marketing answers whether the right people can get
the promised result and what made them try it. Run the pre-purchase part
while Paddle verification proceeds separately.
[MVP roadmap](../../docs/factory/mvp-delivery-plan.md#build-6--monitoring).

### MVP priority

Andrew wants the fastest launch that gives us evidence for the next fix.
For the first small U.S. pilot, use the existing Free flow with real jobs
of up to 25 cards. Check that the PDF prints at the right size. Observe
where each person stops between opening a guest list, seeing the preview,
signing in and getting a correct PDF. Record elapsed time, assistance and
the reason for stopping when known. Ask about the printed result. Existing
events and a short pilot note are enough to start learning. Keep guest
names and files out of the notes.

Use the daily Telegram summary to show progress and the main point of
friction. Keep urgent failures on the separate alert path. Fix anything
that prevents completion or puts customer data at risk first, then test
the most common obstacle with the next participants. Defer cosmetic work,
custom dashboards and campaign automation. A Free pilot can give evidence
while the Live connection is prepared. The [commercial launch checks](../../docs/factory/mvp-delivery-plan.md#launch-acceptance)
still apply.

## Build 6 — Monitoring

The production workflow already checks TableCards, shared auth and BFF health
and deployed versions during releases. Its signed-out session probe expects
401. That evidence confirms the public routes and session boundary at deploy
time. A December 6 readback also confirmed release `3728667` on the web,
shared auth and the TableCards gateway, with healthy Convex endpoints.
Continuous availability and alert delivery still need to be proven.
Existing Cloudflare and Convex diagnostics can help investigate the cause.
[Production checks](../../tools/production-delivery/src/smoke.ts).

| Option | What it covers | Effort and trade-off |
| --- | --- | --- |
| External checks and existing diagnostics | Use a managed monitor to check a few public routes from outside the application. Route outage and recovery notices to Telegram. Use provider diagnostics for investigation. | Low. Covers service reachability and gives an alert path independent of the app. A healthy route can still coexist with a broken sign-in or export. |
| External checks plus selected failure signals | Use the same probes and route sustained unexpected failures for a small number of routes or operations. Start with sign-in or PDF export where the failure requires intervention. | Medium. Can catch a usable-looking site with a broken workflow. Requires a reliable signal, a safe threshold, bounded volume and verified delivery. |

Start with external HTTP checks for the TableCards entry point and the shared
auth/BFF dependency used by the production smoke test. Check a meaningful
response or version where possible. Grafana Cloud is a candidate with HTTP
probes and a Telegram contact point. Confirm account eligibility, retention,
expected usage and actual phone delivery before selecting it. Historic provider
pricing is a lead to recheck. [Grafana HTTP checks](https://grafana.com/docs/grafana-cloud/observe-and-act/testing/synthetic-monitoring/create-checks/checks/http/),
[Telegram contact points](https://grafana.com/docs/grafana-cloud/observe-and-act/alert-and-measure-reliability/alerting/configure-notifications/manage-contact-points/integrations/configure-telegram/),
[Cloudflare Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/).

The initial alert should identify the environment, affected service, timing,
and a protected diagnostic link. A candidate rule waits for consecutive
failures, groups repeats, and sends a recovery message. Ordinary signed-out
responses and expected denials stay out of the incident count. Prove alert and
recovery using a controlled failure in an approved test monitor, then verify
healthy public production readback. A verified error and delivery failure case
are still part of Build 6 acceptance. Existing normalized PDF/AI failure
outcomes, mail delivery states and payment reconciliation states are candidate
signals. Use an allowlisted synthetic failure and a mocked stalled support
delivery to test alerts while Live is pending. [Product outcomes](../../projects/tablecards/backend/convex/operationEvents.ts),
[payment event processing](../../platform/bff/service/convex/paymentEvents.ts),
[support delivery state](../../platform/bff/service/convex/operationsState.ts).

Technical rules and incident detail belong in the monitoring service.
Repeatable provisioning belongs in the validated operator workflow where the
provider supports it. Backoffice stays the source for authorized customer and
support context. A later AI triage pass can summarize a small redacted
incident packet and suggest a check. Alert delivery works independently of AI.
[Narrow monitoring ownership](261007-remaining-mvp-priorities.md#use-the-monitoring-tool-directly-rather-than-mirror-it).

### Daily Telegram report

Andrew wants one daily Telegram message with a section per Business. Use the
same fields in each section. Start with new sign-ups, active customers, the
main successful product outcome, and a count of meaningful failures. For
TableCards, the main outcome is PDFs ready. Count qualified leads separately
once there is a known source, such as a recorded pilot enquiry. Label an
unavailable metric explicitly. A zero means the source was checked and found
no occurrences. Show an outage in shared infrastructure once in the message.

Immediate alerts are separate from the digest. At current traffic levels,
send each distinct issue that matches a minimal alert rule. Group repeated
failures during the same incident and keep ordinary activity in the digest.
Report failures from the chosen technical monitoring source with a clear
definition of what it covers. Distinguish an unavailable source from a quiet
day. Default to production activity and label any prelaunch test report.

Use the existing BFF `businessEvents` and business-specific KPI definitions.
`businessEvents` already has an environment and occurrence-time index. Read
one bounded day per relevant environment and reduce the results to counts
before formatting the message. Keep the delivery workflow in operator
automation and the underlying detail in its existing authorized interfaces.
The seven-day backoffice overview uses a capped sample, so an exact daily
report needs its own bounded date query or a paginated calculation. Flag an
incomplete calculation instead of displaying it as an exact total.
[Event schema](../../platform/bff/service/convex/schema.ts),
[Operator overview](../../platform/bff/service/convex/operations.ts),
[TableCards KPI definitions](../../projects/tablecards/support/operator-work.full-reference.ts).

### Convex cost and retention

Generating the digest from existing event rows adds a scheduled call and a
bounded read. It does not need a second store of business events or raw
technical logs. Keep raw logs with the monitoring provider. Convex bills
database reads and writes as database I/O and records storage separately.
For illustration, reading 1,000 existing rows per day at about 1 KB per row
would read about 30 MB of document data in 30 days, before indexes and other
overhead. This is a workload example, not measured usage. Convex lists
1 GB of included database I/O on its entry plans. Total spend depends on the
team's plan, region, document sizes, and shared workload. Measure actual daily
I/O before introducing daily totals stored in the database, and revisit
retention or summaries if the measured volume warrants it.
[Convex resource pricing](https://www.convex.dev/pricing),
[indexed ranges](https://docs.convex.dev/database/reading-data/indexes/),
[usage metrics](https://docs.convex.dev/production/usage-limits).

## Build 7 — Marketing

### Self-service growth and observed trials

Andrew shared *BFF: Product roadmap and shared AI architecture* on
2026-12-14. The record prioritizes TableCards, personalized bedtime stories,
an agent-first shared data platform with family finance as a possible first
use, then ContentChase. These are research priorities. The separate proposal
for metering AI inside products is independent of the outside agents that
help run each Business.

The goal is for customers to discover the product, get a useful result and
pay without a founder sales call. Keep the two kinds of evidence separate.

| What the agent investigates | Evidence to keep | Main limitation |
| --- | --- | --- |
| Can a real customer finish the job? | A qualified contact, observed trial, time to the first correct result, help needed and the reason for any difficulty. | A successful invitation tells us little about whether strangers will find the product. |
| Can customers find it and succeed independently? | Source where known, first useful result, verified purchase, repeat use, and delivery and support costs. | Search interest alone cannot establish conversion or margin. |

Use conversations to learn what people call the problem. For example, if
planners ask how to print wedding place cards from a spreadsheet, the agent
could draft a guide using those words and propose a search experiment.
Track unassisted first exports from the guide separately from observed
pilots. Keep anonymous visitors out of the lead list. The agent can
choose channels and document outcomes. Andrew owns product and indexing
changes.

For the daily report, distinguish first successful users from total output.
One planner making three PDFs is one newly activated planner if this was
their first success, and three PDFs ready. A single day's export events
alone cannot prove first use. Show first use as unavailable until a
reliable source can distinguish it. Search Console and PostHog are candidate
sources for discovery and behavior. The supplied record describes a PostHog
connection with no events at the time. Verify coverage before reporting
conversion. Keep personal content out of analytics and Telegram.

The record proposes a possible `$20–$50` ad test. At its historical estimate
of `$2.91` per click for “printable place cards,” that buys roughly 7–17
clicks, enough to check tracking but very little evidence of demand.
The [accepted learning gates](../../projects/tablecards/docs/product.md#assumptions-and-learning-gates)
still describe a later capped `$150–$200` experiment. Neither amount
authorizes spending. Revisit economics only when self-service conversion
can be measured.

### TableCards discovery and observed trials

The product already sets direct US planner/stationer and print-shop discovery
before a broader organic or paid launch. Start with a few independent
planners or stationers who have a real event job within the 25-card Free
limit. This is the first slice of the existing learning gate. A candidate
message is “Turn your guest spreadsheet into print-ready place cards.” The
person can import and preview the cards before Google sign-in. Saving and PDF
export require sign-in. Capture time to first correct PDF, whether they can
print it at actual size, and where they need help.
[Product workflow and audience](../../projects/tablecards/docs/product.md#purpose-and-launch-hypothesis),
[learning gates](../../projects/tablecards/docs/product.md#assumptions-and-learning-gates).

| Option | What it covers | Effort and trade-off |
| --- | --- | --- |
| Observed pilot with current events | Count invited participants and observed previews in a small pilot record. Reuse existing project-save and successful PDF-export outcomes for confirmed activation. Ask participants to confirm the printed result. | Low. Gives direct evidence of where people struggle. Manual observation covers the anonymous gap, and the sample is too small to compare channels reliably. |
| Minimal campaign attribution | Carry an allowlisted campaign label through the first use and sign-in where justified, then join it to the existing export outcome. Show unknown sources explicitly. | Medium. Useful when comparing channels. Requires checking privacy disclosures, handoff persistence and deduplication before relying on campaign conversion. |

Start with the observed pilot. Count the first completed export per
participant. The existing `pdf.export_completed` outcome means the renderer
finished and the file is ready. Track successful download and physical print
by observation. Current public navigation has no verified campaign-to-account
join, so treat source as manually observed or unknown until it is proven.
Record technical failures separately from abandonment or confusion.
[Product event emission](../../projects/tablecards/backend/convex/operationEvents.ts),
[export outcome](../../projects/tablecards/backend/convex/exportState.ts).

The accepted learning gate is five observed real-file pilots, with four
producing a correct PDF within ten minutes without operator repair and a
physical print check. Recent public production smoke reached the real Google
sign-in screen. The signed-in Free export has synthetic desktop and phone
journey evidence. The live landing page sends `X-Robots-Tag: noindex, nofollow`.
Organic search material can be drafted while the direct pilot runs. Search
indexing is a separate release choice. [Journey evidence](../../projects/tablecards/docs/reviews/261204-tablecards-customer-perspective-review.md),
[public headers](../../projects/tablecards/workloads/web/public/_headers).

A marketing agent can draft copy, organize observation notes and summarize
aggregate outcomes for Andrew. Use a protected operator report for cohort counts
and de-identified feedback. Customer-facing pages remain the existing entry,
editor and sign-in. Any future attribution belongs in the existing Business
event flow and should carry only the needed campaign and outcome fields.
Actual outreach, channels and spend remain decisions for the experiment.
The paid funnel will use provider-confirmed payments when those are available.

### Data and workspace for outside agents

Andrew wants to start the daily digest, alerts, and business development
together. He chooses and runs the outside agents. The design here gives those
agents current facts to work from and persistent records their next session
or a different agent can use. Lead research is the first use case for this
workspace. The older company-organization discussion remains historical.
[External advisor discussion](../../docs/architecture/future-ideas.md#business-automation-and-commercial-advisors--exploration-2026-10-08).

| Record | What it contains | How an agent uses it |
| --- | --- | --- |
| Business brief | Product, current public prices and availability, target customer, desired outcome, operating limits, and claims that need evidence. The owner sets standing scope and sources are dated. | Decide which opportunities to investigate and what actions are within scope. |
| Plan and results | Objective, experiment and rationale, evidence that the audience is there, task owner, date, observed outcomes and next decision. | Choose and compare tactics, see what already ran, and decide what to improve or stop. |
| Leads | Business, prospect organization and website, source and date, fit evidence, public contact route where relevant, owner, stage and next action. Preserve dated contact or reply evidence and opt-out status where applicable. | Check for duplicates, propose a contact, and see whether a prospect was already contacted or replied. |
| Read-only activity summary | Dated Business counts for known sign-ups, usage, successful outcomes and errors. Include the period, metric definitions, freshness and missing sources. | See what actually happened and decide which observation or experiment to investigate next. |

One lead row can initially represent one prospect organization for the
relevant Business. A newly found candidate becomes a qualified lead when
it meets that Business's documented fit criteria. Record intended messages,
actual outreach and observed replies as distinct states. For an automated
action, record which standing instructions applied, who acted, when, the
outcome and the next step. Use the minimal contact information needed and
retain the applicable opt-out state. Account details, customer project
contents, raw logs, and credentials stay in their source systems.

For example, the TableCards brief can ask an agent to find an independent
event planner with a small upcoming job. The agent records the planner's
public business site, why the workflow looks relevant, and a proposed pilot
invitation. A later session can read whether the invitation was sent, whether
they replied, and whether an observed pilot produced a correctly printed PDF.

### Recommended first autonomous workflow

Give one outside agent responsibility for learning how to reach independent
event planners or stationers and help them produce a correctly printable PDF.
The agent chooses the opportunities to investigate and the experiments to try.
For example, it could find communities where planners already ask about
spreadsheet-to-place-card workflows, identify useful search terms and draft
a guide, or look for a pattern in the pilot feedback and improve product copy.
Direct lead outreach is one possible experiment.

Standing instructions cover the outcome, the audience and product claims,
available time or spend, and the actions the agent is authorized to take.
The agent checks the relevant community or platform rules when it considers
an opportunity. Research, marketing content, outreach and experiments can
proceed within the standing authority. Ideas that require product code or
configuration changes become proposals for development, including changes to
sign-up and search indexing. The current public product sends `noindex`, a
fact the agent should account for in any search proposal.
[Public site headers](../../projects/tablecards/workloads/web/public/_headers).

For each experiment keep the audience, rationale, action taken, effort or cost,
measurement period, observed result and next step. A lead register supports
experiments involving direct contact and preserves opt-outs and contact history.
The digest reports which experiments ran and the available counts per Business,
including qualified leads, replies, pilots and completed exports where relevant.
The technical alert path stays independent of the business agent. Andrew chooses
and runs the outside agents.

| Workspace option | Useful when | Effort and trade-off |
| --- | --- | --- |
| Private editable workspace with a short brief and a lead/plan register | A small pilot with people and agents using whichever tool Andrew selects. One structured sheet or document collection per Business is enough. | Low. Easy to inspect and change, with some manual handoff and checks for duplicate or stale rows. Use a workspace whose access boundary matches what the agent is allowed to see. |
| Narrow BFF integration with the workspace | Several agents need reliable shared access, or manual refresh and duplicate handling start consuming real time. | Medium. A scoped aggregate read and a narrow lead update path can reduce manual sync. Access, deduplication and the source of truth must be explicit before implementation. |

Start with the private workspace. Check the outside agent's actual read/write
access before choosing a connector or data format. Use a manually shared
structured extract where a tool lacks the needed connection. Keep BFF as the
source for verified product and payment activity, the monitor for technical
incidents, and the workspace for plans and lead history. The one daily
Telegram digest can include counts from each available source per Business.
Show leads as unavailable until a source is connected or a manual count is
recorded. Display aggregate counts in Telegram and keep contact details in
the workspace. [Operator evidence model](../../docs/architecture/operator-work.md),
[published TableCards listing](https://github.com/kabytaa/bff/blob/7952635/projects/tablecards/studio-listing.ts).

## Current direction and open questions

Carry the daily digest, distinct immediate alerts and the autonomous Business
workspace into the same discussion. Andrew sets the first Business objective
and operating scope. The agent discovers channels and proposes or runs tests
within that scope. The reporting time and timezone and the workspace the outside
tools can use remain open. A first pass can use the existing Free journey while
the paid checkout connection is pending.

### Four jobs the Business agent could own

| Starting job | What the agent actually does | Trade-off |
| --- | --- | --- |
| Find and run pilots | Find people with an upcoming event, invite a relevant prospect to try TableCards, coordinate the trial and record where they got stuck. | Fastest route to actual workflow evidence. Progress depends on prospect response and takes time per trial. |
| Create useful content | Find repeated questions in search or communities, make a guest-list template or a printing guide, and distribute it where it is useful and allowed. Propose SEO improvements to development. | Can keep bringing people in after publication. Early results may be slower to attribute. |
| Build partnerships | Identify print shops, stationers, planners' groups and newsletters with an overlapping audience. Pitch a joint demo, useful resource or referral experiment within the agreed scope. | One good relationship can bring several trials. Partner conversations usually take longer to mature. |
| Investigate the market and customer journey | Compare public alternatives, review feedback and aggregate results, test different explanations of the value, and turn repeated friction into evidence-backed proposals for the product team. | Improves the Business's understanding of why people use the product. Evidence takes longer to build at low traffic. |

Start with pilots as the primary outcome. Let the agent independently choose
which discovery and marketing tactics help it find the trials. Have it capture
repeated feedback so customer insights inform the next experiment. Development
owns any subsequent code changes. The existing paid-acquisition sequence still
applies.

### Business outcomes across different products

Andrew asks to design the Business role around what each product needs to
become successful. Lead research is one activity. Across products, the agent
can learn which problem customers care about, find people with that problem,
help them get their first useful result, follow up to learn whether they
return or recommend it, and track whether revenue can cover delivery and
support. It can use conversations, observed trials, feedback and recorded
outcomes before product metrics are available. When repeated friction needs
a product change, give Andrew the observed problem and supporting evidence.

| Product idea | Candidate customer outcome to investigate |
| --- | --- |
| TableCards | A planner gets accurate, printable cards from a guest spreadsheet and uses the workflow again for another client. |
| ContentChase | A web agency collects approved client materials through a shared request with fewer follow-ups, then repeats the workflow for another site. |
| Personalized bedtime stories | A parent can quickly make a story suited to the child, and the family wants another story on a later night. |
| Agent-first shared data platform | A household uses its agent to record expenses, then family members return to a shared spending dashboard outside the chat. |
| Kindergarten photo sorting and sharing | Staff can distribute photos with less manual sorting, and each family receives the photos intended for them. |

The outcome examples are hypotheses for discussion. Kindergarten photo sorting
remains an earlier example outside the December 12–13 shortlist.
[Studio product examples](261205-tofler-studio-public-copy-draft.md#internal-review-notes--exclude-from-public-pages).

### Managing leads and conversations for a mostly U.S. audience

Andrew wants outside agents to run the full lead workflow. They should find
potential prospects, record why each fits the Business, choose how to start a
conversation, handle routine replies, and maintain the current outcome and
next step. The U.S. is the primary audience for now. Each Business still
defines its customer and what makes a lead relevant.

| Way to start | When it fits | What the agent can learn |
| --- | --- | --- |
| Personal written business outreach | A public business contact route accepts relevant inquiries and the agent has a specific reason to approach the organization. | Whether the person has the problem now and is interested in an example or a trial. |
| Useful public answers and inbound conversations | People are already asking relevant questions in a community that permits the interaction. The agent can help in public and continue when someone wants more detail. | The words people use for the problem, which questions recur, and which visitors ask to try the product. |
| Warm introductions through a partner | A partner already serves the audience and has a reason to introduce the product, for example a print shop or a web agency. | Whether the partner sees value and can bring people with a real need. |

Start with short, relevant written conversations. Let the agent choose the
route based on the source, the person and the rules of the channel. The
conversation should discover whether the problem is real, offer one useful
next step, and capture the outcome. Use a sample, a pilot or a follow-up when
it fits. When using U.S. commercial email, set up accurate sender identity
and subject lines, the required disclosure, a valid postal address and a way
to opt out. The same federal rules cover business-to-business commercial
email. Verify the setup before activating email outreach. [FTC guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business).

Maintain one lead record per prospect within a Business, with the qualified
reason, source, channel, current status and next action. Keep the dated
message and reply history under the record or linked to an authorized thread.
Agents can continue in the same conversation and use shared opt-out and
contact history before initiating or following up. Keep verified sent and
replied outcomes distinct from drafts and assumptions. The daily Telegram
message can show qualified leads added, conversations started, replies and
pilots per Business. The underlying contact and conversation detail remains
in the private workspace. Channel setup and actual communications are
separate from this discussion.

## Decision log

| Date | Direction | Context |
| --- | --- | --- |
| 2026-12-06 | Andrew opens a combined Monitoring and Marketing brainstorm. | Paddle verification stays with Andrew. Both discussions use the live TableCards service and build on existing evidence. |
| 2026-12-06 | Andrew wants one daily Telegram report with consistent counts per Business and a minimal immediate-alert scope. | Reuse existing usage events, show error counts by meaningful source, and keep the first version's Convex reads and storage small. |
| 2026-12-06 | Andrew wants the digest, alerts and business development to start together, using outside agents for lead work. | Explore the business facts, outcomes, plans and lead history the agents need to read or update. Andrew chooses and runs the agents. |
| 2026-12-06 | Andrew wants the routine business workflow to run autonomously. | Proposed first scope is an end-to-end TableCards pilot under standing instructions. Agents maintain lead and task records and surface exceptions. |
| 2026-12-06 | Andrew wants the agent to discover relevant channels and ways to improve the Business. | Give the agent a goal and operating scope. It chooses and evaluates experiments, which can include communities, search, product messaging or direct lead outreach. |
| 2026-12-06 | Andrew wants decision questions to include options and a recommendation. | State the main trade-off and the recommended starting choice in the same question. |
| 2026-12-06 | Andrew asks to compare four broader jobs for the Business agent and clarifies its code boundary. | The agent can research, promote, coordinate and suggest product changes. Development owns changes to system code. |
| 2026-12-06 | Andrew asks to consider what makes Businesses successful beyond TableCards and lead generation. | Use the previously recorded product ideas to explore different customer outcomes, repeat use and sustainable operation. |
| 2026-12-06 | Andrew wants agents to find and manage leads, talk with them, and focus mostly on the U.S. | Compare ways to start conversations while keeping channel discovery with the agent. Record reply history, next steps and outcomes in the Business workspace. |
| 2026-12-14 | Compared the December 12–13 decision record with the existing pilot criteria. | Recommend measuring assisted learning and independent adoption separately. The roadmap, spending authority and outreach permissions remain unchanged. |
| 2026-12-14 | Andrew prioritizes a fast MVP launch with enough evidence to improve it. | Focus on successful customer outcomes, where people stop and why. Defer polish and extra tooling until evidence warrants them. |
| 2026-12-14 | Andrew includes finishing the Live payment connection in the MVP. | Paddle reports completed onboarding. Only the parent domain is approved. Verify the shared checkout host and payment flow before counting paid conversions. |
