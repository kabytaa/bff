# TableCards optional analytics review

2026-12-20 · Feature review and fixes on `ops/production-daily-monitor`
at `7dc596c` with the existing development changes. Baseline web deployment
`d0220cc6-b04e-4201-9d9e-0e24b44cffb8`. First reviewed development web deployment
`957cbcd5-b422-4944-b075-aea1b21df81a`.

**Medium, fixed** — A first-time planner had to scroll past the event examples
to find a provider-led question. The new bottom panel explains the purpose
and excludes guest names. Its position leaves Create, playback and the sample
clear, even on narrow screens. A visitor can keep working without answering.
A returning teammate can review or revoke their choice in Privacy.

**Medium, fixed locally** — The report omitted first-time success despite
having the data. The digest now distinguishes first-time and returning
customers from the opt-in sample without extra reads. During 08:00–10:00 UTC
on development, 24 of 101 successful homepage GETs were Worker requests.
Use the [traffic filter](../operations.md#weekly-product-review). Development
traffic is test evidence only.

**Design evidence** — A [controlled study](https://arxiv.org/abs/2001.02479)
found that hiding refusal increased acceptance. [CNIL guidance](https://www.cnil.fr/en/dark-patterns-cookie-banners-cnil-issues-formal-notice-website-publishers)
and [California guidance](https://cppa.ca.gov/pdf/enfadvisory202402.pdf)
favor clear, symmetric choices. Both actions are equally accessible in the
first layer. Settings explains the optional switch. The privacy notice names
the analytics service and explains the internal troubleshooting records.

**Pass** — Web and monitor unit tests, type checks, lint, web build and
eight targeted hosted cases on Chromium and mobile WebKit. Verified refusal,
reload, withdrawal, keyboard focus return, Escape, explicit save, no analytics
before opt-in, inline playback and fallback. Browser tests intercepted analytics
requests. Local checks also exercised Cancel, unchecked save, Global Privacy
Control and 320 px reflow. Rendered comparisons used synthetic signed-out
sessions with auth and help configuration fixtures.

**Unverified** — Physical iPhone, screen reader, live event ingestion for this
revision and any change in opt-in or export rates. No production changes,
report delivery, paid activity, sign-in or search submissions in this review.

## Shorter settings and privacy details

The follow-up development version `417beb6d-a41b-40c0-82cb-f83934f4e813`
keeps “No thanks” beside “Allow analytics” and an unchecked option in Settings.
[European consent guidance](https://www.edpb.europa.eu/system/files/documents/2023-01/edpb_20230118_report_cookie_banner_taskforce_en.pdf#page=5)
weighs against a second step to refuse or enabling optional analytics in
advance. The prompt names the exclusions. It avoids claiming anonymity
because a temporary visit identifier and connection information are involved.
The Privacy page puts the choice before “What analytics collects”.

**Pass** — All 180 web tests, type checks, lint, build and the four affected
hosted Chromium and mobile WebKit cases passed. The privacy disclosure
expands without enabling analytics. Rendered prompts and settings matched
the local candidate. Local Cancel, unchecked save, reload and browser
privacy signal checks passed at phone, small phone, tablet and desktop sizes.
The earlier coverage limits still apply.

## Homepage invitation

Development version `84ac966e-b35a-4107-a514-2e10fe3594e5` explains how
analytics helps spot where visitors get stuck making cards. The exclusions
have their own line. Of two rendered options, the terracotta and forest
buttons match the site's actions and make the choices easier to distinguish
than two identical green buttons. “Allow analytics” comes first visually
and in keyboard order among the two choices.

A [field study of notice placement](https://arxiv.org/pdf/1909.02638#page=8)
found the most interaction at bottom left, counting both decisions. The
desktop panel stays there. We have no evidence yet of a change in the
TableCards opt-in rate. No additional tracking was added.

**Pass** — 180 web tests, type checks, lint, development build and four
hosted Chromium and mobile WebKit cases. Both buttons were equally wide
and at least 44 CSS pixels high. Text contrast measured 6.6:1 and 8.0:1.
The rendered development prompt and settings matched local screenshots.
Keyboard order, unchecked save, Cancel, reload and browser privacy signals
passed locally. The earlier coverage limits still apply.

## Warm charcoal and a specific reason to opt in

Development version `42a6a33b-1e43-4543-aab6-0e0d6211dc39` replaces
the green “No thanks” with warm charcoal to avoid a green/red signal.
After Astra's review we compared three messages on the homepage. The
chosen question covers adding names through getting a PDF. Settings
illustrates a failed import. The existing `import_failed` event carries
the input method and a broad reason. The guest list stays out of analytics.

[Figma Sites](https://help.figma.com/hc/en-us/articles/34883553489687-Add-a-cookie-consent-banner-to-your-site)
illustrates a compact panel with three choices.
[Proton](https://proton.me/support/share-usage-statistics) explains how
usage data helps teams find confusing steps. We used those ideas while
keeping the TableCards data exclusions, opt-in and withdrawal rules.
Neither example establishes an increase in approvals for TableCards.

**Pass** — 180 web tests, type checks, lint, build and four hosted cases.
The desktop and phone screenshots matched the local build. Both actions
remained reachable at 320 px. Text contrast measured 6.6:1 for terracotta
and 8.2:1 for charcoal. Keyboard order, Cancel, unchecked save, reload
and browser privacy signals passed locally. The earlier coverage limits
still apply.

## Returning visitors

The app saves the choice in browser local storage on the TableCards origin
without an automatic expiry. It does not attach that choice to an account.
The separate visit ID lasts up to 30 minutes in the tab. Turning analytics
off clears that ID. A blocked browser overrides an allowed choice.

With the production build served locally, Chromium and mobile WebKit both
remembered approval across a browser restart with a fresh visit ID. They
remembered withdrawal after another restart. Clearing the preference
brought the prompt back with analytics off.

The [ICO guidance on refreshing choices](https://cy.ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/how-do-we-manage-consent-in-practice/)
suggests six months as a general interval. A new purpose outside the original
scope calls for fresh permission. This release adds no expiry timer.
