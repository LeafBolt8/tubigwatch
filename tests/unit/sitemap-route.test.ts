import { beforeEach, describe, expect, test, vi } from 'vitest';

const { SITE, getLive, getHistorical } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://example.test';
  process.env.GEMINI_API_KEY = 'test-key';
  return {
    SITE: 'https://example.test',
    getLive: vi.fn(),
    getHistorical: vi.fn(),
  };
});

vi.mock('@/lib/cache/outages', () => ({
  getCachedGeminiOutages: getLive,
}));
vi.mock('@/lib/cache/history', () => ({
  getHistoricalOutages: getHistorical,
}));

import { outageFixtures } from '@/lib/ingestion/__fixtures__/outages';
import type { Outage } from '@/lib/schemas/outage';
import sitemap from '@/app/sitemap';

const SNAPSHOT_MS = Date.UTC(2026, 11, 10, 0, 0, 0);

describe('sitemap route', () => {
  beforeEach(() => {
    getLive.mockReset();
    getHistorical.mockReset();
  });

  test('includes historical-only cities and barangays', async () => {
    getLive.mockResolvedValue({ outages: [], errors: [], fetchedAt: 0, referenceNowMs: SNAPSHOT_MS });
    getHistorical.mockResolvedValue([
      {
        ...outageFixtures[0]!,
        id: 'historical-binangonan',
        city: 'Binangonan, Rizal',
        affectedAreas: [
          {
            barangays: [{ name: 'Tayuman', city: 'Binangonan, Rizal', province: 'Rizal' }],
            streets: [],
            notes: '',
          },
        ],
      },
    ]);

    const urls = (await sitemap()).map((entry) => entry.url);

    expect(urls).toEqual(
      expect.arrayContaining([
        // City URLs are canonical: the comma province is dropped (/city/binangonan).
        `${SITE}/city/binangonan`,
        `${SITE}/barangay/tayuman-binangonan-rizal`,
      ]),
    );
  });

  test('passes the real snapshot timestamp and latest city/barangay outage timestamps', async () => {
    const outage: Outage = {
      id: 'makati-snapshot-timestamp',
      concessionaire: 'maynilad',
      status: 'scheduled',
      reason: 'Scheduled maintenance.',
      city: 'Makati',
      startsAt: new Date('2026-12-01T00:00:00.000Z'),
      endsAt: new Date('2026-12-03T00:00:00.000Z'),
      source: {
        url: 'https://example.test/advisories/makati',
        fetchedAt: new Date('2026-12-02T00:00:00.000Z'),
      },
      confidence: 'official',
      affectedAreas: [
        {
          barangays: [{ name: 'Poblacion', city: 'Makati', province: 'Metro Manila' }],
          streets: [],
          notes: '',
        },
      ],
    };
    getLive.mockResolvedValue({
      outages: [outage],
      errors: [],
      fetchedAt: SNAPSHOT_MS,
      referenceNowMs: SNAPSHOT_MS,
    });
    getHistorical.mockResolvedValue([]);

    const entries = await sitemap();
    const byUrl = new Map(entries.map((entry) => [entry.url, entry]));

    expect(byUrl.get(`${SITE}/`)?.lastModified).toEqual(new Date(SNAPSHOT_MS));
    expect(byUrl.get(`${SITE}/map`)?.lastModified).toEqual(new Date(SNAPSHOT_MS));
    expect(byUrl.get(`${SITE}/cities`)?.lastModified).toEqual(new Date(SNAPSHOT_MS));
    expect(byUrl.get(`${SITE}/privacy`)?.lastModified).toEqual(new Date(SNAPSHOT_MS));
    expect(byUrl.get(`${SITE}/city/makati`)?.lastModified).toEqual(
      new Date('2026-12-03T00:00:00.000Z'),
    );
    expect(byUrl.get(`${SITE}/barangay/poblacion-makati`)?.lastModified).toEqual(
      new Date('2026-12-03T00:00:00.000Z'),
    );
  });

  test('omits lastModified instead of fabricating the current time when the snapshot is unavailable', async () => {
    getLive.mockResolvedValue({
      outages: [],
      errors: [],
      fetchedAt: null,
      referenceNowMs: SNAPSHOT_MS,
    });
    getHistorical.mockResolvedValue([]);

    const entries = await sitemap();

    expect(entries.map((entry) => entry.url)).toEqual(
      expect.arrayContaining([`${SITE}/`, `${SITE}/map`, `${SITE}/cities`, `${SITE}/privacy`]),
    );
    for (const entry of entries) {
      expect(Object.prototype.hasOwnProperty.call(entry, 'lastModified')).toBe(false);
    }
  });
});
