import { describe, expect, it } from 'vitest';

import type { Outage } from '@/lib/schemas/outage';
import { MAX_CARRY_FORWARD_MS } from '@/lib/schemas/source-health';
import { mergeSingleSourceSync, mergeSnapshot } from '@/lib/ingestion/merge-snapshot';

const NOW = new Date('2026-12-09T12:00:00Z').getTime();
const HOUR = 60 * 60 * 1000;

function makeOutage(id: string, concessionaire: Outage['concessionaire']): Outage {
  return {
    id,
    concessionaire,
    status: 'active',
    reason: 'Water Service Interruption',
    startsAt: new Date('2026-12-09T06:00:00Z'),
    endsAt: new Date('2026-12-09T18:00:00Z'),
    affectedAreas: [
      {
        barangays: [{ name: 'Barangay Not In Map', city: 'Quezon City', province: 'Metro Manila' }],
        streets: [],
        notes: '',
      },
    ],
    source: { url: 'https://example.com/advisories', fetchedAt: new Date('2026-12-09T06:00:00Z') },
    confidence: 'official' as const,
  };
}

const blockedMaynilad = {
  outages: [] as Outage[],
  sourceErrors: ['emergency: https://www.mayniladwater.com.ph/wp-json/interruptions/emergency returned 403 Forbidden'],
};

const healthyManilaWater = {
  outages: [makeOutage('mw-1', 'manila-water')],
  sourceErrors: [] as string[],
};

describe('mergeSnapshot', () => {
  it('carries forward fresh Maynilad rows when Maynilad is blocked, without re-alerting them', () => {
    const previousSnapshot = {
      outages: [makeOutage('maynilad-old-1', 'maynilad')],
      timestamp: NOW - 2 * HOUR,
    };

    const result = mergeSnapshot({
      maynilad: blockedMaynilad,
      manilaWater: healthyManilaWater,
      previousSnapshot,
      nowMs: NOW,
    });

    expect(result.outages.some((o) => o.id.startsWith('maynilad-old-1'))).toBe(true);
    expect(result.sourceStatus.maynilad.status).toBe('degraded');
    expect(result.sourceStatus.maynilad.preservedStale).toBe(true);
    expect(result.sourceStatus.maynilad.lastSuccessAt).toBe(NOW - 2 * HOUR);
    expect(result.sourceStatus.maynilad.error).toContain('403');
    expect(result.sourceStatus.manila_water.status).toBe('ok');
    expect(result.shouldWrite).toBe(true);

    // The carried row was already published: only the genuinely new Manila Water row may alert.
    expect(result.newOutages.map((o) => o.id)).not.toContain('maynilad-old-1-quezon-city');
    expect(result.newOutages.some((o) => o.id.startsWith('mw-1'))).toBe(true);
  });

  it('drops Maynilad rows older than the carry-forward window and marks the source unavailable', () => {
    const previousSnapshot = {
      outages: [makeOutage('maynilad-expired-1', 'maynilad')],
      timestamp: NOW - (MAX_CARRY_FORWARD_MS + HOUR),
    };

    const result = mergeSnapshot({
      maynilad: blockedMaynilad,
      manilaWater: healthyManilaWater,
      previousSnapshot,
      nowMs: NOW,
    });

    expect(result.outages.some((o) => o.id.startsWith('maynilad-expired-1'))).toBe(false);
    expect(result.sourceStatus.maynilad.status).toBe('unavailable');
    expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
    expect(result.outages.some((o) => o.id.startsWith('mw-1'))).toBe(true);
    expect(result.shouldWrite).toBe(true);
  });

  it('treats a genuine empty answer with no errors as ok, not unavailable', () => {
    const result = mergeSnapshot({
      maynilad: { outages: [], sourceErrors: [] },
      manilaWater: healthyManilaWater,
      previousSnapshot: null,
      nowMs: NOW,
    });

    expect(result.sourceStatus.maynilad.status).toBe('ok');
    expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
    expect(result.sourceStatus.maynilad.lastSuccessAt).toBe(NOW);
    expect(result.sourceStatus.maynilad.error).toBeUndefined();
  });

  it('refuses to write when both sources fail and nothing can be carried forward', () => {
    const result = mergeSnapshot({
      maynilad: blockedMaynilad,
      manilaWater: { outages: [], sourceErrors: ['HTTP 500 on page 1'] },
      previousSnapshot: null,
      nowMs: NOW,
    });

    expect(result.outages).toEqual([]);
    expect(result.shouldWrite).toBe(false);
    expect(result.sourceStatus.maynilad.status).toBe('unavailable');
    expect(result.sourceStatus.manila_water.status).toBe('unavailable');
  });

  it('records a search-grounded Maynilad fallback as degraded, not as carried-forward data', () => {
    const result = mergeSnapshot({
      maynilad: {
        outages: [makeOutage('maynilad-gemini-1', 'maynilad'), makeOutage('maynilad-gemini-2', 'maynilad')],
        sourceErrors: ['Direct Maynilad feed unavailable (WAF/403); showing search-grounded advisories.'],
        fallbackUsed: true,
      },
      manilaWater: healthyManilaWater,
      previousSnapshot: null,
      nowMs: NOW,
    });

    expect(result.outages.filter((o) => o.concessionaire === 'maynilad')).toHaveLength(2);
    expect(result.sourceStatus.maynilad.status).toBe('degraded');
    expect(result.sourceStatus.maynilad.fallbackUsed).toBe(true);
    expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
    expect(result.sourceStatus.maynilad.lastSuccessAt).toBe(NOW);
    expect(result.sourceStatus.maynilad.error).toContain('search-grounded advisories');
    expect(result.sourceStatus.manila_water.fallbackUsed).toBeUndefined();
    expect(result.newOutages.filter((o) => o.concessionaire === 'maynilad')).toHaveLength(2);
    expect(result.shouldWrite).toBe(true);
  });

  it('marks a truncated read with rows as degraded and keeps the rows', () => {
    const result = mergeSnapshot({
      maynilad: {
        outages: [makeOutage('maynilad-part-1', 'maynilad')],
        sourceErrors: [],
        truncated: true,
      },
      manilaWater: healthyManilaWater,
      previousSnapshot: null,
      nowMs: NOW,
    });

    expect(result.sourceStatus.maynilad.status).toBe('degraded');
    expect(result.sourceStatus.maynilad.truncated).toBe(true);
    expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
    expect(result.outages.some((o) => o.id.startsWith('maynilad-part-1'))).toBe(true);
  });

  it('treats a source flagged as failed as unavailable even with stale rows attached', () => {
    const result = mergeSnapshot({
      maynilad: { outages: [], sourceErrors: [], failed: true },
      manilaWater: healthyManilaWater,
      previousSnapshot: null,
      nowMs: NOW,
    });

    expect(result.sourceStatus.maynilad.status).toBe('unavailable');
  });

  describe('mergeSingleSourceSync', () => {
    const previousHealth = {
      maynilad: {
        status: 'degraded' as const,
        outageCount: 1,
        lastSuccessAt: NOW - 2 * HOUR,
        lastAttemptAt: NOW - 2 * HOUR,
        preservedStale: true,
        error: 'blocked',
      },
      manila_water: {
        status: 'ok' as const,
        outageCount: 1,
        lastSuccessAt: NOW - HOUR,
        lastAttemptAt: NOW - HOUR,
        preservedStale: false,
      },
    };

    const previous = {
      outages: [makeOutage('maynilad-old-1', 'maynilad'), makeOutage('mw-prev-1', 'manila-water')],
      timestamp: NOW - HOUR,
      sourceStatus: previousHealth,
    };

    it('replaces only the Maynilad rows and keeps Manila Water and its health intact', () => {
      const result = mergeSingleSourceSync({
        concessionaire: 'maynilad',
        fresh: { outages: [makeOutage('maynilad-fresh-1', 'maynilad')], sourceErrors: [] },
        previousSnapshot: previous,
        nowMs: NOW,
      });

      expect(result.shouldWrite).toBe(true);
      expect(result.sourceStatus.maynilad.status).toBe('ok');
      expect(result.sourceStatus.maynilad.lastSuccessAt).toBe(NOW);
      expect(result.sourceStatus.maynilad.lastAttemptAt).toBe(NOW);
      expect(result.sourceStatus.maynilad.fallbackUsed).toBe(false);
      expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
      expect(result.sourceStatus.manila_water).toEqual(previousHealth.manila_water);

      expect(result.outages.some((o) => o.id.startsWith('maynilad-fresh-1'))).toBe(true);
      expect(result.outages.some((o) => o.id.startsWith('maynilad-old-1'))).toBe(false);
      expect(result.outages.some((o) => o.id.startsWith('mw-prev-1'))).toBe(true);
      expect(result.newOutages.map((o) => o.id)).toContain('maynilad-fresh-1-quezon-city');
      expect(result.newOutages.some((o) => o.id.startsWith('mw-prev-1'))).toBe(false);
    });

    it('refuses to write when the Maynilad sync failed, leaving the snapshot untouched', () => {
      const result = mergeSingleSourceSync({
        concessionaire: 'maynilad',
        fresh: {
          outages: [],
          sourceErrors: ['browser fetch returned 403'],
        },
        previousSnapshot: previous,
        nowMs: NOW,
      });

      expect(result.shouldWrite).toBe(false);
      expect(result.outages.map((o) => o.id).sort()).toEqual(previous.outages.map((o) => o.id).sort());
      expect(result.sourceStatus).toEqual(previousHealth);
      expect(result.newOutages).toEqual([]);
    });

    it('treats a clean 0-outage Maynilad sync as a success and clears its stale rows', () => {
      const result = mergeSingleSourceSync({
        concessionaire: 'maynilad',
        fresh: { outages: [], sourceErrors: [] },
        previousSnapshot: previous,
        nowMs: NOW,
      });

      expect(result.shouldWrite).toBe(true);
      expect(result.sourceStatus.maynilad.status).toBe('ok');
      expect(result.sourceStatus.maynilad.lastSuccessAt).toBe(NOW);
      expect(result.sourceStatus.maynilad.lastAttemptAt).toBe(NOW);
      expect(result.sourceStatus.maynilad.outageCount).toBe(0);
      expect(result.sourceStatus.maynilad.preservedStale).toBe(false);
      expect(result.sourceStatus.manila_water).toEqual(previousHealth.manila_water);

      expect(result.outages.some((o) => o.concessionaire === 'maynilad')).toBe(false);
      expect(result.outages.some((o) => o.id.startsWith('mw-prev-1'))).toBe(true);
      expect(result.newOutages).toEqual([]);
    });

    it('marks Manila Water unavailable when there is no previous snapshot', () => {
      const result = mergeSingleSourceSync({
        concessionaire: 'maynilad',
        fresh: { outages: [makeOutage('maynilad-fresh-2', 'maynilad')], sourceErrors: [] },
        previousSnapshot: null,
        nowMs: NOW,
      });

      expect(result.shouldWrite).toBe(true);
      expect(result.sourceStatus.maynilad.status).toBe('ok');
      expect(result.sourceStatus.manila_water.status).toBe('unavailable');
      expect(result.sourceStatus.manila_water.lastSuccessAt).toBeNull();
      expect(result.sourceStatus.manila_water.outageCount).toBe(0);
      expect(result.outages.map((o) => o.id)).toEqual(['maynilad-fresh-2-quezon-city']);
    });
  });

  it('keeps the merged rows idempotent under a second normalize pass', () => {
    const result = mergeSnapshot({
      maynilad: blockedMaynilad,
      manilaWater: healthyManilaWater,
      previousSnapshot: {
        outages: [makeOutage('maynilad-old-2', 'maynilad')],
        timestamp: NOW - HOUR,
      },
      nowMs: NOW,
    });

    const again = mergeSnapshot({
      maynilad: { outages: [], sourceErrors: ['403 Forbidden'] },
      manilaWater: { outages: result.outages.filter((o) => o.concessionaire === 'manila-water'), sourceErrors: [] },
      previousSnapshot: { outages: result.outages, timestamp: NOW, sourceStatus: result.sourceStatus },
      nowMs: NOW,
    });

    expect(again.outages.map((o) => o.id).sort()).toEqual(result.outages.map((o) => o.id).sort());
  });
});
