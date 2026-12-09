import { describe, expect, it } from 'vitest';

import { fetchMayniladGeminiFallback } from '@/lib/ingestion/gemini';

const NOW = new Date('2026-12-09T04:00:00Z');
const NOW_FN = () => NOW;

/** One grounded row in the shape the Raw schema expects. Overrides let a test spoil one field. */
function rawRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    concessionaire: 'maynilad',
    status: 'scheduled',
    reason: 'Network Repair Activity',
    startsAt: '2026-12-09T22:00:00+08:00',
    endsAt: '2026-12-10T06:00:00+08:00',
    affectedAreas: [
      {
        barangays: [{ name: 'Holy Spirit', city: 'Quezon City', province: 'Metro Manila' }],
      },
    ],
    confidence: 'official',
    sourceUrl: 'https://www.mayniladwater.com.ph/service-advisories-2/',
    ...overrides,
  };
}

function respond(payload: unknown) {
  return async () => ({ text: JSON.stringify(payload) });
}

describe('fetchMayniladGeminiFallback', () => {
  it('skips cleanly when no API key is configured', async () => {
    let called = false;
    const result = await fetchMayniladGeminiFallback({
      apiKey: '',
      client: async () => {
        called = true;
        return { text: '{}' };
      },
    });

    expect(called).toBe(false);
    expect(result.outages).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.sourceErrors).toHaveLength(1);
    expect(result.sourceErrors[0]).toContain('GEMINI_API_KEY not configured');
  });

  it('keeps only current, well-formed Maynilad rows and tags them inferred', async () => {
    const payload = {
      outages: [
        rawRow(),
        rawRow({
          reason: 'Line Maintenance',
          affectedAreas: [
            { barangays: [{ name: 'Bucandala IV', city: 'Imus', province: 'Cavite' }] },
          ],
        }),
        // Malformed: no start time.
        rawRow({ startsAt: '' }),
        // Expired: the window closed before this run.
        rawRow({ startsAt: '2026-11-30T22:00:00+08:00', endsAt: '2026-12-01T06:00:00+08:00' }),
        // Another concessionaire: never accepted here.
        rawRow({
          concessionaire: 'manila-water',
          affectedAreas: [
            { barangays: [{ name: 'Poblacion', city: 'Makati', province: 'Metro Manila' }] },
          ],
        }),
      ],
    };

    const result = await fetchMayniladGeminiFallback({
      apiKey: 'test-key',
      now: NOW_FN,
      client: respond(payload),
    });

    expect(result.usedFallback).toBe(true);
    expect(result.sourceErrors).toEqual([]);
    expect(result.outages).toHaveLength(2);
    for (const outage of result.outages) {
      expect(outage.concessionaire).toBe('maynilad');
      expect(outage.confidence).toBe('inferred');
      expect(outage.id.startsWith('maynilad-gemini-')).toBe(true);
      expect(outage.source.url).toBe('https://www.mayniladwater.com.ph/service-advisories-2/');
    }
    expect(result.outages.map((o) => o.city).sort()).toEqual(['Imus', 'Quezon City']);
    expect(result.outages.find((o) => o.city === 'Imus')?.affectedAreas[0]?.barangays[0]?.province).toBe(
      'Cavite',
    );
    expect(result.validationIssues).toHaveLength(3);
    expect(result.validationIssues.join(' ')).not.toContain('Poblacion');
  });

  it('generates the same ids for the same grounded rows on a second run', async () => {
    const payload = { outages: [rawRow(), rawRow({ reason: 'Line Maintenance' })] };

    const first = await fetchMayniladGeminiFallback({
      apiKey: 'test-key',
      now: NOW_FN,
      client: respond(payload),
    });
    const second = await fetchMayniladGeminiFallback({
      apiKey: 'test-key',
      now: NOW_FN,
      client: respond(payload),
    });

    expect(first.outages.map((o) => o.id)).toEqual(second.outages.map((o) => o.id));
  });

  it('degrades without throwing when the provider call fails, and redacts the key', async () => {
    const result = await fetchMayniladGeminiFallback({
      apiKey: 'test-key-SECRET',
      now: NOW_FN,
      client: async () => {
        throw new Error('401 unauthorized for test-key-SECRET');
      },
    });

    expect(result.outages).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.sourceErrors).toHaveLength(1);
    expect(result.sourceErrors[0]).toContain('Gemini fallback request failed');
    expect(result.sourceErrors[0]).not.toContain('test-key-SECRET');
  });

  it('degrades without throwing when the model answers with prose', async () => {
    const result = await fetchMayniladGeminiFallback({
      apiKey: 'test-key',
      now: NOW_FN,
      client: async () => ({ text: 'I could not find any Maynilad advisories today.' }),
    });

    expect(result.outages).toEqual([]);
    expect(result.usedFallback).toBe(false);
    expect(result.sourceErrors).toHaveLength(1);
    expect(result.sourceErrors[0]).toContain('invalid JSON');
  });

  it('accepts a fenced JSON block from the model', async () => {
    const fenced = '```json\n' + JSON.stringify({ outages: [rawRow()] }) + '\n```';
    const result = await fetchMayniladGeminiFallback({
      apiKey: 'test-key',
      now: NOW_FN,
      client: async () => ({ text: fenced }),
    });

    expect(result.usedFallback).toBe(true);
    expect(result.outages).toHaveLength(1);
  });
});
