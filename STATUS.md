# STATUS.md — TubigWatch live scoreboard

Single source of truth for pass state, port allocation, and verification evidence. Update the Pass Log and the evidence block at the end of every pass. Do not record a status that you did not observe.

## 1. Roadmap and port allocation

| Pass | Port | Scope | State |
|---|---|---|---|
| 0-Scout | none | Repo reconnaissance | COMPLETE |
| 0-Clone-Verify | none | Clone, `npm ci`, baseline gates, endpoint probe | COMPLETE |
| 0-Adopt | none | Skill bundle, ignore hygiene, four memory files | COMPLETE |
| 1 | `127.0.0.1:3001` | Per-source snapshot resilience + source-health UI | NOT STARTED |
| 2 | `127.0.0.1:3002` | Maynilad data recovery | NOT STARTED |
| 3 | `127.0.0.1:3003` | E2E, modern web and SEO polish | NOT STARTED |

Ports 3000 and 3001 are closed at this checkpoint. Only one dev server runs at a time.

## 2. Pass log

| Date | Pass | State | Note |
|---|---|---|---|
| 2026-12-09 | 0-Scout | COMPLETE | Stack, folder layout and data flow confirmed against `ARCHITECTURE.md`. |
| 2026-12-09 | 0-Clone-Verify | COMPLETE | HEAD `4b83439`, LF locked, `npm ci` exit 0, four gates green, Maynilad endpoints probed at HTTP 403. |
| 2026-12-09 | 0-Adopt | COMPLETE | 101 skills in each skill tree, ignore and attributes hygiene, four memory files, gates green, no application code touched. |
| — | 1 | NOT STARTED | Starts on `127.0.0.1:3001` after Xavi audits and commits the Pass 0-Adopt tree. |
| — | 2 | NOT STARTED | Starts on `127.0.0.1:3002`. |
| — | 3 | NOT STARTED | Starts on `127.0.0.1:3003`. |

## 3. Open defect

Maynilad's three WP REST endpoints answer HTTP 403 with a Cloudflare challenge page. `scripts/scrape.ts` catches that failure, keeps `mayniladOutages = []`, and still saves a snapshot when Manila Water returns rows, because the guard is `normalized.length > 0`. Old Maynilad rows are replaced and the timestamp is refreshed. Full evidence in `ARCHITECTHANDOFF.md` Section A.3. Owner of the fix: Pass 1 (resilience) and Pass 2 (recovery).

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

## 5. Next action

Xavi audits the eight changed and new paths above, then commits. Pass 1 starts on `127.0.0.1:3001` with a failing test for the partial-source snapshot case.
