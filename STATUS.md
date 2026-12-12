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

Ports 3000, 3001, 3002, 3003 and 3004 are all closed at this checkpoint. Only one dev server runs at a time.

## 2. Pass log

| Date | Pass | State | Note |
|---|---|---|---|
| 2026-12-09 | 0-Scout | COMPLETE | Stack, folder layout and data flow confirmed against `ARCHITECTURE.md`. |
| 2026-12-09 | 0-Clone-Verify | COMPLETE | HEAD `4b83439`, LF locked, `npm ci` exit 0, four gates green, Maynilad endpoints probed at HTTP 403. |
| 2026-12-09 | 0-Adopt | COMPLETE | 101 skills in each skill tree, ignore and attributes hygiene, four memory files, gates green, no application code touched. |
| 2026-12-09 | 1 | COMPLETE | Idempotent normalization, `mergeSnapshot` carry-forward, stored `sourceStatus`, source-health banner. Gates green, ports closed. |
| 2026-12-09 | 2 | COMPLETE | Dual-transport Maynilad ingestion (`WafBlockedError` + one lazily opened Playwright session per run), Playwright Chromium in the scrape workflow, six new offline tests. Gates green, ports 3000/3001/3002 closed. Live data still blocked by Cloudflare. |
| 2026-12-09 | 3 | COMPLETE | Source-health E2E coverage, banner heading semantics, root OG/viewport metadata. Five gates green, ports 3000–3003 closed, local commit only (no push). |
| 2026-12-12 | 3.4 | COMPLETE | The cloud cron overwrote the local Maynilad sync: GitHub Actions ran both sources, failed Maynilad with a Cloudflare 403, and wrote `sourceStatus.maynilad = unavailable` over the `ok` health that `npm run sync:maynilad` had just recorded from a residential IP. `scripts/scrape.ts` now takes `--source=<manila-water|maynilad|all>` or `SCRAPE_SOURCES`; a single-source run goes through `mergeSingleSourceSync` and leaves the other source's rows, health and `lastSuccessAt` untouched. `mergeSingleSourceSync` is generic over `concessionaire`. No flag still reads both sources, exactly as before. The workflow runs `--source=manila-water` and no longer installs Playwright Chromium. New `tests/unit/scrape-sources.test.ts` (9 tests), RED 8 failed / 1 passed → GREEN 21/21 with `merge-snapshot.test.ts`. Five gates green, ports 3000–3004 closed. No Redis write and no browser launch. |
| 2026-12-10 | 3.3 | COMPLETE | `/cities` listed 23 rows for 21 real cities. New `src/lib/utils/city-canonical.ts` holds one display name per LGU plus two aliases (`Binganonan` → `Binangonan, Rizal`, `Montalban` → `Rodriguez, Rizal`). `canonicalCityLabels()` splits a compound label, copies its trailing province onto each part and folds diacritics, so `Angono and Binangonan, Rizal` becomes two cities, `Paranaque` becomes `Parañaque`, and `Morong` becomes `Morong, Rizal`. Wired into the city directory, the city page matcher, the sitemap, the dashboard city filter, `mergeSnapshot` and `archiveOutages`. RED 3 failed / 14 passed → GREEN 17/17. Five gates green, ports 3000–3004 closed. No Redis write and no browser launch. |
| 2026-12-10 | 3.2.4 | COMPLETE | `parse-html-table.ts` keeps module-level `/g` regexes. A thrown `ParseError` left `TR_RE.lastIndex` mid-scan, so the next parse started partway into its input and returned fewer rows or none, with no error. `collectRows` now sets `TR_RE.lastIndex = 0` and `TD_RE.lastIndex = 0` at entry, and `parseHtmlTable` resets `TH_RE.lastIndex` before the header scan. New `tests/unit/parse-html-table.test.ts` proves it: a malformed table throws, then a valid two-row table parses in full with no resync call. The `resyncParser()` workaround is removed from `maynilad.test.ts`. RED 2 failed / 42 passed → GREEN 44/44. Five gates green (the first e2e run had one flaky map-popup failure that passed alone and in the re-run), ports 3000–3004 closed. No live request and no Redis write. |
| 2026-12-10 | 3.2.3 | COMPLETE | The `rotational` table has six columns and its live empty-state row is `<td colspan='6' align='center'>None</td>`, so the seven-column rule reported `row 1 has 1 cells, expected 6`. `isEmptyStateFragment(fragment, expectedColumns)` now takes the endpoint's own column count (`TABLE_COLUMNS`: 6 for rotational, 7 for emergency and scheduled). Three new tests: the rotational empty row reads clean with zero errors, a `colspan=6` row on the seven-column emergency table still errors, and a one-cell rotational row without the span still errors. RED 3 failed / 40 passed → GREEN 43/43. Five gates green, ports 3000–3004 closed. No live request and no Redis write. |
| 2026-12-09 | 3.2.2 | COMPLETE | The live 0-outage answer (`data-max="0"` and one `colspan=7` cell reading `None` or `No scheduled interruptions found.`) is now a clean read with zero rows. `isEmptyStateFragment()` in `maynilad.ts` checks the span and the wording; all other rows keep the strict seven-cell rule. A 0-row read with no errors now gives Maynilad health `ok`, a new `lastSuccessAt` and no stale rows. Four new tests plus a 0-row merge test, RED 2 failed → GREEN 52/52. Five gates green, ports 3000–3004 closed. No live request was made. |
| 2026-12-09 | 3.2.1 | COMPLETE | Headed mode no longer trusts the cached homepage. It opens the protected `emergency` route, polls the visible body until it is real JSON, and caches that first body. In-page fetch falls back to a top-level `page.goto` on 403/503 or non-JSON. Automation flags are hidden and the launch tries Edge, Chrome, then bundled Chromium. Redis credentials are checked before a window opens. Nine offline tests, RED 9 failed → GREEN 45/45. Five gates green, ports 3000–3004 closed. The live headed run is still unproven. |
| 2026-12-09 | 3.2 | COMPLETE | Local headed-browser sync: `npm run sync:maynilad` opens a visible browser, clears the Cloudflare challenge once, and reads the official Maynilad endpoints. `mergeSingleSourceSync()` replaces only Maynilad rows and keeps Manila Water intact; a failed fetch writes nothing. Three new offline tests (RED 3 failed → GREEN 11/11). Five gates green, ports 3000–3004 closed, no dev server started, local commit only (no push). The headed run itself was not executed. |
| 2026-12-09 | 3.1 | COMPLETE | Search-grounded Gemini fallback (`fetchMayniladGeminiFallback`), optional `fallbackUsed` health field, a distinct banner sentence, scraper wiring and `GEMINI_API_KEY` in the workflow. RED 8 failed → GREEN 20/20; five gates green, ports 3000–3004 closed, local commit only (no push). Live key is quota-limited (429), so no grounded row is verified yet. |

## 3. Open defect

Maynilad's three WP REST endpoints answer HTTP 403 with a Cloudflare challenge page. Full evidence in `ARCHITECTHANDOFF.md` Section A.3.

Status after Pass 3.4: the cloud scheduler no longer reads Maynilad at all, so it can no longer report `unavailable` for a source it cannot reach. Maynilad rows and health come only from a local headed sync.

Status after Pass 2: the silent wipeout is fixed in the merge layer, and Maynilad ingestion now has a real browser transport behind the plain fetch. It is still blocked from this network: Cloudflare answers 403 to every `/wp-json/interruptions/*` route even inside a cleared Chromium page, and the public interruption page no longer renders tables. The product reports `unavailable` with the reason, which is the honest state. Remaining risk: whether a GitHub Actions runner is allowed through is unverified.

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

## 8. Backlog

The `parse-html-table.ts` `lastIndex` bug from Pass 3.2.3 is fixed in Pass 3.2.4, and its `resyncParser()` test workaround is gone.

The cron-versus-local conflict is fixed in Pass 3.4: the scheduled workflow reads Manila Water only, so a datacenter Cloudflare block can no longer reset the Maynilad health a local sync recorded. What is still unproven is the real workflow run; see the next action below.

The city-name defects behind the 23-row `/cities` page are fixed in Pass 3.3: compound labels split, the `Binganonan` typo and the `Montalban` old name resolve, and the directory, city page, sitemap and dashboard filter all read canonical labels. Existing Redis rows need no rewrite.

Still open: `getCityCoords()` keeps no coordinate for `Binangonan`, `Morong`, `Baras`, `Cardona`, `Jalajala` or `Teresa`, so a map hand-off from one of those cities has no pin. The canonical table deliberately stays out of `CITY_COORDS`, because two e2e tests rely on an unknown `binangonan` slug answering 404.

Pass 3.2 is done offline; the headed run is still unproven:

- Run `npm run sync:maynilad -- --dry-run` on a machine with a visible desktop. The window now opens on the protected `emergency` route; click the Cloudflare checkbox if it appears and confirm the printed outage, city and barangay counts.
- If the window stays on the challenge past 90 s, raise the wait with `--timeout-ms=180000`.
- Then run `npm run sync:maynilad` once to refresh `last-known-good-outages`, and confirm that Manila Water rows and health survive.
- If Edge is missing, the session falls back to Playwright's bundled Chromium; both are fine.

Pass 3.1 code is done; the runner check is still open:

- Push `main`, then read the `Scheduled Scrape` job log on GitHub Actions. It is the only place that can answer whether a GitHub-hosted runner passes Maynilad's WAF.
- If the runner is blocked, the new Gemini fallback runs next. Confirm in the log whether it returns rows, and whether `GEMINI_API_KEY` has quota there.
- The local key is quota-limited (429), so a real grounded row has never been seen. Give the fallback a key with quota before calling it proven.
- If a runner is allowed: confirm a real snapshot arrives, then confirm the healthy dashboard shows no banner.

Open follow-ups, not done in Pass 3:

- JSON-LD structured data is blocked by the "no `dangerouslySetInnerHTML`" invariant. Needs a written exception before any markup is added.
- `src/lib/seo/sitemap.ts` still writes `changeFrequency` and `priority`, which Google ignores.

## 9. Next action

Xavi audits and pushes the Pass 3.3 commit (and the earlier ones), checks `/cities` on the deployed site for 21 rows, then verifies the `Scheduled Scrape` GitHub Actions run. Maynilad live data stays blocked from this network until its WAF allows the runner; when the direct feed is blocked, the scrape now tries the search-grounded fallback before it falls back to carry-forward. The product reports that state honestly.
