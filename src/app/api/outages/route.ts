import { NextRequest, NextResponse } from 'next/server';

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

import { getCachedGeminiOutages } from '@/lib/cache/outages';
import { outageFixtures } from '@/lib/ingestion/__fixtures__/outages';
import { sanitizeSourceError } from '@/lib/schemas/source-health';

export const maxDuration = 300;

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '',
});

// Generous for cached reads, but stops a caller from looping the public route (and its slow cold
// cache paths) without limit.
const limiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(60, '1 m'),
  prefix: 'tubigwatch:outages',
});

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || request.headers.get('x-real-ip') || 'unknown';
}

async function rateLimitError(request: NextRequest): Promise<NextResponse | null> {
  try {
    const limited = await limiter.limit(clientIp(request));
    if (limited.success) return null;

    const retryAfter = Number.isFinite(limited.reset)
      ? Math.max(1, Math.ceil((limited.reset - Date.now()) / 1000))
      : 60;

    return NextResponse.json(
      { error: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(retryAfter) } },
    );
  } catch (error) {
    console.warn('Outages rate limiter unavailable, failing open:', error);
    return null;
  }
}

const WINDOWS_PATH_RE = /[A-Za-z]:\\[^\s"'<>|]+/g;
const UNIX_PATH_RE = /\/(?:home|Users|usr|var|opt|tmp|root|private|mnt|srv|etc|app|workspace|vercel|builds)(?:\/[^\s"'<>|);,]+)*/g;

/**
 * Public API errors can come from browser or process failures that include absolute paths
 * (for example Playwright's `/home/<user>/.cache/...` or `C:\Users\...`). Remove those paths and
 * keep the rest of the message readable.
 */
function sanitizePublicSourceError(message: string): string {
  const redacted = message
    .replace(WINDOWS_PATH_RE, '[redacted-path]')
    .replace(UNIX_PATH_RE, '[redacted-path]');
  return sanitizeSourceError(redacted);
}

/***
 * Contract the UI will consume (do not change without the UI tasks):
 *
 *   GET /api/outages
 *     → { outages: Outage[], freshness: 'fresh'|'stale'|'unavailable',
 *          fetchedAt: string (ISO 8601), sourceErrors: string[]|string,
 *          truncated: boolean }
 *     Reads the cached Redis snapshot (same as `/`). Never runs a live scrape.
 *
 *   GET /api/outages?source=fixtures
 *     → same shape, but `outages` = the in-repo `outageFixtures[]`, `freshness` = 'fresh',
 *       `sourceErrors` = ['fixtures mode — not live data'].
 *
 *   GET /api/outages?source=gemini
 *     → alias for the cached Redis snapshot, kept for older callers.
 *
 * `fetchedAt` is set at response-construction time (the moment we served the cached value), NOT the
 * moment the source was scraped. A future task can surface the scraped `fetchedAt` from inside the
 * cache's result, but this route does not fabricate one.
 *
 * Cache-Control is no-store on the snapshot paths so a local sync becomes visible on the next
 * request instead of being held by a CDN or data cache. Pass 9C removed the unstable_cache wrapper
 * from the Redis read for the same reason.
 */
export async function GET(request: NextRequest) {
  const rateLimited = await rateLimitError(request);
  if (rateLimited) return rateLimited;

  const { searchParams } = new URL(request.url);

  // -- fixtures mode (for Playwright tests + local dev, not for production reads) --
  if (searchParams.has('source') && searchParams.get('source') === 'fixtures') {
    return NextResponse.json(
      {
        outages: outageFixtures,
        freshness: 'fresh' as const,
        fetchedAt: new Date().toISOString(),
        sourceErrors: ['fixtures mode — not live data'],
        truncated: false,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=1800',
        },
      },
    );
  }

  // -- cached Redis snapshot: default and ?source=gemini alias --
  const gemini = await getCachedGeminiOutages();
  const sourceErrors = gemini.errors.map(sanitizePublicSourceError);

  return NextResponse.json(
    {
      outages: gemini.outages,
      freshness: sourceErrors.length > 0 ? ('stale' as const) : ('fresh' as const),
      fetchedAt: new Date().toISOString(),
      sourceErrors,
      truncated: false,
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    },
  );
}
