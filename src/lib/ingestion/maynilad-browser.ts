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
 * browser driver into its graph, and the unit tests inject a fake session and never load it. The
 * `type` imports below are erased at compile time.
 *
 * Live recon on 2026-12-09: from this network the challenge is not served as a solvable JavaScript
 * challenge (the REST index answers 200, every `/interruptions/*` route answers 403 and never
 * clears), and the public `/water-service-interruption/` URL now redirects to an old article with no
 * tables in the DOM. So there is no DOM-table fallback here: it would have nothing to read.
 *
 * Headed mode exists for a local run only. The homepage can be answered from cache without a
 * challenge, so it proves nothing: headed mode goes straight to the protected route and waits for
 * the JSON body itself to render, which is the only signal that this path was cleared.
 */

import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { posix, resolve, win32 } from 'node:path';

import type { BrowserContext, Page } from 'playwright';

import type { MayniladBrowserSession } from './maynilad';

const MAYNI_HOME = 'https://www.mayniladwater.com.ph/';
const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const VIEWPORT = { width: 1280, height: 900 };
const NAV_TIMEOUT_MS = 45_000;
/** Headless default: no one can solve a challenge, so a short wait is enough. */
const CHALLENGE_TIMEOUT_MS = 20_000;
/** Headed default: a person may need time to click a verifier, so the window stays open longer. */
const HEADED_CHALLENGE_TIMEOUT_MS = 90_000;
/** The protected route the headed window shows, so its own challenge can be cleared. */
const CHALLENGE_URL = 'https://www.mayniladwater.com.ph/wp-json/interruptions/emergency';
const CHALLENGE_POLL_MS = 1_000;
const PAGE_FETCH_TIMEOUT_MS = 60_000;
/** Cloudflare's interstitial title. Compared with `includes`, not a regex: no input to backtrack on. */
const CHALLENGE_TITLE = 'just a moment';
/** Cloudflare's own page markers, checked before any parse. */
const HTML_MARKERS = ['<html', '<!doctype'];
/** A page body is read up to this many characters before parsing, so a huge document is bounded. */
const MAX_BODY_CHARS = 200_000;
/** Headed mode: `--enable-automation` advertises a bot, so it is removed. */
const AUTOMATION_FLAG = '--enable-automation';
/** Headed mode: undo the `navigator.webdriver` tell as well. */
const AUTOMATION_CONTROLLED_FLAG = '--disable-blink-features=AutomationControlled';

export type MayniladBrowserChannel = 'msedge' | 'chrome';

export type MayniladBrowserSessionOptions = {
  /** Headed mode shows a real window so a person can clear a challenge once. Default true. */
  headless?: boolean;
  /** How long to wait for the challenge to leave the page. Defaults per mode. */
  challengeTimeoutMs?: number;
  /** A system browser to prefer over Playwright's bundled build. Falls back when absent. */
  channel?: MayniladBrowserChannel;
  /**
   * Profile directory for a persistent context. `null` forces an ephemeral browser. `undefined`
   * resolves from the environment through `resolveMayniladProfileDir`.
   */
  profileDir?: string | null;
};

const PROFILE_DIR_NAME = 'maynilad-profile';

/**
 * Resolves the isolated browser profile directory, or `null` for an ephemeral window. The default
 * lives outside the repo, under the OS user data area, so no profile files are ever committed and
 * the operator's own Edge/Chrome profile is never touched.
 */
export function resolveMayniladProfileDir(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform,
  homeDir: string = homedir(),
): string | null {
  if (env.MAYNILAD_BROWSER_EPHEMERAL === '1') return null;

  const override = (env.MAYNILAD_BROWSER_PROFILE_DIR ?? '').trim();
  if (override !== '') return resolve(override);

  if (platform === 'win32') {
    const localAppData = (env.LOCALAPPDATA ?? '').trim();
    if (localAppData !== '') {
      return win32.join(localAppData, 'TubigWatch', PROFILE_DIR_NAME);
    }
    return win32.join(homeDir, '.cache', 'tubigwatch', PROFILE_DIR_NAME);
  }

  return posix.join(homeDir, '.cache', 'tubigwatch', PROFILE_DIR_NAME);
}

function buildContextOptions(): {
  userAgent: string;
  viewport: { width: number; height: number };
  locale: string;
  timezoneId: string;
} {
  return {
    userAgent: DESKTOP_UA,
    viewport: VIEWPORT,
    locale: 'en-PH',
    timezoneId: 'Asia/Manila',
  };
}

export type HeadedLaunchOptions = {
  headless: false;
  ignoreDefaultArgs: string[];
  args: string[];
  channel?: MayniladBrowserChannel;
};

/**
 * Launch options for a visible window. Hiding the automation flag is the whole point: a WAF reads
 * it as "bot" and answers the challenge page before the person can do anything.
 */
export function buildHeadedLaunchOptions(channel?: MayniladBrowserChannel): HeadedLaunchOptions {
  return {
    headless: false,
    ignoreDefaultArgs: [AUTOMATION_FLAG],
    args: [AUTOMATION_CONTROLLED_FLAG],
    ...(channel === undefined ? {} : { channel }),
  };
}

/**
 * True only when the text is a JSON body, not a challenge page.
 *
 * Maynilad answers with a JSON-encoded string that holds an HTML table, so a string result counts.
 * HTML markers are rejected before parsing, so a challenge page never reaches `JSON.parse`.
 */
export function isValidMayniladJsonBody(text: string): boolean {
  const bounded = text.slice(0, MAX_BODY_CHARS).trim();
  if (bounded === '') return false;

  const lower = bounded.toLowerCase();
  if (HTML_MARKERS.some((marker) => lower.startsWith(marker))) return false;
  if (lower.includes(CHALLENGE_TITLE)) return false;

  try {
    const parsed: unknown = JSON.parse(bounded);
    if (typeof parsed === 'string') return true;
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
}

type PageFetchResult = {
  ok: boolean;
  status: number;
  contentType: string;
  body: string;
};

function abortError(): Error {
  return Object.assign(new Error('aborted'), { name: 'AbortError' });
}

/** True when a fetched HTML body is the Cloudflare interstitial, not the real page. */
function isChallengeHtml(body: string): boolean {
  const head = body.slice(0, 5000).toLowerCase();
  return head.includes(CHALLENGE_TITLE) || head.includes('cf-mitigated');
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
async function waitForClearance(page: Page, timeoutMs: number, signal?: AbortSignal): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let title = await page.title();
  while (title.toLowerCase().includes(CHALLENGE_TITLE) && Date.now() < deadline) {
    if (signal?.aborted) throw abortError();
    await page.waitForTimeout(CHALLENGE_POLL_MS);
    title = await page.title();
  }
  if (title.toLowerCase().includes(CHALLENGE_TITLE)) {
    throw new Error(`Cloudflare challenge did not clear within ${timeoutMs}ms`);
  }
}

/** Reads what the browser is showing. A page mid-navigation throws; that just means "not yet". */
async function readBodyText(page: Page): Promise<string> {
  try {
    return await page.evaluate(() => document.body?.innerText ?? '');
  } catch {
    return '';
  }
}

/**
 * Waits for the visible page to hold the endpoint's JSON. The window stays open the whole time, so
 * a person can click a verification box once and the poll picks the result up on a later tick.
 */
async function waitForJsonBody(page: Page, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let body = await readBodyText(page);

  while (!isValidMayniladJsonBody(body) && Date.now() < deadline) {
    if (signal?.aborted) throw abortError();
    await page.waitForTimeout(CHALLENGE_POLL_MS);
    body = await readBodyText(page);
  }

  if (!isValidMayniladJsonBody(body)) {
    throw new Error(`Maynilad JSON did not load within ${timeoutMs}ms; clear the browser check and run again`);
  }

  return body.trim();
}

type ChromiumLauncher = typeof import('playwright').chromium;

/** Channels to try in headed mode, in order, with duplicates removed. */
function headedChannels(preferred?: MayniladBrowserChannel): MayniladBrowserChannel[] {
  const wanted: Array<MayniladBrowserChannel | undefined> = [preferred, 'chrome', 'msedge'];
  const result: MayniladBrowserChannel[] = [];
  for (const channel of wanted) {
    if (channel !== undefined && !result.includes(channel)) result.push(channel);
  }
  return result;
}

/**
 * Headless keeps the plain bundled browser, exactly as before. Headed tries the requested channel,
 * then Chrome, then Edge, then the bundled build: a missing install is a warning, never a failure.
 */
async function launchBrowser(
  launcher: ChromiumLauncher,
  options: MayniladBrowserSessionOptions,
): Promise<Awaited<ReturnType<ChromiumLauncher['launch']>>> {
  const headless = options.headless ?? true;

  if (headless) {
    return launcher.launch({ headless: true });
  }

  for (const channel of headedChannels(options.channel)) {
    try {
      return await launcher.launch(buildHeadedLaunchOptions(channel));
    } catch {
      console.warn(`Browser channel ${channel} is not installed; trying the next option.`);
    }
  }

  return launcher.launch(buildHeadedLaunchOptions());
}

/**
 * True when Playwright refused a persistent context because the profile is already in use, so the
 * caller can fall back to an ephemeral window and the scheduled run still finishes.
 */
function isProfileLockError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /ProcessSingleton|SingletonLock|singleton|already (open|running|in use)|in use|locked/i.test(
    message,
  );
}

/**
 * Tries the saved profile first. A lock or missing channel returns `null` so the caller can launch an
 * ephemeral browser. Exactly one warning is logged when the fallback happens.
 */
async function tryLaunchPersistent(
  launcher: ChromiumLauncher,
  profileDir: string,
  options: MayniladBrowserSessionOptions,
): Promise<BrowserContext | null> {
  mkdirSync(profileDir, { recursive: true });
  const headless = options.headless ?? true;
  const contextOptions = buildContextOptions();
  const lockedWarning =
    'Maynilad browser profile is locked or in use; using an ephemeral browser window instead.';

  if (headless) {
    try {
      return await launcher.launchPersistentContext(profileDir, {
        headless: true,
        ...contextOptions,
      });
    } catch (error) {
      console.warn(
        isProfileLockError(error)
          ? lockedWarning
          : 'Persistent Maynilad browser could not start; using an ephemeral browser window instead.',
      );
      return null;
    }
  }

  for (const channel of headedChannels(options.channel)) {
    try {
      return await launcher.launchPersistentContext(profileDir, {
        ...buildHeadedLaunchOptions(channel),
        ...contextOptions,
      });
    } catch (error) {
      if (isProfileLockError(error)) {
        console.warn(lockedWarning);
        return null;
      }
      console.warn(`Browser channel ${channel} is not installed; trying the next option.`);
    }
  }

  console.warn('Persistent Maynilad browser could not start; using an ephemeral browser window instead.');
  return null;
}

/**
 * Opens one Chromium page on Maynilad's origin and hands back a session whose `fetchJsonText` runs
 * the request inside that page. A saved profile directory is reused when available so the
 * Cloudflare clearance from an earlier run carries over. The context, page and browser are closed
 * by `close()`, which is safe to call twice and is also called when opening fails.
 */
export async function createPlaywrightMayniladSession(
  signal?: AbortSignal,
  opts: MayniladBrowserSessionOptions = {},
): Promise<MayniladBrowserSession> {
  const headless = opts.headless ?? true;
  const challengeTimeoutMs =
    opts.challengeTimeoutMs ?? (headless ? CHALLENGE_TIMEOUT_MS : HEADED_CHALLENGE_TIMEOUT_MS);
  const profileDir =
    opts.profileDir !== undefined
      ? opts.profileDir
      : resolveMayniladProfileDir(process.env, process.platform, homedir());

  let closed = false;
  let contextRef: BrowserContext | null = null;
  let browserRef: Awaited<ReturnType<ChromiumLauncher['launch']>> | null = null;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    const context = contextRef;
    const browser = browserRef;
    contextRef = null;
    browserRef = null;
    if (context) await context.close().catch(() => undefined);
    if (browser) await browser.close().catch(() => undefined);
  };

  try {
    const { chromium } = await import('playwright');
    let context: BrowserContext;
    const persistent = profileDir === null ? null : await tryLaunchPersistent(chromium, profileDir, opts);
    if (persistent !== null) {
      context = persistent;
      contextRef = context;
    } else {
      const browser = await launchBrowser(chromium, opts);
      browserRef = browser;
      context = await browser.newContext(buildContextOptions());
      contextRef = context;
    }
    const page = context.pages()[0] ?? (await context.newPage());

    /** The body of the first protected route, read during startup, so the first fetch is free. */
    let cachedEmergencyBody: string | null = null;

    if (headless) {
      await page.goto(MAYNI_HOME, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS });
      await waitForClearance(page, challengeTimeoutMs, signal);
    } else {
      // Never trust the homepage: it can be served from cache with no challenge at all. The
      // protected path is what must render its JSON, and the person must see that exact page.
      await page
        .goto(CHALLENGE_URL, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS })
        .catch(() => undefined);
      cachedEmergencyBody = await waitForJsonBody(page, challengeTimeoutMs, signal);
    }

    const fetchJsonText = async (url: string, callSignal?: AbortSignal): Promise<string> => {
      const active = callSignal ?? signal;
      if (active?.aborted) throw abortError();

      if (!headless && url === CHALLENGE_URL && cachedEmergencyBody !== null) {
        const cached = cachedEmergencyBody;
        cachedEmergencyBody = null;
        return cached;
      }

      let result: PageFetchResult | null = null;
      try {
        result = await withTimeout(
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
      } catch (error) {
        if (headless) throw error;
        console.warn(`In-page fetch failed for ${url}; showing the page instead.`);
      }

      if (result !== null) {
        const isJson = result.contentType.toLowerCase().includes('application/json');
        if (result.ok && isJson) return result.body;

        if (headless) {
          if (!result.ok) throw new Error(`browser fetch ${url} returned ${result.status}`);
          throw new Error(
            `browser fetch ${url} returned content-type ${result.contentType}, expected application/json`,
          );
        }
      }

      // Headed only: this path most likely carries its own challenge. Show it in the window, wait
      // for the JSON to render, and hand back what the browser actually received.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS }).catch(() => undefined);
      return waitForJsonBody(page, challengeTimeoutMs, active);
    };

    const fetchHtmlText = async (url: string, callSignal?: AbortSignal): Promise<string> => {
      const active = callSignal ?? signal;
      if (active?.aborted) throw abortError();

      let result: PageFetchResult | null = null;
      try {
        result = await withTimeout(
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
      } catch (error) {
        if (headless) throw error;
        console.warn(`In-page HTML fetch failed for ${url}; showing the page instead.`);
      }

      if (result !== null) {
        const isHtml = result.contentType.toLowerCase().includes('text/html');
        if (result.ok && isHtml && !isChallengeHtml(result.body)) return result.body;

        if (headless) {
          if (!result.ok) throw new Error(`browser fetch ${url} returned ${result.status}`);
          if (!isHtml) {
            throw new Error(
              `browser fetch ${url} returned content-type ${result.contentType}, expected text/html`,
            );
          }
          throw new Error(`browser fetch ${url} returned a challenge page`);
        }
      }

      // Headed only: show the page in the window, wait for the challenge to clear, then read it.
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT_MS }).catch(() => undefined);
      await waitForClearance(page, challengeTimeoutMs, active);
      return page.content();
    };

    return { fetchJsonText, fetchHtmlText, close };
  } catch (err) {
    await close();
    throw err;
  }
}
