# STATUS.md — TubigWatch live scoreboard

Single source of truth for pass state, port allocation, and verification evidence. Update the Pass Log and the evidence block at the end of every pass. Do not record a status that you did not observe.

## 1. Roadmap and port allocation

| Pass | Port | Scope | State |
|---|---|---|---|
| 0-Scout | none | Repo reconnaissance | COMPLETE |
| 0-Clone-Verify | none | Clone, `npm ci`, baseline gates, endpoint probe | COMPLETE |
| 0-Adopt | none | Skill bundle, ignore hygiene, four memory files | COMPLETE |
| 1 | `127.0.0.1:3001` | Per-source snapshot resilience + source-health UI | COMPLETE |
| 2 | `127.0.0.1:3002` | Maynilad data recovery | COMPLETE |
| 3 | `127.0.0.1:3003` | E2E, modern web and SEO polish | COMPLETE |
| 3.1 | `127.0.0.1:3004` | Search-grounded Gemini fallback for the blocked Maynilad feed | COMPLETE |
| 3.2 | none | Local headed-browser Maynilad sync (`npm run sync:maynilad`) | COMPLETE |
| 3.2.1 | none | Headed clearance fix and pre-flight Redis check | COMPLETE |
| 3.2.2 | none | Maynilad `colspan=7` empty-state rows count as a valid 0-outage read | COMPLETE |
| 3.2.3 | none | Maynilad empty-state `colspan` matched to each endpoint's own column count | COMPLETE |
| 3.2.4 | none | `parse-html-table.ts` resets `lastIndex` before each row scan | COMPLETE |
| 3.3 | none | Canonical city labels: compound split, typo aliases, `/cities` history dedupe | COMPLETE |
| 3.4 | none | Scheduled scrape reads Manila Water only, so the cloud cron cannot overwrite local Maynilad state | COMPLETE |
| 3.5 | none | Docs-only sync: shipped resident UX features and the split ingestion pipeline recorded in the five markdown docs | COMPLETE |
| 4 | `127.0.0.1:3005` | UX convenience polish: real snapshot freshness in the dashboard header, forgiving search, pinned areas summary strip, six Rizal coordinates | COMPLETE |
| 4.1 | none | Replace the raw top-left header text with the `public/tubigwatch.png` logo inside the single `TubigWatch` `<h1>` | COMPLETE |
| 4.1.1 | none | Trim the transparent padding on `public/tubigwatch.png` (1777×372) and scale up the header logo | COMPLETE |
| 6 | `127.0.0.1:3005` | Security audit remediation, per-source 36h staleness, honest error states and Maynilad push parity | COMPLETE |
| 7 | `127.0.0.1:3005` | PWA and service worker hardening, brand icons, custom 404/error/loading states, map/cities truth, ICS reminders, official channels, a11y polish, E2E deflake | COMPLETE |
| 8 | `127.0.0.1:3005` | Final release polish: SEO route metadata, real sitemap timestamps, flat brand OG cards, CSP tidy-up, background compression, docs sync, release sign-off | COMPLETE |
| 9A | none | Read-only Maynilad recon: Service Advisories DOM tables vs empty `/wp-json/interruptions/*` endpoints | COMPLETE |
| 9B | none | Switch Maynilad primary ingestion to Service Advisories DOM tables (Scheduled + Emergency, Septic excluded) with legacy endpoint fallback | COMPLETE |
| 9C | none | Fix stale cache hiding synced Maynilad outages on `/` and make `/api/outages` serve the cached Redis snapshot by default | COMPLETE |
| 10 | none | Isolated persistent browser profile for scheduled Maynilad syncs + pinned local `tsx` | COMPLETE |

Ports 3000, 3001, 3002, 3003, 3004 and 3005 are all closed at this checkpoint. Only one dev server runs at a time.

## 2. Pass log

| Date | Pass | State | Note |
|---|---|---|---|
| 2026-12-20 | 15 | COMPLETE | Mobile layout overhaul. `PAGE_CONTAINER` now uses `mx-auto max-w-[90rem] px-3 pt-3 pb-8 sm:px-6 md:px-8 md:pt-5 md:pb-10` (was `mx-4 px-4 pt-4`), so a 390px phone gets a 366px header/card (x=12) and tablet/desktop keep wide margins. `SiteHeader` uses `p-3 sm:px-5 sm:py-3`, `mb-3 md:mb-4`, `gap-1` on mobile, and the nav is a balanced `grid w-full grid-cols-3` (`sm:flex sm:w-auto`) with centered links (`text-xs sm:text-sm md:text-base`, `px-1.5 sm:px-3 md:px-4`, `min-h-11 min-w-11`, icon `aria-hidden="true"`). `dashboard.tsx` controls card `p-3.5 sm:p-5 md:p-6 mb-3 sm:mb-4`, source line `text-xs`, `Near Me` + `EnablePush` on one `flex-row flex-nowrap` row (wrapper keeps EnablePush button compact on mobile and `min-h-11`), search placeholder shortened to `Search by city, barangay…` with `text-base sm:text-lg`, status tabs on one `flex-nowrap overflow-x-auto` row (`min-h-11`, compact counts), providers `grid grid-cols-3` equal columns (no `col-span-2` All Providers), city heading `mb-3 sm:mb-6`. Root cause of the right-aligned `06:00 AM`: the outage card schedule span was `text-right` at all widths; now `w-full sm:w-auto text-left md:text-right`, with card padding `p-4 sm:p-6`. RED unit 5 failed \| 9 passed (14) and RED e2e header 326 < 360 → GREEN unit 14/14, e2e 86 passed / 2 skipped / 0 failed. Live 3005 (offline Redis): mobile 390×844 header `12,12 366x114` bottom 126, tabs 108/108/108 @y=65, Near Me/Enable top 190/190, status tops 323, provider tops 383, first outage card top **516** (was 806), placeholder 201px in 278px, schedule left, overflow false; 320px header `12,12 296x114`, no overflow; `/`, `/map`, `/cities`, `/privacy` match header `12,12 366x114` on mobile and `32,20 1216x78` bottom 98 on desktop 1280×900 (first card 487, schedule right, no overflow). Gates: typecheck 0, lint 0 (99 antislop files, 0 violations), test 0 (416 Vitest in 49 files + 35 node tests), build 0, e2e 0 (86 passed, 2 skipped, 0 failed; one Mobile Safari hydration flake on `city heading opens...` passed on rerun and in the full rerun). Ports 3000–3005 `http=000`; zero `.tmp-*` files. |
| 2026-12-19 | 14 | COMPLETE | Removed the `Metro Manila water service advisories` subtitle from `SiteHeader` only, so the logo lockup sits vertically centered against the Dashboard/Map/Cities tabs. `data-site-brand` wrapper changed from `flex flex-col` to `flex` (subtitle `<p>` and `mt-0.5` gone); brand is 32px on mobile and 40px on desktop, centered in the single-row layout. Kept intact: single `h1` on `/`, logo `alt`/dimensions/classes, one Lucide icon per tab (`aria-hidden="true"`), accessible names, `aria-current="page"`, `min-h-11 min-w-11`, compact padding `px-4 py-2.5 md:px-5 md:py-3`, `mb-3 md:mb-4`. Untouched non-header occurrences of the phrase: `tests/unit/og-template.test.ts` and the two `opengraph-image.tsx` descriptions (`Live Metro Manila water service advisories`). Unit RED 2 failed \| 9 passed (11) → GREEN 11/11. E2E `layout-consistency.spec.ts` adds assertions that the header has no subtitle and the logo/nav centers match the header center on desktop rows; desktop budget tightened to height ≤88 / bottom ≤112. Gates: typecheck 0, lint 0 (99 antislop files, 0 violations), test 0 (413 Vitest in 49 files + 35 node tests), build 0, e2e 0 (84 passed, 2 skipped, 0 failed). Live 3005: desktop (1280×900) header `32,20 1216x78` bottom 98, brand 189.6×40, center gap 0/0, subtitle false, overflow false on `/`, `/map`, `/cities`, `/privacy`; mobile (390×844) header `32,16 326x114` bottom 130, brand 151.7×32, subtitle false, overflow false. Ports 3000–3005 `http=000`; zero `.tmp-*` files. |
| 2026-12-19 | 13 | COMPLETE | Compact shared header and tab icons. `PAGE_CONTAINER` top padding cut from `my-8 py-8` (64px) to `pt-4 md:pt-5` with `pb-8 md:pb-10` kept; `SiteHeader` cut from `p-6 md:p-8` + nested `pb-6` to `px-4 py-2.5 md:px-5 md:py-3` with `mb-3 md:mb-4`, brand lockup scaled to `h-8 sm:h-9 md:h-10` (32–40px tall), subtitle `text-xs leading-tight sm:text-sm`, header row laid out in one horizontal row from `sm:` up. Nav tabs gain one Lucide outline icon each (`LayoutGrid` Dashboard, `Map` Map, `Building2` Cities), `h-4 w-4 shrink-0`, `strokeWidth={1.75}`, `aria-hidden="true"`, `gap-1.5`, with `min-h-11 min-w-11` and `aria-current="page"` kept. Dashboard controls card tightened modestly (`p-5 md:p-6`, `mb-6`, `gap-4`, `pb-4`, `mt-4`) with no logic change. Unit RED 4 failed | 6 passed (10) → GREEN 10/10; E2E `brand-logo.spec.ts` size thresholds updated to the compact logo (10/10 targeted); full e2e 84 passed, 2 skipped, 0 failed. Live 3005: desktop (1280×900) header `32,20 1216x85.5` bottom 105.5, brand 189.6×40, 1 icon per tab, first outage card top 501, no overflow; mobile (390×844) header `32,16 326x131` bottom 147, brand 151.7×32, no overflow. Gates: typecheck 0, lint 0 (99 antislop files, 0 violations), test 0 (412 Vitest in 49 files + 35 node tests), build 0, e2e 0. Ports 3000–3005 `http=000`. |
| 2026-12-19 | 12 | COMPLETE | Removed redundant navigation controls duplicated by `SiteHeader`. Removed: dashboard `View Map`, `Browse all cities` (toolbar) and the `Browse all cities` empty-state link; `/map`, `/cities`, `/city/[slug]`, `/barangay/[slug]` top `Back to Dashboard` links; `/cities` empty-state `Back to Dashboard`; `/privacy` bottom `Back to Dashboard`; `/admin` `Back to Dashboard`. Kept: dashboard `Near Me` + `EnablePush`, city/barangay `View on Map`, hierarchical context, and recovery buttons on `not-found`, `error`, `global-error`. `(home)/loading.tsx` had no button skeleton to change. New unit assertions in `tests/unit/layout-consistency.test.ts`: RED 2 failed | 6 passed (8) → GREEN 8/8 (targeted 21/21). Updated E2E selectors in `smoke.spec.ts`, `cities.spec.ts`, `source-health.spec.ts` to click `SiteHeader` tabs; live `/cities` waits ~8.6s on the offline Redis retry, so heading waits use 20s. `layout-consistency.spec.ts` measured the visible header (`[data-site-header]:visible`) to ignore Next's hidden streamed template. Live 3005: `/`, `/map`, `/cities`, `/privacy` HTTP 200, none of `View Map` / `Browse all cities` / `Back to Dashboard` in body, nav Dashboard/Map/Cities, header `32,64 1216x197` on all four. Gates: typecheck 0, lint 0 (99 antislop files, 0 violations), test 0 (410 Vitest in 49 files + 35 node tests), build 0, e2e 0 (82 passed, 2 skipped, 0 failed). Ports 3000–3005 `http=000`. |
| 2026-12-19 | 11 | COMPLETE | Unified layout across all routes. New shared `src/components/site-header.tsx` (`SiteHeader`, client, `usePathname`) renders the same brand lockup, subtitle, and Primary nav tabs (Dashboard, Map, Cities) with `aria-current="page"` (Cities active on `/city/*` and `/barangay/*`) and 44px touch targets (`min-h-11 min-w-11`); brand is the single `h1` only on `/`. New `src/components/site-shell.ts` exports `PAGE_CONTAINER` (`mx-4 my-8 md:mx-auto max-w-[90rem] px-4 py-8 md:px-8`). Dashboard brand header removed (actions Near Me, EnablePush, View Map, Browse all cities and source line kept in its card); `/map`, `/cities`, `/city/[slug]`, `/barangay/[slug]`, `/privacy`, `/admin`, and all three `loading.tsx` now render `<SiteHeader />` inside `PAGE_CONTAINER`; `/map` h1 and `/privacy` h1 aligned to `text-4xl md:text-5xl font-extrabold tracking-tight text-slate-900`. New `tests/unit/layout-consistency.test.ts` (7 tests) and `tests/e2e/layout-consistency.spec.ts` (Desktop Chrome + Mobile Safari): RED missing module → GREEN 7/7 unit, 2/2 e2e after making the home `h1` a flex box (7.6px baseline gap removed). Live 3005 check: all six routes HTTP 200 with identical header `x=32 y=64 1216x197` (1280px viewport), brand height 70px, no horizontal overflow. Gates: typecheck 0, lint 0 (99 antislop files, 0 violations), test 0 (409 Vitest in 49 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (82 passed, 2 skipped, 0 failed). Ports 3000–3005 `http=000`; zero `.tmp-*` files. |
| 2026-12-19 | 10 | COMPLETE | Scheduled Maynilad syncs now reuse an isolated persistent browser profile outside the repo. `resolveMayniladProfileDir(env, platform, homeDir)` in `src/lib/ingestion/maynilad-browser.ts` respects `MAYNILAD_BROWSER_PROFILE_DIR`, defaults to `%LOCALAPPDATA%\TubigWatch\maynilad-profile` on Windows (`~/.cache/tubigwatch/maynilad-profile` elsewhere), and returns `null` when `MAYNILAD_BROWSER_EPHEMERAL=1`. `createPlaywrightMayniladSession` uses `chromium.launchPersistentContext` with the existing channel/viewport/anti-detection options, reuses the first existing page, closes the persistent context on teardown, and falls back to an ephemeral `launch()` with one warning if the profile is locked or in use. `scripts/sync-maynilad.ts` adds `--ephemeral` and logs the active profile mode; `package.json` `sync:maynilad` now calls the pinned local `tsx` (no `npx --yes`). New `tests/unit/maynilad-browser-profile.test.ts`: RED 6 failed | 1 passed (7) → GREEN 7/7; targeted browser/push suites 21/21. Live dry-run twice with offline Redis overrides: Run 1 5s, Run 2 4s, both 19 outages, 6 cities, 31 barangays, freshness fresh, 0 source errors, 0 lock errors; profile at `%LOCALAPPDATA%\TubigWatch\maynilad-profile` (15 entries), zero profile files in repo. Gates: typecheck 0, lint 0 (97 antislop files, 0 violations), test 0 (402 Vitest in 48 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (80 passed, 2 skipped, 0 failed; first run had one Mobile Safari provider-filter flake that passed alone and in the full re-run). Ports 3000–3005 `http=000`; no Redis write. |
| 2026-12-19 | 9C | COMPLETE | Diagnosed why the synced Maynilad rows were missing on `/`. Local `.env.local` Redis held the fresh snapshot `2026-12-19T07:01:40.599Z` with 22 rows (16 Maynilad + 6 Manila Water); `OutageSchema` + `normalizeOutages()` kept all 22 rows locally with zero drops. Root cause: stale Next.js Data Cache. `getCachedGeminiSnapshot` was wrapped in `unstable_cache` with `revalidate: 3600` (`src/lib/cache/outages.ts:145`), so live `/` rendered `Updated: 2026-12-19T06:01:53.045Z` and `/api/outages?source=gemini` returned only the 6 pre-sync Manila Water rows. Also `GET /api/outages` defaulted to a live Maynilad scrape (`/wp-json/interruptions/*` 403 + missing Playwright binary) and leaked `/home/sbx_user1051/...` paths in `sourceErrors`. Fix: removed `unstable_cache` from the Redis snapshot read (fresh Redis read each request), default `/api/outages` and `?source=gemini` both serve `getCachedGeminiOutages()` with `Cache-Control: no-store`, and `sourceErrors` redacts Windows/Unix filesystem paths to `[redacted-path]`. New tests in `cached-outages.test.ts` (+1 fresh snapshot on next call) and `outages-api.test.ts` (+3 cached default, gemini alias, path sanitization): RED 4 failed | 11 passed (15) → GREEN 15/15. Gates: typecheck 0, lint 0 (97 antislop files, 0 violations), test 0 (395 Vitest in 47 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (80 passed, 2 skipped, 0 failed). Local production check on `127.0.0.1:3005`: default `/api/outages` returned 22 outages (16 Maynilad + 6 Manila Water), `freshness: fresh`, `cache-control: no-store`; `/` showed `Updated: 2026-12-19T07:01:40.599Z` and Maynilad cities; ports 3000–3005 `http=000`; no Redis write; zero `.tmp-*` files. |
| 2026-12-19 | 9B | COMPLETE | Maynilad primary ingestion switched to the live Service Advisories page (`/corporate/customers/service-advisories/`) DOM tables. `parseServiceAdvisoriesHtml()` classifies each `table.maynilad-table` by its Elementor tab panel `aria-labelledby` title, reads only **Scheduled Interruptions** and **Emergency Interruptions** (columns City, Barangay, From, Time, Reason required), counts and ignores **Septic Tank Cleaning Schedules**, includes rows hidden by Load More (`<tr style="display: none;">`), converts `M/D/YYYY` dates and time ranges (including `Ongoing to …` and the live `12/18/202` year typo), deduplicates rows, and sets `source.url` to the advisories page. Legacy `/wp-json/interruptions/{emergency,scheduled,rotational}` runs only when the page fetch fails or has zero recognizable interruption tables; both failing still yields `freshness: unavailable` with endpoint errors. Each table block is extracted before `parseHtmlTable` (512 KB cap kept); the 2 MB response cap applies to the page HTML. New `tests/unit/maynilad-advisories-page.test.ts` (10 tests), RED 7 failed | 3 passed (10) → GREEN 10/10 targeted. Live `sync:maynilad -- --dry-run` with offline Redis overrides parsed **16 outages (13 scheduled, 3 emergency) from 17 rows across 6 cities** (Manila, Quezon City, Imus City, Caloocan City, Paranaque City, Bacoor City), 1 Septic table ignored, 0 source errors, `Freshness: fresh`, no Redis write. Gates green: typecheck 0, lint 0 (0 errors, 0 warnings, 97 antislop files, 0 violations), test 0 (391 Vitest in 47 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (80 passed, 2 skipped, 0 failed); ports 3000–3005 all `http=000`; zero `.tmp-*` files. |
| 2026-12-18 | 8 | COMPLETE | Final release polish and sign-off; app is **Release-Ready**. Added unique metadata (title, description, canonical, Open Graph, Twitter) to `/`, `/map` and `/privacy`; `buildSitemapEntries()` uses real snapshot timestamps for static routes and latest outage timestamps for city/barangay routes, omits `lastModified` instead of fabricating `new Date()` when missing, and emits no deprecated `changeFrequency`/`priority`. Replaced the OG gradient with a flat `#f8fafc` card, solid `#0284c7` accent bar, droplet SVG and `TubigWatch` lockup; all five OG routes declare Node runtime and the barangay card keeps its cold/offline fallback. CSP adds `object-src 'none'` and removes deprecated `X-XSS-Protection`. `public/background.jpg` compressed 1,839,502 bytes (2752×1536) → 87,226 bytes (1600×893, quality 75) with a temp `System.Drawing` script removed afterward. JSON-LD intentionally omitted because it would need `dangerouslySetInnerHTML` (zero-script-injection invariant); metadata uses Next.js `Metadata` exports. RED 5 files failed / 7 failed | 3 passed → GREEN 22/22 targeted. Gates green: typecheck 0, lint 0 (0 errors, 0 warnings, 97 antislop files, 0 violations), test 0 (381 Vitest in 46 files + 35 node tests), build 0 (15/15 static pages, 19 routes), e2e 0 (80 passed, 2 skipped, 0 failed). Live 3005 checks passed (11 routes 200, custom 404, CSP/header checks, sitemap no changefreq/priority); ports 3000–3005 all `http=000`; zero `.tmp-*` files. |
| 2026-12-18 | 7 | COMPLETE | Closed Cloudflare primitive F-67c5d58fe7: `public/sw.js` now uses cache `tubigwatch-v2`, precaches `/offline.html`, calls `skipWaiting()` and `clients.claim()`, bypasses `/admin`, `/api/admin`, `/api/cron` and `/api/push`, and only accepts same-origin relative paths in `notificationclick` before focusing a matching window or opening a new one. Deleted dead `public/logo.jpg`; generated `public/icon-512.png` (512×512) and `public/apple-touch-icon.png` (180×180) plus self-contained `public/offline.html`; manifest has 192 any, 512 any and 512 maskable icons. Added custom `not-found.tsx`, polished error/global-error, accurate loading skeletons, `/map` live freshness from cached `fetchedAt` with no AI Extraction copy, `/cities` store-error/staleness notice and real `Updated:` time, three honest map empty states, RFC 5545 `.ics` reminders with 1-hour alarms, official advisories/hotlines bar, inline Copied feedback (no `window.alert`), 44px touch targets, admin label associations, reduced-motion handling, push favorites sanitization, and deterministic map-popup E2E plus custom 404 E2E. RED 25 failed (4 files) → GREEN 30/30 targeted. Full gates green: typecheck 0, lint 0 (97 antislop files, 0 violations), test 0 (368 Vitest in 43 files + 35 node tests), build 0, e2e 0 (80 passed, 2 skipped). Live 3005 checks passed; ports 3000–3005 all `http=000`. |
| 2026-12-18 | 6 | COMPLETE | Closed all 9 Cloudflare audit findings and the 3 Pass 5 P0s. Pinned `tsx` as a devDependency and ran non-breaking `npm audit fix` (5 → 3 vulnerabilities; only `next` via `postcss` and breaking `zod` remain). `cron/warm` now fails closed and compares with `timingSafeEqual`. Added `src/lib/push/endpoint-allowlist.ts` (HTTPS only, official push hosts, no credentials/non-default ports), shared `src/lib/push/notify.ts` (send-time allowlist, 404/410 prune, error isolation) wired into both scrapers, 16 KB body cap and IP rate limit on `/api/push/subscribe`, generic admin errors with `/admin` `noindex`, IP rate limit on `/api/outages`, `Map`-based `normalizeOutages`, 2 MB response cap and 512 KB HTML cap, per-source 36h staleness via server `referenceNowMs`, explicit unavailable dashboard state, and hardened workflows with pinned action SHAs. RED 28 failed / 54 passed across 14 files → GREEN 106/106 targeted; full gates green (338 Vitest in 38 files + 35 node tests; e2e 78 passed, 2 skipped, 0 failed). Live `127.0.0.1:3005` checks passed; all ports `http=000`. |
| 2026-12-15 | 4.1.1 | COMPLETE | `public/tubigwatch.png` was a 2048×512 PNG with transparent padding (ink box 1761×356 at x=139, y=79, more than 5% on every side), so the wordmark drew small inside its box. A temporary PowerShell `System.Drawing` probe measured the ink box and cropped the asset to 1777×372 (ink plus 8px margin), lossless RGBA. `src/components/dashboard.tsx` now sets `width={1777}`/`height={372}`, `sizes="(min-width: 640px) 340px, 250px"` and `className="h-10 w-auto object-contain min-[360px]:h-12 sm:h-16 md:h-[70px]"`. Rendered size measured by Playwright: Desktop Chrome 336.0×70.0, Mobile Safari 229.3×48.0, 320px viewport 191×40 (the card inner width there is 206px, so `h-10` keeps the ratio without clamping). The PNG has transparency on a `bg-white` card, so no `mix-blend-multiply`. `tests/e2e/brand-logo.spec.ts` now has 3 tests × 2 projects (attributes and trimmed ratio, per-viewport minimum width, 320px fit). RED 6 failed → GREEN 6 passed. Five gates green, ports 3000–3005 all `http=000`, no dev port, no Redis write, local commit only (no push). |
| 2026-12-15 | 4.1 | COMPLETE | The dashboard header's raw `TubigWatch` text is now `public/tubigwatch.png` (2048×512, 4:1) rendered by `next/image` inside the single `<h1>` with `alt="TubigWatch"`, `priority`, intrinsic `width={2048}`/`height={512}` and `h-12 w-auto object-contain sm:h-14`. No `sr-only` duplicate, so the heading keeps the accessible name `TubigWatch`. New `tests/e2e/brand-logo.spec.ts` (2 tests × 2 projects) proves the logo loads (`complete`, natural width ratio 4:1), the `<h1>` count is 1, and nothing overflows at 320px. RED 2 failed → GREEN 4 passed. Five gates green, ports 3000–3005 all `http=000`, no dev port, no Redis write, local commit only (no push). |
| 2026-12-13 | 4 | COMPLETE | Four resident conveniences. The dashboard header prints the stored snapshot time in Asia/Manila plus a relative cue, and never the browser clock (`formatSnapshotStamp` in `src/lib/utils/snapshot-freshness.ts`, fed by `snapshotAt` from `(home)/page.tsx`; a missing stamp reads `Snapshot time unavailable` or `Demo snapshot`). Search is now diacritic- and alias-forgiving (`matchesDashboardSearch` in `src/lib/utils/search-match.ts`), so `Paranaque`, `Las Pinas`, `Montalban` and `Binganonan` find their rows. A `role="status"` strip above the controls summarises the pins and toggles the `Pinned` filter (`pinnedSummaryText` in `src/lib/utils/pinned-summary.ts`). `CITY_COORDS` gains Baras, Binangonan, Cardona, Jalajala, Morong and Teresa (39 → 45 keys total), and the two e2e 404 probes now use `atlantis-city`. RED `Test Files 4 failed (4), Tests 2 failed / 7 passed`, GREEN `24 passed (24)`. Five gates green, live `http=200` on port 3005 with CSP, `nosniff` and COOP headers, ports 3000–3005 all `http=000`, local commit only (no push). |
| 2026-12-09 | 0-Scout | COMPLETE | Stack, folder layout and data flow confirmed against `ARCHITECTURE.md`. |
| 2026-12-09 | 0-Clone-Verify | COMPLETE | HEAD `4b83439`, LF locked, `npm ci` exit 0, four gates green, Maynilad endpoints probed at HTTP 403. |
| 2026-12-09 | 0-Adopt | COMPLETE | 101 skills in each skill tree, ignore and attributes hygiene, four memory files, gates green, no application code touched. |
| 2026-12-09 | 1 | COMPLETE | Idempotent normalization, `mergeSnapshot` carry-forward, stored `sourceStatus`, source-health banner. Gates green, ports closed. |
| 2026-12-09 | 2 | COMPLETE | Dual-transport Maynilad ingestion (`WafBlockedError` + one lazily opened Playwright session per run), Playwright Chromium in the scrape workflow, six new offline tests. Gates green, ports 3000/3001/3002 closed. Live data still blocked by Cloudflare. |
| 2026-12-09 | 3 | COMPLETE | Source-health E2E coverage, banner heading semantics, root OG/viewport metadata. Five gates green, ports 3000–3003 closed, local commit only (no push). |
| 2026-12-13 | 3.5 | COMPLETE | Docs-only pass, no application code touched. Audited `src/components/**`, `src/app/**` and `src/lib/utils/**` and recorded only what is present: pin buttons plus the `Pinned` filter over `localStorage` `tubigwatch_favorites_v2` (no separate "My Areas" panel), `live-countdown.tsx` second-by-second `Starts in` and `Restores in` cues, `navigator.share` with a clipboard fallback plus a copy button, case-insensitive substring search (no alias matching), a diacritic-folding `/cities` search with All/Active/Scheduled/Quiet filters, the single-line `Source: … · Updated: …` header, and `CITY_COORDS` covering only six Rizal towns. Recorded the operator-verified live `npm run sync:maynilad` run and the `TubigWatch-Maynilad-Sync` Task Scheduler job every 6 hours. Lint gate green, ports 3000–3004 closed, local commit only (no push). |
| 2026-12-12 | 3.4 | COMPLETE | The cloud cron overwrote the local Maynilad sync: GitHub Actions ran both sources, failed Maynilad with a Cloudflare 403, and wrote `sourceStatus.maynilad = unavailable` over the `ok` health that `npm run sync:maynilad` had just recorded from a residential IP. `scripts/scrape.ts` now takes `--source=<manila-water|maynilad|all>` or `SCRAPE_SOURCES`; a single-source run goes through `mergeSingleSourceSync` and leaves the other source's rows, health and `lastSuccessAt` untouched. `mergeSingleSourceSync` is generic over `concessionaire`. No flag still reads both sources, exactly as before. The workflow runs `--source=manila-water` and no longer installs Playwright Chromium. New `tests/unit/scrape-sources.test.ts` (9 tests), RED 8 failed / 1 passed → GREEN 21/21 with `merge-snapshot.test.ts`. Five gates green, ports 3000–3004 closed. No Redis write and no browser launch. |
| 2026-12-10 | 3.3 | COMPLETE | `/cities` listed 23 rows for 21 real cities. New `src/lib/utils/city-canonical.ts` holds one display name per LGU plus two aliases (`Binganonan` → `Binangonan, Rizal`, `Montalban` → `Rodriguez, Rizal`). `canonicalCityLabels()` splits a compound label, copies its trailing province onto each part and folds diacritics, so `Angono and Binangonan, Rizal` becomes two cities, `Paranaque` becomes `Parañaque`, and `Morong` becomes `Morong, Rizal`. Wired into the city directory, the city page matcher, the sitemap, the dashboard city filter, `mergeSnapshot` and `archiveOutages`. RED 3 failed / 14 passed → GREEN 17/17. Five gates green, ports 3000–3004 closed. No Redis write and no browser launch. |
| 2026-12-10 | 3.2.4 | COMPLETE | `parse-html-table.ts` keeps module-level `/g` regexes. A thrown `ParseError` left `TR_RE.lastIndex` mid-scan, so the next parse started partway into its input and returned fewer rows or none, with no error. `collectRows` now sets `TR_RE.lastIndex = 0` and `TD_RE.lastIndex = 0` at entry, and `parseHtmlTable` resets `TH_RE.lastIndex` before the header scan. New `tests/unit/parse-html-table.test.ts` proves it: a malformed table throws, then a valid two-row table parses in full with no resync call. The `resyncParser()` workaround is removed from `maynilad.test.ts`. RED 2 failed / 42 passed → GREEN 44/44. Five gates green (the first e2e run had one flaky map-popup failure that passed alone and in the re-run), ports 3000–3004 closed. No live request and no Redis write. |
| 2026-12-10 | 3.2.3 | COMPLETE | The `rotational` table has six columns and its live empty-state row is `<td colspan='6' align='center'>None</td>`, so the seven-column rule reported `row 1 has 1 cells, expected 6`. `isEmptyStateFragment(fragment, expectedColumns)` now takes the endpoint's own column count (`TABLE_COLUMNS`: 6 for rotational, 7 for emergency and scheduled). Three new tests: the rotational empty row reads clean with zero errors, a `colspan=6` row on the seven-column emergency table still errors, and a one-cell rotational row without the span still errors. RED 3 failed / 40 passed → GREEN 43/43. Five gates green, ports 3000–3004 closed. No live request and no Redis write. |
| 2026-12-09 | 3.2.2 | COMPLETE | The live 0-outage answer (`data-max="0"` and one `colspan=7` cell reading `None` or `No scheduled interruptions found.`) is now a clean read with zero rows. `isEmptyStateFragment()` in `maynilad.ts` checks the span and the wording; all other rows keep the strict seven-cell rule. A 0-row read with no errors now gives Maynilad health `ok`, a new `lastSuccessAt` and no stale rows. Four new tests plus a 0-row merge test, RED 2 failed → GREEN 52/52. Five gates green, ports 3000–3004 closed. No live request was made. |
| 2026-12-09 | 3.2.1 | COMPLETE | Headed mode no longer trusts the cached homepage. It opens the protected `emergency` route, polls the visible body until it is real JSON, and caches that first body. In-page fetch falls back to a top-level `page.goto` on 403/503 or non-JSON. Automation flags are hidden and the launch tries Edge, Chrome, then bundled Chromium. Redis credentials are checked before a window opens. Nine offline tests, RED 9 failed → GREEN 45/45. Five gates green, ports 3000–3004 closed. The live headed run is still unproven. |
| 2026-12-09 | 3.2 | COMPLETE | Local headed-browser sync: `npm run sync:maynilad` opens a visible browser, clears the Cloudflare challenge once, and reads the official Maynilad endpoints. `mergeSingleSourceSync()` replaces only Maynilad rows and keeps Manila Water intact; a failed fetch writes nothing. Three new offline tests (RED 3 failed → GREEN 11/11). Five gates green, ports 3000–3004 closed, no dev server started, local commit only (no push). The headed run itself was not executed. |
| 2026-12-09 | 3.1 | COMPLETE | Search-grounded Gemini fallback (`fetchMayniladGeminiFallback`), optional `fallbackUsed` health field, a distinct banner sentence, scraper wiring and `GEMINI_API_KEY` in the workflow. RED 8 failed → GREEN 20/20; five gates green, ports 3000–3004 closed, local commit only (no push). Live key is quota-limited (429), so no grounded row is verified yet. |

## 3. Maynilad WAF: state of the defect

Maynilad's three WP REST endpoints answer HTTP 403 with a Cloudflare challenge page. Full evidence in `ARCHITECTHANDOFF.md` Section A.3.

Status after Pass 3.4: the cloud scheduler no longer reads Maynilad at all, so it can no longer report `unavailable` for a source it cannot reach. Maynilad rows and health come only from a local headed sync.

Status after Pass 2: the silent wipeout is fixed in the merge layer, and Maynilad ingestion now has a real browser transport behind the plain fetch. It is still blocked from this network: Cloudflare answers 403 to every `/wp-json/interruptions/*` route even inside a cleared Chromium page, and the public interruption page no longer renders tables. The product reports `unavailable` with the reason, which is the honest state. Remaining risk: whether a GitHub Actions runner is allowed through is unverified.

Status after Pass 9B (2026-12-19): Maynilad's live outages are read from the Service Advisories page DOM tables (`/corporate/customers/service-advisories/`): Scheduled and Emergency Interruptions only, Septic Tank Cleaning excluded. The old `/wp-json/interruptions/*` routes still answer 200 JSON with `data-max="0"` empty states (or 403 to a plain scripted fetch) and are kept only as a fallback when the page fetch fails or has no recognizable interruption table. Both failing still reports `unavailable` with errors.

Status after Pass 9C (2026-12-19): the missing Maynilad rows were not a schema, normalization or UI filter bug; all 22 synced Redis rows (16 Maynilad + 6 Manila Water) survive the local read path. They were hidden by a one-hour Next.js Data Cache entry (`unstable_cache`, `revalidate: 3600`) and by `/api/outages` defaulting to a live scrape. The Redis snapshot is now read fresh on every request (no `unstable_cache`), `/api/outages` defaults to the cached snapshot with `Cache-Control: no-store`, and public `sourceErrors` redact filesystem paths.

Status after Pass 10 (2026-12-19): `npm run sync:maynilad` now reuses an isolated persistent Edge/Chromium profile outside the repo (`%LOCALAPPDATA%\TubigWatch\maynilad-profile`, or `MAYNILAD_BROWSER_PROFILE_DIR`) so the Cloudflare clearance carries over between scheduled runs. `--ephemeral` or `MAYNILAD_BROWSER_EPHEMERAL=1` forces a throwaway window. A locked or in-use profile logs one warning and falls back to an ephemeral window. The script now calls the pinned local `tsx` instead of `npx --yes`.

Status after Pass 11 (2026-12-19): every route now shares one header and one container. `SiteHeader` (`src/components/site-header.tsx`) renders the brand lockup, subtitle, and Dashboard/Map/Cities nav tabs with active state, and `PAGE_CONTAINER` (`src/components/site-shell.ts`) sets `max-w-[90rem]` on `/`, `/map`, `/cities`, `/city/[slug]`, `/barangay/[slug]`, `/privacy`, `/admin`, and the loading skeletons. Header geometry is identical across tabs on desktop and mobile.

Status after Pass 12 (2026-12-19): redundant navigation buttons are removed because the shared `SiteHeader` tabs already cover Dashboard, Map, and Cities. The dashboard toolbar keeps `Near Me` and `Enable Notifications`; city and barangay pages keep their contextual `View on Map` hand-off; `not-found`, `error`, and `global-error` keep their recovery links.

Status after Pass 13 (2026-12-19): the shared header is compact. `SiteHeader` is about 85.5px tall at `y=20` on desktop (was 197px at `y=64`), the brand is 40px tall (32px on mobile), and each nav tab carries one decorative Lucide icon (`LayoutGrid`, `Map`, `Building2`) that keeps the accessible name unchanged. `PAGE_CONTAINER` uses `pt-4 md:pt-5 pb-8 md:pb-10`; keep the header short and the gap under it at `mb-3 md:mb-4`.

Status after Pass 14 (2026-12-19): the subtitle under the logo is gone from `SiteHeader`. The logo lockup sits vertically centered with the nav tabs (center gap 0px on desktop rows), so the desktop header is 78px tall at `y=20` (bottom 98) and the mobile header is 114px tall at `y=16` (bottom 130). The phrase remains only in non-header places (OG descriptions/tests).

Status after Pass 15 (2026-12-20): the mobile layout is tighter. Mobile gutters are 12px (`px-3`), so the header/card is 366px wide on a 390px phone and 296px at 320px. The header nav is three equal tabs, and the dashboard controls sit on single rows (Near Me + Enable Notifications; All/Active/Scheduled/Pinned; All Providers/Maynilad/Manila Water). The first outage card top is 516px on 390×844 (was 806px). The outage card schedule is left-aligned on mobile and right-aligned from `md:` up. Desktop header is unchanged at `32,20 1216x78` (bottom 98).

## 4. Pass 0-Adopt verification evidence (verbatim)

Skill inventory:

```
.agents/skills  : 101 folders
.claude/skills  : 101 folders
diff of the two sorted lists : LISTS_IDENTICAL
modern-web-guidance present in both trees
```

All eleven install commands exited 0. Two non-fatal skipped-skill notices came from repositories, for skills that were not selected:

```
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\claude-code\SKILL.md — missing required frontmatter field(s): name, description
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\google-adk-python\SKILL.md — missing required frontmatter field(s): name, description
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\django-verification\SKILL.md — YAML parse error: Nested mappings are not allowed in compact mappings at line 2, column 14
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\java-coding-standards\SKILL.md — YAML parse error [same class]
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\learn\SKILL.md — YAML parse error [same class]
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\project-detect\SKILL.md — YAML parse error [same class]
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\springboot-verification\SKILL.md — YAML parse error [same class]
[SKILLS_SKILL_SKIPPED] ⚠ Skipped ...\skills\swarm\SKILL.md — YAML parse error [same class]
```

Document checks:

```
grep -nE "^## Section [A-E]" ARCHITECTHANDOFF.md
9:## Section A — Boot Instructions, Rolling-Wave Roadmap & Verified Skill Inventory
159:## Section B — Immutable Security, Determinism & Hygiene Invariants
197:## Section C — UI Styling System, Anti-Slop Rules & `/public/**` Manifest
231:## Section D — Schemas, Ingestion Contracts & Route Map
311:## Section E — Pass 0-Adopt Checkpoint Snapshot & Pass 1 Entry Conditions

Placeholder scan across ARCHITECTHANDOFF.md, HANDOFF.md, STATUS.md and PRD.md
(five marker words: task-left markers, to-be-decided markers, fix-me markers,
angle-bracket insert markers, and the placeholder word itself):
no matches; the scan is clean
```

Gates on the Pass 0-Adopt tree:

```
TYPECHECK=0
LINT=0
  scripts/scrape.ts
    141:3  warning  Unexpected console statement. Only these console methods are allowed: warn, error  no-console
    147:5  warning  Unexpected console statement. Only these console methods are allowed: warn, error  no-console
    156:5  warning  Unexpected console statement. Only these console methods are allowed: warn, error  no-console
    182:5  warning  Unexpected console statement. Only these console methods are allowed: warn, error  no-console
  ✖ 4 problems (0 errors, 4 warnings)
  antislop: no violations in 276 file(s).
TEST=0
  Test Files  20 passed (20)
       Tests  188 passed (188)
  # tests 34 / # pass 34 / # fail 0
BUILD=0
  ✓ Compiled successfully in 2.3s
  ✓ Generating static pages (15/15)
  19 routes under Route (app)
```

Note on the anti-slop count: it moved from 79 to 276 file(s) because the walker reads the new `.agents/skills` and `.claude/skills` trees. The result is still "no violations", so both gates stay green. `scripts/**` is out of scope for this pass, so the ignore list was not changed.

Ports and tree:

```
curl 127.0.0.1:3000 -> http=000
curl 127.0.0.1:3001 -> http=000
no .tmp-* files

git status --short
 M .gitignore
 M eslint.config.mjs
 M tsconfig.json
 M vitest.config.ts
?? .gitattributes
?? ARCHITECTHANDOFF.md
?? HANDOFF.md
?? PRD.md
```

Untouched, as required: `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `knowledge.md`, `src/**`, `scripts/**`, `tests/**`, `package.json`, `package-lock.json`.

## 5. Pass 1 verification evidence (verbatim)

Anchor commit: `2c7ffb7` — `chore(adopt): lock memory docs, LF attributes, and skill ignore rules`.

RED before GREEN (test written first, run against the unfixed code):

```
FAIL  tests/unit/normalize-outages.test.ts > normalizeOutages idempotency > does not append the city slug to an id that already carries it
AssertionError: expected 'stable-1-quezon-city-quezon-city' to be 'stable-1-quezon-city'
FAIL  tests/unit/normalize-outages.test.ts > normalizeOutages idempotency > returns identical rows and areas when a normalized set is normalized again
FAIL  tests/unit/merge-snapshot.test.ts [ tests/unit/merge-snapshot.test.ts ]
Error: Cannot find package '@/lib/schemas/source-health'
```

After the fixes:

```
tests/unit/normalize-outages.test.ts  Tests  29 passed (29)
tests/unit/merge-snapshot.test.ts    Tests   7 passed (7)
tests/unit/source-health-banner.test.ts  Tests  5 passed (5)
tests/unit/cached-outages.test.ts    Tests   8 passed (8)
```

Gates:

```
TYPECHECK=0
LINT=0
  ✖ 0 problems (0 errors, 0 warnings)
  antislop: no violations in 83 file(s).
TEST=0
  Test Files  22 passed (22)
       Tests  205 passed (205)
  ℹ tests 35  ℹ pass 35  ℹ fail 0
BUILD=0
  ✓ Compiled successfully in 3.5s
  ✓ Generating static pages (15/15), 19 routes
  [Upstash Redis] The 'url'/'token' property is missing … [repeated 5 times during data collection; expected, no credentials loaded]
```

Live check on the production build:

```
npx next start -H 127.0.0.1 -p 3001
curl "http://127.0.0.1:3001/?source=fixtures" -> http=200
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; ...
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
```

The source-health banner is not visible in fixtures mode, because fixtures mode stores no health map; a grep for its heading returned 0. Its four states are covered by unit tests only, so the banner has not been seen rendered in a browser.

Port teardown:

```
curl 127.0.0.1:3000 -> http=000
curl 127.0.0.1:3001 -> http=000
```

## 6. Pass 2 verification evidence (verbatim)

RED before GREEN (new tests run against the unchanged transport):

```
FAIL  tests/unit/maynilad.test.ts > fetchMayniladOutages Cloudflare fallback > 403 challenge opens ONE browser session and every request goes through it
AssertionError: expected "vi.fn()" to be called 1 times, but got 0 times
FAIL  > 503 also triggers the browser fallback
FAIL  > an HTML challenge served with 200 also triggers the fallback
FAIL  > 403 plus a failing browser factory degrades to unavailable with sanitized errors
Test Files  1 failed (1)
     Tests  4 failed | 32 passed (36)
```

After the fix:

```
tests/unit/maynilad.test.ts  Tests  36 passed (36)
```

Gates:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 84 file(s).
TEST=0
  Test Files  22 passed (22)
       Tests  211 passed (211)
  ℹ tests 35  ℹ pass 35  ℹ fail 0
BUILD=0
  ✓ Compiled successfully in 2.9s
  [Upstash Redis] The 'url'/'token' property is missing … [repeated 10 times in build + startup; expected, no credentials loaded]
```

Live check on the production build:

```
npx next start -H 127.0.0.1 -p 3002 -> Ready in 794ms
curl "http://127.0.0.1:3002/?source=fixtures" -> http=200
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; …
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
```

Live scraper check (`fetchMayniladOutages({ maxPages: 2 })`, real Chromium, zero Redis writes):

```
{
  "freshness": "unavailable",
  "outages": 0,
  "pagesFetched": 0,
  "truncated": false,
  "endpoints": [
    { "endpoint": "emergency", "stoppedReason": "fetch-error", "rowsCollected": 0, "pagesFetched": 0 },
    { "endpoint": "scheduled", "stoppedReason": "fetch-error", "rowsCollected": 0, "pagesFetched": 0 },
    { "endpoint": "rotational", "stoppedReason": "fetch-error", "rowsCollected": 0, "pagesFetched": 0 }
  ],
  "sourceErrors": [
    "emergency: browser fetch https://www.mayniladwater.com.ph/wp-json/interruptions/emergency returned 403",
    "scheduled: browser fetch https://www.mayniladwater.com.ph/wp-json/interruptions/scheduled returned 403",
    "rotational: browser fetch https://www.mayniladwater.com.ph/wp-json/interruptions/rotational returned 403"
  ]
}
```

Live browser recon (headless Chromium, homepage cleared, `cf_clearance` set):

```
/wp-json/                         200  application/json  723003 bytes, 495 routes, lists /interruptions/{emergency,scheduled,rotational,traffic}
/wp-json/interruptions/emergency  403  text/html  "Just a moment..."
/wp-json/interruptions/scheduled  403  text/html  "Just a moment..."
/wp-json/interruptions/rotational 403  text/html  "Just a moment..."
/water-service-interruption/      -> redirect to water-service-interruption-during-holy-week-2015/, 0 <table> elements
DOM #emergency_sched / #scheduled_sched / #rotational_sched: 0 / 0 / 0
```

Port teardown:

```
port 3000 -> http=000
port 3001 -> http=000
port 3002 -> http=000
```

## 7. Pass 3 verification evidence (verbatim)

Gates, run in order on the final tree:

```
TYPECHECK=0
LINT=0
  > eslint . && node scripts/check-antislop.mjs
  antislop: no violations in 84 file(s).
  (eslint printed no findings: 0 errors, 0 warnings)
TEST=0
  Test Files  22 passed (22)
       Tests  211 passed (211)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Compiled successfully in 2.5s
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (43.5s)
```

The 2 skips are a pre-existing `test.skip` in `tests/e2e/cities.spec.ts` (the accent-colour test). They are not new and no assertion was weakened.

E2E history for this pass, in order: 63 passed/3 failed → 62/4 → 65/1 (all Mobile Safari) → 66 passed/0 failed after the scoped WebKit RSC filter.

Live check on the production build:

```
npx next start -H 127.0.0.1 -p 3003 -> Ready in 911ms
curl "http://127.0.0.1:3003/?source=fixtures" -> http=200
curl "http://127.0.0.1:3003/?source=fixtures&health=unavailable" -> http=200
served HTML contains: Maynilad live advisories are currently unavailable.
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; …
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
```

Port teardown:

```
port 3000 -> http=000
port 3001 -> http=000
port 3002 -> http=000
port 3003 -> http=000
```

Expected warning, present in build, E2E web server and the live server, harmless (no credentials loaded):

```
[Upstash Redis] The 'url'/'token' property is missing or undefined in your Redis config. … [repeated 12 times in the E2E run]
```

## 7.1 Pass 3.1 verification evidence (verbatim)

RED before the implementation, on the three touched test files:

```
 Test Files  3 failed (3)
      Tests  8 failed | 12 passed (20)
 EXIT=1
 FAIL  tests/unit/merge-snapshot.test.ts > records a search-grounded Maynilad fallback as degraded
   AssertionError: expected undefined to be true
 FAIL  tests/unit/source-health-banner.test.ts > explains a search-grounded fallback
   AssertionError: expected '<div role="status" …' to contain 'temporarily blocked'
```

The remaining six RED failures are the new fallback cases: the helper did not exist, so the import was undefined.

GREEN after the implementation:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 84 file(s).
TEST=0
  Test Files  23 passed (23)
       Tests  219 passed (219)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (48.5s)
```

The first E2E run of this pass failed one Mobile Safari test: `source-health.spec.ts:102` timed out in `page.waitForURL` after the "Browse all cities" click was dropped before hydration. The click now retries inside `expect(async () => …).toPass({ timeout: 15_000 })`, the same pattern `cities.spec.ts` already uses. No assertion was weakened, no test was skipped.

Live dry-run (read-only, no Redis write, no push):

```
outages=0
cities=0 barangays=0
usedFallback=false
sourceErrors=["Gemini fallback request failed: You exceeded your current quota, please check your plan and billing details. …"]
validationIssues=[]
elapsedMs=346
```

Live check on the production build:

```
npx next start -H 127.0.0.1 -p 3004
?source=fixtures -> http=200
?source=fixtures&health=fallback -> http=200
?source=fixtures&health=degraded -> http=200
served HTML contains: temporarily blocked. Showing Maynilad advisories confirmed by Google Search until the feed recovers.
Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; …
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin
```

Port teardown:

```
port 3000 -> http=000
port 3001 -> http=000
port 3002 -> http=000
port 3003 -> http=000
port 3004 -> http=000
```

## 7.2 Pass 3.2 verification evidence (verbatim)

RED before the implementation, on `tests/unit/merge-snapshot.test.ts`:

```
 FAIL  tests/unit/merge-snapshot.test.ts > mergeSingleSourceSync > replaces only the Maynilad rows…
TypeError: mergeSingleSourceSync is not a function
 Test Files  1 failed (1)
      Tests  3 failed | 8 passed (11)
 EXIT=1
```

After the first GREEN attempt, one assertion still failed for a real reason: the preserved Manila Water row appeared in `newOutages` because the stored id lacked its normalised city suffix. Fixed in the helper with the module's existing prefix rule; no test was changed.

GREEN after the fix:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 85 file(s).
     (0 errors, 0 warnings)
TEST=0
  Test Files  23 passed (23)
       Tests  222 passed (222)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (45.7s)
```

Offline CLI check (no browser opened):

```
> npx --yes tsx --env-file=.env.local scripts/sync-maynilad.ts --bogus
Unknown option "--bogus".
Usage: npm run sync:maynilad -- [--dry-run] [--max-pages=N] [--timeout-ms=N]
BADFLAG_EXIT=1
```

The first attempt used the bare `tsx` command and failed with `'tsx' is not recognized as an internal or external command`, because `tsx` is not a local dependency. The script entry now uses `npx --yes tsx`, the same form the scrape workflow uses. No dependency was added.

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000` at the start and at the end of the pass. No dev server was started.

## 7.3 Pass 3.2.1 verification evidence (verbatim)

RED before the helpers existed, `npx vitest run tests/unit/maynilad-browser.test.ts`, exit 1:

```
 FAIL  tests/unit/maynilad-browser.test.ts > buildHeadedLaunchOptions > hides the automation flag…
 Test Files  1 failed (1)
      Tests  9 failed (9)
```

GREEN after the implementation:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 85 file(s).
     (0 errors, 0 warnings)
TEST=0
  Test Files  24 passed (24)
       Tests  231 passed (231)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (47.5s)
```

The targeted pair `npx vitest run tests/unit/maynilad-browser.test.ts tests/unit/maynilad.test.ts` reported `Test Files 2 passed (2) / Tests 45 passed (45)`.

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000` before and after the pass. No dev server and no visible browser window were opened during this pass.

Not verified: the headed run against live Cloudflare, and the fail-fast Redis message. The code path is ordered (credentials first) but it was not executed, because that would have launched a window.

## 7.4 Pass 3.2.2 verification evidence (verbatim)

RED before the parser change, `npx vitest run tests/unit/maynilad.test.ts tests/unit/merge-snapshot.test.ts`, exit 1:

```
 FAIL  tests/unit/maynilad.test.ts > fetchMayniladOutages (empty state) > the emergency colspan=7 "None" row is a clean 0-outage read
 FAIL  tests/unit/maynilad.test.ts > fetchMayniladOutages (empty state) > the scheduled colspan=7 "No scheduled interruptions found." row is a clean read
AssertionError: expected [ Array(1) ] to deeply equal []
 Test Files  1 failed | 1 passed (2)
      Tests  2 failed | 50 passed (52)
```

The one entry in that error list was `emergency: parse error on …/emergency: row 1 has 1 cells, expected 7`.

GREEN:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 85 file(s).
     (0 errors, 0 warnings)
TEST=0
  Test Files  24 passed (24)
       Tests  236 passed (236)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (46.1s)
```

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000`. No dev server and no visible browser window were opened during this pass.

## 7.5 Pass 3.2.3 verification evidence (verbatim)

RED before the parser change, `npx vitest run tests/unit/maynilad.test.ts`, exit 0 with 3 failed:

```
 FAIL  tests/unit/maynilad.test.ts > fetchMayniladOutages (empty state) > the rotational colspan=6 "None" row is a clean 0-outage read
AssertionError: expected [ Array(1) ] to deeply equal []
+   "rotational: parse error on https://www.mayniladwater.com.ph/wp-json/interruptions/rotational: row 1 has 1 cells, expected 6",
 Test Files  1 failed (1)
      Tests  3 failed | 40 passed (43)
```

The other two failures were the two strictness tests, poisoned by the shared parser state described in Section 8.

GREEN:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 85 file(s).
TEST=0
  Test Files  24 passed (24)
       Tests  239 passed (239)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (43.1s)
```

The targeted file `npx vitest run tests/unit/maynilad.test.ts` reported `Tests 43 passed (43)`.

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000`. No dev server, no visible browser window and no Redis write during this pass.

## 7.6 Pass 3.2.4 verification evidence (verbatim)

RED, `npx vitest run tests/unit/parse-html-table.test.ts tests/unit/maynilad.test.ts`, exit 0 with 2 failed:

```
 FAIL  tests/unit/maynilad.test.ts > fetchMayniladOutages (empty state) > a one-cell rotational row with no colspan >= 6 is still a schema error
AssertionError: expected +0 to be 1 // Object.is equality
 FAIL  tests/unit/parse-html-table.test.ts > parseHtmlTable (sequential calls) > a ParseError on one table does not shorten the next parse
AssertionError: expected [] to deeply equal [ [ 'Quezon City', …(1) ], …(1) ]
      Tests  2 failed | 42 passed (44)
```

GREEN:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 85 file(s).
TEST=0
  Test Files  25 passed (25)
       Tests  240 passed (240)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (48.8s)
```

The targeted pair `npx vitest run tests/unit/parse-html-table.test.ts tests/unit/maynilad.test.ts` reported `Test Files 2 passed (2) / Tests 44 passed (44)`.

The first e2e run failed one test, `[Desktop Chrome] smoke.spec.ts:72 map popup view details button has visible text` (`getByRole('link', { name: 'View Details' })` not found within 5 s). It passed alone (1 passed, 3.2 s) and in the full re-run above, so it is a flaky map interaction, not a regression.

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000`. No dev server was left running, no visible browser window and no Redis write during this pass.

## 7.7 Pass 3.3 verification evidence (verbatim)

RED, `npx vitest run tests/unit/city-canonical.test.ts`, before `src/lib/utils/city-canonical.ts` existed:

```
Error: Cannot find package '@/lib/utils/city-canonical' imported from C:/Projects/tubigwatch/tests/unit/city-canonical.test.ts
 Test Files  1 failed (1)
      Tests  no tests
```

After the first implementation attempt, three tests still failed for real reasons:

```
 FAIL  tests/unit/city-canonical.test.ts > buildCityDirectory legacy archive cleanup > merges the typo and the compound row into Binangonan, Rizal
AssertionError: expected 'binangonan-rizal' to be 'binangonan'
 FAIL  tests/unit/city-canonical.test.ts > buildCityDirectory legacy archive cleanup > lists each Metro Manila city once under its canonical label
AssertionError: expected [ 'Angono, Rizal', …(20) ] to include 'Parañaque'
      Tests  3 failed | 14 passed (17)
```

The third failure was `canonicalCityLabel('Paranaque')`. Root cause: `cityKey()` deletes a character it cannot fold, so `cityKey('Parañaque')` is `paraaque` and `cityKey('Paranaque')` is `paranaque`; the two spellings could never meet. Fixed with `canonicalKey()`, which folds the diacritic before calling `cityKey()`. The `slug` field also now uses `citySlug()` instead of `slugify()`, so an entry slug is the `/city/[slug]` URL and not `antipolo-rizal`.

GREEN:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 86 file(s).
     (0 errors, 0 warnings)
TEST=0
  Test Files  26 passed (26)
       Tests  257 passed (257)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (44.1s)
```

The targeted file `npx vitest run tests/unit/city-canonical.test.ts` reported `Tests 17 passed (17)`.

Two existing display assertions changed with the canonical labels; both stay as strict as before and only follow the requested naming: `city-directory.test.ts` now expects `Caloocan` where it expected `Caloocan City`, and `normalize-outages.test.ts` now expects directory keys `['Pasig', 'Taguig']` where it expected `['Pasig', 'Taguig City']`. Both keep the same entry count and the same outage counts.

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000`. No dev server was started, no visible browser window opened and no Redis write made during this pass.

## 7.8 Pass 3.4 verification evidence (verbatim)

RED, `npx vitest run tests/unit/scrape-sources.test.ts`, before `scripts/scrape.ts` exported the parser:

```
 FAIL  tests/unit/scrape-sources.test.ts > scrape source selection > rejects an unknown --source before any network call
 FAIL  tests/unit/scrape-sources.test.ts > mergeSingleSourceSync for a manila-water-only run > refreshes only Manila Water and leaves the locally synced Maynilad state untouched
   "fallbackUsed": false,
   "lastAttemptAt": 1797076800000,
   "lastSuccessAt": 1797076800000,
 Test Files  1 failed (1)
      Tests  8 failed | 1 passed (9)
EXIT=1
```

GREEN, `npx vitest run tests/unit/scrape-sources.test.ts tests/unit/merge-snapshot.test.ts`:

```
 ✓ tests/unit/merge-snapshot.test.ts (12 tests)
 ✓ tests/unit/scrape-sources.test.ts (9 tests)
 Test Files  2 passed (2)
      Tests  21 passed (21)
EXIT=0
```

CLI fail-fast check, `npx --yes tsx scripts/scrape.ts --source=both`:

```
Unknown --source value "both". Use one of: manila-water, maynilad, all.
Usage: npx tsx scripts/scrape.ts [--source=<manila-water|maynilad|all>]
    at readSourceValue (C:\Projects\tubigwatch\scripts\scrape.ts:55:9)
CLI_EXIT=1
```

No request was made and no Redis call ran before the exit.

Five gates:

```
TYPECHECK=0
LINT=0
  antislop: no violations in 86 file(s).
     (0 errors, 0 warnings)
TEST=0
  Test Files  27 passed (27)
       Tests  266 passed (266)
  ℹ tests 35 / ℹ pass 35 / ℹ fail 0
BUILD=0
  ✓ Generating static pages (15/15)
E2E=0
  2 skipped
  66 passed (46.5s)
```

Ports: 3000, 3001, 3002, 3003 and 3004 all answered `http=000`. No dev server was started, no visible browser window opened and no Redis write made during this pass.

## 7.9 Pass 3.5 verification evidence

Docs-only pass. `git diff --name-only` must list exactly the five markdown files, `npm run lint` must exit 0 with 0 errors, 0 warnings and 0 antislop violations, ports 3000–3004 must all answer `http=000`, and no `.tmp-*` file may exist. No `.ts`, `.tsx`, `.mjs`, `.json` or `.yml` file is edited.

Feature claims in the docs come from a direct read of `src/components/**`, `src/app/**` and `src/lib/utils/**` during this pass. Three details differ from the feature names in the pass spec and are recorded as they are: there is no separate "My Areas" panel (pins plus a `Pinned` filter), the dashboard search has no alias or fuzzy matching (that lives in `city-canonical.ts` for city labels only), and the compact freshness line prints the browser clock rather than the snapshot time. Six Rizal towns are canonical labels with no coordinate in `CITY_COORDS`.

## 7.10 Pass 4 verification evidence (verbatim)

```
RED   Test Files  4 failed (4)
      Tests  2 failed | 7 passed (9)
GREEN Test Files  4 passed (4)
      Tests  24 passed (24)

typecheck=0
lint=0        antislop: no violations in 89 file(s).
test=0        Vitest: Test Files 30 passed (30), Tests 283 passed (283); node --test: 35 pass, 0 fail
build=0
e2e=0         72 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

http=200 on http://127.0.0.1:3005/?source=fixtures
Content-Security-Policy: default-src 'self'; ...; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
X-Content-Type-Options: nosniff
Cross-Origin-Opener-Policy: same-origin

3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

Two e2e probes changed because the coordinate table changed the answer: `/city/binangonan` now resolves to a real page, so the unknown-city probes use `/city/atlantis-city` and `/city/atlantis-city-rizal` and keep their exact 404 assertion.

## 7.11 Pass 4.1 verification evidence (verbatim)

```
RED   (Desktop Chrome, tests/e2e/brand-logo.spec.ts) 2 failed, E2E_EXIT=1
GREEN 4 passed (2 tests × Desktop Chrome + Mobile Safari)

typecheck=0
lint=0        antislop: no violations in 89 file(s).
test=0        Vitest: Test Files 30 passed (30), Tests 283 passed (283); node --test: 35 pass, 0 fail
build=0
e2e=0         76 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

public/tubigwatch.png: 2048x512 PNG
next/image optimizer: w=256 -> 256x64, w=384 -> 384x96, w=2048 -> 2048x512
3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

No dev server port was used for the pass; the one temporary `npx next start` on 3005 was only to inspect the optimizer output and was stopped.

## 7.12 Pass 4.1.1 verification evidence (verbatim)

```
public/tubigwatch.png: 2048x512 -> ink bbox x=139 y=79 w=1761 h=356 -> cropped 1777x372 (8px margin)
rendered: Desktop Chrome 336.0x70.0 | Mobile Safari 229.3x48.0 | 320px viewport 191x40 (card inner width 206px)
RED   (tests/e2e/brand-logo.spec.ts against c83fd50) 6 failed, E2E_EXIT=1
      (after first crop and classes) max-w-full clamped width to 206 while height stayed 48 -> 2 failed
GREEN 6 passed (3 tests x Desktop Chrome + Mobile Safari)

typecheck=0
lint=0        antislop: no violations in 89 file(s).
test=0        Vitest: Test Files 30 passed (30), Tests 283 passed (283); node --test: 35 pass, 0 fail
build=0
e2e=0         78 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)
3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

`.next/cache/images` was cleared before the verified run because the optimizer cache is keyed by image URL and still held the old 2048×512 variant. No dev server port was kept open.

## 7.13 Pass 6 verification evidence (verbatim)

```
npm audit --omit=dev: 5 vulnerabilities (2 moderate, 3 high) -> 3 vulnerabilities (1 moderate, 2 high)
typecheck=0
lint=0   antislop: no violations in 92 file(s)
test=0   Test Files 38 passed (38), Tests 338 passed (338); scripts node tests 35 passed
build=0
e2e=0    78 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)
live 3005: GET /?source=fixtures -> 200; GET /admin -> 200 with <meta name="robots" content="noindex, nofollow">; POST /api/push/subscribe (evil host) -> 400; GET /api/cron/warm (Bearer undefined) -> 401; GET /api/outages?source=fixtures -> 200
ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.14 Pass 7 verification evidence (verbatim)

```
typecheck=0
lint=0   antislop: no violations in 97 file(s)
test=0   Test Files 43 passed (43), Tests 368 passed (368); scripts node tests 35 passed
build=0
e2e=0    80 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)
live 3005: GET /?source=fixtures 200; GET /map?source=fixtures 200 (no AI Extraction); GET /cities?source=fixtures 200; GET /icon-512.png 200; GET /apple-touch-icon.png 200; GET /offline.html 200 (Retry + hotlines); GET /sw.js 200 (tubigwatch-v2 + /offline.html); GET /does-not-exist-404 404 (custom markup); GET /manifest.json 200 (maskable)
ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.15 Pass 8 verification evidence (verbatim)

```
RED   Test Files 5 failed (5), Tests 7 failed | 3 passed (10), EXIT=1
GREEN Test Files 5 passed (5), Tests 22 passed (22), EXIT=0

background.jpg: 2752x1536 / 1,839,502 bytes -> 1600x893 / 87,226 bytes (JPEG quality 75)
temp System.Drawing script: created in $TEMP, deleted afterward; script_remains=no

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 97 file(s)
test=0       Test Files 46 passed (46), Tests 381 passed (381); node --test: 35 pass, 0 fail
build=0      Generating static pages (15/15), 19 routes
e2e=0        80 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live 3005: GET /?source=fixtures 200; /map?source=fixtures 200; /cities?source=fixtures 200; /privacy 200; /admin 200; /sitemap.xml 200; /robots.txt 200; /opengraph-image 200 (image/png); /manifest.json 200; /sw.js 200; /offline.html 200; /does-not-exist-404 404 custom markup
headers: CSP contains object-src 'none' and script-src 'self' 'unsafe-inline'; X-XSS-Protection absent; X-Content-Type-Options: nosniff; Cross-Origin-Opener-Policy: same-origin
sitemap.xml: <changefreq> 0, <priority> 0, <loc> 4 (offline Redis: static routes only, no fabricated lastmod)
ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.16 Pass 9B verification evidence (verbatim)

```
RED   Test Files 1 failed (1), Tests 7 failed | 3 passed (10), EXIT=1
GREEN Test Files 1 passed (1), Tests 10 passed (10), EXIT=0

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 97 file(s)
test=0       Test Files 47 passed (47), Tests 391 passed (391); node --test: 35 pass, 0 fail
build=0      Generating static pages (15/15), 19 routes
e2e=0        80 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live dry-run (offline Redis overrides, no Redis write):
  Maynilad fetch: 16 outage(s), 6 city/cities, 26 barangay(s).
  Freshness: fresh. Source errors: none.
  rows parsed: 17 (14 scheduled, 3 emergency) -> 16 groups (13 scheduled, 3 emergency)
  cities: Manila, Quezon City, Imus City, Caloocan City, Paranaque City, Bacoor City
  Septic Tank Cleaning tables ignored: 1 (0 septic rows emitted)
  DOM recon: tables 3 (Scheduled 14 rows, Emergency 5 -> later 3, Septic 23), tabpanel aria-labelledby e-n-tab-title-*, hidden rows <tr style="display: none;">, Load More client-side only

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.17 Pass 9C verification evidence (verbatim)

```
local .env.local Redis:
  timestamp 2026-12-19T07:01:40.599Z; total 22 = maynilad 16 + manila-water 6
  OutageSchema valid; normalizeOutages -> 22 (16 + 6); 0 dropped

live /api/outages?source=gemini:
  HTTP 200; x-vercel-cache: MISS; age: 0; cache-control: public
  fetchedAt 2026-12-19T07:07:40.890Z (response time); total 6 = manila-water 6, maynilad 0; freshness fresh

live /:
  HTTP 200; x-vercel-cache: MISS; age: 0; cache-control: private, no-cache, no-store, max-age=0, must-revalidate
  Updated: 2026-12-19T06:01:53.045Z; Imus=0 Bacoor=0 Caloocan=0

live /api/outages (default, before fix):
  freshness unavailable; total 0; sourceErrors contain /home/sbx_user1051/.cache/ms-playwright/chromium_headless_shell-1248/chr

RED   Test Files 2 failed (2), Tests 4 failed | 11 passed (15), EXIT=1
GREEN Test Files 2 passed (2), Tests 15 passed (15), EXIT=0

local production check (127.0.0.1:3005, stopped afterwards):
  GET /api/outages -> 200, cache-control: no-store, total 22 (maynilad 16, manila-water 6), freshness fresh, sourceErrors []
  GET /api/outages?source=gemini -> 200, total 22 (maynilad 16, manila-water 6), freshness fresh
  GET / -> 200, Updated 2026-12-19T07:01:40.599Z, Maynilad cities present (Imus 44, Bacoor 5, Caloocan 6, Parañaque 6, Quezon City 12)

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.18 Pass 10 verification evidence (verbatim)

```
RED   Test Files 1 failed (1), Tests 6 failed | 1 passed (7), EXIT=1
GREEN Test Files 3 passed (3), Tests 21 passed (21), EXIT=0 (profile 7, browser 9, push-notify 5)

live dry-run 1 (offline Redis overrides, headed Edge, profile created):
  Browser profile: persistent at C:\Users\leafb\AppData\Local\TubigWatch\maynilad-profile.
  Maynilad fetch: 19 outage(s), 6 city/cities, 31 barangay(s).
  Freshness: fresh. Source errors: none.
  RUN1_EXIT=0 RUN1_SECONDS=5; PROFILE_ENTRIES=15

live dry-run 2 (same profile reused):
  Browser profile: persistent at C:\Users\leafb\AppData\Local\TubigWatch\maynilad-profile.
  Maynilad fetch: 19 outage(s), 6 city/cities, 31 barangay(s).
  Freshness: fresh. Source errors: none.
  RUN2_EXIT=0 RUN2_SECONDS=4; PROFILE_ENTRIES_AFTER=15; lock errors: 0

profile files inside repo: 0

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 97 file(s)
test=0       Test Files 48 passed (48), Tests 402 passed (402); node --test: 35 pass, 0 fail
build=0      Generating static pages (15/15), 19 routes
e2e=0        80 passed, 2 skipped, 0 failed (first run 1 Mobile Safari flake passed alone and on full re-run)

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.19 Pass 11 verification evidence (verbatim)

```
RED unit: Cannot find package '@/components/site-header' imported from tests/unit/layout-consistency.test.ts (no tests ran, exit 1)
GREEN unit: Test Files 3 passed (3), Tests 20 passed (20)  [layout-consistency 7/7, subpage-truth, route-metadata]
E2E layout first run: header height diff 7.59375px > 2px (home h1 baseline gap) → fixed with `m-0 flex`
E2E layout targeted: 2 passed (Desktop Chrome, Mobile Safari)

live 3005 (1280x900, offline Redis overrides):
  /?source=fixtures                        -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false
  /map?source=fixtures                     -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false
  /cities?source=fixtures                  -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false
  /city/makati?source=fixtures             -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false
  /barangay/kalusugan-quezon-city?source=fixtures -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false
  /privacy                                 -> 200 header=32.0,64.0 1216.0x197.0 brandH=70.0 overflow=false

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 99 file(s)
test=0       Test Files 49 passed (49), Tests 409 passed (409); node --test: 35 pass, 0 fail
build=0      15/15 static pages, 19 routes
e2e=0        82 passed, 2 skipped, 0 failed

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.20 Pass 12 verification evidence (verbatim)

```
RED unit: Tests 2 failed | 6 passed (8)  [dashboard toolbar, subpage duplicate nav buttons]
GREEN unit: Test Files 3 passed (3), Tests 21 passed (21) [layout-consistency 8/8]
E2E targeted fix: live /cities takes ~8.6s on offline Redis retry → heading timeout 20_000
E2E full: 82 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live 3005 (1280x900, offline Redis overrides, current build):
  /?source=fixtures      status=200 header=32,64 1216x197 nav=Dashboard/Map/Cities removedPresent=[]
  /map?source=fixtures   status=200 header=32,64 1216x197 nav=Dashboard/Map/Cities removedPresent=[]
  /cities?source=fixtures status=200 header=32,64 1216x197 nav=Dashboard/Map/Cities removedPresent=[]
  /privacy               status=200 header=32,64 1216x197 nav=Dashboard/Map/Cities removedPresent=[]
  removed labels checked: View Map, Browse all cities, Back to Dashboard

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 99 file(s)
test=0       Test Files 49 passed (49), Tests 410 passed (410); node --test: 35 pass, 0 fail
build=0

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.21 Pass 13 verification evidence (verbatim)

```
RED unit: Tests 4 failed | 6 passed (10)
GREEN unit: Test Files 1 passed (1), Tests 10 passed (10) [layout-consistency]
E2E first run: 4 failed (brand-logo old size thresholds) -> thresholds updated to compact logo
E2E targeted (brand-logo + layout-consistency): 10 passed
E2E full: 84 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live 3005 (offline Redis overrides, current build):
desktop 1280x900:
  /?source=fixtures       status=200 header=32,20 1216x85.5 bottom=105.5 brand=189.6x40 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false firstCardTop=501
  /map?source=fixtures    status=200 header=32,20 1216x85.5 bottom=105.5 brand=189.6x40 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false
  /cities?source=fixtures status=200 header=32,20 1216x85.5 bottom=105.5 brand=189.6x40 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false
  /privacy                status=200 header=32,20 1216x85.5 bottom=105.5 brand=189.6x40 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false
mobile 390x844:
  /?source=fixtures       status=200 header=32,16 326x131 bottom=147 brand=151.7x32 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false firstCardTop=806
  /map?source=fixtures    status=200 header=32,16 326x131 bottom=147 brand=151.7x32 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false
  /cities?source=fixtures status=200 header=32,16 326x131 bottom=147 brand=151.7x32 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false
  /privacy                status=200 header=32,16 326x131 bottom=147 brand=151.7x32 icons=Dashboard:1/1,Map:1/1,Cities:1/1 overflow=false

icon library: lucide-react (already installed), LayoutGrid / Map / Building2

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 99 file(s)
test=0       Test Files 49 passed (49), Tests 412 passed (412); node --test: 35 pass, 0 fail
build=0      15/15 static pages, 19 routes
e2e=0        84 passed, 2 skipped, 0 failed

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.22 Pass 14 verification evidence (verbatim)

```
RED unit: Tests 2 failed | 9 passed (11) [layout-consistency]
GREEN unit: Test Files 1 passed (1), Tests 11 passed (11) [layout-consistency]
E2E full: 84 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live 3005 (offline Redis overrides, current build):
desktop 1280x900:
  /?source=fixtures       http=200 header=32,20 1216x78.0 bottom=98 brand=189.6x40.0 brandCenterGap=0 navCenterGap=0 subtitle=false overflow=false brandClass="flex"
  /map?source=fixtures    http=200 header=32,20 1216x78.0 bottom=98 brand=189.6x40.0 brandCenterGap=0 navCenterGap=0 subtitle=false overflow=false brandClass="flex"
  /cities?source=fixtures http=200 header=32,20 1216x78.0 bottom=98 brand=189.6x40.0 brandCenterGap=0 navCenterGap=0 subtitle=false overflow=false brandClass="flex"
  /privacy                http=200 header=32,20 1216x78.0 bottom=98 brand=189.6x40.0 brandCenterGap=0 navCenterGap=0 subtitle=false overflow=false brandClass="flex"
mobile 390x844:
  /?source=fixtures       http=200 header=32,16 326x114.0 bottom=130 brand=151.7x32.0 subtitle=false overflow=false brandClass="flex"
  /map?source=fixtures    http=200 header=32,16 326x114.0 bottom=130 brand=151.7x32.0 subtitle=false overflow=false brandClass="flex"
  /cities?source=fixtures http=200 header=32,16 326x114.0 bottom=130 brand=151.7x32.0 subtitle=false overflow=false brandClass="flex"
  /privacy                http=200 header=32,16 326x114.0 bottom=130 brand=151.7x32.0 subtitle=false overflow=false brandClass="flex"

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 99 file(s)
test=0       Test Files 49 passed (49), Tests 413 passed (413); node --test: 35 pass, 0 fail
build=0      15/15 static pages, 19 routes
e2e=0        84 passed, 2 skipped, 0 failed

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 7.23 Pass 15 verification evidence (verbatim)

```
RED unit: Tests 5 failed | 9 passed (14) [layout-consistency]
RED e2e (Mobile Safari, mobile layout): Expected header width >= 360, Received 326
GREEN unit: Test Files 1 passed (1), Tests 14 passed (14) [layout-consistency]
E2E full: 86 passed, 2 skipped, 0 failed (Desktop Chrome + Mobile Safari)

live 3005 (offline Redis overrides, current build):
mobile 390x844:
  /?source=fixtures       http=200 header=12,12 366x114 bottom=126 brand=151.7x32 tabs=Dashboard:108@65,Map:108@65,Cities:108@65 overflow=false
  controlsCard=138,366x308 bottom=446; h2=458,46 bottom=504; firstCardTop=516
  nearMe=27,190 97x44; enable=132,190 159x44 (same row)
  status tops all 323: All 50, Active 85, Scheduled 107, Pinned 71 (h=44)
  provider tops all 383: All Providers/Maynilad/Manila Water 106.7 each (h=44)
  search=27,265 336x46 placeholder="Search by city, barangay…" textWidth=201 available=278 fits=true
  scheduleAlign=left; scrollWidth=390 innerWidth=390 overflow=false
  /map?source=fixtures    status=200 header=12,12 366x114 bottom=126 brand=151.7x32 overflow=false
  /cities?source=fixtures status=200 header=12,12 366x114 bottom=126 brand=151.7x32 overflow=false
  /privacy                status=200 header=12,12 366x114 bottom=126 brand=151.7x32 overflow=false
mobile 320x800:
  /?source=fixtures       http=200 header=12,12 296x114 bottom=126 brand=151.7x32 tabs=Dashboard:84.7@65,Map:84.7@65,Cities:84.7@65 overflow=false
desktop 1280x900:
  /?source=fixtures       http=200 header=32,20 1216x78 bottom=98 brand=189.6x40 tabs=Dashboard:139@37,Map:88@37,Cities:97@37 overflow=false
  controlsCard=114,1216x271 bottom=385; firstCardTop=487; scheduleAlign=right; overflow=false
  /map?source=fixtures    status=200 header=32,20 1216x78 bottom=98 overflow=false
  /cities?source=fixtures status=200 header=32,20 1216x78 bottom=98 overflow=false
  /privacy                status=200 header=32,20 1216x78 bottom=98 overflow=false

typecheck=0
lint=0       0 errors, 0 warnings; antislop: no violations in 99 file(s)
test=0       Test Files 49 passed (49), Tests 416 passed (416); node --test: 35 pass, 0 fail
build=0      15/15 static pages, 19 routes
e2e=0        86 passed, 2 skipped, 0 failed

ports: 3000=000 3001=000 3002=000 3003=000 3004=000 3005=000
.tmp-* files in the repo: 0
```

## 8. Backlog

Closed and removed from this list in Pass 4: the six Rizal coordinates and the browser-clock freshness line, plus the dashboard search's gap against `Paranaque`, `Las Pinas`, `Montalban` and `Binganonan`.

Closed and removed from this list in Pass 3.5: the headed Maynilad sync (verified live on Windows 11 by the operator), the cron-versus-local conflict (Pass 3.4), the 23-row `/cities` label defects (Pass 3.3), the `parse-html-table.ts` `lastIndex` leak (Pass 3.2.4), and the Pass 0 partial-source wipeout (fixed in Pass 1 and no longer reachable from the scheduled job).

Still open:

- **The real workflow run.** The `Scheduled Scrape` job has not run with `--source=manila-water` yet, so production preservation of Maynilad health is proven by unit tests and by the code path, not in production Redis.
- **Gemini fallback quota.** The local key answers 429, so no grounded row has been seen. Give it a key with quota before calling that path proven.
Closed and removed from this list in Pass 8: `src/lib/seo/sitemap.ts` no longer writes `changeFrequency` or `priority` and now uses real snapshot and outage timestamps; JSON-LD is intentionally omitted because it would require `dangerouslySetInnerHTML`, which the project forbids, while route metadata is supplied by the Next.js `Metadata` API. The app is **Release-Ready**; the remaining open items above are operational verifications, not release blockers.

## 9. Next action

The app is **Release-Ready** at the Pass 15 checkpoint. Xavi audits and pushes the local commits, including Pass 9A, Pass 9B, Pass 9C, Pass 10, Pass 11, Pass 12, Pass 13, Pass 14 and Pass 15, then reads the `Scheduled Scrape` log on GitHub Actions and confirms two things: the run command is `--source=manila-water`, and `sourceStatus.maynilad` in Redis still holds the `ok` health the local job recorded. Maynilad rows come from `npm run sync:maynilad`, which reads the live Service Advisories DOM tables (Scheduled + Emergency, Septic excluded) through the `TubigWatch-Maynilad-Sync` Task Scheduler job every 6 hours on this machine. The operator ran the real sync on 2026-12-19: Redis holds 22 rows (16 Maynilad + 6 Manila Water) at `2026-12-19T07:01:40.599Z`. Pass 9C fixed why those 16 rows were missing on live `/` (one-hour Data Cache + `/api/outages` default live scrape); after deploy, hard-refresh `/` and `/api/outages` and confirm 22 outages (16 Maynilad, 6 Manila Water) appear. Pass 10 makes the scheduled Maynilad syncs reuse an isolated persistent browser profile outside the repo; check the `TubigWatch-Maynilad-Sync` run log shows `Browser profile: persistent at ...` with no lock warning.
