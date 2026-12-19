# ARCHITECTHANDOFF.md — TubigWatch cold-start brain

Owner: Xavi (architect / DeepSeek-side planner).
Executor: Iniesta (Windows 11 terminal executor).
This file is the single cold-start document. Read it top to bottom before touching the repo.

Release status (Pass 9B, 2026-12-19): **Release-Ready** — Maynilad ingestion now reads the live `/corporate/customers/service-advisories/` DOM tables (Scheduled + Emergency, Septic Tank Cleaning excluded) with the old `/wp-json/interruptions/*` routes kept as fallback; new unit tests and the live `--dry-run` parse real outages; all five gates are green and ports 3000–3005 are `http=000`.

---

## Section A — Boot Instructions, Rolling-Wave Roadmap & Verified Skill Inventory

### A.1 Roles and read order

| Role | Duty |
|---|---|
| Xavi | Architecture, task specs, gate review, root-cause decisions. Never types into the repo directly. |
| Iniesta | Runs the terminal, edits files inside the stated scope, runs the gates, reports verbatim output. |

Cold-start read order (every session, no exceptions):

1. `AGENTS.md` — operating contract (scope, gates, commit discipline).
2. `ARCHITECTURE.md` — locked stack and data model.
3. `knowledge.md` — persistent data and skill memory.
4. `STATUS.md` — roadmap, port allocation, latest verification evidence.
5. `HANDOFF.md` — Windows 11 runbook and pass log.
6. `PRD.md` — product requirements and acceptance criteria.
7. This file — sections B–E while executing.

Do not overwrite `AGENTS.md`, `README.md`, `ARCHITECTURE.md`, or `knowledge.md`. They are preserved inputs.

### A.2 Compact output discipline (mandatory from Pass 0-Adopt onward)

- Target under about 120 lines per final response. High signal only.
- Do not dump full file contents unless requested.
- Collapse repeated identical warning lines into one line plus `[repeated N times]`.
- Never omit or paraphrase exit codes, error text, test counts, installed skill names, touched paths, or the summary block.
- Do not append the legacy `TELEMETRY PAYLOAD FOR DEEPSEEK` block. Xavi and Iniesta sessions close with the compact `=== PASS N GATE SUMMARY ===` block only.

### A.3 Verified root cause — Maynilad ingestion returns zero rows

Evidence from Pass 0-Clone-Verify Part 2 (probe run from this machine, 2026-12-09):

| Endpoint | Status | Bytes | Cloudflare ray |
|---|---|---|---|
| `/wp-json/interruptions/emergency` | 403 | 5232 | `a671ec347ca9a262-MNL` |
| `/wp-json/interruptions/scheduled` | 403 | 5232 | `a671ec3b1878bc43-MNL` |
| `/wp-json/interruptions/rotational` | 403 | 5234 | `a671ec41a997ddd8-MNL` |

- `content-type: text/html; charset=UTF-8`, `server: cloudflare`, body `<!DOCTYPE ...` and `<title>Just a moment...</title>`.
- A browser User-Agent retry also returned 403 with the same challenge page (only the CSP nonce changed).
- `fetchJsonText` in `src/lib/ingestion/maynilad.ts` throws `${url} returned 403 Forbidden` on `!res.ok`, and also rejects a non-`application/json` content type.

Consequence in `scripts/scrape.ts`:

- The Maynilad fetch is wrapped in `try/catch`; on failure `mayniladOutages` stays `[]` and only `console.error('Maynilad scrape failed', e)` is printed.
- `merged = [...mayniladOutages, ...manilaWaterOutages]`, and the save guard is `if (normalized.length > 0)`.
- So when Manila Water still returns rows, the snapshot is saved with **only** Manila Water rows and `timestamp: Date.now()`. The previous snapshot — which may still hold real Maynilad outages — is replaced. Maynilad outages disappear silently and the freshness check cannot see it, because the timestamp is new.
- The "no outages at all" guard (`process.exit(1)`) does not protect this case: it only fires when both sources return nothing.

Root cause in one sentence: a per-source partial failure is not modelled anywhere between ingestion and Redis, so a blocked Maynilad source is indistinguishable from "Maynilad has no outages".

Pass 3 recon, same network (`/wp-json/wp/v2/posts?search=maintenance+activities&per_page=3`): **403**, `content-type: text/html`, 5630 bytes on a plain fetch and 5859 bytes inside Chromium holding `cf_clearance`, body `<title>Just a moment...</title>`. The homepage answers **200 inside Chromium** (403 on a plain fetch), but `#advisory-table` and `#emergency_sched` are absent and the DOM holds **0** `<tr>` elements. So the public page is not a usable fallback either: there is no table to parse. Only `/wp-json/` (the route index) answers 200.

### A.4 Rolling-wave roadmap

| Pass | Port | Scope |
|---|---|---|
| 0-Scout | none | Repository reconnaissance, state of the codebase. |
| 0-Clone-Verify | none | Clone, `npm ci`, baseline gates, verbatim file capture, live endpoint probe. |
| 0-Adopt | none | This pass. Curated skill bundle, ignore/attributes hygiene, four memory files. No dev server. |
| 1 | `127.0.0.1:3001` | Per-source snapshot resilience and source-health UI. |
| 2 | `127.0.0.1:3002` | Maynilad data recovery. |
| 3 | `127.0.0.1:3003` | E2E verification, modern web and SEO polish. |
| 3.1 | `127.0.0.1:3004` | Search-grounded Gemini fallback for the WAF-blocked Maynilad feed. |
| 3.2 | none | Local headed-browser Maynilad sync (`npm run sync:maynilad`), free Cloudflare bypass. |
| 5.5 | none | Source-only Cloudflare security audit (10 units; 9 confirmed findings, 2 primitives). |
| 6 | `127.0.0.1:3005` | Security audit remediation, per-source staleness, honest error state, Maynilad push parity, workflow hardening. |
| 7 | `127.0.0.1:3005` | PWA/service worker hardening, brand icons, 404/error/loading states, map/cities truth, ICS reminders, official channels, a11y polish, E2E deflake. |
| 8 | `127.0.0.1:3005` | Final release polish: unique route metadata, real sitemap timestamps, flat brand OG cards, CSP tidy-up, mobile background compression, full docs sync and release sign-off. |

Pass 1 (no new dependency expected):

- Track per-concessionaire ingestion status in Redis: `ok` / `blocked` / `error`, plus `lastSuccessAt` and `errorSummary` per source.
- Preserve the last-known-good Maynilad rows inside the staleness TTL instead of replacing them with nothing on a partial failure.
- Surface a clear, anti-slop Maynilad unavailability banner that names the source and the last successful time. Never render "no outages" when the truth is "no data".
- Fix double-normalization idempotency (a row normalized twice must equal a row normalized once).
- Align `/api/outages` behaviour with its tests, RED before GREEN.

Pass 2:

- Choose and implement a Maynilad ingestion strategy that works from GitHub Actions: a Playwright Chromium context against the public interruption page or endpoint, and/or a verified official fallback channel.
- Ship it behind an injectable adapter so unit tests run offline with zero Redis writes and zero network.
- ReDoS-safe regexes only; no regex verified with `grep` (the shell eats backslash layers).

Pass 3:

- Full Playwright desktop and mobile E2E, including the Maynilad healthy and degraded banners.
- Google Modern Web Guidance and Vercel web design audit.
- Claude SEO checks on `/city/*`, `/barangay/*`, `/cities`, `/robots.txt`, `/sitemap.xml`.
- All five gates green (`typecheck`, `lint`, `test`, `build`, `e2e`).

### A.5 Verified skill inventory

**Primary skills path for every session:** `C:\Projects\tubigwatch\.claude\skills` (Git Bash: `/c/Projects/tubigwatch/.claude/skills`). Load a skill by reading `<skill-name>/SKILL.md` from that folder. `.agents/skills` is a byte-identical mirror.

Installed with `npx skills@latest ... -a claude-code -y --copy` from `C:\Projects\tubigwatch`, then mirrored to the `.agents/` agent directory with `npx skills@latest install --agent codex --yes --copy` (both lists are byte-identical, 101 folders each).

Both trees are gitignored (`.agents/`, `.claude/`, `skills-lock.json`) and excluded from TypeScript, ESLint and Vitest.

```
agent-handoff            ask-matt                 brainstorming
chief-of-staff           chrome-extensions        claude-handoff
code-review              codebase-design          deploy-to-vercel
diagnosing-bugs          diagnosing-superpowers   dispatching-parallel-agents
domain-modeling          executing-plans          finishing-a-development-branch
git-guardrails-claude-code  grill-me              grill-with-docs
grilling                 handoff                  implement
implement-spec           improve-codebase-architecture  loop-me
migrate-to-shoehorn      modern-web-guidance      perfect-docs
playwright-best-practices  pr                     prototype
receiving-code-review    requesting-code-review   research
retro                    safe-regex-authoring     scaffold-exercises
secret-patterns          security-review          seo
seo-agentic              seo-audit                seo-backlinks
seo-bing                 seo-cluster              seo-competitor-pages
seo-content              seo-content-brief        seo-dataforseo
seo-drift                seo-ecommerce            seo-flow
seo-geo                  seo-google               seo-hreflang
seo-image-gen            seo-images               seo-local
seo-maps                 seo-page                 seo-plan
seo-posthog              seo-programmatic         seo-schema
seo-shopify              seo-sitemap              seo-sxo
seo-technical            setup-matt-pocock-skills setup-pre-commit
setup-ts-deep-modules    software-factory         subagent-driven-development
systematic-debugging     tdd                      teach
test-driven-development  to-questionnaire         to-spec
to-tickets               triage                   using-git-worktrees
using-superpowers        vercel-cli-with-tokens   vercel-composition-patterns
vercel-optimize          vercel-react-best-practices  vercel-react-native-skills
vercel-react-view-transitions  verification-before-completion  wait-what
wayfinder                web-design-guidelines    web-testing
wizard                   writing-beats            writing-for-agents
writing-fragments        writing-guidelines       writing-plans
writing-shape            writing-skills
```

Google Modern Web Guidance is present as `.agents/skills/modern-web-guidance` and `.claude/skills/modern-web-guidance`.

Skill usage matrix (every installed folder appears in at least one row):

| Pass | Skills |
|---|---|
| 0-Adopt (memory and handoff) | agent-handoff, handoff, claude-handoff, writing-skills, writing-for-agents, perfect-docs, writing-guidelines, wizard, wait-what |
| All passes (method discipline) | using-superpowers, brainstorming, writing-plans, executing-plans, verification-before-completion, test-driven-development, tdd, systematic-debugging, diagnosing-bugs, diagnosing-superpowers, code-review, requesting-code-review, receiving-code-review, implement, implement-spec, to-spec, to-tickets, to-questionnaire, triage, research, grill-me, grilling, grill-with-docs, loop-me, ask-matt, setup-matt-pocock-skills, setup-pre-commit, setup-ts-deep-modules, codebase-design, domain-modeling, improve-codebase-architecture, git-guardrails-claude-code, using-git-worktrees, finishing-a-development-branch, pr, retro, chief-of-staff, dispatching-parallel-agents, subagent-driven-development, software-factory, wayfinder, teach, scaffold-exercises |
| Pass 1 (resilience, UI, health banner) | modern-web-guidance, web-design-guidelines, vercel-react-best-practices, vercel-composition-patterns, vercel-optimize, vercel-react-view-transitions, vercel-cli-with-tokens, deploy-to-vercel, security-review, secret-patterns, safe-regex-authoring |
| Pass 2 (Maynilad recovery) | safe-regex-authoring, security-review, secret-patterns, systematic-debugging, diagnosing-bugs, web-testing, playwright-best-practices, prototype, chrome-extensions |
| Pass 3 (E2E, SEO, design audit) | playwright-best-practices, web-testing, modern-web-guidance, web-design-guidelines, writing-beats, writing-fragments, writing-shape, seo, seo-agentic, seo-audit, seo-backlinks, seo-bing, seo-cluster, seo-competitor-pages, seo-content, seo-content-brief, seo-dataforseo, seo-drift, seo-ecommerce, seo-flow, seo-geo, seo-google, seo-hreflang, seo-image-gen, seo-images, seo-local, seo-maps, seo-page, seo-plan, seo-posthog, seo-programmatic, seo-schema, seo-shopify, seo-sitemap, seo-sxo, seo-technical, migrate-to-shoehorn |
| Installed, no TubigWatch use (kept for completeness) | vercel-react-native-skills |

### A.6 Execution rules that never relax

- **2-Strike Rule.** Two consecutive failures of one command means HALT. Report the exact command, its exit code, verbatim stdout/stderr, and the files touched on disk. Do not try a third variant.
- **Red before green.** A behaviour change starts with a failing test. A bug starts with the failing test that reproduces it.
- **Anti-reward-hacking.** Never weaken an assertion, skip a test, add a suppression, or swallow an error to get a green gate. Fix the cause.
- **Sequential port teardown.** One dev server at a time. After a pass, stop the server and prove the port is closed with `curl -s -o /dev/null -w "http=%{http_code}\n" http://127.0.0.1:PORT` expecting `http=000`.
- **Scope discipline.** Do the stated task and nothing else. Note improvements; do not make them.

---

## Section B — Immutable Security, Determinism & Hygiene Invariants

Stack (locked; a substitution needs a written reason):

- Next.js 15 App Router, React 19, TypeScript 5 strict with `noUncheckedIndexedAccess: true` and zero `any`.
- Tailwind CSS v4 (`@tailwindcss/postcss`) with the custom anti-slop guardrail `scripts/check-antislop.mjs`.
- Zod 3 for every external byte. Zod schemas live in `src/lib/schemas/` and every object is `.strict()`; types come from `z.infer`.
- Native `fetch` plus Next cache tags for server state. `useState` / `useReducer` only for client state.
- Hand-rolled service worker `public/sw.js`. Vitest for unit tests, Playwright for E2E.
- npm only, lockfile preserved. Node `>=22` per `engines`, running Node v24.22.0.

Data invariants:

- **Never collapse "no data" into "no outages"** at any layer: schema, ingestion, cache, UI.
- Every value from an external source passes a Zod parse before it reaches the UI. A parse failure is logged and dropped, never shown partially.
- Manual overrides in Redis (`manual-outages`) are merged on top of the scraped snapshot and deduplicated by id.
- Snapshot older than 36 hours is still served, with a warning. A dead scraper must not look like a quiet day.

Security invariants (`next.config.ts` headers, verified on every route):

- CSP: `default-src 'self'`, `object-src 'none'`, `connect-src 'self' https://www.mayniladwater.com.ph https://www.manilawater.com`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `Referrer-Policy: strict-origin-when-cross-origin`; deprecated `X-XSS-Protection` is removed.
- `Cross-Origin-Resource-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
- Admin routes use timing-safe comparison of the submitted password against `ADMIN_PASSWORD`; API routes are rate limited (`@upstash/ratelimit`).
- No `dangerouslySetInnerHTML` anywhere. Advisory prose renders as plain text. JSON-LD is intentionally omitted because a `<script type="application/ld+json">` block would require `dangerouslySetInnerHTML`; structured metadata comes from Next.js `Metadata` exports, and any future JSON-LD needs a written exception first.
- Secrets never appear in source, logs, or these documents. `.env*` is gitignored; `.env.example` lists names only: `GEMINI_API_KEY`, `ADMIN_PASSWORD`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `NEXT_PUBLIC_SITE_URL`, plus Vercel-injected `KV_REST_API_*` / `UPSTASH_REDIS_REST_*`.

Determinism and hygiene:

- Line endings: `.gitattributes` enforces `* text=auto eol=lf`; `core.autocrlf=false`, `core.eol=lf` are set locally. `*.bat`, `*.cmd`, `*.ps1` stay CRLF.
- `.agents/**` and `.claude/**` are excluded in `tsconfig.json` (`exclude`), `eslint.config.mjs` (`ignores`), and `vitest.config.ts` (`test.exclude`). All earlier rules, strict flags and ignores are unchanged.
- Unit tests run offline: injectable fetch and browser adapters, no Redis writes, no network.
- Gate order matters: `npm run build` before `npx playwright test`, because the Playwright `webServer` serves the last `.next` artifact.
- Never verify a regex or escape literal with `grep`. Read the file and log character codes.
- No `.tmp-*` files left behind. Temporary probe scripts live in `$TEMP`, never in the repo.

---

## Section C — UI Styling System, Anti-Slop Rules & `/public/**` Manifest

Styling:

- Tailwind CSS v4 through `postcss.config.mjs` (`@tailwindcss/postcss`); global CSS is `src/app/globals.css`.
- Status colours: active red-600, scheduled amber-600, restored emerald-700, cancelled zinc-500. No gradients.
- Typography: system stack first, then Inter. Base 16px, never below 14px on mobile.
- Layout: single column, max 640px mobile, 1024px desktop, usable at 320px width. Lucide icons only.
- WCAG AA minimum contrast, AAA for status text.

Anti-slop guardrail — `node scripts/check-antislop.mjs` (part of `npm run lint`):

- Rules live in `scripts/antislop-rules.mjs`; the CLI accepts `--glass-cap=N`, `--json`, `--quiet`.
- `DEFAULT_GLASS_CAP` caps backdrop-blur elements per file. Exceeding it is a violation.
- Directory and path defaults (`DEFAULT_IGNORE_DIRS`, `DEFAULT_IGNORE_PATH_RE`) skip build output, vendored copies and test/spec files.
- Current state: no violations in 97 files. A violation exits 1 and fails the build.
- Google Modern Web Guidance baseline applies to every UI change in Passes 1 and 3.

Existing `/public/**` files (complete list):

```
public/apple-touch-icon.png
public/background.jpg
public/data/barangays-lowres.geojson
public/icon-192.png
public/icon-512.png
public/icon.svg
public/manifest.json
public/offline.html
public/sw.js
public/tubigwatch.png
```

Public asset weight (Pass 8): `public/background.jpg` is a 1600×893 JPEG at 87,226 bytes (quality 75, down from 2752×1536 and 1,839,502 bytes). It backs the fixed full-screen body background in `src/app/globals.css` and was re-encoded with a temporary `System.Drawing` script in `$TEMP` that was deleted afterward.

Service worker `public/sw.js` (Pass 7, cache `tubigwatch-v2`) precaches `/manifest.json`, `/icon.svg` and `/offline.html`, calls `self.skipWaiting()` on install, deletes stale caches and calls `self.clients.claim()` on activate, and never caches `/admin`, `/api/admin`, `/api/cron`, `/api/push` or non-GET requests. Navigations use network-first, then a cached page, then `/offline.html`; notification clicks accept only same-origin relative paths that start with `/` and not `//` or a backslash after the leading slash, and focus a matching client window before opening a new one (F-67c5d58fe7 closed). `public/offline.html` is a self-contained, zero-gradient fallback with a Retry form and Maynilad `1626` / Manila Water `1627` hotlines. Brand icons: `public/icon-512.png` (512×512) and `public/apple-touch-icon.png` (180×180) are white droplets on a solid `#0284c7` background; `public/logo.jpg` was deleted as dead weight.

Brand logo (Pass 4.1, trimmed and scaled up in Pass 4.1.1): `public/tubigwatch.png` is a transparent 1777×372 PNG (ratio ≈4.78:1). Pass 4.1.1 cropped the old 2048×512 asset to its ink bounding box (1761×356 at x=139, y=79) plus an 8px margin on each side. `src/components/dashboard.tsx` renders it as the only child of the single `<h1>` through `next/image` (`width={1777}`, `height={372}`, `alt="TubigWatch"`, `priority`, `sizes="(min-width: 640px) 340px, 250px"`, `className="h-10 w-auto object-contain min-[360px]:h-12 sm:h-16 md:h-[70px]"`). Rendered size is 229.3×48.0 at the Mobile Safari viewport and 336.0×70.0 on Desktop Chrome. At 320px the card inner width is 206px, so the logo steps down to 191×40 (`h-10`) and never clamps or overflows. The PNG has transparency and sits on a `bg-white` card, so no `mix-blend-multiply` is used. There is no `sr-only` copy, so screen readers announce `TubigWatch` once from the `alt` text and every `heading[name="TubigWatch"]` assertion still holds. The intrinsic dimensions keep CLS at 0.

### C.1 Shipped resident UX (audited in Pass 3.5, refreshed in Pass 4.1 and 4.1.1)

Every row below was read in the source, not assumed. Where the code differs from the feature name the passport uses, the difference is stated.

| Feature | Files | Verified behaviour |
|---|---|---|
| Pinned areas | `src/components/outage-card.tsx` (`useOutageFavorites`), `src/components/dashboard.tsx`, `src/lib/utils/push-sync.ts` | Pin and unpin on a city heading and on each barangay tag. Favorites live in `localStorage` under `tubigwatch_favorites_v2` and are read through `useSyncExternalStore`, so two tabs stay in step. A `Pinned` pill filters the list, and a pin is also a sort key: nearest city, then pinned city, then a city with a pinned barangay, then alphabetical. `syncPushSubscription()` re-posts the stored favorites to `/api/push/subscribe` after a pin changes. Pins are saved areas, but there is still no separate "My Areas" page: the pinned state shows as a filled pin, a ring on the card and the `Pinned` filter. Since Pass 4 a compact strip above the controls (pass `role="status"`, `src/lib/utils/pinned-summary.ts`) says in plain words whether the pins are all clear or how many active or scheduled outages touch them, and its one button toggles the `Pinned` filter. The strip renders nothing when the resident has pinned nothing. |
| Relative countdown | `src/components/live-countdown.tsx`, used by `outage-card.tsx` | A client component that ticks every second and prints `Starts in hh:mm:ss` on a scheduled outage and `Restores in hh:mm:ss` on an active one. It returns `null` until the first tick (so server and client agree) and also `null` once the target time has passed. |
| Share and copy | `src/components/outage-card.tsx` | A share button builds a plain-text advisory and calls `navigator.share` with a title, the text and the site origin. Without the Web Share API it writes the same text to the clipboard with `navigator.clipboard.writeText` and shows inline `Copied` feedback in an `aria-live="polite"` region (no `window.alert`). A cancelled share sheet is caught and logged, not treated as an error. A second button copies a shorter one-line summary. Since Pass 7 a `Remind` button downloads a one-hour-alarm `.ics` when the advisory has a valid start/end window, and the dashboard ends with an official advisories and hotlines bar. |
| Free-text search | `src/components/dashboard.tsx`, `src/lib/utils/search-match.ts` | Since Pass 4 `matchesDashboardSearch()` folds both sides (NFD plus a combining-mark strip, then lower case) and expands each side through `canonicalCityLabels()`, so `Paranaque` finds `Parañaque`, `Las Pinas` finds `Las Piñas`, `Montalban` finds `Rodriguez, Rizal` and `Binganonan` finds `Binangonan, Rizal`. The fields are the `reason`, every barangay `city` and every barangay `name`; matching stays case-insensitive substring, now also diacritic-insensitive. It keeps unrelated query parameters and writes the URL with `replaceState`. |
| `/cities` directory | `src/app/cities/cities-directory.tsx`, `src/lib/utils/city-directory.ts` | Alphabetical by display label (`localeCompare` with `sensitivity: 'base'`) before any client filter, so the default order is stable. The search box folds diacritics (`NFD` plus a combining-mark strip) before an `includes` test, so `paranaque` finds `Parañaque`. Four filter pills: All, Active, Scheduled, Quiet. Each row shows its active and scheduled counts or `Quiet`, and its newest advisory date, or `No dated advisory`. |
| Feed freshness | `src/app/(home)/page.tsx`, `src/lib/utils/snapshot-freshness.ts`, `src/components/source-health-banner.tsx`, `src/components/dashboard.tsx` | One compact header line, `Source: Maynilad and Manila Water · Updated: <time>`. Since Pass 4 the page passes the stored snapshot time (`snapshotAt`) down, and `formatSnapshotStamp()` prints that time in Asia/Manila plus a relative cue (`12m ago`, `2h ago`). The absolute time is deterministic so it renders on the server; the relative cue waits for `useSyncExternalStore` to report a mounted client, so there is no hydration mismatch. A missing timestamp becomes `Snapshot time unavailable`, or `Demo snapshot` in fixtures mode: the wall clock is never presented as a snapshot time. A stale or unavailable page adds a `Source unavailable:` line with the joined source errors. The `role="status"` banner adds the per-source sentence and the last confirmed time in Asia/Manila, and renders nothing when both feeds are `ok`. |
| City coordinates | `src/lib/utils/geo.ts`, `src/lib/utils/city-canonical.ts` | `CITY_COORDS` carries 45 keys and `COORDS_BY_CITY_KEY` resolves any spelling through `cityKey`, so `Baras` and `Baras, Rizal` reach the same point. Since Pass 4 every Rizal LGU in `CANONICAL_CITIES` has a municipal-centre pin: Antipolo, Angono, Baras, Binangonan, Cainta, Cardona, Jalajala, Morong, Rodriguez, San Mateo, Taytay and Teresa. The two e2e 404 probes now use `atlantis-city`, because `binangonan` resolves to a real page once the coordinate exists. |

---

## Section D — Schemas, Ingestion Contracts & Route Map

### D.1 Schemas (`src/lib/schemas/`)

| File | Export |
|---|---|
| `concessionaire.ts` | `ConcessionaireSchema` — `"maynilad" \| "manila-water"` |
| `outage-status.ts` | `OutageStatusSchema` — `"scheduled" \| "active" \| "restored" \| "cancelled" \| "unknown"` |
| `barangay.ts` | `BarangaySchema` — `{ name, city, province, psgcCode? }`; `ProvinceSchema` — Metro Manila, Rizal, Cavite, Laguna, Bulacan |
| `affected-area.ts` | `AffectedAreaSchema` — `{ barangays[], streets?, notes? }` |
| `outage.ts` | `OutageSchema` (strict) — `id, concessionaire, status, reason, startsAt, endsAt?, estimatedRestoration?, affectedAreas[], source{url,fetchedAt,raw?}, confidence, scheduled?, city?, barangays?`; `reason` rejects HTML tags and comments |
| `tanker-schedule.ts` | `TankerScheduleSchema` |
| `advisory.ts` | `AdvisorySchema` |
| `confidence.ts` | `ConfidenceSchema` — `"official" \| "inferred"` |
| `freshness.ts` | freshness helpers for the "last updated" display |
| `index.ts` | re-exports all of the above |

### D.2 Ingestion contracts

Maynilad (`src/lib/ingestion/maynilad.ts`, 1,241 lines):

- **Primary source (Pass 9B):** `https://www.mayniladwater.com.ph/corporate/customers/service-advisories/`, one HTML page (about 416 KB live) fetched with the same 2 MB response cap. The page renders three `table.maynilad-table` blocks inside Elementor tab panels (`<div id="e-n-tab-content-…" role="tabpanel" aria-labelledby="e-n-tab-title-…">`). `parseServiceAdvisoriesHtml()` reads the tab title from that link, accepts only **Scheduled Interruptions** and **Emergency Interruptions**, and requires the columns `City`, `Barangay`, `From`, `Time`, `Reason`; **Septic Tank Cleaning Schedules** (only City / Municipality + Barangay) are counted and ignored. Each `<table>...</table>` block is extracted and passed to `parseHtmlTable` separately, so the 512 KB table cap is never hit by the page shell. All rows in the HTML are read, including rows hidden by the Load More script (`<tr style="display: none;">`). Identical rows (city, barangay, schedule, reason) are deduplicated.
- **Dates and times:** the DOM tables use `M/D/YYYY` (`12/19/2026`, `12/1/2026`) and `10:00 PM to 6:00 AM`; the parser converts dates to the legacy `October 15, 2026` shape for `rowToPartialOutage`, treats `Ongoing to 10:00 PM` as a `12:00 AM` start, accepts dash separators, and recovers the live `12/18/202` three-digit-year typo from the matching `To` year.
- **Fallback:** if the page fetch fails (HTTP error, network error, WAF) or contains zero recognizable interruption tables, `fetchMayniladOutages()` runs the legacy WP REST routes unchanged. When both sources fail the result is `freshness: 'unavailable'` with the legacy endpoint errors; a healthy fallback reports the legacy endpoint URL on `source.url`.
- **Source link:** every outage parsed from the page carries `source.url = ADVISORY_PAGE_URL` so a resident lands on the live official advisories table.
- **Legacy fallback routes:** base `https://www.mayniladwater.com.ph/wp-json/interruptions`; endpoints `emergency`, `scheduled`, `rotational`. Plain `fetch(url, { signal })`. The response is a JSON string holding an HTML table fragment. Pipeline: fetch → `fetchJsonText` → `parseHtmlTable` → `parseMaynilad` → `rowToPartialOutage` (7 columns; 6 for rotational) → group by city/start/end/reason → `OutageSchema.parse`. Pagination via `data-next` / `data-max` / `data-page`; limits `MAX_PAGES=10`, `THROTTLE_MS=1000`, `FETCH_TIMEOUT_MS=60000`, `OVERALL_TIMEOUT_MS=180000`.
- Status mapping in `row-to-partial-outage.ts`: emergency → `active`, scheduled and rotational → `scheduled`. Confidence always `official`.
- Pass 9A recon found those legacy routes return HTTP 200 JSON strings with `data-max="0"` empty tables (`None` / `No scheduled interruptions found.`) while the Service Advisories page shows live rows; they still answer 403 to a plain scripted fetch from this network (Section A.3).

Manila Water (`src/lib/ingestion/manila-water.ts`):

- Native scraper against an unadvertised AWS API. Parses compound barangay strings and strips noise phrases such as "Parts of" and "all its lateral streets".
- Returns `{ outages }` and is called by `scripts/scrape.ts`. Since Pass 3.4 it is the only source the scheduled workflow reads.

City labels go through `src/lib/utils/city-canonical.ts` (Section D.6) before any consumer groups or links them.

Supporting modules: `barangay-normalize.ts` (389-entry barangay dictionary plus city unification), `parse-html-table.ts`, `parse-maynilad.ts`, `row-to-partial-outage.ts`, `gemini.ts` and `gemini-schema.ts` (not imported by the live reader path), and `__fixtures__/outages.ts` for demo data.

### D.3 Redis keys

| Key | Written by | Contents |
|---|---|---|
| `last-known-good-outages` | `scripts/scrape.ts` | `{ outages: Outage[], timestamp: number }` |
| `manual-outages` | `/api/admin` | `{ servedAt, rows: Outage[] }` (a raw array is also accepted) |
| `historical-outages` | `archiveOutages` in `src/lib/cache/history.ts` | newest 1000 outages, deduplicated, sorted by `startsAt` |
| `push-sub:*` | `/api/push/subscribe` | `{ subscription, favorites[] }`, read by the notify pass |

Reader layer `src/lib/cache/outages.ts`:

- `getCachedMayniladOutages` — `unstable_cache`, key `maynilad-outages`, revalidate 900 s, tag `maynilad`.
- `getCachedGeminiSnapshot` — Redis read, key `gemini-outages-redis-v3`, revalidate 3600 s, merges manual overrides via `dedupById`, then `normalizeOutages`.
- Errors: empty store → "No data available yet. The scraper is warming up."; unparseable snapshot → "Stored outage data could not be read."; Redis throw → "Database connection failed."; age over 36 h → `WARNING: Data is N hours old.`
- `getCachedGeminiOutages` re-parses with `OutageSchema.array()` because the Next data cache returns Dates as strings.

### D.4 Source-health contract (Pass 1)

`src/lib/schemas/source-health.ts` owns the optional `sourceStatus` block stored beside the snapshot:

- `MAX_CARRY_FORWARD_MS = 36 * 60 * 60 * 1000` and `MAX_SOURCE_ERROR_LENGTH = 240`; `sanitizeSourceError()` keeps stored errors short and markup-free.
- `ConcessionaireHealthStateSchema` — `'ok' | 'degraded' | 'unavailable'`.
- `ConcessionaireHealthSchema` (strict) — `{ status, outageCount, lastSuccessAt: number | null, lastAttemptAt: number, error?, truncated?, preservedStale? }`.
- `SourceHealthMapSchema` (strict) — `{ maynilad, manila_water }`. The snapshot key uses `manila_water`; the outage field still uses `'manila-water'`.

`last-known-good-outages` is now `{ outages, timestamp, sourceStatus? }`. A legacy snapshot without `sourceStatus` still reads: the cache validates with `SourceHealthMapSchema.safeParse` and leaves the field `undefined` when it is missing or malformed.

`src/lib/ingestion/merge-snapshot.ts` is pure and deterministic (`nowMs` is a parameter, no clock, no network, no Redis):

- A source failed when `failed === true`, or when it returned no rows together with at least one `sourceError`.
- Failed + previous rows inside the 36 h window -> carry those rows, `status: 'degraded'`, `preservedStale: true`.
- Failed + nothing recent -> 0 rows, `status: 'unavailable'`.
- Clean success -> `status: 'ok'`, even with 0 rows; a quiet day is not an outage.
- Success with rows plus errors or `truncated` -> `status: 'degraded'`, `truncated: true`.
- `shouldWrite` is false only when both sources failed and nothing was carried forward, so Redis is never overwritten with an empty snapshot.
- `newOutages` excludes carried-forward rows, so a stale row cannot re-fire a push.

UI: `src/components/source-health-banner.tsx` renders `role="status"` notes when a source is degraded or unavailable, and nothing when both are `ok` or no health map is stored. Times are formatted in `Asia/Manila` with an explicit timezone.

### D.5 Maynilad dual transport (Pass 2)

`src/lib/ingestion/maynilad.ts` keeps the same public result (`MayniladFetchResult`) and the same `SourceInput` mapping, so `mergeSnapshot` needed no change.

- `WafBlockedError` marks a request that a WAF answered instead of data: HTTP 403 or 503, or a `text/html` answer whose first 4096 bytes contain `just a moment`, `cf-mitigated` or `challenge-platform`. The marker scan uses `includes` on a bounded slice; there is no regex on a response body.
- `MayniladBrowserSession` is `{ fetchJsonText(url, signal), fetchHtmlText?(url, signal), close() }`; `MayniladBrowserFactory` builds one. `fetchMayniladOutages({ browserFactory })` takes the factory: `undefined` uses the Playwright session, `null` stays fetch-only. The Playwright session implements `fetchHtmlText` for the Service Advisories page: in-page fetch when it returns real HTML; in headed mode a blocked fetch falls back to navigating the page, waiting for the challenge title to clear, and returning `page.content()`.
- One transport per run. The plain fetch is tried first. On the first `WafBlockedError` the session opens lazily, and every later request in that run (all three endpoints, every `?id=<cursor>` page) goes through it, so Cloudflare is solved at most once. The session is closed in `finally`.
- A factory that throws is not retried: the sanitized reason (120 chars, via `sanitizeSourceError`) is folded into the per-endpoint error, `stoppedReason` is `fetch-error`, and the result is `freshness: 'unavailable'`. No crash, no empty-but-fresh claim.
- `src/lib/ingestion/maynilad-browser.ts` imports `playwright` dynamically (`await import('playwright')`), so no Next.js bundle pulls a browser driver. It opens headless Chromium on the Maynilad origin, waits up to 20 s for the interstitial title to clear, then runs same-origin `fetch(url, { credentials: 'include' })` inside the page. `close()` is idempotent and also runs when opening fails.
- `.github/workflows/scrape.yml` installed `npx playwright install chromium` for this transport until Pass 3.4. It no longer does: the workflow now reads Manila Water only (Section D.7), so no browser is needed on the runner. `npx playwright install chromium` is still required on any machine that runs `npm run sync:maynilad` locally.

Live recon on `2026-12-09` from this network (real Chromium, cleared homepage, `cf_clearance` present): `/wp-json/` answers 200 and lists `/interruptions/{emergency,scheduled,rotational,traffic}`, but every one of those routes answers 403 with the challenge, in the page context and on top-level navigation, and the challenge never clears. `/water-service-interruption/` redirects to a 2015 article with no tables in the DOM, so a DOM-table fallback was not built then. Pass 9B supersedes that conclusion for the current site: the Service Advisories page at `/corporate/customers/service-advisories/` now renders live Scheduled and Emergency tables in the DOM, and it is the primary source (Section D.12).

The headed transport is now proven on a residential IP. The operator ran `npm run sync:maynilad -- --dry-run` and then `npm run sync:maynilad` on Windows 11 and both succeeded: the run printed `0 outage(s)`, `Freshness: fresh`, `Source errors: none`, `Maynilad health: ok`, and `Manila Water preserved: 5 outages`. So the visible-window clearance works against the live WAF, and the single-source merge kept the other concessionaire intact. The scheduled workflow does not use this transport at all (Section D.7).

### D.6 City canonicalisation (Pass 3.3)

`src/lib/utils/city-canonical.ts` is the single source of truth for city labels.

- `CANONICAL_CITIES` lists one display name per LGU: the Metro Manila cities with no "City" word (except already-canonical `Quezon City` and `Cavite City`), the Rizal towns with `, Rizal`, and the Cavite cities.
- `ALIASES` holds the two spellings no rule can derive: `binganonan` → `Binangonan, Rizal`, `montalban` → `Rodriguez, Rizal`.
- `canonicalKey()` folds diacritics before `cityKey()`, because `cityKey()` deletes a character it cannot fold, so `Parañaque` and `Paranaque` would otherwise not meet.
- `canonicalCityLabel(label)` maps one label; an unknown label is returned unchanged, so a new city is still listed.
- `canonicalCityLabels(raw)` splits `;`, `&` and `and` (only when the first side is a city), copies a trailing province onto the parts that omit it, canonicalises each part and dedupes. `Angono and Binangonan, Rizal` → `['Angono, Rizal', 'Binangonan, Rizal']`; `Portions of Brgy. X and Y` stays one label.
- `canonicalizeOutageCities(outages)` rewrites the row city and every barangay city in the compound form `normalizeOutages` already uses.

Read-time callers: `buildCityDirectory` (`/cities`), `rawCityLabelsInOutages` (so `/city/[slug]` and `outageAffectsCity` match a legacy typo or compound row), `buildSitemap`, and the dashboard city filter. Write-time callers: `mergeSnapshot` (the snapshot and the archive) and `archiveOutages` (the archive). Existing Redis rows need no rewrite: the read path canonicalises them on every render.

### D.7 Single-source scrape (Pass 3.4)

`scripts/scrape.ts` used to always read both sources. On a GitHub-hosted runner Maynilad answers Cloudflare 403, so every scheduled run wrote `sourceStatus.maynilad = unavailable` and replaced the rows a local `npm run sync:maynilad` had just written from a residential IP. Both paths write the same `last-known-good-outages` key, so the next cloud run undid the local sync.

- `parseScrapeSource(argv, envSource)` returns `'manila-water' | 'maynilad' | 'all'`. `--source=<value>` wins over `SCRAPE_SOURCES`; with neither it returns `'all'`, so existing CLI use and every old test keep both-source behaviour. An unknown value throws with the usage line before any network call or Redis read.
- `selectSources(source)` returns `{ maynilad, manilaWater }`. A `null` input is never fetched, so the excluded source's fetcher is not called at all — including the Gemini fallback, which runs only inside `fetchMayniladInput()`.
- One source selected: the run reads `last-known-good-outages` and calls `mergeSingleSourceSync({ concessionaire, fresh, previousSnapshot, nowMs })`. That function replaces only that concessionaire's rows and keeps the other source's rows and stored health byte-for-byte. `shouldWrite: false` (a blocked run) leaves the snapshot alone and exits 1.
- Both sources selected: the run follows the original `mergeSnapshot` path unchanged, including `archiveOutages(result.mergedRaw)`.
- `scripts/scrape.ts` no longer builds its Redis client at import time (`createRedis()` is called inside `main()` and `runSingleSource()`), so a unit test can import the parser without Redis side effects or stderr noise. The `main()` call is guarded by `import.meta.url === pathToFileURL(process.argv[1]).href`.
- `.github/workflows/scrape.yml` runs `npx --yes tsx scripts/scrape.ts --source=manila-water` and no longer installs Playwright Chromium. The `GEMINI_API_KEY` secret stays wired but is unused on that path.
- Local cadence: a Windows Task Scheduler job named `TubigWatch-Maynilad-Sync` runs `npm run sync:maynilad` every 6 hours on this machine. The cloud cron and the local job therefore keep the two halves of the snapshot current on their own schedules, and neither can reset the other's health.

### D.8 Route map (19 routes in the last `next build`)

| Route | Type |
|---|---|
| `/` | page (`src/app/(home)/page.tsx`) |
| `/admin` | page, password protected |
| `/barangay/[slug]` | page, generated from the barangay slug index |
| `/city/[slug]` | page, generated per city |
| `/cities` | page, city directory |
| `/map` | page, Leaflet map |
| `/privacy` | page |
| `/api/outages` | route handler |
| `/api/admin` | route handler, timing-safe password |
| `/api/cron/warm` | route handler, cron secret |
| `/api/push/subscribe` | route handler, VAPID |
| `/robots.txt` | generated by `src/app/robots.ts` |
| `/sitemap.xml` | generated by `src/app/sitemap.ts` |
| `/opengraph-image` | generated image |
| `/map/opengraph-image` | generated image |
| `/privacy/opengraph-image` | generated image |
| `/city/[slug]/opengraph-image` | generated image |
| `/barangay/[slug]/opengraph-image` | generated image |
| `/_not-found` | framework page |

All five `opengraph-image.tsx` routes declare `runtime = 'nodejs'`. `/barangay/[slug]/opengraph-image` reads through `getCachedGeminiOutages()` inside a try/catch so a cold or offline cache falls back to a slug-labelled card instead of throwing.

Other app files: `layout.tsx`, `error.tsx`, `global-error.tsx`, `(home)/loading.tsx`, `admin/layout.tsx` (Pass 6: `noindex, nofollow`).

### D.9 Pass 6 security and reliability remediation

- **Cron auth:** `src/app/api/cron/warm/route.ts` rejects immediately when `CRON_SECRET` is missing/blank and compares `Authorization` with `timingSafeEqual` after a byte-length check.
- **Push safety and parity:** `src/lib/push/endpoint-allowlist.ts` allows only HTTPS endpoints on official Web Push hosts with no credentials and no non-default port. `src/lib/push/notify.ts` sends notifications for both scrapers (`scripts/scrape.ts` and `scripts/sync-maynilad.ts`), re-checks the allowlist at send time, prunes `404`/`410`, isolates per-subscription errors, and is skipped on `--dry-run`.
- **API limits and errors:** `/api/push/subscribe` enforces a 16 KB body cap, IP ratelimit and allowlisted host; `/api/outages` has an IP ratelimit; `/api/admin` returns generic save/load errors while logging redacted detail; `/admin` is `noindex`.
- **Parsing and normalization:** `normalizeOutages` uses a `Map`; Maynilad caps response bodies at 2 MB and `parseHtmlTable` caps HTML input at 512 KB.
- **Freshness and honesty:** `getCachedGeminiOutages` returns `fetchedAt: null` and a server `referenceNowMs` when no usable snapshot exists; per-source staleness (`status: 'ok'` with `lastSuccessAt` older than 36 h) is shown by `SourceHealthBanner` against that reference time; `Dashboard` shows an explicit unavailable state instead of `All clear!` when sources errored with no outages.
- **CI:** workflows pin third-party action SHAs, set `permissions: contents: read`, add concurrency and job timeouts, and use pinned local `tsx` (`npx --no-install tsx`).

### D.10 Pass 7 PWA, truth and accessibility

- **PWA assets:** `public/manifest.json` lists `/icon-192.png` (192, `any`), `/icon-512.png` (512, `any` and `maskable`); `src/app/layout.tsx` declares SVG, 192px and Apple touch icons. `public/logo.jpg` is removed. `public/offline.html` holds the Retry form and both hotlines.
- **Service worker:** cache `tubigwatch-v2`; `SHELL_ASSETS` includes `/offline.html`; bypass list covers `/admin`, `/api/admin`, `/api/cron` and `/api/push`; `safeNotificationPath()` rejects external URLs, protocol-relative URLs, `javascript:` and backslash tricks before `notificationclick` focuses a matching client or calls `openWindow`.
- **Data truth:** `/map` live branch derives freshness and errors from `getCachedGeminiOutages()` and formats `fetchedAt` (`Snapshot time unavailable` when null), with no AI Extraction copy. `/cities` shows a `role="status"` notice for store errors or per-source staleness (via `staleSourceKeys`) and the real `Updated:` time. `MapClient` separates no-outages, filtered-empty and unavailable messages.
- **Resident utilities and a11y:** `src/lib/utils/calendar-ics.ts` builds an RFC 5545 event with escaped text, safe filename slug, `TRIGGER:-PT1H` and null for invalid windows; outage cards offer Remind, inline Copied feedback and 44px action controls; the dashboard adds official Facebook/hotline links and reduced-motion scrolling; `InstallPrompt`, `AdminPage` labels, `not-found.tsx`, error boundaries and loading skeletons are polished. `sanitizeFavoritesForPush()` caps/trims/dedupes favorites before `/api/push/subscribe`.

### D.11 Pass 8 final release polish

- **Unique route metadata:** `/`, `/map` and `/privacy` export their own `metadata` with unique title/description, canonical path, Open Graph and Twitter `summary_large_image` cards matching `/cities`. Root `metadataBase` in `layout.tsx` resolves relative canonicals.
- **Real sitemap timestamps:** `buildSitemapEntries(outages, baseUrl, snapshotAt, historicalOutages)` (alias `buildSitemap`) omits deprecated `changeFrequency` and `priority`. Static routes use the real snapshot timestamp (`fetchedAt`; epoch zero, null and NaN are missing); city and barangay routes use the latest real timestamp among the outage fields (`source.fetchedAt`, `startsAt`, `endsAt`, `estimatedRestoration`). Missing timestamps omit `lastModified` instead of fabricating `new Date()`. `src/app/sitemap.ts` passes `data.fetchedAt` and historical rows through; `getHistoricalOutages()` remains fail-open.
- **Flat brand OG cards:** `src/lib/seo/og-template.tsx` renders a flat `#f8fafc` civic card with a solid `#0284c7` top accent bar, a white water-droplet SVG in a `#0284c7` tile and the `TubigWatch` lockup, with zero CSS gradients. All five `opengraph-image.tsx` routes declare `runtime = 'nodejs'`. The barangay card keeps its safe fallback around `getCachedGeminiOutages()` for cold or offline Redis.
- **CSP tidy-up:** `next.config.ts` adds `object-src 'none'` and removes deprecated `X-XSS-Protection`; `default-src`, `'unsafe-inline'` script/style for Next bootstrap, `frame-ancestors`, `base-uri`, `form-action`, `nosniff`, `X-Frame-Options`, HSTS, referrer policy, permissions policy, CORP and COOP remain.
- **Mobile background:** `public/background.jpg` was re-encoded with a temporary `System.Drawing` script in `$TEMP` (deleted afterward): 2752×1536 / 1,839,502 bytes → 1600×893 / 87,226 bytes, JPEG quality 75, HighQualityBicubic.
- **Release status:** README, this file, STATUS, HANDOFF and PRD are synced; the app is **Release-Ready** pending Xavi's push and the operational checks still tracked in `STATUS.md` (first production workflow run and Gemini quota).

### D.12 Pass 9B Maynilad Service Advisories primary source

- **Recon (Pass 9A, read-only):** the three `/wp-json/interruptions/*` routes answer 200 JSON strings with `data-max="0"` and one empty-state row (`None`, `No scheduled interruptions found.`). The live rows exist only in the DOM of `/corporate/customers/service-advisories/`: three `table.maynilad-table` blocks inside Elementor tab panels for Scheduled Interruptions, Emergency Interruptions and Septic Tank Cleaning Schedules (14 Scheduled rows and 5 Emergency rows on 2026-12-18, later 14 + 3). Load More is client-side only (no XHR; the rows are already in the HTML). WordPress posts and custom post types carry no outage data.
- **Implementation:** `parseServiceAdvisoriesHtml()` classifies each table by the tab panel's `aria-labelledby` → tab title, requires the interruption columns, converts dates/times, calls `rowToPartialOutage()` and deduplicates rows. `fetchHtmlText()` uses the same 2 MB cap and WAF detection as the JSON fetcher; `maynilad-browser.ts` adds `fetchHtmlText()` for the headed session. `collectValidatedOutages()` is shared by the page and legacy paths. `scripts/sync-maynilad.ts` counts cities from `affectedAreas[].barangays[]` (the old `outage.city` field is absent on built outages).
- **Tests:** new `tests/unit/maynilad-advisories-page.test.ts` (10 tests): scheduled + emergency parse, hidden rows included, Septic ignored, M/D/YYYY + time ranges + typo/ongoing normalization, dedupe, page fallback on HTTP 500 and when no interruption table is present, both-fail `unavailable`, 512 KB and 2 MB caps. Existing Maynilad tests pass unchanged.
- **Live dry-run (2026-12-19, offline Redis overrides, zero Redis writes):** 17 rows parsed → 16 outages (13 scheduled groups, 3 emergency), 6 cities (Manila, Quezon City, Imus City, Caloocan City, Paranaque City, Bacoor City), 1 Septic table ignored, 0 source errors, `Freshness: fresh`.
- **Gates (final tree):** typecheck 0; lint 0 (0 errors, 0 warnings, antislop 97 files, 0 violations); test 0 (391 Vitest in 47 files + 35 node tests); build 0 (15/15 static pages, 19 routes); e2e 0 (80 passed, 2 skipped, 0 failed). Ports 3000–3005 all `http=000`.

---

## Section E — Pass 0-Adopt Checkpoint Snapshot & Pass 1 Entry Conditions

Checkpoint at the end of Pass 0-Adopt:

- HEAD: `4b83439` (`4b834390a743ac8dc7c36d0e3b8c2d90823ff7a4`), branch `main`, origin `https://github.com/LeafBolt8/tubigwatch.git`.
- Baseline gates before any Pass 0-Adopt edit: typecheck 0, lint 0 (4 `no-console` warnings in `scripts/scrape.ts`), test 0 (188 Vitest + 34 `node --test`, 222 total), build 0.
- Pass 0-Adopt changes: this file, `HANDOFF.md`, `STATUS.md`, `PRD.md`, `.gitattributes` (new), and ignore-only edits in `.gitignore`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`. No application code, no `scripts/**`, no `tests/**`, no `package.json`, no lockfile.
- Work is left uncommitted for Xavi's audit. Iniesta does not commit or push.
- Passing evidence for Pass 0-Adopt lives in `STATUS.md`.

Pass 1 completion snapshot (2026-12-09):

- Anchor commit `2c7ffb7` (`chore(adopt): lock memory docs, LF attributes, and skill ignore rules`), Pass 1 commit recorded in `STATUS.md`.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 83 files, 0 violations), test 0 (205 Vitest in 22 files + 35 `node --test`), build 0 (15/15 static pages, 19 routes).
- Live check: `npx next start -H 127.0.0.1 -p 3001` answered `http=200` on `/?source=fixtures` with CSP, `X-Content-Type-Options: nosniff` and `Cross-Origin-Opener-Policy: same-origin` present; both ports then proven `http=000`.
- Fixed: `normalizeOutages` id doubles the city slug; the scraper no longer drops a blocked source's last confirmed rows; per-source health is stored and shown.
- Deviations worth knowing: `vitest.config.ts` gained `oxc: { jsx: { runtime: 'automatic' } }` because Vitest 5 / Vite 8 does not transform `jsx: preserve` from tsconfig, and the banner test must render a `.tsx` component. No dependency was added. The banner itself was not seen in a browser in fixtures mode, because fixtures mode stores no health map; the four states are covered by unit tests.

Pass 2 completion snapshot (2026-12-09):

- Commit recorded in `STATUS.md`; new files `src/lib/ingestion/maynilad-browser.ts` and six fallback tests in `tests/unit/maynilad.test.ts` (30 existing assertions untouched).
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 84 files, 0 violations), test 0 (211 Vitest in 22 files + 35 `node --test`), build 0 (15/15 pages, 19 routes).
- Live check on the production build: `http=200` on `127.0.0.1:3002/?source=fixtures` with CSP, `nosniff` and COOP present; ports 3000, 3001 and 3002 all `http=000` after teardown.
- Live scraper check (`maxPages: 2`): `freshness: unavailable`, 0 outages, 0 pages, all three endpoints `fetch-error` with `browser fetch ... returned 403`. The fallback opened once and was reused, and the failure degraded cleanly.
- Open risk: Maynilad data still does not arrive from this network. Pass 3 continues to show the degraded banner, which is the honest state; recovery now depends on Maynilad's WAF, not on this code.

Pass 3 completion snapshot (2026-12-09):

- Commit recorded in `STATUS.md`. Touched: `tests/e2e/source-health.spec.ts` (new, 5 tests), `tests/e2e/cities.spec.ts`, `src/app/(home)/page.tsx`, `src/app/layout.tsx`, `src/components/source-health-banner.tsx`, and the four memory docs.
- Skill folder name: the design guideline skill is **`web-design-guidelines`** (Vercel Web Interface Guidelines, rules in `references/command.md`). There is no `vercel-web-design-guidelines` folder; do not look for one.
- The banner is visible to a browser for the first time. `?source=fixtures&health=degraded|unavailable` attaches a fixed health map with fixed timestamps in `(home)/page.tsx`, fixtures mode only, so the component renders without Redis.
- Accessibility fix: the banner was `<section>` + `<h2>`, which put an `h2` above the only `h1`. It is now a `<div role="status">` with a `<p>` that carries the emphasis. `/` renders exactly one `h1`.
- Metadata: `layout.tsx` gained `viewport.themeColor = '#f8fafc'` (matches the body background), `colorScheme: 'light'`, and root Open Graph `siteName`, `locale: 'en_PH'`, `type`, plus `applicationName`. Canonicals, OG/Twitter tags, `/sitemap.xml`, `/robots.txt`, `lang="en"`, one `main` per page and focus-visible rings were already correct and were left alone.
- E2E: Mobile Safari needed `npx playwright install webkit` once; before that every Mobile Safari test failed with "Executable doesn't exist". The navigation test skips exactly one console line, the handled Next.js WebKit RSC prefetch fallback (`^Failed to fetch RSC payload for .+\. Falling back to browser navigation\.`), only when `browserName === 'webkit'`. Every other console error and every uncaught `pageerror` still fails the test.
- Gates: typecheck 0, lint 0 (0 problems), test 0 (211 Vitest in 22 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed across Desktop Chrome and Mobile Safari). The 2 skips are a pre-existing `test.skip` in `cities.spec.ts`.
- Live check: `npx next start -H 127.0.0.1 -p 3003` answered `http=200` on `/?source=fixtures` and on `/?source=fixtures&health=unavailable`, with CSP, `nosniff` and COOP present, and the unavailable copy in the served HTML. Ports 3000, 3001, 3002 and 3003 then all `http=000`.
- Follow-ups, not done in Pass 3: (1) No JSON-LD was added, because the repository invariant forbids `dangerouslySetInnerHTML` anywhere and JSON-LD needs a `<script type="application/ld+json">`. Adding structured data needs a written exception to that invariant first. (2) `src/lib/seo/sitemap.ts` still sets `changeFrequency` and `priority`, which Google ignores; the file was outside the Pass 3 scope.
- Next operator check: push `main` and watch the GitHub Actions `Scheduled Scrape` job. Whether a GitHub-hosted runner passes Maynilad's WAF is still unverified, and only that job can answer it.

Pass 3.1 completion snapshot (2026-12-09, `127.0.0.1:3004`):

- Contract: `fetchMayniladGeminiFallback(opts)` in `src/lib/ingestion/gemini.ts` returns `{ outages, sourceErrors, validationIssues, usedFallback }` and never throws. It takes `apiKey` (default `process.env.GEMINI_API_KEY`), `model` (default `process.env.GEMINI_MODEL`, then `gemini-3.8-flash`), `now` (default `() => new Date()`), `timeoutMs` (default `GEMINI_FALLBACK_TIMEOUT_MS = 45_000`) and an injectable `client`, so unit tests make no network call.
- Search grounding: the request carries `tools: [{ googleSearch: {} }]` and asks for Maynilad (West Zone, Metro Manila and Cavite) advisories current as of the Asia/Manila date, as JSON matching the existing schema, with an ISO-8601 `+08:00` window and a grounded `sourceUrl`.
- Zero trust: the answer is bounded to 200 000 characters and unfenced without a regex. Each row is validated on its own (`GeminiRawOutageSchema`), so one bad row never discards the good ones. A row from another concessionaire, a row whose `endsAt` is already past, and a row that fails `OutageSchema` are rejected and counted in `validationIssues`. Accepted rows are forced to `concessionaire: 'maynilad'` and `confidence: 'inferred'`, get `id = maynilad-gemini-<sha1(concessionaire|startsAt|sorted barangay names)[0..16]>`, and take their province from `deriveProvince`.
- Health field: `ConcessionaireHealthSchema.fallbackUsed` is an optional boolean, so every snapshot written before it still parses. `mergeSnapshot` reports a fallback source as `degraded` with `preservedStale: false` and keeps the note in `error`. An empty fallback result leaves Pass 1 carry-forward and `unavailable` behaviour unchanged.
- Wiring: `scripts/scrape.ts` still tries `fetchMayniladOutages({ timeoutMs: 500000 })` first and calls the fallback only when that returns 0 rows together with an error or a throw. `.github/workflows/scrape.yml` passes `GEMINI_API_KEY` and still installs Playwright Chromium, so the official path recovers if Cloudflare clears.
- Banner: a fourth, distinct sentence, `Maynilad's direct feed is temporarily blocked. Showing Maynilad advisories confirmed by Google Search until the feed recovers.` `?source=fixtures&health=fallback` renders it without Redis.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 84 files, 0 violations), test 0 (219 Vitest in 23 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Live check `http=200` on `/?source=fixtures`, `?health=fallback` and `?health=degraded`; ports 3000 to 3004 all `http=000`.
- Live dry-run: the local key answered 429 (quota exhausted) in 346 ms. The helper returned 0 rows, `usedFallback: false`, a redacted provider message, no Redis write and no push. No grounded row has been verified live.
- Follow-ups: (1) search grounding needs a key with quota before any live row can be confirmed; (2) the fallback shares no id with a direct Maynilad row, so a switch between transports can look like a new outage to push matching — watch the first live run for duplicate alerts.

Pass 3.2 completion snapshot (2026-12-09, no dev port):

- Problem it solves: a scripted caller gets Cloudflare's 403 on every `/wp-json/interruptions/*` route. A person in their own browser can clear that challenge once, at no cost. `npm run sync:maynilad` opens a real, visible browser window and reads the endpoints through it.
- Contract: `createPlaywrightMayniladSession(signal?, opts?)` in `src/lib/ingestion/maynilad-browser.ts` gained `MayniladBrowserSessionOptions` (`headless`, `challengeTimeoutMs`, `channel`). The one-argument callers are unchanged: default `headless: true` and a 20 s wait. A headed call defaults to a 90 s wait, shows the protected `emergency` route so its own challenge can be cleared, prefers the requested channel, and falls back to Playwright's bundled Chromium when that channel is not installed. `close()` still closes page, context and browser, and runs on failure.
- Merge contract: `mergeSingleSourceSync({ concessionaire: 'maynilad', fresh, previousSnapshot, nowMs })` in `src/lib/ingestion/merge-snapshot.ts` returns `{ outages, sourceStatus, shouldWrite, newOutages }`. It replaces only the Maynilad rows, keeps every Manila Water row and its stored health verbatim, and writes nothing when the Maynilad fetch failed (`shouldWrite: false`). With no previous snapshot, Manila Water is reported `unavailable` with `lastSuccessAt: null` instead of looking successful. `fallbackUsed` is always `false` here, because a local sync reads the official feed.
- CLI: `scripts/sync-maynilad.ts` accepts `--dry-run`, `--max-pages=N` and `--timeout-ms=N`, rejects an unknown flag with the usage line and exit 1, and prints the outage, city and barangay counts plus freshness and source errors. A non-dry run checks for Redis credentials, reads `last-known-good-outages`, writes back only when `shouldWrite` is true, and never sends a push.
- `package.json` gained one script entry and no dependency: `"sync:maynilad": "npx --yes tsx --env-file=.env.local scripts/sync-maynilad.ts"`. `tsx` is not a local dependency, so the bare form failed with `'tsx' is not recognized`; `npx --yes tsx` is the convention the scrape workflow already uses.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 85 files, 0 violations), test 0 (222 Vitest in 23 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Ports 3000 to 3004 all `http=000` before and after the pass; no dev server was started.
- Verified offline only: `npm run sync:maynilad -- --bogus` printed `Unknown option "--bogus".` with the usage line and exit 1. The headed sync was not run end to end, so a real Cloudflare clearance is still unproven.
- How it pairs with the scheduled scrape: GitHub Actions keeps its 36-hour carry-forward, and the local sync can refresh Maynilad sooner. The two write the same `last-known-good-outages` key, so the newest write wins and each keeps the other source intact.

Pass 3.2.1 completion snapshot (2026-12-09, no dev port):

- Reported symptom: `npm run sync:maynilad -- --dry-run` closed its window at once and every endpoint came back 403, while the same `/wp-json/interruptions/emergency` URL opens as live JSON in the user's own browser.
- Root cause: the session warmed up on the homepage, which is answered from cache with a `200` and no challenge title, so `waitForClearance` returned immediately. The first in-page `fetch` then met the challenge on the protected path and the run ended before that challenge was ever shown. The homepage proves nothing; only the protected path does.
- Fix, headed mode only: the session now goes straight to `.../wp-json/interruptions/emergency`, keeps the window open, and polls `document.body.innerText` until `isValidMayniladJsonBody()` accepts it, up to `challengeTimeoutMs`. The first accepted body is cached, so the first `fetchJsonText` call costs no second request. Later calls still try the in-page fetch first and fall back to a top-level `page.goto` plus the same JSON wait when the answer is 403, 503 or non-JSON.
- Two new pure helpers, exported for tests: `buildHeadedLaunchOptions(channel?)` returns `headless: false`, `ignoreDefaultArgs: ['--enable-automation']`, `args: ['--disable-blink-features=AutomationControlled']` and an optional channel; `isValidMayniladJsonBody(text)` bounds the text to 200 000 characters, rejects `<html`, `<!doctype` and `Just a moment`, then accepts only a parsed string or a non-null object.
- Launch order in headed mode: the requested channel, then `chrome`, then `msedge`, then Playwright's bundled Chromium. A missing install is a warning, not a failure. Headless mode is untouched: plain `chromium.launch({ headless: true })`.
- `close()` now closes the context and then the browser, is still safe to call twice, and still runs on a failed open.
- `scripts/sync-maynilad.ts` now resolves the Redis credentials before it opens a window, so a missing `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (or the `KV_REST_API_*` pair) fails in under a second with guidance instead of after a browser launch. It also prints `Waiting up to 90s for Maynilad JSON to load in the browser window...`.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 85 files, 0 violations), test 0 (231 Vitest in 24 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Ports 3000 to 3004 all `http=000`; no dev server and no visible window were opened during this pass.
- Still unproven: the headed run against live Cloudflare. The unit tests cover the launch options and the JSON-readiness rule only. `npm run sync:maynilad -- --dry-run` on a desktop session is the next check.

Pass 3.2.2 completion snapshot (2026-12-09, no dev port):

- Reported symptom: the live Maynilad endpoints answer `data-max="0" data-next="0"` with one row holding a single cell that spans the table (`<td colspan='7'>None</td>`, or `No scheduled interruptions found.`), and the scraper reported `row 1 has 1 cells, expected 7` as a `sourceErrors` entry. Three such errors made a genuinely calm day look `unavailable`.
- Root cause: the row walk in `parse-html-table.ts` validates every `<tr>` against the header count and has no notion of an empty-state row. `parse-html-table.ts` is outside this pass's boundary and stays untouched, so the check lives in the caller.
- Fix: `isEmptyStateFragment(fragment)` in `maynilad.ts` reads every `<td>` of the fragment, keeps only cells whose `colspan` is 7 or more (single or double quotes), and returns true only when that cell's tag-stripped, whitespace-collapsed text matches the empty-state wording (`None`, `No scheduled interruptions found.`, and the same shape for emergency, rotational, advisories, records, data). `fetchMayniladEndpointPages` treats that fragment like `isEmptyFragment`: a successful read with zero rows.
- Strictness kept: a one-cell row with no `colspan`, and a `colspan='7'` row with any other text, still throw the same `row N has 1 cells, expected 7` error. Both cases are covered by tests.
- Resulting health: a 0-row read with no errors reaches `mergeSingleSourceSync` as a success, so Maynilad health is `ok`, `lastSuccessAt` moves to now, and the stale Maynilad rows from the previous snapshot are dropped. Manila Water rows and health pass through unchanged.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 85 files, 0 violations), test 0 (236 Vitest in 24 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Ports 3000 to 3004 all `http=000`.
- Still unproven: a real live read of the empty state. The payloads in the tests are copied from the live endpoints, but no request was made during this pass.

Pass 3.2.3 completion snapshot (2026-12-10, no dev port):

- Reported symptom: a live `npm run sync:maynilad` read `emergency` and `scheduled` cleanly, but `rotational` failed with `rotational: parse error on .../rotational: row 1 has 1 cells, expected 6`.
- Root cause: the `rotational` table has six columns (there is no `To` column), and its live empty state is `<tr><td colspan='6' align='center'>None</td></tr>`. The check from Pass 3.2.2 compared every span against a hardcoded 7, so the six-column span fell through to the strict row walk.
- Fix: `isEmptyStateFragment(fragment, expectedColumns)` in `maynilad.ts` now takes the endpoint's own column count, read from `TABLE_COLUMNS = { emergency: 7, scheduled: 7, rotational: 6 }` at the call site in `fetchMayniladEndpointPages`. A cell counts as the empty state only when its span is at least that count and its text matches the empty-state wording.
- Strictness kept: a `colspan=6` row on the seven-column emergency table still throws `row 1 has 1 cells, expected 7`, because the span is below that table's own count. A one-cell rotational row without a span still throws `expected 6`.
- `scripts/sync-maynilad.ts` audited and left unchanged: it has no `outages.length === 0` bailout. A clean 0-row, 0-error read reaches `mergeSingleSourceSync` with `shouldWrite: true`, so the snapshot is written, Maynilad health is `ok`, and stale Maynilad rows are dropped. `tests/unit/merge-snapshot.test.ts` already covers that case.
- Test-order note: `parse-html-table.ts` keeps module-level `/g` regexes, and a thrown `ParseError` leaves `TR_RE.lastIndex` mid-scan. The tests therefore failed by order until each test that expects an error re-parsed a good table (`resyncParser()`). That file is outside this pass's boundary, so the leak is recorded as a backlog defect, not fixed here.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 85 files, 0 violations), test 0 (239 Vitest in 24 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Ports 3000 to 3004 all `http=000`; no dev server, no Redis write, no visible window.
- Still unproven: a live read of the rotational empty state. The payload in the test copies the live answer, but no request was made during this pass.

Pass 3.2.4 completion snapshot (2026-12-10, no dev port):

- Reported symptom: after a `ParseError`, the next parse of a valid Maynilad table returned zero or too few rows and reported no error. The Maynilad tests in Pass 3.2.3 passed or failed by their order in the file, and in the live path one bad endpoint could hide the next endpoint's rows.
- Root cause: `TH_RE`, `TR_RE` and `TD_RE` in `parse-html-table.ts` are module-level regexes with the `g` flag. A `while ((m = RE.exec(...)) !== null)` loop resets `lastIndex` when it ends normally, but a `throw` out of the body leaves `lastIndex` pointing into the old fragment. The next call then scanned from that offset, skipped the start of its own input and found no rows.
- Fix: `collectRows()` sets `TR_RE.lastIndex = 0` and `TD_RE.lastIndex = 0` before it scans, and `parseHtmlTable()` sets `TH_RE.lastIndex = 0` before the header scan. No behaviour change for a single parse; only the leftover state is cleared.
- Test: new `tests/unit/parse-html-table.test.ts` parses a malformed two-column table (three cells in one row) and expects `ParseError`, then parses a valid two-row table with no resync step and expects both rows. That test returned `[]` rows before the fix. The `resyncParser()` workaround added in Pass 3.2.3 is removed from `maynilad.test.ts`, so the existing empty-state tests now pass in any order.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 85 files, 0 violations), test 0 (240 Vitest in 25 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). The first e2e run failed `[Desktop Chrome] smoke.spec.ts:72 map popup view details button has visible text`; it passed alone and in the full re-run, so it is a flaky map interaction. Ports 3000 to 3004 all `http=000`; no Redis write and no visible window.

Pass 3.4 completion snapshot (2026-12-12, no dev port):

- Reported conflict: the local `npm run sync:maynilad` writes Maynilad health `ok`, then the GitHub Actions `Scheduled Scrape` job runs from a datacenter IP, fails Maynilad with `WAF challenge on https://www.mayniladwater.com.ph/wp-json/interruptions/emergency (HTTP 403, cloudflare-challenge); browser fallback failed: Cloudflare challenge did not clear within 20000ms`, and writes `sourceStatus.maynilad = unavailable` over it.
- Fix: the workflow now passes `--source=manila-water`, and `scripts/scrape.ts` routes that run through `mergeSingleSourceSync` instead of `mergeSnapshot`, so `sourceStatus.maynilad`, `lastSuccessAt` and every Maynilad row survive untouched. `mergeSingleSourceSync` became generic over `concessionaire` (`'maynilad' | 'manila-water'`) with its output unchanged for the Maynilad case.
- Backward compatible: no flag and no `SCRAPE_SOURCES` means `'all'`, which keeps the two-source merge exactly as before.
- Test: new `tests/unit/scrape-sources.test.ts` (9 tests) covers the default, both single-source values, the `SCRAPE_SOURCES` fallback, flag-over-env precedence, two invalid values, and both manila-water-only merge outcomes (refresh and failure). RED 8 failed / 1 passed, then GREEN 21/21 with `merge-snapshot.test.ts`.
- Verified from the CLI: `npx --yes tsx scripts/scrape.ts --source=both` printed `Unknown --source value "both". Use one of: manila-water, maynilad, all.` plus the usage line and the stack, exit 1, with no request and no Redis call.
- Gates: typecheck 0, lint 0 (0 errors, 0 warnings, antislop 86 files, 0 violations), test 0 (266 Vitest in 27 files + 35 `node --test`), build 0, e2e 0 (66 passed, 2 skipped, 0 failed). Ports 3000 to 3004 all `http=000`; no Redis write, no headed window.
- Still unproven: the real workflow run. A GitHub Actions run with `--source=manila-water` has not executed yet, so the preserved-health result is proven in unit tests and by code path only, not in production Redis.

Pass 3.5 confirmation (2026-12-13), recorded against the earlier snapshots: the headed sync that Passes 3.2 through 3.2.1 left "unproven" is now proven. The operator ran `npm run sync:maynilad -- --dry-run` and then `npm run sync:maynilad` on Windows 11 and both printed `0 outage(s)`, `Freshness: fresh`, `Source errors: none`, `Maynilad health: ok` and `Manila Water preserved: 5 outages`. A Windows Task Scheduler job named `TubigWatch-Maynilad-Sync` repeats the real run every 6 hours. Read the "still unproven" lines in those snapshots as history.

Pass 2 entry conditions (all were true before the first edit on `127.0.0.1:3002`):

1. Xavi has audited and committed the Pass 1 tree.
2. All four deterministic gates are green on the committed HEAD.
3. The Maynilad adapter keeps the same `SourceInput` contract (`outages`, `sourceErrors`, `truncated`, `failed`), so `mergeSnapshot` needs no change to accept a new transport.
4. Unit tests for the new adapter run offline: a recorded response, no network, no Redis write.
5. The dev server binds `127.0.0.1:3002` only, and is stopped with `http=000` proven before Pass 3 starts.
