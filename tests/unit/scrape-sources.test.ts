import { describe, expect, it } from 'vitest';

import { parseScrapeSource, selectSources } from '../../scripts/scrape';
import { mergeSingleSourceSync } from '@/lib/ingestion/merge-snapshot';
import type { Outage } from '@/lib/schemas/outage';

const NOW = new Date('2026-12-12T12:00:00Z').getTime();
const HOUR = 60 * 60 * 1000;

function makeOutage(id: string, concessionaire: Outage['concessionaire']): Outage {
  return {
    id,
    concessionaire,
    status: 'active',
    reason: 'Water Service Interruption',
    startsAt: new Date('2026-12-12T06:00:00Z'),
    endsAt: new Date('2026-12-12T18:00:00Z'),
    affectedAreas: [
      {
        barangays: [{ name: 'Barangay Not In Map', city: 'Quezon City', province: 'Metro Manila' }],
        streets: [],
        notes: '',
      },
    ],
    source: { url: 'https://example.com/advisories', fetchedAt: new Date('2026-12-12T06:00:00Z') },
    confidence: 'official' as const,
  };
}

describe('scrape source selection', () => {
  it('scrapes both sources when neither a flag nor an env var is given', () => {
    expect(parseScrapeSource([], undefined)).toBe('all');
    expect(selectSources('all')).toEqual({ maynilad: true, manilaWater: true });
  });

  it('selects Manila Water only for --source=manila-water', () => {
    expect(parseScrapeSource(['--source=manila-water'], undefined)).toBe('manila-water');
    expect(selectSources('manila-water')).toEqual({ maynilad: false, manilaWater: true });
  });

  it('selects Maynilad only for --source=maynilad', () => {
    expect(parseScrapeSource(['--source=maynilad'], undefined)).toBe('maynilad');
    expect(selectSources('maynilad')).toEqual({ maynilad: true, manilaWater: false });
  });

  it('reads SCRAPE_SOURCES when no flag is given', () => {
    expect(parseScrapeSource([], 'manila-water')).toBe('manila-water');
  });

  it('lets --source win over SCRAPE_SOURCES', () => {
    expect(parseScrapeSource(['--source=all'], 'maynilad')).toBe('all');
    expect(parseScrapeSource(['--source=manila-water'], 'maynilad')).toBe('manila-water');
  });

  it('rejects an unknown --source before any network call', () => {
    expect(() => parseScrapeSource(['--source=manila', '--source=manila'], undefined)).toThrow(
      /--source/,
    );
    expect(() => parseScrapeSource(['--source=both'], undefined)).toThrow(/manila-water/);
  });

  it('rejects an unknown SCRAPE_SOURCES value', () => {
    expect(() => parseScrapeSource([], 'both')).toThrow(/SCRAPE_SOURCES/);
  });
});

describe('mergeSingleSourceSync for a manila-water-only run', () => {
  const mayniladHealth = {
    status: 'ok' as const,
    outageCount: 1,
    lastSuccessAt: NOW - 2 * HOUR,
    lastAttemptAt: NOW - 2 * HOUR,
    preservedStale: false,
  };

  const previousSnapshot = {
    outages: [makeOutage('maynilad-local-1', 'maynilad'), makeOutage('mw-old-1', 'manila-water')],
    timestamp: NOW - HOUR,
    sourceStatus: {
      maynilad: mayniladHealth,
      manila_water: {
        status: 'degraded' as const,
        outageCount: 1,
        lastSuccessAt: NOW - 3 * HOUR,
        lastAttemptAt: NOW - 3 * HOUR,
        preservedStale: true,
        error: 'timeout',
      },
    },
  };

  it('refreshes only Manila Water and leaves the locally synced Maynilad state untouched', () => {
    const result = mergeSingleSourceSync({
      concessionaire: 'manila-water',
      fresh: { outages: [makeOutage('mw-new-1', 'manila-water')], sourceErrors: [] },
      previousSnapshot,
      nowMs: NOW,
    });

    expect(result.shouldWrite).toBe(true);
    // The local Maynilad sync said "ok": a blocked cloud Manila Water pass must not reset it.
    expect(result.sourceStatus.maynilad).toEqual(mayniladHealth);
    expect(result.sourceStatus.manila_water.status).toBe('ok');
    expect(result.sourceStatus.manila_water.lastSuccessAt).toBe(NOW);

    expect(result.outages.some((o) => o.id.startsWith('maynilad-local-1'))).toBe(true);
    expect(result.outages.some((o) => o.id.startsWith('mw-old-1'))).toBe(false);
    expect(result.outages.some((o) => o.id.startsWith('mw-new-1'))).toBe(true);
    expect(result.newOutages.map((o) => o.id)).toContain('mw-new-1-quezon-city');
  });

  it('writes nothing when the Manila Water run fails, so the snapshot keeps both sources', () => {
    const result = mergeSingleSourceSync({
      concessionaire: 'manila-water',
      fresh: { outages: [], sourceErrors: ['HTTP 500 on page 1'] },
      previousSnapshot,
      nowMs: NOW,
    });

    expect(result.shouldWrite).toBe(false);
    expect(result.sourceStatus).toEqual(previousSnapshot.sourceStatus);
    expect(result.outages.map((o) => o.id).sort()).toEqual(
      previousSnapshot.outages.map((o) => o.id).sort(),
    );
    expect(result.newOutages).toEqual([]);
  });
});
