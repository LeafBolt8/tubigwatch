/**
 * Local, zero-cost Maynilad sync.
 *
 * Maynilad's advisory data comes from the Service Advisories page DOM tables (Scheduled and
 * Emergency; Septic Tank Cleaning is excluded), with the old WP REST routes kept as a fallback.
 * Those routes answer 403 with a Cloudflare challenge to scripted callers. A person using their
 * own browser can clear that challenge once. This script opens a real, visible browser window,
 * waits for the challenge to leave the page, and reads the page through that window. It is the
 * free alternative to paying for a proxy or a CAPTCHA service.
 *
 * Safety rules:
 *   - `--dry-run` never writes to Redis and never sends a push.
 *   - A failed fetch never overwrites the stored snapshot: `mergeSingleSourceSync` returns
 *     `shouldWrite: false`, so a blocked run leaves the last good snapshot in place.
 *
 * The browser uses an isolated profile at `%LOCALAPPDATA%\TubigWatch\maynilad-profile` (or
 * `MAYNILAD_BROWSER_PROFILE_DIR`) so the Cloudflare clearance carries over between scheduled runs.
 * Pass `--ephemeral` (or set `MAYNILAD_BROWSER_EPHEMERAL=1`) to use a throwaway window instead.
 *
 * Usage:
 *   npm run sync:maynilad -- --dry-run
 *   npm run sync:maynilad
 *   npm run sync:maynilad -- --max-pages=2 --timeout-ms=120000
 *   npm run sync:maynilad -- --ephemeral --dry-run
 */

import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

import { Redis } from '@upstash/redis';

import { mergeSingleSourceSync } from '../src/lib/ingestion/merge-snapshot';
import type { PreviousSnapshot, SourceInput } from '../src/lib/ingestion/merge-snapshot';
import { fetchMayniladOutages } from '../src/lib/ingestion/maynilad';
import type { MayniladBrowserFactory, MayniladBrowserSession, MayniladFetchResult } from '../src/lib/ingestion/maynilad';
import {
  createPlaywrightMayniladSession,
  resolveMayniladProfileDir,
} from '../src/lib/ingestion/maynilad-browser';
import { notifyNewOutages } from '../src/lib/push/notify';
import type { Outage } from '../src/lib/schemas/outage';

const SNAPSHOT_KEY = 'last-known-good-outages';
const DEFAULT_CHALLENGE_TIMEOUT_MS = 90_000;
/** Time allowed for the scrape itself, after the challenge has been cleared. */
const SCRAPE_BUDGET_MS = 300_000;
const USAGE =
  'Usage: npm run sync:maynilad -- [--dry-run] [--ephemeral] [--max-pages=N] [--timeout-ms=N]';

type CliOptions = {
  dryRun: boolean;
  ephemeral: boolean;
  maxPages?: number;
  challengeTimeoutMs: number;
};

function readPositiveInt(raw: string, flag: string): number {
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${flag} needs a positive whole number, got "${raw}"`);
  }
  return value;
}

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    ephemeral: false,
    challengeTimeoutMs: DEFAULT_CHALLENGE_TIMEOUT_MS,
  };

  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (arg === '--ephemeral') {
      options.ephemeral = true;
      continue;
    }
    if (arg.startsWith('--max-pages=')) {
      options.maxPages = readPositiveInt(arg.slice('--max-pages='.length), '--max-pages');
      continue;
    }
    if (arg.startsWith('--timeout-ms=')) {
      options.challengeTimeoutMs = readPositiveInt(arg.slice('--timeout-ms='.length), '--timeout-ms');
      continue;
    }
    throw new Error(`Unknown option "${arg}".\n${USAGE}`);
  }

  return options;
}

/** Closes the browser window whether or not the fetch used it. Safe when opening failed. */
async function closeSession(promise: Promise<MayniladBrowserSession>): Promise<void> {
  try {
    const session = await promise;
    await session.close();
  } catch {
    console.warn('Browser window closed before the sync finished.');
  }
}

function countCities(result: MayniladFetchResult): { cities: number; barangays: number } {
  const cities = new Set<string>();
  const barangays = new Set<string>();

  for (const outage of result.outages) {
    if (outage.city) cities.add(outage.city);
    for (const area of outage.affectedAreas) {
      for (const barangay of area.barangays) {
        if (barangay.city) cities.add(barangay.city);
        barangays.add(barangay.name);
      }
    }
  }

  return { cities: cities.size, barangays: barangays.size };
}

function readRedisConfig(): { url: string; token: string } {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? '';

  if (url === '' || token === '') {
    throw new Error(
      'UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and KV_REST_API_TOKEN) must be set to update Redis. Use --dry-run to test without them.',
    );
  }

  return { url, token };
}

/**
 * Push parity for the local Maynilad sync: notify only after Redis was written, never in --dry-run,
 * and never let a push failure turn a successful sync into a failed run.
 */
export async function maybeNotifyNewOutages(
  newOutages: Outage[],
  dryRun: boolean,
  notify: (outages: Outage[]) => Promise<unknown> = notifyNewOutages,
): Promise<boolean> {
  if (dryRun) return false;
  try {
    await notify(newOutages);
    return true;
  } catch (error) {
    console.error('Push notification pass failed; the snapshot was still saved.', error);
    return false;
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));

  // Check Redis first: a missing config must fail in under a second, before a window opens.
  const redisConfig = options.dryRun ? null : readRedisConfig();
  const waitSeconds = Math.round(options.challengeTimeoutMs / 1000);

  console.warn(
    'Opening a browser window for Maynilad. If Cloudflare shows a verification checkbox, click it once and wait.',
  );
  console.warn(
    `Waiting up to ${waitSeconds}s for Maynilad JSON to load in the browser window...`,
  );
  if (options.dryRun) {
    console.warn('Dry run: Redis and Web Push are not touched.');
  }

  const profileDir = options.ephemeral
    ? null
    : resolveMayniladProfileDir(process.env, process.platform, homedir());
  if (profileDir === null) {
    console.warn('Browser profile: ephemeral window (nothing is saved).');
  } else {
    console.warn(`Browser profile: persistent at ${profileDir}.`);
  }

  // The window opens now and the transport reuses it, so the visible challenge is the one that
  // the fetch has to pass. A missing Edge/Chrome install falls back to Playwright's Chromium.
  const sessionPromise = createPlaywrightMayniladSession(undefined, {
    headless: false,
    challengeTimeoutMs: options.challengeTimeoutMs,
    channel: 'msedge',
    profileDir,
  });
  // Marked handled here; the factory below reports the failure through the fetch result.
  sessionPromise.catch(() => undefined);

  const browserFactory: MayniladBrowserFactory = () => sessionPromise;

  let result: MayniladFetchResult;
  try {
    result = await fetchMayniladOutages({
      browserFactory,
      timeoutMs: options.challengeTimeoutMs + SCRAPE_BUDGET_MS,
      ...(options.maxPages === undefined ? {} : { maxPages: options.maxPages }),
    });
  } finally {
    await closeSession(sessionPromise);
  }

  const { cities, barangays } = countCities(result);
  console.warn(
    `Maynilad fetch: ${result.outages.length} outage(s), ${cities} city/cities, ${barangays} barangay(s).`,
  );
  console.warn(
    `Freshness: ${result.freshness}. Source errors: ${result.sourceErrors.length === 0 ? 'none' : result.sourceErrors.join('; ')}.`,
  );

  const fresh: SourceInput = {
    outages: result.outages,
    sourceErrors: result.sourceErrors,
    truncated: result.truncated,
  };

  if (options.dryRun) {
    console.warn('Dry run complete. Nothing was written.');
    return;
  }

  if (redisConfig === null) {
    throw new Error('Redis credentials were not resolved; nothing was written.');
  }
  const nowMs = Date.now();
  const redis = new Redis(redisConfig);

  let previousSnapshot: PreviousSnapshot | null = null;
  try {
    previousSnapshot = await redis.get<PreviousSnapshot | null>(SNAPSHOT_KEY);
  } catch (error) {
    throw new Error(
      `Could not read ${SNAPSHOT_KEY} from Redis; nothing was written. ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const merged = mergeSingleSourceSync({
    concessionaire: 'maynilad',
    fresh,
    previousSnapshot,
    nowMs,
  });

  if (!merged.shouldWrite) {
    console.error(
      'Maynilad returned no usable rows, so the stored snapshot was left unchanged. No alert was sent.',
    );
    process.exitCode = 1;
    return;
  }

  await redis.set(SNAPSHOT_KEY, {
    outages: merged.outages,
    timestamp: nowMs,
    sourceStatus: merged.sourceStatus,
  });

  const mayniladCount = merged.outages.filter((outage) => outage.concessionaire === 'maynilad').length;
  const manilaWaterCount = merged.outages.length - mayniladCount;
  console.warn(
    `Maynilad synced: ${mayniladCount} outages; Manila Water preserved: ${manilaWaterCount} outages; Redis updated.`,
  );
  console.warn(`Maynilad health: ${merged.sourceStatus.maynilad.status}.`);

  await maybeNotifyNewOutages(merged.newOutages, false);
}

// Run only when invoked as a script, so the helper above can be imported by tests.
const invokedPath = process.argv[1] === undefined ? '' : pathToFileURL(process.argv[1]).href;
if (import.meta.url === invokedPath) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
