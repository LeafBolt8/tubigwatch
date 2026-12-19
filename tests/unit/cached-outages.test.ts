import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Outage } from '@/lib/schemas/outage';

const { redisGet, readManualOutages, cacheStore } = vi.hoisted(() => ({
  redisGet: vi.fn(),
  readManualOutages: vi.fn(),
  cacheStore: new Map<string, { value: unknown; expires: number }>(),
}));

// The real Data Cache keeps the wrapped result for the configured revalidate window and persists
// it as JSON (which turns Dates into strings). Mirror both behaviours so the reader is tested
// across the same boundary the live pages cross.
vi.mock('next/cache', () => ({
  unstable_cache:
    (
      fn: (...args: unknown[]) => unknown,
      keys: string[],
      opts?: { revalidate?: number },
    ) =>
    async (...args: unknown[]) => {
      const cacheKey = `${(keys ?? []).join(':')}:${JSON.stringify(args)}`;
      const now = Date.now();
      const hit = cacheStore.get(cacheKey);
      if (hit && hit.expires > now) return JSON.parse(JSON.stringify(hit.value));

      const fresh = await fn(...args);
      const cloned = JSON.parse(JSON.stringify(fresh));
      cacheStore.set(cacheKey, {
        value: cloned,
        expires: now + (opts?.revalidate ?? 0) * 1000,
      });
      return JSON.parse(JSON.stringify(cloned));
    },
}));
vi.mock('@upstash/redis', () => ({
  Redis: class {
    get = redisGet;
  },
}));
vi.mock('@/lib/cache/manual-outages', () => ({ readManualOutages }));

import { getCachedGeminiOutages } from '@/lib/cache/outages';

function makeOutage(id: string, barangay: string, city = 'Quezon City'): Outage {
  return {
    id,
    concessionaire: 'maynilad',
    status: 'active',
    reason: 'Network Repair Activity',
    startsAt: new Date('2026-10-15T22:00:00+08:00'),
    endsAt: new Date('2026-10-16T06:00:00+08:00'),
    affectedAreas: [
      {
        barangays: [{ name: barangay, city, province: 'Metro Manila' }],
        streets: [],
        notes: '',
      },
    ],
    source: { url: 'https://example.com/advisories', fetchedAt: new Date() },
    confidence: 'official' as const,
  };
}

describe('getCachedGeminiOutages (Redis snapshot)', () => {
  beforeEach(() => {
    redisGet.mockReset();
    readManualOutages.mockReset();
    cacheStore.clear();
  });

  it('serves a newly written Redis snapshot on the next call instead of a cached hour-old one', async () => {
    readManualOutages.mockResolvedValue([]);
    redisGet.mockResolvedValueOnce({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now(),
    });

    const first = await getCachedGeminiOutages();
    expect(first.outages).toHaveLength(1);

    redisGet.mockResolvedValueOnce({
      outages: [makeOutage('scraped-1', 'Holy Spirit'), makeOutage('scraped-2', 'Baesa')],
      timestamp: Date.now() + 1000,
    });

    const second = await getCachedGeminiOutages();
    expect(second.outages).toHaveLength(2);
  });

  it('merges manual override rows into the stored snapshot', async () => {
    redisGet.mockResolvedValue({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now(),
    });
    readManualOutages.mockResolvedValue([makeOutage('manual-1', 'Baesa')]);

    const result = await getCachedGeminiOutages();

    expect(result.outages.map((o) => o.id).sort()).toEqual([
      'manual-1-quezon-city',
      'scraped-1-quezon-city',
    ]);
    expect(result.errors).toEqual([]);
  });

  it('warns when the snapshot is older than 36 hours', async () => {
    redisGet.mockResolvedValue({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now() - 48 * 60 * 60 * 1000,
    });
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.errors[0]).toMatch(/^WARNING: Data is 4[78] hours old\./);
    expect(result.outages).toHaveLength(1);
  });

  it('restores Date objects from the JSON snapshot', async () => {
    // Redis returns the stored JSON, so timestamps arrive as strings even though the result type
    // promises Dates. The city and barangay pages call Date methods on them directly.
    redisGet.mockResolvedValue({
      outages: [JSON.parse(JSON.stringify(makeOutage('scraped-1', 'Holy Spirit')))],
      timestamp: Date.now(),
    });
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.outages[0]?.startsAt).toBeInstanceOf(Date);
    expect(result.outages[0]?.startsAt.toISOString()).toBe('2026-10-15T14:00:00.000Z');
    expect(result.outages[0]?.endsAt).toBeInstanceOf(Date);
    expect(result.outages[0]?.source.fetchedAt).toBeInstanceOf(Date);
  });

  it('keeps manual rows when no snapshot has been written yet', async () => {
    redisGet.mockResolvedValue(null);
    readManualOutages.mockResolvedValue([makeOutage('manual-1', 'Baesa')]);

    const result = await getCachedGeminiOutages();

    // This branch returns the manual rows as stored, without the city-normalisation pass.
    expect(result.outages.map((o) => o.id)).toEqual(['manual-1']);
    expect(result.errors[0]).toContain('No data available yet');
  });

  it('loads a legacy snapshot that has no sourceStatus', async () => {
    redisGet.mockResolvedValue({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now(),
    });
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.outages).toHaveLength(1);
    expect(result.sourceStatus).toBeUndefined();
    expect(result.errors).toEqual([]);
  });

  it('exposes the stored per-source health intact', async () => {
    const sourceStatus = {
      maynilad: {
        status: 'unavailable' as const,
        outageCount: 0,
        lastSuccessAt: null,
        lastAttemptAt: Date.now(),
        error: 'emergency: returned 403 Forbidden',
        preservedStale: false,
      },
      manila_water: {
        status: 'ok' as const,
        outageCount: 1,
        lastSuccessAt: Date.now(),
        lastAttemptAt: Date.now(),
        preservedStale: false,
      },
    };
    redisGet.mockResolvedValue({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now(),
      sourceStatus,
    });
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.sourceStatus?.maynilad.status).toBe('unavailable');
    expect(result.sourceStatus?.maynilad.error).toContain('403');
    expect(result.sourceStatus?.manila_water.status).toBe('ok');
  });

  it('ignores a malformed sourceStatus instead of failing the read', async () => {
    redisGet.mockResolvedValue({
      outages: [makeOutage('scraped-1', 'Holy Spirit')],
      timestamp: Date.now(),
      sourceStatus: { maynilad: { status: 'unknown-state' } },
    });
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.outages).toHaveLength(1);
    expect(result.sourceStatus).toBeUndefined();
  });

  it('reports a failed Redis read instead of an empty outage list', async () => {
    redisGet.mockRejectedValue(new Error('connection refused'));
    readManualOutages.mockResolvedValue([]);

    const result = await getCachedGeminiOutages();

    expect(result.outages).toEqual([]);
    expect(result.errors).toEqual(['Database connection failed.']);
  });
});
