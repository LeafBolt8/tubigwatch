# PRD.md — TubigWatch product requirements

Status: v1 live, with one open production defect. This document covers the shipped product and the Maynilad Recovery Upgrade (Passes 1–3).

## 1. Problem statement

Metro Manila households get water from two concessionaires: Maynilad and Manila Water. Interruptions are announced on separate websites, in tables that are hard to read on a phone during a storm. A resident has minutes to decide whether to fill buckets now or later, often on weak mobile data with no power.

TubigWatch is a Progressive Web App that merges both concessionaires into one dashboard with per-barangay pages, a map, an offline cache, and Web Push alerts.

Current production defect:

- Maynilad's public WP REST endpoints (`/wp-json/interruptions/{emergency,scheduled,rotational}`) answer every request from this network with HTTP 403 and a Cloudflare "Just a moment..." challenge page. A browser User-Agent does not change the result.
- `src/lib/ingestion/maynilad.ts` therefore throws on `!res.ok`, `scripts/scrape.ts` catches the error, and the merged list contains only Manila Water rows.
- The save guard is `normalized.length > 0`, so a Manila-Water-only snapshot **replaces** the previous snapshot, which may still hold real Maynilad outages. The timestamp is refreshed.
- Result: Maynilad outages disappear from the product with no warning, and the 36-hour staleness check cannot detect it. This violates the invariant "never collapse 'no data' into 'no outages'".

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

## 5. Security, performance and accessibility requirements

Security:

- Keep every header in `next.config.ts`: CSP, HSTS, CORP, COOP, `X-Frame-Options: DENY`, `nosniff`, referrer policy, permissions policy.
- Timing-safe admin password comparison; rate limiting on API routes; Zod validation of every query parameter; length caps on search input.
- No secrets in code, logs, or documents. `.env*` stays gitignored.
- ReDoS-safe regexes in every parser and in the anti-slop guardrail.

Performance:

- First render must not wait on a multi-minute scrape. The dashboard reads the Redis snapshot.
- Anti-slop and Google Modern Web Guidance baseline compliance: no layout shift, reserved image space, mobile-first layout that works at 320px.

Accessibility:

- WCAG AA minimum contrast, AAA for status text; 44×44px touch targets; visible focus; labels on every input; reduced-motion respected.

CI:

- Five gates, all must exit 0: `npm run typecheck`, `npm run lint` (ESLint plus `node scripts/check-antislop.mjs`), `npm run test` (Vitest plus the guardrail's own `node --test` suite), `npm run build`, `npm run e2e`.

## 6. Acceptance criteria

Status after Pass 3 (2026-12-09): all three passes are implemented and their gates are green on a local commit; the one criterion still open is live Maynilad data, which depends on a GitHub Actions runner passing the WAF, not on code.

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

- `npm run sync:maynilad` opens a visible browser window, waits up to 90 s for Cloudflare's challenge to leave the page, and reads Maynilad's official endpoints through that window. It costs nothing: no proxy, no CAPTCHA service, no new dependency.
- `--dry-run` prints the outage, city and barangay counts and writes nothing. Without it, the script needs Redis credentials and updates `last-known-good-outages` only when the fetch returned usable rows.
- `mergeSingleSourceSync()` replaces only Maynilad rows. Manila Water rows and its stored health stay exactly as they were, and a failed local fetch returns `shouldWrite: false`, so it can never overwrite a good snapshot.
- Three offline tests cover the merge before the code existed (RED 3 failed, then GREEN 11/11). All five gates are green and ports 3000 to 3004 are closed.

Pass 3 status, criterion by criterion:

- Desktop and mobile: **met**. `Desktop Chrome` and `Mobile Safari` projects both run the suite; the last run is 66 passed, 2 skipped, 0 failed. The 2 skips are a pre-existing `test.skip`, not a new gap.
- Degraded banner: **met**. `?source=fixtures&health=degraded` shows the unreachable copy, the last confirmed time in Manila time and the `browser fetch returned 403` reason, in both projects, at 320 px without horizontal scroll.
- Healthy banner: **met for the fixture state**. `?source=fixtures` (both sources `ok`) renders no banner. The banner has still never rendered from a real Maynilad success, because no success has happened yet.
- SEO checks: **met** for `/cities`, `/city/*`, `/barangay/*`, `/robots.txt` and `/sitemap.xml` — self-referencing canonicals, one `h1`, one `main`, `lang="en"`, OG and Twitter tags present in the server HTML.
- JSON-LD: **not done**. The repository invariant forbids `dangerouslySetInnerHTML`, which is how a JSON-LD block would be emitted. This needs a written exception first; it is not a Pass 3 regression.
- All five gates green and every port closed: **met**. Typecheck 0, lint 0, test 0, build 0, e2e 0; ports 3000 to 3003 all `http=000`.
- Pass 3.1 live dry-run: **degraded, quota-limited**. The local key answered 429 (quota exhausted) in 346 ms, and the helper returned 0 rows with a clean message and no secret in it. No grounded row has been produced yet, from this machine or from a runner.
- Live Maynilad recovery: **pending**. Maynilad still answers 403 to every `/wp-json/interruptions/*` route and to `/wp/v2/posts` from this network, inside a real browser too. The product reports `unavailable`, which is honest. Verification must come from a GitHub Actions runner (`Scheduled Scrape`), which has not run yet.
