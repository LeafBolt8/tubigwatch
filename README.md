# TubigWatch 💧

**Live App:** [https://tubigwatch.vercel.app](https://tubigwatch.vercel.app) · **Interactive Map:** [https://tubigwatch.vercel.app/map](https://tubigwatch.vercel.app/map)

TubigWatch is a high-availability, real-time water outage tracker for Metro Manila. It aggregates live advisories from both Maynilad and Manila Water into a single, unified dashboard, complete with Web Push notifications, offline PWA capabilities, and a GIS-style map with barangay-level polygons.

## 🚀 The Problem
During typhoon season, water advisories are scattered across slow, mobile-hostile websites. Furthermore, serverless platforms like Vercel have strict timeout limits (60 seconds), making it impossible to scrape 18+ pages of data on-demand.

## 🏗️ System Architecture

To bypass serverless timeouts, TubigWatch decouples the ingestion engine from the web app. Two independent writers fill one Redis snapshot, and each one writes only its own concessionaire:

- **GitHub Actions** runs every 6 hours and reads **Manila Water only** (`--source=manila-water`). Manila Water answers a datacenter IP.
- **Windows Task Scheduler** on a residential machine runs `npm run sync:maynilad` every 6 hours and reads **Maynilad** through a visible browser window that clears the Cloudflare challenge once. It reads the live Service Advisories page DOM tables (Scheduled and Emergency Interruptions; Septic Tank Cleaning is excluded), with the older `/wp-json/interruptions/*` routes kept only as a fallback.

A single-source run goes through `mergeSingleSourceSync`, so it replaces only its own rows and leaves the other concessionaire's rows, health and `lastSuccessAt` untouched. The Next.js app only reads the cache.

```mermaid
graph TD
    A[GitHub Actions cron: every 6 hours] -->|--source=manila-water| B[Manila Water scraper]
    L[Windows Task Scheduler: every 6 hours] -->|npm run sync:maynilad| C[Headed Chromium Maynilad reader]
    B --> E[Normalization engine: 389-entry barangay dictionary + city canonicaliser]
    C --> E
    E -->|mergeSingleSourceSync: own source only| F[(Upstash Redis: last-known-good-outages + sourceStatus)]
    F --> G[Next.js App on Vercel]
    G --> H[Dashboard and City/Barangay Pages]
    G --> I[Leaflet Map with GeoJSON]
    G --> J[Web Push Notifications]
    J --> K[Service Worker]
```

## ✨ Key Features

- **Resilient data pipeline:** two writers, one snapshot. The cloud cron reads Manila Water, the local job reads Maynilad, and neither can overwrite the other's rows or health. A failed read writes nothing.
- **Per-source freshness and honest unavailable states:** `sourceStatus` records `ok`, `degraded` or `unavailable` per concessionaire with the last success time. Each source is checked against a 36-hour staleness window using server `referenceNowMs`. A blocked or stale feed shows a banner naming the source and its last confirmed time, and the dashboard uses an explicit unavailable state instead of `All clear!` when sources fail. Snapshot timestamps come from stored data, never the browser clock.
- **Data normalization:** a 389-entry barangay dictionary that resolves messy data, splits multi-city strings, and strips parsing artifacts.
- **Canonical city labels:** one display name per LGU. Compound labels split, `Binganonan` resolves to `Binangonan, Rizal`, `Montalban` to `Rodriguez, Rizal`, and `Paranaque` meets `Parañaque`, so `/cities` lists 21 real cities instead of 23 spellings.
- **Pinned areas:** pin a city or a barangay from any card. Pins are saved in `localStorage`, filter the list with one tap, sort the cities, and are re-sent to the push subscription when they change.
- **Live countdowns:** each card counts down to the start of a scheduled outage, or to the restoration of an active one.
- **Share and copy:** one tap shares a plain-text advisory through the system share sheet, with a clipboard fallback on desktop and inline `Copied` feedback (no native alerts).
- **Reminders and official channels:** each outage with a valid start/end window offers an `.ics` download with a one-hour pre-outage alarm. The dashboard links both concessionaires' official Facebook pages and hotlines (`1626` Maynilad, `1627` Manila Water).
- **Search that forgives spelling:** case-insensitive search over reason, city and barangay, and a `/cities` search that folds diacritics and filters by All, Active, Scheduled or Quiet.
- **Dynamic SEO routes and metadata:** unique title, description, canonical, Open Graph and Twitter metadata on `/`, `/map`, `/privacy` and `/cities`, plus dedicated SEO-friendly pages for every affected city (`/city/quezon-city`) and barangay (`/barangay/poblacion-makati`). `/sitemap.xml` uses real snapshot and outage timestamps, omits missing timestamps instead of inventing one, and drops deprecated `changeFrequency` and `priority`.
- **Flat brand social cards:** 1200x630 Open Graph images generated on demand on the Node.js runtime for root, map, privacy, city and barangay pages. The card uses a flat `#f8fafc` surface, a solid `#0284c7` accent bar, a white droplet mark and the `TubigWatch` lockup, with zero gradients. The barangay card falls back to a clean slug label if the cache is cold or offline.
- **Maynilad and Manila Water push parity:** Web Push alerts (VAPID) when a new outage affects a pinned city or barangay. Both scrapers share the same notify path, which allowlists endpoints at subscribe time and send time, prunes `404`/`410` subscriptions and isolates failures. Push favorites are sanitized before syncing.
- **Interactive GIS map:** actual Barangay GeoJSON polygons instead of pins, colored by status (red for active, amber for scheduled).
- **Offline PWA and icons:** service worker `tubigwatch-v2` precaches `/offline.html` with a Retry form and Maynilad `1626` / Manila Water `1627` hotlines, cleans stale caches, bypasses admin/cron/push routes and restricts notification clicks to safe same-origin paths. The manifest ships 192px, 512px and maskable icons; the Apple touch icon is 180px.
- **Mobile data friendly:** the full-screen background image is compressed from 1,839,502 bytes (2752×1536) to 87,226 bytes (1600×893, JPEG quality 75), keeping the subtle map artwork without the mobile bandwidth cost.
- **Security hardened and zero script injection:** rate-limited admin panel with timing-safe password comparison; strict CSP (`default-src 'self'`, `object-src 'none'`, `'unsafe-inline'` scripts/styles required by Next.js bootstrap, `frame-ancestors 'none'`); no deprecated `X-XSS-Protection`; `nosniff`, COOP/CORP, HSTS, permissions policy; and strict Zod validation. The app keeps zero `dangerouslySetInnerHTML`; JSON-LD is intentionally omitted because emitting it would require that API, so structured metadata uses the Next.js Metadata API instead.

## 💻 Tech Stack

- **Framework:** Next.js 15 (App Router), React 19
- **Language:** TypeScript (Strict Mode)
- **Styling:** Tailwind CSS v4 (Custom anti-slop design system)
- **Data & Ingestion:** Node.js, `tsx`, GitHub Actions, Playwright (headed, local sync only)
- **Database:** Upstash Redis (Caching & Push Subscriptions)
- **Mapping:** React-Leaflet, OpenStreetMap (GeoJSON polygons)
- **Push:** Web Push API (`web-push`), VAPID
- **Testing:** Vitest, Playwright (Desktop & Mobile viewports), Custom AST Anti-slop Guardrail
- **CI/CD:** GitHub Actions, Vercel

## 🧪 Quality Gates & Testing

Every commit must pass a strict 5-gate CI pipeline:
1. `npm run typecheck` (Strict TypeScript)
2. `npm run lint` (ESLint + Custom Anti-slop Guardrail; 0 errors, 0 warnings, 0 antislop violations in 97 files)
3. `npm run test` (381 Vitest unit tests in 46 files + 35 script and guardrail tests, 0 failures)
4. `npm run build` (Next.js production build, 15/15 static pages, 19 routes)
5. `npm run e2e` (80 passed, 2 skipped, 0 failed across Desktop Chrome and Mobile Safari)

The 2 skips are a pre-existing `test.skip` in `tests/e2e/cities.spec.ts`, not a new gap. Counts are from the final Pass 8 release run (2026-12-18).

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Set up environment variables
cp .env.example .env.local
# Add your UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, and VAPID keys to .env.local

# Run the development server
npm run dev
```

*(Note: To test the UI without hitting external APIs, visit `http://localhost:3000/?source=fixtures` to load demo data. Add `&health=degraded`, `&health=unavailable` or `&health=fallback` to see each source-health banner state.)*

### Refreshing Maynilad locally

Maynilad's live advisories are the tables on `/corporate/customers/service-advisories/`; its old WP REST routes answer a scripted request with a Cloudflare 403 and currently return empty `data-max="0"` tables. The local sync opens a real browser window, clears the challenge once, reads the Service Advisories page (Scheduled and Emergency Interruptions, not Septic Tank Cleaning) and falls back to the old endpoints only when that page fails or has no interruption table:

```bash
npx playwright install chromium
npm run sync:maynilad -- --dry-run   # print counts, write nothing
npm run sync:maynilad                # write the snapshot
```

It replaces only the Maynilad rows and never sends a push. A failed read writes nothing.
