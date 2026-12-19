import type { Metadata } from 'next';

import { getCachedGeminiOutages } from '@/lib/cache/outages';
import { outageFixtures } from '@/lib/ingestion/__fixtures__/outages';
import type { Outage } from '@/lib/schemas/outage';
import type { SourceHealthMap } from '@/lib/schemas/source-health';

import Link from 'next/link';

import { Suspense } from 'react';

import Dashboard from '@/components/dashboard';
import SiteHeader from '@/components/site-header';
import { PAGE_CONTAINER } from '@/components/site-shell';

const HOME_TITLE = 'Metro Manila Water Outage Tracker | TubigWatch';
const HOME_DESCRIPTION =
  'Track live Maynilad and Manila Water water service advisories across Metro Manila, including active and scheduled outages by city and barangay.';

export const metadata: Metadata = {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    url: '/',
    siteName: 'TubigWatch',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
  },
};

export const maxDuration = 300;
const DEV = process.env.NODE_ENV !== 'production';
// Fixed clock for fixtures mode, so tests and demo pages never read the wall clock during render.
const FIXTURES_REFERENCE_NOW_MS = Date.UTC(2026, 11, 10, 0, 0, 0);

type Mode = 'live' | 'fixtures';

type PageData = {
  mode: Mode;
  outages: Outage[];
  freshness: 'fresh' | 'stale' | 'unavailable';
  sourceErrors: Array<string>;
  truncated: boolean;
  sourceStatus?: SourceHealthMap;
  /** Stored snapshot time in ms, or null when this response carries fixtures instead. */
  snapshotAt: number | null;
  /** Server reference time in ms for per-source staleness evaluation. */
  referenceNowMs: number;
};



/**
 * Test-only health map for fixtures mode. Fixtures mode stores no snapshot, so the degraded and
 * unavailable banner states could not be seen in a browser at all. The timestamps are fixed so the
 * rendered text is the same on every run, and this value is only ever attached in fixtures mode.
 */
function fixtureSourceStatus(kind: 'degraded' | 'unavailable' | 'fallback'): SourceHealthMap {
  const lastAttemptAt = Date.UTC(2026, 11, 9, 2, 0, 0);
  const lastSuccessAt = Date.UTC(2026, 11, 8, 22, 0, 0);
  return {
    maynilad:
      kind === 'degraded'
        ? {
            status: 'degraded',
            outageCount: 0,
            lastSuccessAt,
            lastAttemptAt,
            preservedStale: true,
            error: 'browser fetch returned 403',
          }
        : kind === 'fallback'
          ? {
              status: 'degraded',
              outageCount: outageFixtures.length,
              lastSuccessAt: lastAttemptAt,
              lastAttemptAt,
              preservedStale: false,
              fallbackUsed: true,
              error: 'Direct Maynilad feed unavailable (WAF/403); showing search-grounded advisories.',
            }
          : {
              status: 'unavailable',
              outageCount: 0,
              lastSuccessAt,
              lastAttemptAt,
              error: 'browser fetch returned 403',
            },
    manila_water: {
      status: 'ok',
      outageCount: outageFixtures.length,
      lastSuccessAt: lastAttemptAt,
      lastAttemptAt,
    },
  };
}

function freshnessNote(freshness: PageData['freshness'], sourceErrors: Array<string>): string | null {
  if (freshness === 'fresh') return null;
  return sourceErrors.length > 0 ? sourceErrors.join('; ') : freshness;
}

export default async function HomePage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const sourceParam = typeof searchParams.source === 'string' ? searchParams.source : undefined;

  const isFixtures = sourceParam === 'fixtures';
  const healthParam = typeof searchParams.health === 'string' ? searchParams.health : undefined;
  const fixtureHealth =
    isFixtures && (healthParam === 'degraded' || healthParam === 'unavailable' || healthParam === 'fallback')
      ? fixtureSourceStatus(healthParam)
      : undefined;

  let pageData: PageData;
  if (isFixtures) {
    pageData = {
      mode: 'fixtures',
      outages: outageFixtures,
      freshness: 'fresh',
      sourceErrors: ['fixtures mode — not live data'],
      truncated: false,
      snapshotAt: null,
      referenceNowMs: FIXTURES_REFERENCE_NOW_MS,
      ...(fixtureHealth ? { sourceStatus: fixtureHealth } : {}),
    };
  } else if (DEV && process.env.GEMINI_API_KEY === undefined) {
    pageData = {
      mode: 'fixtures',
      outages: outageFixtures,
      freshness: 'fresh',
      sourceErrors: ['fixtures mode — not live data (dev fallback, no GEMINI_API_KEY)'],
      truncated: false,
      snapshotAt: null,
      referenceNowMs: FIXTURES_REFERENCE_NOW_MS,
    };
  } else {
    const gemini = await getCachedGeminiOutages();
    const sourceErrors: Array<string> = [];
    for (const err of gemini.errors) {
      sourceErrors.push(err);
    }
    pageData = {
      mode: 'live',
      outages: gemini.outages,
      freshness: sourceErrors.length > 0 ? 'stale' : 'fresh',
      sourceErrors,
      truncated: false,
      sourceStatus: gemini.sourceStatus,
      snapshotAt: gemini.fetchedAt,
      referenceNowMs: gemini.referenceNowMs,
    };
  }

  const { outages, freshness, sourceErrors, sourceStatus, snapshotAt, referenceNowMs } = pageData;

  const mayniladError = sourceErrors.find(
    (e) =>
      e.startsWith('maynilad:') ||
      e.startsWith('WARNING:') ||
      e.startsWith('Database connection failed.'),
  );
  const sourceLabel = isFixtures ? 'Source: Maynilad + Manila Water · Data mode: fixtures (not live)' : undefined;

  return (
    <main className={PAGE_CONTAINER}>
      <SiteHeader />

      {freshness !== 'fresh' && (
        <p className="mb-6 rounded border border-slate-300 bg-white px-4 py-3 text-zinc-900">
          Source unavailable: {freshnessNote(freshness, sourceErrors)}
        </p>
      )}

      {mayniladError && (
        <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-md my-4">
          <p className="font-bold">Data currently unavailable</p>
          <ul className="list-disc pl-5 mt-1 text-sm">
            <li>{mayniladError}</li>
          </ul>
        </div>
      )}

      <Suspense fallback={<p>Loading…</p>}>
        <Dashboard
          outages={outages}
          sourceErrors={sourceErrors}
          sourceLabel={sourceLabel}
          sourceStatus={sourceStatus}
          referenceNowMs={referenceNowMs}
          snapshotAt={snapshotAt}
          fixtures={isFixtures}
        />
      </Suspense>

      <footer className="mt-10 border-t border-slate-200 pt-6 text-sm text-zinc-500 text-center">
        <p className="mb-2">
          Unofficial aggregator. Always verify with{' '}
          <a
            href="https://www.mayniladwater.com.ph/service-advisories-2/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-blue-600"
          >
            Maynilad
          </a>{' '}
          or{' '}
          <a
            href="https://www.manilawater.com/customers/service-advisories"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-blue-600"
          >
            Manila Water
          </a>{' '}
          before relying on this data.
        </p>
        <div className="flex justify-center gap-4">
          <Link href="/privacy" className="hover:text-blue-600 transition-colors">
            Privacy Policy
          </Link>
          <span aria-hidden="true">&middot;</span>
          <a
            href="mailto:hello@tubigwatch.app"
            className="hover:text-blue-600 transition-colors"
          >
            Send Feedback
          </a>
        </div>
      </footer>
    </main>
  );
}
