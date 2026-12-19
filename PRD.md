# PRD.md — TubigWatch product requirements

Status: v1 **Release-Ready**. The Maynilad Recovery Upgrade (Passes 1–3.4) is shipped: the Pass 0 partial-source wipeout is fixed and closed, Maynilad is read by a local headed sync, and the cloud cron reads Manila Water only. Pass 4 shipped resident UX polish, Passes 6–7 closed security/PWA/truth/a11y work, and Pass 8 completed final release polish: unique route metadata, real sitemap timestamps without deprecated fields, flat brand OG cards, CSP tidy-up, mobile background compression and full docs sync. Open items are listed in Section 6 and none of them is a lost-data defect or release blocker. This document covers the shipped product and that upgrade.

## 1. Problem statement

Metro Manila households get water from two concessionaires: Maynilad and Manila Water. Interruptions are announced on separate websites, in tables that are hard to read on a phone during a storm. A resident has minutes to decide whether to fill buckets now or later, often on weak mobile data with no power.

TubigWatch is a Progressive Web App that merges both concessionaires into one dashboard with per-barangay pages, a map, an offline cache, and Web Push alerts.

Resolved defect (Pass 0, kept as history):

- Maynilad's public WP REST endpoints (`/wp-json/interruptions/{emergency,scheduled,rotational}`) answer a scripted request with HTTP 403 and a Cloudflare "Just a moment..." challenge page. A browser User-Agent did not change the result.
- At that time `src/lib/ingestion/maynilad.ts` threw on `!res.ok`, `scripts/scrape.ts` caught the error, and the merged list held only Manila Water rows. The save guard was the merged total, so a Manila-Water-only snapshot **replaced** a snapshot that still held real Maynilad outages, and the timestamp was refreshed. Maynilad outages disappeared with no warning, which broke the invariant "never collapse 'no data' into 'no outages'".
- Fixed in Pass 1: `mergeSnapshot` models a per-source failure, carries the last known rows inside 36 hours and records per-source health.
- Fixed again in Pass 3.4 for the scheduled path: the cloud cron now reads Manila Water only (`--source=manila-water`) through `mergeSingleSourceSync`, so it cannot write Maynilad health at all. Maynilad rows come from `npm run sync:maynilad` on a residential IP, which the operator has run live on Windows 11 and which a `TubigWatch-Maynilad-Sync` Task Scheduler job repeats every 6 hours.
- What the WAF still blocks is the *unattended* Maynilad read from a datacenter IP. The product reports that honestly instead of guessing.

## 2. Non-goals

- No user accounts, no login, no profiles.
- No runtime LLM calls on Vercel user requests. Scheduled GitHub Actions ingestion may use strictly schema-validated Gemini Google Search grounding solely as an `inferred` fallback when Maynilad's direct API is WAF-blocked. The reader path never imports it.
- Never collapse missing data into "no outages", at any layer.
- No historical analytics dashboard, no Tagalog translation at v1.
- No new runtime dependency without a written reason and Xavi's approval.
- No change to the locked stack: Next.js 15 App Router, React 19, TypeScript strict, Tailwind v4, Zod 3, npm.

## 3. Personas

**Resident.** In Quezon City, Makati, Taguig, Pasig, Caloocan or an outlying Rizal/Cavite city. Wants to know: is my barangay affected, when does it start, when does it end. Uses a phone, one hand, sometimes offline.

**Operator.** Runs the six-hourly scrape and manual overrides. Wants to know: did each source succeed, when did it last succeed, and what exactly failed. Today the operator cannot tell a blocked source from a quiet day.

## 4. Functional requirements

**FR-1 Per-concessionaire resilient snapshots.** The scrape records status per source (`ok` / `blocked` / `error`), `lastSuccessAt`, and a short `errorSummary`. A partial failure keeps the last-known-good rows for the failed source inside the staleness TTL instead of dropping them.

**FR-2 Explicit source-health UI.** When a source has no fresh data, the UI shows a banner that names the source and the last successful time. It never shows an empty list as if the day were quiet. Copy follows the anti-slop rules: plain, no exclamation marks, no hedging.

**FR-3 Restored Maynilad ingestion.** A Maynilad path that works from GitHub Actions, behind an injectable adapter (fetch or Playwright Chromium) so unit tests stay offline and write nothing to Redis.

**FR-4 Idempotent normalization and consistent read surfaces.** Normalizing a row twice equals normalizing it once. `/api/outages` behaviour matches its tests, and the dashboard, city, barangay and API surfaces agree on the same snapshot and the same error strings.

**FR-5 Local official sync.** A free, local path refreshes Maynilad from the official feed when the scheduled job is blocked: a visible browser window clears the challenge once and reads the same endpoints a person would. It never replaces the other concessionaire's rows, and a failed run writes nothing.

**FR-6 Preserve what already ships.** GIS map (`/map`, Leaflet plus `public/data/barangays-lowres.geojson`), SEO city and barangay pages, `robots.txt`, `sitemap.xml`, offline PWA shell, and Web Push subscriptions stay working.

**FR-7 Resident convenience features.** Already shipped, and documented from a source read in Pass 3.5:

- Pinned cities and barangays, saved in `localStorage` under `tubigwatch_favorites_v2`, exposed as a `Pinned` filter and as a sort key, and re-sent to the push subscription when a pin changes (`src/components/outage-card.tsx`, `src/lib/utils/push-sync.ts`).
- A live relative countdown on each card: `Starts in hh:mm:ss` when scheduled, `Restores in hh:mm:ss` when active, hidden once the time has passed (`src/components/live-countdown.tsx`).
- Share through `navigator.share`, with a clipboard fallback plus a separate copy button (`src/components/outage-card.tsx`).
- Case-insensitive search over reason, city and barangay, and a city directory that searches with diacritic folding and filters by All, Active, Scheduled and Quiet, in a stable alphabetical order (`src/components/dashboard.tsx`, `src/app/cities/cities-directory.tsx`, `src/lib/utils/city-directory.ts`).
- One compact freshness line on the dashboard, with per-source detail in the health banner only when a feed is not `ok`.

**FR-8 Canonical city labels.** One display name per LGU, with compound splitting, a diacritic fold and two spelling aliases, applied on read and on write so a typo never becomes a second city row (`src/lib/utils/city-canonical.ts`).

**FR-9 Resident reminders and official channels.** Outage cards with a valid start/end window offer an `.ics` download containing a one-hour pre-outage alarm. The dashboard links both concessionaires' official Facebook pages and hotlines (`1626` Maynilad, `1627` Manila Water). A self-contained offline page provides Retry and the same hotlines, and unknown routes render a branded 404 with links to the dashboard, cities and map.

**FR-10 Final release SEO, assets and security polish.** `/`, `/map` and `/privacy` export unique titles, descriptions, canonical URLs, Open Graph and Twitter cards. `/sitemap.xml` uses real snapshot and outage timestamps, omits missing timestamps instead of fabricating them, and emits no deprecated `changeFrequency`/`priority`. All Open Graph image routes run on Node.js with a flat TubigWatch card (no gradients), and the barangay card falls back safely when the cache is cold or offline. CSP adds `object-src 'none'` and removes deprecated `X-XSS-Protection`. The mobile background is compressed under 250 KB.

## 5. Security, performance and accessibility requirements

Security:

- Keep every header in `next.config.ts`: CSP (including `object-src 'none'` and no deprecated `X-XSS-Protection`), HSTS, CORP, COOP, `X-Frame-Options: DENY`, `nosniff`, referrer policy, permissions policy.
- Keep zero `dangerouslySetInnerHTML`. JSON-LD is intentionally omitted because a `<script type="application/ld+json">` block would require that API; route metadata uses Next.js `Metadata` exports instead. Any future JSON-LD needs a written exception first.
- Timing-safe admin and cron comparison; cron fails closed when `CRON_SECRET` is missing; rate limiting on API routes; Zod validation of every query parameter; length caps on search input, push request bodies (16 KB), upstream bodies (2 MB) and parsed HTML (512 KB).
- Push subscription endpoints must be HTTPS URLs on official Web Push hosts (no credentials, no non-default ports) and are checked at subscribe time and send time.
- No secrets in code, logs, or documents. `.env*` stays gitignored. Admin errors return generic messages while server logs keep redacted detail; `/admin` is `noindex`.
- ReDoS-safe regexes in every parser and in the anti-slop guardrail.
- GitHub Actions use least-privilege `permissions`, concurrency, timeouts and full commit SHA pins; `tsx` runs from the locked local devDependency.
- The service worker uses cache `tubigwatch-v2`, bypasses admin/cron/push routes, falls back to `/offline.html` for failed navigations, and only allows safe same-origin relative paths for notification clicks. Push favorites are sanitized before syncing.
- Accessibility: 44px controls on install/dismiss and outage actions, associated admin labels, visible focus states, inline live-region copy feedback (no native alerts), and reduced-motion handling for smooth scroll and pulse skeletons.

Performance:

- First render must not wait on a multi-minute scrape. The dashboard reads the Redis snapshot.
- Anti-slop and Google Modern Web Guidance baseline compliance: no layout shift, reserved image space, mobile-first layout that works at 320px.
- The full-screen background asset is 87,226 bytes at 1600×893 (JPEG quality 75), down from 1,839,502 bytes at 2752×1536, so it does not dominate mobile data.

Accessibility:

- WCAG AA minimum contrast, AAA for status text; 44×44px touch targets; visible focus; labels on every input; reduced-motion respected.

CI:

- Five gates, all must exit 0: `npm run typecheck`, `npm run lint` (ESLint plus `node scripts/check-antislop.mjs`), `npm run test` (Vitest plus the guardrail's own `node --test` suite), `npm run build`, `npm run e2e`.

## 6. Acceptance criteria

Status after Pass 8 (2026-12-18): **Release-Ready**. The criteria through Pass 8 are met and their gates are green on local commits. Pass 8 added unique metadata to `/`, `/map` and `/privacy`; real snapshot/outage timestamps and no deprecated fields in the sitemap; flat brand OG cards on Node runtime with safe barangay fallback; CSP `object-src 'none'` with deprecated `X-XSS-Protection` removed; compressed mobile background (1,839,502 bytes 2752×1536 → 87,226 bytes 1600×893 at JPEG quality 75); and synced docs. JSON-LD remains intentionally omitted under the zero-`dangerouslySetInnerHTML` invariant. Five gates green: typecheck 0, lint 0 (97 antislop files, 0 violations), test 0 (381 Vitest in 46 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (80 passed, 2 skipped, 0 failed); live checks on 3005 passed and ports 3000–3005 are `http=000`.

Status after Pass 7 (2026-12-18): the criteria through Pass 7 are met and their gates are green on local commits. Pass 7 closed Cloudflare primitive F-67c5d58fe7, hardened the service worker with cache cleanup, offline fallback and same-origin notification-click validation, added 512/180 brand icons and removed `logo.jpg`, added a branded 404/error/loading states, removed stale AI Extraction and server-clock freshness from `/map`, surfaced errors and staleness on `/cities`, added `.ics` reminders with a one-hour alarm, an official advisories/hotlines bar, inline copy feedback, 44px controls, admin label associations, reduced-motion support and push favorites sanitization. Five gates green: typecheck 0, lint 0 (97 antislop files, 0 violations), test 0 (368 Vitest in 43 files + 35 node tests), build 0, e2e 0 (80 passed, 2 skipped, 0 failed); live checks on 3005 passed and ports 3000–3005 are `http=000`.

Status after Pass 6 (2026-12-18): the criteria through Pass 6 are met and their gates are green on local commits. Pass 6 closed 9/9 Cloudflare audit findings and 3/3 Pass 5 P0s: per-source 36-hour staleness with a server reference time, an explicit unavailable dashboard state with `Snapshot time unavailable` (never `All clear!`), and shared Maynilad push parity with allowlist, pruning, error isolation and `--dry-run` skip. Five gates green: typecheck, lint (0 errors/warnings, 0 antislop violations in 92 files), test (338 Vitest in 38 files + 35 node tests), build, e2e (78 passed, 2 skipped, 0 failed).

Status after Pass 3.5 (2026-12-13): the criteria through Pass 3.4 are met and their gates are green on local commits. Live Maynilad data now arrives through the local headed sync, which the operator has run successfully; what remains unproven is the scheduled workflow's first production run and the uniqueness of the labels below.

Pass 1 (`127.0.0.1:3001`):

- A failing test reproduces the lost-Maynilad-rows case before the fix, and passes after it.
- With Maynilad blocked and Manila Water healthy, the snapshot keeps the previous Maynilad rows and records Maynilad status as `blocked` with `lastSuccessAt`.
- The dashboard shows the Maynilad banner in that state; a healthy scrape shows no banner.
- Normalizing a row twice produces a byte-identical row.
- `/api/outages` tests pass without changing their assertions.
- All four gates green; dev server stopped with `http=000` proven.

Pass 2 (`127.0.0.1:3002`):

- The Maynilad adapter returns parsed outages from a recorded Playwright response, with no network in unit tests and no Redis write.
- A blocked Cloudflare response is reported as `blocked`, never as an empty outage list.
- The scraper's exit code is non-zero only when no source produced any row.

Pass 3 (`127.0.0.1:3003`):

- Playwright suite covers desktop and mobile, including Maynilad healthy and degraded banners.
- SEO checks pass on `/city/*`, `/barangay/*`, `/cities`, `/robots.txt`, `/sitemap.xml`.
- All five gates green; last dev server stopped with `http=000` proven.

Pass 3.1 (`127.0.0.1:3004`), search-grounded fallback:

- Offline tests name the gap before the fix: a missing key, an unverifiable row, a closed window, another concessionaire's row, a prose answer, an API throw and the new banner state. They fail before the helper exists and pass after it.
- `fetchMayniladGeminiFallback` is called only from `scripts/scrape.ts`. No `src/app/**` and no `src/lib/cache/**` module imports it, so a Vercel render makes zero LLM calls.
- Every accepted row is forced to `maynilad` and `inferred`, keeps a stable `maynilad-gemini-*` id across identical runs, and a row whose window already closed is rejected.
- `fallbackUsed: true` is stored as a `degraded` Maynilad source with `preservedStale: false`, and the banner says in plain words that the direct feed is blocked and the rows come from Google Search.
- No key, no quota and no usable row all leave Pass 1 carry-forward behaviour unchanged; the scraper still never throws for a missing key.
- All five gates green; port 3004 closed with `http=000`.

Pass 3.2 (no dev port), local headed-browser sync:

- `npm run sync:maynilad` opens a visible browser window, waits up to 90 s for Cloudflare's challenge to leave the page, and reads Maynilad's official Service Advisories page DOM tables through that window (Scheduled + Emergency; Septic Tank Cleaning excluded), with the old `/wp-json/interruptions/*` routes only as fallback. It costs nothing: no proxy, no CAPTCHA service, no new dependency.
- `--dry-run` prints the outage, city and barangay counts and writes nothing. Without it, the script needs Redis credentials and updates `last-known-good-outages` only when the fetch returned usable rows.
- `mergeSingleSourceSync()` replaces only Maynilad rows. Manila Water rows and its stored health stay exactly as they were, and a failed local fetch returns `shouldWrite: false`, so it can never overwrite a good snapshot.
- Three offline tests cover the merge before the code existed (RED 3 failed, then GREEN 11/11). All five gates are green and ports 3000 to 3004 are closed.

Pass 3.2 (headed sync), Pass 3.3 (canonical cities) and Pass 3.4 (single-source cron), criterion by criterion:

- Headed clearance: **met live**. The operator ran `npm run sync:maynilad -- --dry-run` and then `npm run sync:maynilad` on Windows 11. Both printed `0 outage(s)`, `Freshness: fresh`, `Source errors: none`, `Maynilad health: ok` and `Manila Water preserved: 5 outages`. A zero-row answer is a real answer, and the merge kept the other concessionaire intact.
- Local cadence: **registered**. The Windows Task Scheduler job `TubigWatch-Maynilad-Sync` runs `npm run sync:maynilad` every 6 hours.
- Cron isolation: **met in code and tests**, with the first production run still pending. `--source=manila-water` routes the run through `mergeSingleSourceSync`, which replaces only Manila Water rows and leaves `sourceStatus.maynilad` and `lastSuccessAt` untouched. Proven by `tests/unit/scrape-sources.test.ts` (9 tests, RED 8 failed / 1 passed, then GREEN 21/21 with `merge-snapshot.test.ts`) and by a CLI fail-fast check: `--source=both` printed `Unknown --source value "both". Use one of: manila-water, maynilad, all.` and exited 1 before any request.
- Canonical cities: **met**. `/cities` shows 21 rows for 21 real cities from 23 legacy labels; a compound label splits, `Binganonan` becomes `Binangonan, Rizal`, `Montalban` becomes `Rodriguez, Rizal`, and `Paranaque` meets `Parañaque`.
- Rizal map pins: **met in Pass 4**. `CITY_COORDS` now carries a municipal-centre point for `Baras`, `Binangonan`, `Cardona`, `Jalajala`, `Morong` and `Teresa`, so a map hand-off from any Rizal LGU in `CANONICAL_CITIES` has a pin. The two e2e 404 probes now use `atlantis-city`, because `binangonan` resolves to a real page.
- Every port closed: **met**. Ports 3000 to 3004 answered `http=000` after each pass.

Pass 3 status, criterion by criterion:

- Desktop and mobile: **met**. `Desktop Chrome` and `Mobile Safari` projects both run the suite; the last run is 66 passed, 2 skipped, 0 failed. The 2 skips are a pre-existing `test.skip`, not a new gap.
- Degraded banner: **met**. `?source=fixtures&health=degraded` shows the unreachable copy, the last confirmed time in Manila time and the `browser fetch returned 403` reason, in both projects, at 320 px without horizontal scroll.
- Healthy banner: **met for the fixture state**. `?source=fixtures` (both sources `ok`) renders no banner. The banner has still never rendered from a real Maynilad success, because no success has happened yet.
- SEO checks: **met** for `/cities`, `/city/*`, `/barangay/*`, `/robots.txt` and `/sitemap.xml` — self-referencing canonicals, one `h1`, one `main`, `lang="en"`, OG and Twitter tags present in the server HTML.
- JSON-LD: **intentionally omitted by design**. The repository invariant forbids `dangerouslySetInnerHTML`, which a JSON-LD `<script type="application/ld+json">` block would require. Pass 8 keeps this as a deliberate security choice: structured metadata comes from the Next.js `Metadata` API, and adding JSON-LD later needs a written exception first.
- All five gates green and every port closed: **met**. Typecheck 0, lint 0, test 0, build 0, e2e 0; ports 3000 to 3003 all `http=000`.
- Pass 3.1 live dry-run: **degraded, quota-limited**. The local key answered 429 (quota exhausted) in 346 ms, and the helper returned 0 rows with a clean message and no secret in it. No grounded row has been produced yet, from this machine or from a runner.
- Live Maynilad recovery: **pending**. Maynilad still answers 403 to every `/wp-json/interruptions/*` route and to `/wp/v2/posts` from this network, inside a real browser too. The product reports `unavailable`, which is honest. Verification must come from a GitHub Actions runner (`Scheduled Scrape`), which has not run yet.

Pass 4 status, criterion by criterion (`127.0.0.1:3005`):

- Snapshot freshness: **met**. `(home)/page.tsx` passes the stored snapshot time down as `snapshotAt`, and the header prints that time in Asia/Manila with a relative cue (`12m ago`). The absolute time is deterministic, so the server renders it; the relative cue waits for the mounted flag. A missing timestamp reads `Snapshot time unavailable`, or `Demo snapshot` in fixtures mode, so the browser clock is never shown as a snapshot time. Proven in `tests/unit/snapshot-freshness.test.ts` (6 tests).
- Forgiving search: **met**. `matchesDashboardSearch()` folds diacritics and expands both sides through `canonicalCityLabels()`, so `Paranaque`, `Las Pinas`, `Montalban` and `Binganonan` all find their rows, as does `nino` for `Sto. Niño`. Proven in `tests/unit/search-match.test.ts` (6 tests) and end to end in `tests/e2e/ux-convenience.spec.ts` on both projects.
- Pinned areas strip: **met**. With no pins it renders nothing; with pins it says `All clear in your N pinned areas` or counts the outages that touch them, and one 44 px button toggles the `Pinned` filter. Proven in `tests/unit/pinned-summary.test.ts` (3 tests) and in the browser at 320 px with no horizontal overflow.
- Rizal coordinates: **met**. Six new `CITY_COORDS` entries; `tests/unit/geo.test.ts` checks each one, with and without the province suffix, inside the Rizal bounding box.
- Honesty rules: **met**. No `dangerouslySetInnerHTML`, no fabricated timestamp, no "no data" collapsed into "no outages", zero antislop violations in 89 files.
- All five gates green and every port closed: **met**. Typecheck 0, lint 0, test 0 (283 Vitest in 30 files plus 35 node tests), build 0, e2e 0 (72 passed, 2 skipped, 0 failed); ports 3000–3005 all `http=000`.

Pass 9B status, criterion by criterion (no dev port):

- **Primary Maynilad source: met live.** `parseServiceAdvisoriesHtml()` reads `/corporate/customers/service-advisories/`, classifies each `table.maynilad-table` by its Elementor tab panel `aria-labelledby` title, and accepts only Scheduled Interruptions and Emergency Interruptions. Required columns (City, Barangay, From, Time, Reason) are enforced after `parseHtmlTable`; tables outside those tabs (Septic Tank Cleaning) are counted and ignored, so no septic row is ever emitted.
- **DOM edge cases: met in unit tests.** Hidden Load More rows (`<tr style="display: none;">`) are parsed; `M/D/YYYY` dates convert to the legacy schedule shape; `Ongoing to …` becomes a `12:00 AM` start; dash separators work; the live `12/18/202` three-digit-year typo is recovered from the matching `To` year; duplicate rows are deduplicated; each table block is extracted before the 512 KB `parseHtmlTable` cap while the 2 MB page cap is unchanged.
- **Legacy fallback: met in unit tests.** The old `/wp-json/interruptions/{emergency,scheduled,rotational}` path runs only when the page fetch throws, returns a non-OK/WAF response, or yields zero recognizable interruption tables. If both sources fail the result is `freshness: unavailable` with the legacy endpoint errors.
- **Live dry-run: met.** With offline Redis overrides and zero Redis writes, `npm run sync:maynilad -- --dry-run` parsed 17 rows (14 scheduled, 3 emergency) into 16 outage groups (13 scheduled, 3 emergency) across 6 cities (Manila, Quezon City, Imus City, Caloocan City, Paranaque City, Bacoor City), with 26 barangays, 1 Septic table ignored, `Freshness: fresh` and `Source errors: none`.
- **Gates: met.** typecheck 0; lint 0 (0 errors, 0 warnings, 97 antislop files, 0 violations); test 0 (391 Vitest tests in 47 files + 35 node tests); build 0 (15/15 static pages, 19 routes); e2e 0 (80 passed, 2 skipped, 0 failed); ports 3000–3005 all `http=000`. New `tests/unit/maynilad-advisories-page.test.ts`: 10 tests, RED 7 failed | 3 passed → GREEN 10/10.
