# TableCards web

The accepted customer-facing pages, navigation, responsive behavior and user
stories are defined in the Business-local
[`TableCards Application PRD`](../../docs/application.md).
Canonical offer and product decisions remain in the
[`TableCards MVP specification`](../../docs/product.md).

This React application has lazy public and signed-in route shells. `/` is the
concise landing page; `/create` is the public three-step creator; `/projects`
and `/projects/:projectId` manage saved work; `/designs` manages predefined and
reusable designs; `/settings` shows plan/usage; `/settings/team` manages Studio
membership; and `/invite/:invitationToken` completes invitation acceptance.
Import, mapping, design selection and complete sheet preview work before
authentication. Save, PDF export, artwork upload and AI generation call the
TableCards Convex backend with the current BFF account context. Paid pricing
actions ask the backend for a BFF checkout URL and navigate away; this app does
not render mock or provider payment UI.

Uploads and private artwork/PDF bytes use authenticated TableCards HTTP routes;
the browser adapter manages disposable blob URLs. See the canonical
[Architecture](../../docs/architecture.md) and coordinated deployment procedure
in [Operations](../../docs/operations.md).

The landing page imports the lightweight `@tablecards/core/catalog` entry only.
Spreadsheet/PDF editor code and team-management route code stay behind lazy
route boundaries rather than entering the first public page download.

Signed-in Create reuses the application sidebar/bottom navigation. Guests keep
the public creator header. Browser/tab and Apple touch icons are static assets
under `public/`; to regenerate the PNG fallbacks after editing `favicon.svg`:

```bash
pnpm exec tsx projects/tablecards/workloads/web/scripts/generate-site-icons.ts
```

This maintenance command uses the repository's Playwright Chromium installation;
normal builds copy the checked-in icons and do not launch a browser.

## Public homepage and film

The web build renders the public React layout and landing content to
`home.html`. The two rules in `public/_redirects` serve it at `/` and send
direct visits to `/home` back to the canonical path. The same build prerenders
`/print-place-cards-from-excel` as a standalone HTML asset. Workers resolves
the path without the extension. Keep `index.html` free of both pages' content
for SPA fallbacks. Only the two public pages get production canonicals.
The homepage also names TableCards in WebSite structured data. The router
takes over the metadata on navigation. Keep the two page paths in sync
with `public/sitemap.xml`, the production exceptions in `public/_headers`
and the discovery checks in `tools/production-delivery/src/smoke.ts`.

For a local check, run the web build with development settings, then run
`pnpm exec wrangler dev --local --config projects/tablecards/workloads/web/wrangler.jsonc`
from the repository root. Check the raw HTML at `/`, `/print-place-cards-from-excel` and `/create`, then play,
pause and seek in the film. Wrangler applies the asset routing that Vite's
development server omits. The only Worker-first route is `/media/olivia.mp4`
because [Workers static assets ignore byte ranges](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests).
Keep the clip small since a range request reads one backing buffer.

*“A place at the table”* uses real editor captures and three free designs
from the PDF renderer. Garden Sage appears at a wedding, Minimal Ivory at
a company dinner and Midnight Gold at a birthday party. The names are
fictional. The table settings are generated backgrounds. The card model
projects actual PDF artwork onto two faces joined at the fold. The matching
gallery under `public/examples/` uses these same designs. The wedding
still shows the two-line example from the public sample.

The film uses [Kyutai Pocket TTS](https://github.com/kyutai-labs/pocket-tts)
US English narration (Azelma) and piano. The four floral
styles illustrate one possible AI theme. The warning, two-line layout and
folded preview come from TableCards. The film runs 44.75 seconds at 24 fps.
Only its poster loads before interaction. A tap or keypress starts the
inline player and adds English captions. Browsers with native HLS use
the short segments under
`public/media/olivia-v5/`. Other browsers use the MP4. If the stream fails
or stalls at the start for eight seconds, the player switches to the MP4
in place. A browser that requires another gesture offers an inline retry.
Only the JavaScript-disabled page links directly to the MP4.

The homepage sits outside the account-keyed Convex provider so session
resolution cannot interrupt an early tap. The other routes retain that
provider. The film tests in `remediation.spec.ts` exercise a pending session
and failed playlist. Verify that playback advances and captions appear in
the original tab. Keep the on-page and embedded attribution
with the film. [“Growing Up” by Scott Buckley](https://www.scottbuckley.com.au/library/growing-up/)
is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The excerpt was trimmed, faded and mixed with narration.

When replacing the MP4, remux the same video and audio into a new versioned
directory. Run the following inside that directory, then update the master
`index.m3u8` codec and bandwidth values, player paths, headers and tests.
No player library or transcoder runs in the browser or during deployment.

```bash
ffmpeg -i ../olivia.mp4 -map 0:v:0 -map 0:a:0 -codec copy -f hls \
  -hls_time 4 -hls_segment_type fmp4 -hls_playlist_type vod \
  -hls_flags independent_segments -hls_fmp4_init_filename init.mp4 \
  -hls_segment_filename 'part%02d.m4s' stream.m3u8
```

Regenerate the public CSV and one-page US Letter example with the same PDF renderer,
artwork and fonts used by the product. From the repository root run

```bash
pnpm exec tsx --tsconfig tsconfig.base.json projects/tablecards/workloads/web/scripts/generate-sample.ts
```

Use only the fictional names in `src/pages/sample-guests.ts`. The CSV includes a
UTF-8 byte order mark for Excel and a final line break. If the PDF changes,
regenerate the guide image from the same sheet in the web project directory.

```sh
pdftoppm -scale-to 880 -singlefile -png public/sample-place-cards.pdf /tmp/tablecards-sheet
ffmpeg -v error -y -i /tmp/tablecards-sheet.png -quality 91 public/examples/letter-sheet.webp
```

Upload the CSV, confirm the column mapping and compare both faces in
Garden Sage with the PDF. Neither sample requires a signed-in export.

## Local setup

Copy `.env.example` to a local Vite environment file and fill in only public
origins/identifiers. Do not store credentials here.

For an HTTP localhost preview, set `VITE_TABLECARDS_WEB_ORIGIN` to the
registered HTTPS development web origin. Sign-in will return to that hosted
origin; this override is for local rendering, not a second callback URL.

```bash
pnpm exec nx run tablecards-web:serve
pnpm exec nx run tablecards-web:test
pnpm exec nx run tablecards-web:build
```

The protected draft is a bounded versioned `sessionStorage` value written only
when a public guest list crosses the sign-in boundary. Guest content is never
put in a URL, `localStorage`, analytics, or an AI prompt. The backend remains
authoritative for project/card/design limits and validates every uploaded file.

`VITE_TABLECARDS_DEV_CONTROLS=true` enables development-only product tools such
as the explicitly labelled fixture AI engine and the print trial. Real AI uses
capped Cloudflare generation and accepts an optional company/style image;
see [Operations](../../docs/operations.md#cloudflare-ai-budget-and-reference-images).
The flag is not an authorization boundary.
Mock commerce is owned and separately enabled by BFF; TableCards receives only
a provider-neutral checkout URL.

Development controls also expose a six-card US Letter landscape print trial.
The web build generates
`dist/projects/tablecards/workloads/web/six-card-landscape-print-test.pdf`, so
the hosted sample is available without backend authentication. Keep this asset
and the layout selector development-only until an Actual Size physical print
confirms the 0.25 inch edge clearance.

## Optional analytics

Leave the three PostHog variables empty to disable collection. For a hosted
build, set `VITE_TABLECARDS_POSTHOG_ENVIRONMENT` to `development` or
`production`, `VITE_TABLECARDS_POSTHOG_HOST` to `https://eu.i.posthog.com`
and `VITE_TABLECARDS_POSTHOG_TOKEN` to that environment's public project
token. Use separate projects for development and production. Keep personal
API keys out of browser configuration. Vite adds the EU ingest origin to
the connection policy only for a valid setup. The browser also checks the
exact hosted origin, so localhost cannot submit events. When rotating the public
token, verify the project ID and update its SHA-256 fingerprint in
`src/analytics-config.ts`. Vite rejects a valid token from the wrong project.

The shared BFF SDK provides the consent UI, privacy page shell, consent state and
restricted analytics adapter; see its [analytics guide](../../../../platform/bff/libs/sdk/typescript/README.md#shared-privacy-and-optional-product-analytics). The TableCards wrappers keep product-specific copy, event schemas and environment checks. The homepage asks for permission. Change the choice on `/privacy`. The optional interaction client
loads only after opt-in and sends the explicit events in
[`src/analytics.ts`](src/analytics.ts). A random visit ID in `sessionStorage`
expires after 30 minutes and resets on sign-out, account change or withdrawal.
A browser event records an observed action. Use backend records for confirmed
exports and payments.

## Deployment

Build with the public development variables, then publish the static assets:

If the official Wrangler CLI cannot authenticate and an authorized direct Workers
asset upload is necessary, preserve each file's MIME type (for example,
`text/html`, `text/javascript` and `text/css`) in the multipart upload. An HTTP
200 alone is not sufficient: an incorrectly uploaded file can be served as
`application/octet-stream` or a missing module as SPA fallback HTML. Before
promoting a new version, keep it at 0% traffic, request the homepage and modules
using `Cloudflare-Workers-Version-Overrides`, and check content types and exact
file hashes. Then run the live browser creator/preview plus consent smoke. See
[Cloudflare version overrides](https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/).

```bash
pnpm exec nx run tablecards-web:build
pnpm exec wrangler deploy \
  --config projects/tablecards/workloads/web/wrangler.jsonc \
  --assets dist/projects/tablecards/workloads/web
```

The development Business auth definition permits at most two memberships per
user: the automatically created private workspace plus one invited Studio
workspace. It permits owning up to two accounts so the invited workspace can
be transferred to a member who already owns their private workspace; ordinary
users still cannot create additional accounts. Completing Studio checkout
atomically applies its five-seat, Admin and invitation policy; ordinary policy
configuration remains available through the validated operator workflow.

The same-site cookie endpoint is the separate fixed-route session gateway at
`api.tablecards-dev.tofler.app`; product Convex calls do not use that proxy.

The environment-specific PostHog project supports standard Web Analytics using a dedicated cookieless SDK instance for `/` and the Excel guide only. No clicks, private application paths, persistent client identifiers or user profiles are sent by this instance. Production requires the matching validated configuration and enabled cookieless setting.

Configured customer deployments also use the same shared SDK for consent-independent operational error reporting, with a lazy cookieless exception client and sanitized error codes and first-party bundled code locations. Backend business-operation failure records remain separate. No raw exceptions, replay, console errors, guest content or private route URLs are captured, and each environment requires the matching PostHog configuration.
