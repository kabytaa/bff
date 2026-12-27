# Business monitoring

One scheduled Worker checks public health, the signed-out gateway and protected
aggregate sources. It has no public request handler. Production checks the
previous 15 minutes every ten minutes. Development runs uptime-only checks
every 30 minutes. A second consecutive failure at least four minutes later
triggers one grouped incident (typically within 10–20 minutes in production
or 30–60 minutes in development). Recovery is sent once. Reporting
gaps remain attached to the relevant UTC day. At 07:00 UTC or the next
successful run, one message covers yesterday across the configured Businesses.

## Coverage by lane

Production uses full checks after the shared Convex upgrade. Development
uses `UPTIME_ONLY=true` to minimize idle I/O. In this mode the Worker checks the public
homepage, shared sign-in HTML and the gateway's local health response. It
keeps the heartbeat, deduplication and recovery logic. This mode makes zero
Convex calls. It suspends daily reports, records gaps in coverage and keeps
any outstanding backend incidents open until they can be checked again.

After confirming shared capacity and report bindings, set `UPTIME_ONLY=false`
for one lane at a time and verify receipt and I/O before expanding. Full mode
also checks the application backends and authenticated reporting sources.

## Configuration

Run from the repository root with Node 24. Generate the non-secret settings from
a trusted product configuration. Inspect all origins and the lane before binding
it as `CONFIG`. A reporting token will be presented to both the configured
product backend and the BFF. Do not accept configuration from an external agent.

```sh
pnpm exec tsx --tsconfig tsconfig.base.json projects/tablecards/monitoring.ts development
pnpm exec nx run-many -p bff-monitoring -t lint,typecheck,test,build
```

- The BFF secret `BFF_MONITORING_SECRETS_JSON` maps each environment key to
  `token`, `successKey` and `failureKey`. Use a unique random token with at
  least 32 bytes of entropy per Business and lane. Also provision that Business
  token on its product backend. The Worker secret `REPORT_KEYS` maps each key
  to just its token. Merge maps when adding another Business.
- Each lane needs its own private `STATE` KV namespace. Verify the production ID
  against the production config before a separate production release. The build is
  a dry run. Apply the lane's configured trigger (10 minutes in production,
  30 minutes in development) and keep public routes disabled.
  Preserve `CONFIG` with Wrangler secret bindings when updating the Worker.
- Development uses `DELIVERY=capture`. Inspect the private `heartbeat`,
  `test/daily-YYYY-MM-DD` and `test/alerts-<timestamp>` keys. Captures expire
  after seven days. The Worker stores one `daily/<environment>/YYYY-MM-DD`
  per Business for 14 days. Use one writer. KV replication and ambiguous
  delivery timeouts can cause rare repeats. A failed delivery sets
  `deliveryFailed` and retries on a later tick.
- Telegram delivery requires `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and
  `DELIVERY=telegram` on a separately authorized destination. Confirm receipt
  with a synthetic incident and recovery. With just the production bot token,
  the monitor saves yesterday’s snapshot once in private KV and records the
  date in `storedOnly`. It rechecks delivery on the next tick after pairing.
  Only successful sends advance `daily`. An undeliverable incident still
  fails the independent heartbeat. Optional `POSTHOG_READ_KEY` requires
  read-only query access to the configured project. Without it, use the private
  dashboard link. The browser project token cannot read data.
- Optional `CLOUDFLARE_ANALYTICS_READ_TOKEN` uses a zone-scoped Analytics Read
  API token. Keep it in the Worker secret manager, never in CONFIG. Businesses
  opt into aggregate traffic through a trusted `traffic.zoneTag` and exact
  `traffic.paths`; the host comes from their `web` origin. The daily snapshot
  queries only yesterday UTC, successful GET page requests (eyeball source,
  status 200). Missing configuration, token or failed query reports null.
  Counts are sampled estimates including repeats, crawlers and tests, not
  unique people, consented events or a funnel denominator. No browser ID,
  IP, query string, user agent or individual request data is requested.
  Existing daily snapshot traffic is reused on delivery retries. Development
  uptime-only mode never requests it. The same optional secret is supported
  by the on-demand local export.
- The independent GitHub workflow checks the heartbeat hourly on the default
  branch when repository variables `MONITOR_ACCOUNT` and `MONITOR_KV` and
  secret `MONITOR_KV_READ_TOKEN` are configured. Point `MONITOR_KV` to the
  production namespace and use a scoped read-only token. A stale production
  heartbeat (20 minutes), failed delivery or missing key fails the job; this
  threshold is not suitable for the 30-minute development trigger.
  Enable GitHub failure notifications for the operator. Test locally with
  `node --test platform/bff/monitoring/heartbeat.test.mjs`.

## Daily evidence for Bob

Prefer the scheduled snapshot for the given Business, since it remembers
temporary reporting failures. The operator can generate a separate, on-demand
snapshot when setting up a reader. Provide the one Business token as
`MONITOR_REPORT_TOKEN` to the process through a secret manager.

```sh
pnpm exec tsx platform/bff/monitoring/src/export.ts /private/monitor-config.json development tablecards-development
```

This creates a dated summary and editable journal in
`~/.tofler/daily/<environment>/` only once. The on-demand export sees source
health at export time. Check the scheduled report for earlier gaps before using
its totals. Give Bob access only to the Business summary and its journal.
Journal updates belong under the same run ID. Unknown, incomplete, prelaunch
and test activity cannot establish demand. Keep unavailable sources null.
Never send personal data, raw content or credentials to a journal or alert.

Reports read fixed windows with bounded queries. They mark a window incomplete
above 400 source rows, and first-outcome counts unknown for long histories.
Review the previous day again for late arrivals. Payment counts use recording
time, with changes, renewals and approved refund evidence separated. A refund
requires matching observed evidence and a platform event in the window.
Use the protected billing records to reconcile late or reversed adjustments.
This is operational evidence, not an accounting ledger.
