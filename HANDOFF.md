# HANDOFF.md — TubigWatch operational runbook for Iniesta

Cold-start runbook for the executor. `STATUS.md` holds the scoreboard; `ARCHITECTHANDOFF.md` holds the architecture brain; `PRD.md` holds the requirements. This file holds how to work the machine.

## 1. Environment

| Item | Value |
|---|---|
| Repo | `C:\Projects\tubigwatch` (Git Bash: `/c/Projects/tubigwatch`) |
| Shell | Git Bash on Windows 11 (POSIX syntax; forward slashes in paths) |
| Node | `v24.22.0` (`engines.node >=22`) |
| npm | `11.19.1` (the only package manager; lockfile preserved) |
| Git | `2.56.0.windows.2`, branch `main`, origin `https://github.com/LeafBolt8/tubigwatch.git` |
| Line endings | LF. `.gitattributes` sets `* text=auto eol=lf`; local `core.autocrlf=false`, `core.eol=lf` |
| Gates | `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build` (plus `npm run e2e` for UI work) |
| Dev server | `npm run dev`, bound to `127.0.0.1` on the pass port only |
| Skills path | `C:\Projects\tubigwatch\.claude\skills` (Git Bash: `/c/Projects/tubigwatch/.claude/skills`); read `<skill-name>/SKILL.md`. `.agents/skills` mirrors it |

## 2. Windows 11 hygiene rules

- Bind dev servers to `127.0.0.1`, never `0.0.0.0`.
- Use lower-case paths under `/public/**`; Next serves them case-sensitively in CI on Linux.
- Use `shell: false` for any spawned process. No shell interpolation of scraped text.
- Clean temporary files (`.tmp-*`) before reporting. Probe scripts go in `$TEMP`, never in the repo.
- Never read, print or commit `.env` or `.env.local`. Quote names from `.env.example` only.
- Write scripts longer than a few lines to a file and run the file. No long `-c` one-liners, no heredocs.
- Run PowerShell from a `.ps1` file with `powershell.exe -NoProfile -ExecutionPolicy Bypass -File`.
- Git Bash rewrites arguments that start with `/`; use `MSYS2_ARG_CONV_EXCL='*'` for native switches.
- Do not run `git push`, `reset`, or deploy commands unless the task says so. Never discard changes you did not make.

## 3. Compact output discipline

- Final response under about 120 lines, high signal.
- No full file dumps unless asked.
- Collapse identical repeated lines to one line plus `[repeated N times]`.
- Exit codes, error text, test counts, skill names, and touched paths stay verbatim.
- No legacy `TELEMETRY PAYLOAD FOR DEEPSEEK` block. Close with the compact summary block only.

## 4. Dev port discipline

One pass, one port. Stop the server before the next pass starts.

| Pass | Port | Command | Teardown proof |
|---|---|---|---|
| 1 | 3001 | `npm run dev -- --port 3001` | `curl -s -o /dev/null -w "http=%{http_code}\n" http://127.0.0.1:3001` → `http=000` |
| 2 | 3002 | `npm run dev -- --port 3002` | same check on `3002` |
| 3 | 3003 | `npm run dev -- --port 3003` | same check on `3003` |
| 3.1 | 3004 | `npx next start -H 127.0.0.1 -p 3004` | same check on `3004` |
| 3.2 | none | `npm run sync:maynilad -- --dry-run` | no server to stop: the headed browser window is the only process |
| 3.5 | none | none (docs only) | no server was started; confirm 3000–3004 answer `http=000` anyway |
| 4 | 3005 | `npx next start -H 127.0.0.1 -p 3005` | same check on `3005` |

`http=000` with curl exit 7 means nothing is listening. Any other code means the server is still up.

## 5. 2-Strike Rule

Two consecutive failures of the same command means HALT:

1. Print the exact command.
2. Print the exit code.
3. Print verbatim stdout and stderr.
4. List the files touched on disk.

Then stop and wait for Xavi. Do not try a third variation.

## 6. Pass log

| Date | Pass | Port | Result |
|---|---|---|---|
| 2026-12-15 | 4.1 | none | The top-left brand is now the `public/tubigwatch.png` wordmark (2048×512) instead of raw text. `src/components/dashboard.tsx` puts one `next/image` inside the single `<h1>` with `alt="TubigWatch"`, `width={2048}`, `height={512}`, `priority` and `h-12 w-auto object-contain sm:h-14`; no `sr-only` duplicate. New `tests/e2e/brand-logo.spec.ts` (2 tests × 2 projects) checks the logo loads (`complete`, 4:1 natural ratio), the `<h1>` count is 1 with name `TubigWatch`, and no horizontal overflow at 320px. RED 2 failed → GREEN 4 passed. Five gates green (typecheck 0, lint 0 with 89 antislop files, test 0 with 283 Vitest + 35 node tests, build 0, e2e 0 with 76 passed and 2 skipped), ports 3000–3005 all `http=000`, no dev port kept open, no Redis write. |
| 2026-12-13 | 4 | 3005 | Four resident conveniences. The dashboard header prints the stored snapshot time plus a relative cue instead of the browser clock: `(home)/page.tsx` passes `snapshotAt`, `formatSnapshotStamp()` renders the absolute Asia/Manila time on the server and the relative cue only after mount, and a missing stamp reads `Snapshot time unavailable` or `Demo snapshot`. `matchesDashboardSearch()` folds diacritics and expands through `canonicalCityLabels()`, so `Paranaque`, `Las Pinas`, `Montalban` and `Binganonan` all find their rows. A `role="status"` strip above the controls summarises the pins and toggles the `Pinned` filter. `CITY_COORDS` gains the six missing Rizal towns (39 → 45 keys), so the two e2e 404 probes move to `atlantis-city`. RED `Test Files 4 failed (4), Tests 2 failed / 7 passed` then GREEN `24 passed (24)`. Five gates green (typecheck 0, lint 0 with 89 antislop files, test 0 with 283 Vitest + 35 node tests, build 0, e2e 0 with 72 passed and 2 skipped), live `http=200` on 3005 with CSP, `nosniff` and COOP present, ports 3000–3005 all `http=000`. No Redis write and no live scrape. |
| 2026-12-13 | 3.5 | none | Docs-only sync of the five markdown files, with no application code touched. Every recorded feature was read in `src/` first: pins and the `Pinned` filter over `localStorage` `tubigwatch_favorites_v2` (no separate "My Areas" panel), `live-countdown.tsx` ticking `Starts in` and `Restores in` each second, `navigator.share` with a clipboard fallback and a copy button, case-insensitive substring search in the dashboard (no alias matching there), a diacritic-folding `/cities` search with All/Active/Scheduled/Quiet filters, one compact `Source: … · Updated: …` line, and `CITY_COORDS` with only six Rizal towns. Recorded the live `npm run sync:maynilad` result and the `TubigWatch-Maynilad-Sync` job. Lint green, ports 3000–3004 `http=000`, local commit only (no push). |
| 2026-12-12 | 3.4 | none | The cloud cron overwrote the local Maynilad sync. GitHub Actions read both sources, failed Maynilad with a Cloudflare 403 from a datacenter IP, and wrote `sourceStatus.maynilad = unavailable` over the health `npm run sync:maynilad` had just recorded. `scripts/scrape.ts` now takes `--source=<manila-water|maynilad|all>` or `SCRAPE_SOURCES`; a one-source run goes through `mergeSingleSourceSync`, which replaces only that concessionaire and keeps the other source's rows and health verbatim. `mergeSingleSourceSync` became generic over `concessionaire`. No flag and no env var still means `'all'`, so the old two-source path is unchanged. The workflow runs `--source=manila-water` and drops the Playwright Chromium install, which only Maynilad needed. The Redis client is now built on use, so a test can import the parser. New `tests/unit/scrape-sources.test.ts` (9 tests), RED 8 failed / 1 passed then GREEN 21/21 with `merge-snapshot.test.ts`. Five gates green (typecheck 0, lint 0 with 86 antislop files, test 0 with 266 Vitest + 35 node tests, build 0, e2e 0 with 66 passed and 2 skipped). Ports 3000–3004 all `http=000`. No Redis write and no browser launch. The real workflow run is not proven yet. |
| 2026-12-09 | 0-Scout | none | Repo reconnaissance done. Stack and folder layout confirmed. |
| 2026-12-09 | 0-Clone-Verify Part 1 | none | `pwd` correct, HEAD `4b83439`, LF config set, `npm ci` exit 0 (281 packages, 12 advisories). All four gates green: typecheck 0, lint 0 (4 `no-console` warnings in `scripts/scrape.ts`), test 0 (222 tests), build 0 (15/15 static pages). Ports 3000 and 3001 closed. |
| 2026-12-09 | 0-Clone-Verify Part 2 | none | Probed the three Maynilad WP REST endpoints: all HTTP 403 with the Cloudflare "Just a moment..." page (`cf-ray ...-MNL`). A browser User-Agent retry also returned 403. Verbatim source capture of the ingestion and cache modules, plus the three repo docs. Tree left clean. |
| 2026-12-09 | 0-Adopt | none | Curated skill bundle installed (101 skills in each of `.agents/skills` and `.claude/skills`), ignore and attributes hygiene added, four memory files written, gates re-run. No application code touched. Committed as anchor `2c7ffb7`. |
| 2026-12-09 | 1 | 3001 | Sources: `normalizeOutages` is idempotent; `mergeSnapshot` carries forward a blocked source's fresh rows and reports per-source health; `/api/outages` untouched; source-health banner added. Gates green, live `http=200` on `/?source=fixtures`, ports torn down to `http=000`. |
| 2026-12-09 | 2 | 3002 | Maynilad dual transport: `WafBlockedError` detection, one lazily opened Playwright session per run reused across all endpoints and cursors, `browserFactory` injection (`null` = fetch-only), Playwright Chromium install step in the scrape workflow. Six new offline tests, 30 existing tests untouched. Gates green, live `http=200`, ports 3000/3001/3002 all `http=000`. Live scrape still blocked: Maynilad answers 403 to every `/wp-json/interruptions/*` route even inside a cleared browser. |
| 2026-12-10 | 3.3 | none | `/cities` showed 23 rows for 21 real cities: one compound label (`Angono and Binangonan, Rizal`), one upstream typo (`Binganonan, Rizal`) and mixed spellings (`Morong`, `Makati City`, `Paranaque`). New `src/lib/utils/city-canonical.ts` is the single source of truth: `CANONICAL_CITIES` (one display name per LGU), `ALIASES` (`binganonan`, `montalban`), `canonicalCityLabel()` and `canonicalCityLabels()` (compound split, trailing-province copy, diacritic fold, unknown labels kept). Wired into `buildCityDirectory`, `rawCityLabelsInOutages` (so `/city/[slug]` matches legacy rows), `sitemap.ts`, the dashboard city filter, `mergeSnapshot` (write-time) and `archiveOutages` (write-time). New `tests/unit/city-canonical.test.ts` proves 23 legacy labels become 21 entries, that Binangonan keeps the Nov 27 date and Angono merges the Oct 27 compound row. RED 3 failed / 14 passed then GREEN 17/17. Five gates green (typecheck 0, lint 0 with 86 antislop files, test 0 with 257 Vitest + 35 node tests, build 0, e2e 0 with 66 passed and 2 skipped). Ports 3000–3004 all `http=000`. No Redis write and no browser launch. |
| 2026-12-10 | 3.2.4 | none | `parse-html-table.ts` keeps module-level `/g` regexes, and a thrown `ParseError` left `TR_RE.lastIndex` mid-scan, so the next parse started partway into its input and returned fewer rows or none without an error. Fixed: `collectRows` now resets `TR_RE.lastIndex` and `TD_RE.lastIndex` at entry, and `parseHtmlTable` resets `TH_RE.lastIndex` before the header scan. New `tests/unit/parse-html-table.test.ts` shows a malformed table throwing and the very next valid two-row table parsing in full, with no resync call. The `resyncParser()` workaround is removed from `maynilad.test.ts`. RED 2 failed / 42 passed then GREEN 44/44. Five gates green; the first e2e run had one flaky map-popup failure that passed alone and in the re-run. Ports 3000–3004 all `http=000`. No live request and no Redis write. |
| 2026-12-10 | 3.2.3 | none | The `rotational` table has six columns, so its live empty-state row `<td colspan='6' align='center'>None</td>` failed the seven-column rule as `row 1 has 1 cells, expected 6`. `isEmptyStateFragment(fragment, expectedColumns)` now takes the endpoint's own column count from `TABLE_COLUMNS` (6 for rotational, 7 for emergency and scheduled). The strictness is kept: a `colspan=6` row on the seven-column emergency table still errors, and a one-cell rotational row without the span still errors. Three new tests in `maynilad.test.ts`; RED 3 failed / 40 passed then GREEN 43/43. `scripts/sync-maynilad.ts` was audited and left untouched: it has no `outages.length === 0` bailout, so a clean 0-row read reaches `mergeSingleSourceSync` and is written with health `ok`. Five gates green, ports 3000–3004 all `http=000`. No live request and no Redis write. |
| 2026-12-09 | 3.2.2 | none | Taught the scraper the live 0-outage empty state: a single `colspan=7` cell reading `None` or `No scheduled interruptions found.` is now a clean read with zero rows, not a `row 1 has 1 cells, expected 7` error. The check is `isEmptyStateFragment()` in `maynilad.ts`, so `parse-html-table.ts` keeps its strict seven-cell rule for every other row. A one-cell row without that span, or with other text, still errors. Four new tests in `maynilad.test.ts` plus a 0-row success test in `merge-snapshot.test.ts`; RED 2 failed / 50 passed then GREEN 52/52. Five gates green, ports 3000–3004 all `http=000`. No live request was made. |
| 2026-12-09 | 3.2.1 | none | Fixed the headed clearance: the session no longer trusts the cached homepage, it opens `.../wp-json/interruptions/emergency` directly and polls the visible `document.body.innerText` until `isValidMayniladJsonBody()` accepts it, caching that first body. Later calls fall back from an in-page fetch to a top-level `page.goto` on 403/503 or non-JSON. New `buildHeadedLaunchOptions()` hides `--enable-automation` and disables `AutomationControlled`; headed launch tries the requested channel, then Chrome, then Edge, then bundled Chromium. Redis credentials are now resolved before a window opens. Nine new offline tests, RED (9 failed / 9) then GREEN (45/45 with `maynilad.test.ts`). Five gates green, ports 3000–3004 all `http=000`. The live headed run is still unproven. |
| 2026-12-09 | 3.2 | none | Local `npm run sync:maynilad`: a headed Playwright window clears the Cloudflare challenge once and reads the official Maynilad endpoints, so the $0 local path needs no proxy and no CAPTCHA service. New `mergeSingleSourceSync()` replaces only Maynilad rows and keeps Manila Water and its health intact; a failed fetch returns `shouldWrite: false` and never overwrites Redis. Browser options (`headless`, `challengeTimeoutMs`, `channel`) are additive, so existing one-argument callers keep the old behaviour. Three new offline tests, RED (3 failed / 8 passed) then GREEN (11/11). Five gates green, ports 3000–3004 all `http=000`. The headed run itself was not executed; only the CLI flag parsing was verified. |
| 2026-12-09 | 3.1 | 3004 | Search-grounded Gemini fallback for the WAF-blocked Maynilad feed: `fetchMayniladGeminiFallback()` in `src/lib/ingestion/gemini.ts` with an injectable client, per-row validation, forced `maynilad`/`inferred`, stable `maynilad-gemini-*` ids and a closed-window reject; optional `fallbackUsed` health field; a distinct banner sentence; scraper wiring (direct fetch first, fallback only when it returns nothing) and `GEMINI_API_KEY` in the workflow. Six new offline fallback tests plus one merge test and one banner test, RED first (8 failed / 12 passed) then GREEN (20/20). Five gates green, live `http=200` on `/?source=fixtures&health=fallback`, ports 3000/3001/3002/3003/3004 all `http=000`. Live fallback call degraded on a 429 quota reply; no grounded row yet. |
| 2026-12-09 | 3 | 3003 | Source-health E2E suite (`tests/e2e/source-health.spec.ts`, 5 tests × 2 projects) plus a fixtures-only health hook so the banner renders in a real browser for the first time. Accessibility: banner `<h2>` removed, `role="status"` kept. Metadata: root OG block plus `viewport.themeColor`/`colorScheme`. E2E gate 0 (66 passed, 2 skipped, 0 failed). Gates green, live `http=200` on `/?source=fixtures` and `?health=unavailable`, ports 3000/3001/3002/3003 all `http=000`. |

## 7. What the next executor must know first

- Maynilad's WAF blocks the three `/wp-json/interruptions/*` routes for this network even inside a real Chromium page that holds `cf_clearance`; the challenge never clears. Do not read that as "the fallback is broken": the run degrades to `fetch-error` and `unavailable`, which is the correct report. Test the fallback offline with a fake factory, never by launching a browser in a unit test.
- Since Pass 3.4 the scheduled workflow reads **Manila Water only** (`--source=manila-water`) and never touches Maynilad state. Do not add Maynilad back to `.github/workflows/scrape.yml`: a datacenter IP cannot clear its Cloudflare challenge, and that failure writes `sourceStatus.maynilad = unavailable` over the health a local sync recorded. Maynilad is refreshed only by `npm run sync:maynilad` on a residential IP. See `ARCHITECTHANDOFF.md` Section D.7.
- `scripts/scrape.ts` is safe to import in a test: `main()` runs only when the module is the entry point, and the Redis client is built on use. An unknown `--source` value exits 1 with the usage line before any request.
- The partial-source wipeout from Pass 0 is **fixed and closed**. `mergeSnapshot` now models a per-source failure, and since Pass 3.4 the scheduled job never reads Maynilad at all. Read `ARCHITECTHANDOFF.md` Section A.3 as history, not as a live bug.
- Two jobs keep the snapshot current, and each one writes only its own source. GitHub Actions `Scheduled Scrape` runs every 6 hours and reads Manila Water only. A Windows Task Scheduler job on this machine, `TubigWatch-Maynilad-Sync`, runs `npm run sync:maynilad` every 6 hours and is the only Maynilad writer. The operator ran both the dry run and the real run on Windows 11: 0 outages, freshness fresh, no source errors, Maynilad health `ok`, and 5 Manila Water outages preserved. Do not change either schedule without telling Xavi.
- The Maynilad-only reader `getCachedMayniladOutages` still calls the live endpoint. It will throw on 403, and the caller must treat that as "no data", never as "no outages".
- Zero outages are a real answer, not a failure: Maynilad answers `data-max="0"` with one cell that spans the table — `colspan=7` on emergency and scheduled, `colspan=6` on rotational. `isEmptyStateFragment(fragment, expectedColumns)` in `maynilad.ts` checks the span against that endpoint's own column count (`TABLE_COLUMNS`) and the wording, and only that wording, so a schema drift still surfaces as a source error.
- `parse-html-table.ts` regexes are module-level and stateful (`/g`). Pass 3.2.4 resets `TH_RE`, `TR_RE` and `TD_RE` `lastIndex` to 0 before each scan, so a thrown `ParseError` can no longer shorten the next parse. Keep that reset if you add another scanning helper there.
- A `200` on `https://www.mayniladwater.com.ph/` proves nothing about Cloudflare: that page can come from cache with no challenge. In headed mode the only signal that counts is the protected route rendering real JSON, which is what `isValidMayniladJsonBody()` checks.
- `npm run sync:maynilad` is the free bypass for the blocked Maynilad feed: it opens a real, visible Edge (or bundled Chromium) window, waits up to 90 s for the Cloudflare challenge to leave the page, and reads the endpoints through that window. Run it with `--dry-run` first. Without `--dry-run` it needs Redis credentials and writes `last-known-good-outages`; a failed fetch writes nothing. Never send a push from it.
- The Gemini fallback runs only in `scripts/scrape.ts`. Never import `src/lib/ingestion/gemini.ts` from `src/app/**` or `src/lib/cache/**`: the Vercel reader must stay deterministic. The default model name is `gemini-3.8-flash`; `gemini-2.5-flash` now answers 404 for new API keys.
- A returned fallback row is never `official`. `fallbackUsed: true` is reported as `degraded` with `preservedStale: false`, so a reader can tell a search-grounded row from a carried-forward one.
- `.agents/**` and `.claude/**` are gitignored and excluded from TypeScript, ESLint and Vitest. Do not add them back into any include path.
- `vitest.config.ts` sets `oxc: { jsx: { runtime: 'automatic' } }`. Vitest 5 (Vite 8) ignores tsconfig `jsx: preserve`, so a test that renders a `.tsx` component fails without it. Do not remove that line.
- `npm test` also runs the anti-slop guardrail's own suite; a broken guardrail fails CI. `.agents` and `.claude` are in the walker's ignore set, so the file count stays around 83.
- Playwright browser binaries are not installed by `npm ci`. Before `npm run e2e` on a fresh machine run `npx playwright install chromium webkit`; without WebKit every Mobile Safari test fails with `browserType.launch: Executable doesn't exist at ...\webkit-2370\Playwright.exe`.
- The design guideline skill folder is `web-design-guidelines`, not `vercel-web-design-guidelines`. Read `.claude/skills/web-design-guidelines/references/command.md` for the rules.
- Since Pass 4.1 the top-left brand is the wordmark `public/tubigwatch.png` inside the single `<h1>`, with `alt="TubigWatch"` and no `sr-only` copy. Keep `width={2048}`/`height={512}` and the 4:1 `h-12 w-auto object-contain sm:h-14` classes so CLS stays 0, the heading keeps the accessible name `TubigWatch` for the existing e2e assertions, and the logo still fits 320px.
- Since Pass 4 the dashboard header is honest about freshness: it shows the stored snapshot time from `snapshotAt`, never the browser clock. Do not put `Date.now()` back into that line, and keep the relative cue behind the mounted flag (`useSyncExternalStore`) or React will log a hydration mismatch.
- Do not commit until Xavi audits the tree. Commits stay local; never `git push`.
