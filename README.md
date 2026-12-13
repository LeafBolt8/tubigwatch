# TubigWatch 💧

**Live App:** [https://tubigwatch.vercel.app](https://tubigwatch.vercel.app) · **Interactive Map:** [https://tubigwatch.vercel.app/map](https://tubigwatch.vercel.app/map)

TubigWatch is a high-availability, real-time water outage tracker for Metro Manila. It aggregates live advisories from both Maynilad and Manila Water into a single, unified dashboard, complete with Web Push notifications, offline PWA capabilities, and a GIS-style map with barangay-level polygons.

## 🚀 The Problem
During typhoon season, water advisories are scattered across slow, mobile-hostile websites. Furthermore, serverless platforms like Vercel have strict timeout limits (60 seconds), making it impossible to scrape 18+ pages of data on-demand.

## 🏗️ System Architecture

To bypass serverless timeouts, TubigWatch decouples the ingestion engine from the web app. Two independent writers fill one Redis snapshot, and each one writes only its own concessionaire:

- **GitHub Actions** runs every 6 hours and reads **Manila Water only** (`--source=manila-water`). Manila Water answers a datacenter IP.
- **Windows Task Scheduler** on a residential machine runs `npm run sync:maynilad` every 6 hours and reads **Maynilad** through a visible browser window that clears the Cloudflare challenge once.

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
- **Honest source health:** `sourceStatus` records `ok`, `degraded` or `unavailable` per concessionaire with the last success time. A blocked feed shows a banner that names the source and its last confirmed time, so a quiet day is never confused with missing data.
- **Data normalization:** a 389-entry barangay dictionary that resolves messy data, splits multi-city strings, and strips parsing artifacts.
- **Canonical city labels:** one display name per LGU. Compound labels split, `Binganonan` resolves to `Binangonan, Rizal`, `Montalban` to `Rodriguez, Rizal`, and `Paranaque` meets `Parañaque`, so `/cities` lists 21 real cities instead of 23 spellings.
- **Pinned areas:** pin a city or a barangay from any card. Pins are saved in `localStorage`, filter the list with one tap, sort the cities, and are re-sent to the push subscription when they change.
- **Live countdowns:** each card counts down to the start of a scheduled outage, or to the restoration of an active one.
- **Share and copy:** one tap shares a plain-text advisory through the system share sheet, with a clipboard fallback on desktop.
- **Search that forgives spelling:** case-insensitive search over reason, city and barangay, and a `/cities` search that folds diacritics and filters by All, Active, Scheduled or Quiet.
- **Dynamic SEO routes:** dedicated, SEO-friendly pages for every affected city (`/city/quezon-city`) and barangay (`/barangay/poblacion-makati`).
- **Dynamic social cards:** branded 1200x630 Open Graph images generated on the fly for every city and barangay page.
- **Real-time push notifications:** Web Push alerts (VAPID) when a new outage affects a pinned city or barangay.
- **Interactive GIS map:** actual Barangay GeoJSON polygons instead of pins, colored by status (red for active, amber for scheduled).
- **Offline PWA:** service workers cache the last known state, so advisories stay readable when the connection drops during a storm.
- **Security hardened:** rate-limited admin panel with timing-safe password comparison, strict CSP headers, XSS prevention, and zero-trust Zod validation.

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
2. `npm run lint` (ESLint + Custom Anti-slop Guardrail)
3. `npm run test` (266 Vitest unit tests in 27 files + 35 script and guardrail tests)
4. `npm run build` (Next.js Production Build, 15/15 static pages)
5. `npm run e2e` (66 Playwright tests passed across Desktop Chrome and Mobile Safari, 2 skipped)

The 2 skips are a pre-existing `test.skip` in `tests/e2e/cities.spec.ts`, not a new gap. Counts are from the Pass 3.4 run; a later pass reports its own numbers.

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

Maynilad's endpoints answer a scripted request with a Cloudflare 403. The local sync opens a real browser window, clears the challenge once, and reads the official feed:

```bash
npx playwright install chromium
npm run sync:maynilad -- --dry-run   # print counts, write nothing
npm run sync:maynilad                # write the snapshot
```

It replaces only the Maynilad rows and never sends a push. A failed read writes nothing.
