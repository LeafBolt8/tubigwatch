import { pathToFileURL } from 'node:url';

import { Redis } from '@upstash/redis';

import { archiveOutages } from '../src/lib/cache/history';
import { mergeSingleSourceSync, mergeSnapshot } from '../src/lib/ingestion/merge-snapshot';
import type { PreviousSnapshot, SourceInput } from '../src/lib/ingestion/merge-snapshot';
import { fetchMayniladGeminiFallback } from '../src/lib/ingestion/gemini';
import { fetchMayniladOutages } from '../src/lib/ingestion/maynilad';
import { fetchManilaWaterOutages } from '../src/lib/ingestion/manila-water';
import { notifyNewOutages } from '../src/lib/push/notify';
import type { ConcessionaireHealth } from '../src/lib/schemas/source-health';

const SNAPSHOT_KEY = 'last-known-good-outages';

/** Built on use, so importing this module (as a test does) never opens a client. */
function createRedis(): Redis {
  return new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL || '',
    token: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  });
}

type StoredSnapshot = PreviousSnapshot;

/** Which concessionaire a run reads. `all` is the original behaviour: both sources, one snapshot. */
export type ScrapeSource = 'maynilad' | 'manila-water' | 'all';

export type ScrapeSelection = { maynilad: boolean; manilaWater: boolean };

const SOURCE_VALUES: readonly ScrapeSource[] = ['manila-water', 'maynilad', 'all'];
const SOURCE_FLAG = '--source=';
const USAGE =
  'Usage: npx tsx scripts/scrape.ts [--source=<manila-water|maynilad|all>]\n' +
  '       or SCRAPE_SOURCES=<manila-water|maynilad|all> npx tsx scripts/scrape.ts';

function readSourceValue(raw: string, origin: string): ScrapeSource {
  const value = raw.trim();
  const match = SOURCE_VALUES.find((candidate) => candidate === value);
  if (match !== undefined) return match;
  throw new Error(
    `Unknown ${origin} "${raw}". Use one of: ${SOURCE_VALUES.join(', ')}.\n${USAGE}`,
  );
}

/**
 * Reads the source to scrape. `--source` wins over `SCRAPE_SOURCES`; with neither, both sources are
 * read, exactly like every run before this option existed. An unknown value fails here, before any
 * network call, so a typo can never look like a quiet day.
 */
export function parseScrapeSource(
  argv: readonly string[],
  envSource: string | undefined,
): ScrapeSource {
  let flag: string | null = null;

  for (const arg of argv) {
    if (arg.startsWith(SOURCE_FLAG)) {
      flag = arg.slice(SOURCE_FLAG.length);
      continue;
    }
    throw new Error(`Unknown option "${arg}".\n${USAGE}`);
  }

  if (flag !== null) return readSourceValue(flag, '--source value');

  if (envSource !== undefined && envSource.trim() !== '') {
    return readSourceValue(envSource, 'SCRAPE_SOURCES');
  }

  return 'all';
}

export function selectSources(source: ScrapeSource): ScrapeSelection {
  return { maynilad: source !== 'manila-water', manilaWater: source !== 'maynilad' };
}

function healthDetail(health: ConcessionaireHealth): string {
  return [
    `${health.outageCount} outage(s)`,
    health.truncated ? 'truncated' : null,
    health.preservedStale ? 'carried forward from the last good snapshot' : null,
    health.fallbackUsed ? 'search-grounded fallback' : null,
    health.error ?? null,
  ]
    .filter(Boolean)
    .join('; ');
}

function logHealth(sourceStatus: Record<string, ConcessionaireHealth>): void {
  for (const [source, health] of Object.entries(sourceStatus)) {
    console.warn(`${source}: ${health.status} — ${healthDetail(health)}`);
  }
}

async function fetchMayniladInput(): Promise<SourceInput> {
  // Each source is fetched and assessed on its own. A source error is data for the merger, not a
  // reason to drop the source's last confirmed rows (see merge-snapshot.ts).
  let mayniladInput: SourceInput;
  try {
    const res = await fetchMayniladOutages({ timeoutMs: 500000 }); // Allow 8 minutes
    mayniladInput = {
      outages: res.outages,
      sourceErrors: res.sourceErrors,
      truncated: res.truncated,
    };
  } catch (e) {
    mayniladInput = {
      outages: [],
      sourceErrors: [e instanceof Error ? e.message : String(e)],
      failed: true,
    };
  }

  // Last resort, and only when the official feed gave us nothing: a blocked or failed direct read
  // must not look like a quiet day. Gemini runs here and nowhere else — never on a Vercel render.
  const directMayniladFailed =
    mayniladInput.outages.length === 0 &&
    (mayniladInput.sourceErrors.length > 0 || mayniladInput.failed === true);

  if (directMayniladFailed) {
    const fallback = await fetchMayniladGeminiFallback();

    for (const issue of fallback.validationIssues) {
      console.warn(`Gemini fallback: ${issue}`);
    }

    if (fallback.outages.length > 0) {
      mayniladInput = {
        outages: fallback.outages,
        sourceErrors: [
          'Direct Maynilad feed unavailable (WAF/403); showing search-grounded advisories.',
        ],
        truncated: false,
        fallbackUsed: true,
      };
      console.warn(`Gemini fallback: ${fallback.outages.length} search-grounded Maynilad outage(s).`);
    } else {
      console.warn(
        `Gemini fallback returned no usable rows. ${fallback.sourceErrors.join('; ') || 'no row passed validation.'}`,
      );
    }
  }

  return mayniladInput;
}

async function fetchManilaWaterInput(): Promise<SourceInput> {
  try {
    const res = await fetchManilaWaterOutages();
    return { outages: res.outages, sourceErrors: res.sourceErrors };
  } catch (e) {
    return {
      outages: [],
      sourceErrors: [e instanceof Error ? e.message : String(e)],
      failed: true,
    };
  }
}

/**
 * One source only. `mergeSingleSourceSync` replaces that source's rows and keeps the other source's
 * rows and stored health exactly as they are, so a cloud run that cannot reach Maynilad (Cloudflare
 * blocks datacenter IPs) can never reset the health a local `npm run sync:maynilad` just recorded.
 */
async function runSingleSource(
  concessionaire: 'maynilad' | 'manila-water',
  fresh: SourceInput,
  previousSnapshot: StoredSnapshot | null,
  nowMs: number,
): Promise<void> {
  const redis = createRedis();
  const merged = mergeSingleSourceSync({ concessionaire, fresh, previousSnapshot, nowMs });

  logHealth(merged.sourceStatus);

  if (!merged.shouldWrite) {
    console.error(
      `FAILED: ${concessionaire} returned nothing usable. Snapshot left untouched so ${concessionaire === 'maynilad' ? 'Manila Water' : 'Maynilad'} is preserved.`,
    );
    process.exit(1);
  }

  await redis.set(SNAPSHOT_KEY, {
    outages: merged.outages,
    timestamp: nowMs,
    sourceStatus: merged.sourceStatus,
  });
  console.warn(`SUCCESS: Saved ${merged.outages.length} outages to Redis.`);
  await archiveOutages(fresh.outages);

  try {
    await notifyNewOutages(merged.newOutages);
  } catch (error) {
    console.error('Push notification pass failed; the snapshot was still saved.', error);
  }
}

async function main() {
  const source = parseScrapeSource(process.argv.slice(2), process.env.SCRAPE_SOURCES);
  const selection = selectSources(source);
  console.warn(`Starting GitHub Action scrape (source: ${source})...`);

  const nowMs = Date.now();
  const redis = createRedis();

  const mayniladInput = selection.maynilad ? await fetchMayniladInput() : null;
  const manilaWaterInput = selection.manilaWater ? await fetchManilaWaterInput() : null;

  // Diff against the snapshot we are about to replace. A missing previous snapshot means this is
  // the first observation, not a page of new outages, so subscriptions stay quiet on a cold start.
  let previousSnapshot: StoredSnapshot | null = null;
  try {
    previousSnapshot = await redis.get<StoredSnapshot>(SNAPSHOT_KEY);
  } catch (error) {
    console.error('Could not read the previous snapshot for push matching.', error);
  }

  if (mayniladInput === null && manilaWaterInput !== null) {
    await runSingleSource('manila-water', manilaWaterInput, previousSnapshot, nowMs);
    return;
  }
  if (manilaWaterInput === null && mayniladInput !== null) {
    await runSingleSource('maynilad', mayniladInput, previousSnapshot, nowMs);
    return;
  }
  if (mayniladInput === null || manilaWaterInput === null) {
    // Only reachable if `selectSources` ever returns nothing, which the parser rules out.
    console.error('No source was selected; nothing was scraped.');
    process.exit(1);
  }

  const result = mergeSnapshot({
    maynilad: mayniladInput,
    manilaWater: manilaWaterInput,
    previousSnapshot,
    nowMs,
  });

  logHealth(result.sourceStatus);

  if (result.shouldWrite) {
    await redis.set(SNAPSHOT_KEY, {
      outages: result.outages,
      timestamp: nowMs,
      sourceStatus: result.sourceStatus,
    });
    console.warn(`SUCCESS: Saved ${result.outages.length} outages to Redis.`);
    await archiveOutages(result.mergedRaw);

    try {
      await notifyNewOutages(result.newOutages);
    } catch (error) {
      console.error('Push notification pass failed; the snapshot was still saved.', error);
    }
  } else {
    console.error('FAILED: Every source failed and nothing could be carried forward. Cache not updated.');
    process.exit(1);
  }
}

// Run only when invoked as a script, so the parser above can be imported by a test.
const invokedPath = process.argv[1] === undefined ? '' : pathToFileURL(process.argv[1]).href;
if (import.meta.url === invokedPath) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
