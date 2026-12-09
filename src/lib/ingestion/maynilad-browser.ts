/**
 * Playwright-backed transport for Maynilad's WP REST endpoints.
 *
 * Cloudflare answers `/wp-json/interruptions/*` with a challenge when the caller looks like a
 * plain script. This module opens one real Chromium page on Maynilad's own origin and runs
 * `fetch` inside that page, so the request carries the browser's challenge cookies and satisfies
 * the same-origin policy. The plain-fetch transport in `maynilad.ts` stays the default; this one is
 * only opened after a request has actually been blocked.
 *
 * `playwright` is imported dynamically on purpose: no Next.js server or client bundle should pull a
 * browser driver into its graph, and the unit tests inject a fake session and never load it.
 *
 * Live recon on 2026-12-09: from this network the challenge is not served as a solvable JavaScript
 * challenge (the REST index answers 200, every `/interruptions/*` route answers 403 and never
 * clears), and the public `/water-service-interruption/` URL now redirects to an old article with no
 * tables in the DOM. So there is no DOM-table fallback here: it would have nothing to read.
 */

import type { MayniladBrowserSession } from './maynilad';

const MAYNI_HOME = 'https://www.mayniladwater.com.ph/';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const VIEWPORT = { width: 1280, height: 900 };
const NAV_TIMEOUT_MS = 45_000;
const CHALLENGE_TIMEOUT_MS = 20_000;
const CHALLENGE_POLL_MS = 1_000;
const PAGE_FETCH_TIMEOUT_MS = 60_000;
/** Cloudflare's interstitial title. Compared with `includes`, not a regex: no input to backtrack on. */
const CHALLENGE_TITLE = 'just a moment';

type PageFetchResult = {
  ok: boolean;
  status: number;
  contentType: string;
  body: string;
};

function abortError(): Error {
  return Object.assign(new Error('aborted'), { name: 'AbortError' });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`browser fetch timed out after ${timeoutMs}ms: ${label}`)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Waits for the Cloudflare interstitial to leave the document title, bounded by a deadline. */
async function waitForClearance(
  page: { title(): Promise<string>; waitForTimeout(ms: number): Promise<void> },
  signal?: AbortSignal,
): Promise<void> {
  const deadline = Date.now() + CHALLENGE_TIMEOUT_MS;
  let title = await page.title();
  while (title.toLowerCase().includes(CHALLENGE_TITLE) && Date.now() < deadline) {
    if (signal?.aborted) throw abortError();
    await page.waitForTimeout(CHALLENGE_POLL_MS);
    title = await page.title();
  }
  if (title.toLowerCase().includes(CHALLENGE_TITLE)) {
    throw new Error(`Cloudflare challenge did not clear within ${CHALLENGE_TIMEOUT_MS}ms`);
  }
}

/**
 * Opens one Chromium page on Maynilad's origin and hands back a session whose `fetchJsonText` runs
 * the request inside that page. The browser, context and page are closed by `close()`, which is safe
 * to call twice and is also called when opening fails.
 */
export async function createPlaywrightMayniladSession(signal?: AbortSignal): Promise<MayniladBrowserSession> {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    await browser.close().catch(() => undefined);
  };

  try {
    const context = await browser.newContext({
      userAgent: DESKTOP_UA,
      viewport: VIEWPORT,
      locale: 'en-PH',
      timezoneId: 'Asia/Manila',
    });
    const page = await context.newPage();
    await page.goto(MAYNI_HOME, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
    await waitForClearance(page, signal);

    const fetchJsonText = async (url: string, callSignal?: AbortSignal): Promise<string> => {
      const active = callSignal ?? signal;
      if (active?.aborted) throw abortError();

      const result = await withTimeout(
        page.evaluate(async (target: string): Promise<PageFetchResult> => {
          const res = await fetch(target, { credentials: 'include' });
          const body = await res.text();
          return {
            ok: res.ok,
            status: res.status,
            contentType: res.headers.get('content-type') ?? '',
            body,
          };
        }, url),
        PAGE_FETCH_TIMEOUT_MS,
        url,
      );

      if (!result.ok) {
        throw new Error(`browser fetch ${url} returned ${result.status}`);
      }
      if (!result.contentType.toLowerCase().includes('application/json')) {
        throw new Error(`browser fetch ${url} returned content-type ${result.contentType}, expected application/json`);
      }
      return result.body;
    };

    return { fetchJsonText, close };
  } catch (err) {
    await close();
    throw err;
  }
}
