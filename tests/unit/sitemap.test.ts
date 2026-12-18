import { describe, expect, test } from 'vitest';

import { outageFixtures } from '@/lib/ingestion/__fixtures__/outages';
import type { Outage } from '@/lib/schemas/outage';
import { buildSitemapEntries } from '@/lib/seo/sitemap';

const BASE = 'https://example.test';
const NOW = new Date('2026-10-26T00:00:00.000Z');
const SNAPSHOT_MS = NOW.getTime();

function makeOutage(options: {
  id: string;
  city: string;
  barangay: string;
  fetchedAt: string;
  startsAt: string;
  endsAt?: string;
  estimatedRestoration?: string;
}): Outage {
  return {
    id: options.id,
    concessionaire: 'maynilad',
    status: 'scheduled',
    reason: 'Scheduled maintenance.',
    startsAt: new Date(options.startsAt),
    ...(options.endsAt ? { endsAt: new Date(options.endsAt) } : {}),
    ...(options.estimatedRestoration
      ? { estimatedRestoration: new Date(options.estimatedRestoration) }
      : {}),
    affectedAreas: [
      {
        barangays: [{ name: options.barangay, city: options.city, province: 'Metro Manila' }],
        streets: [],
        notes: '',
      },
    ],
    source: {
      url: `https://example.test/advisories/${options.id}`,
      fetchedAt: new Date(options.fetchedAt),
    },
    confidence: 'official',
    city: options.city,
  };
}

describe('buildSitemapEntries', () => {
  const entries = buildSitemapEntries(outageFixtures, BASE, SNAPSHOT_MS);
  const urls = entries.map((entry) => entry.url);

  test('includes the static pages', () => {
    expect(urls).toEqual(expect.arrayContaining([`${BASE}/`, `${BASE}/map`, `${BASE}/privacy`]));
    expect(urls).toContain(`${BASE}/cities`);
  });

  test('includes one URL per fixture city', () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        `${BASE}/city/quezon-city`,
        `${BASE}/city/makati`,
        `${BASE}/city/taguig`,
        `${BASE}/city/pasig`,
        `${BASE}/city/caloocan`,
      ]),
    );
  });

  test('keeps the exact city slug set through the citySlug refactor', () => {
    const cityUrls = urls.filter((url) => url.includes('/city/')).sort();
    expect(cityUrls).toEqual([
      `${BASE}/city/antipolo`,
      `${BASE}/city/cainta`,
      `${BASE}/city/caloocan`,
      `${BASE}/city/makati`,
      `${BASE}/city/pasig`,
      `${BASE}/city/quezon-city`,
      `${BASE}/city/taguig`,
    ]);
  });

  test('emits canonical slugs for compound labels and never advertises a province', () => {
    expect(urls).toContain(`${BASE}/city/antipolo`);
    expect(urls).toContain(`${BASE}/city/cainta`);
    expect(urls).not.toContain(`${BASE}/city/antipolo-and-cainta`);
    expect(urls).not.toContain(`${BASE}/city/rizal`);
  });

  test('includes one URL per barangay, qualified by city', () => {
    expect(urls).toEqual(
      expect.arrayContaining([
        `${BASE}/barangay/kalusugan-quezon-city`,
        `${BASE}/barangay/poblacion-makati`,
        `${BASE}/barangay/ususan-taguig`,
        `${BASE}/barangay/kapitolyo-pasig`,
        `${BASE}/barangay/barangay-176-caloocan`,
      ]),
    );
  });

  test('includes locations that only appear in the historical archive', () => {
    const historicalOnly: Outage = {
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
    };

    const historicalUrls = buildSitemapEntries([], BASE, NOW, [historicalOnly]).map(
      (entry) => entry.url,
    );

    expect(historicalUrls).toEqual(
      expect.arrayContaining([
        `${BASE}/city/binangonan`,
        `${BASE}/barangay/tayuman-binangonan-rizal`,
      ]),
    );
  });

  test('does not repeat a URL', () => {
    expect(new Set(urls).size).toBe(urls.length);
  });

  test('does not emit deprecated changeFrequency or priority properties', () => {
    for (const entry of [...entries, ...buildSitemapEntries([], BASE, null)]) {
      expect(Object.prototype.hasOwnProperty.call(entry, 'changeFrequency')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(entry, 'priority')).toBe(false);
    }
  });

  test('uses the snapshot timestamp for static routes and the latest outage timestamp for cities and barangays', () => {
    const older = makeOutage({
      id: 'older',
      city: 'Makati',
      barangay: 'Poblacion',
      fetchedAt: '2026-01-01T00:00:00.000Z',
      startsAt: '2026-01-02T00:00:00.000Z',
      endsAt: '2026-01-03T00:00:00.000Z',
    });
    const newer = makeOutage({
      id: 'newer',
      city: 'Makati',
      barangay: 'Poblacion',
      fetchedAt: '2026-03-01T00:00:00.000Z',
      startsAt: '2026-02-02T00:00:00.000Z',
      endsAt: '2026-02-03T00:00:00.000Z',
    });

    const result = buildSitemapEntries([older, newer], BASE, SNAPSHOT_MS);
    const byUrl = new Map(result.map((entry) => [entry.url, entry]));

    expect(byUrl.get(`${BASE}/`)?.lastModified).toEqual(NOW);
    expect(byUrl.get(`${BASE}/map`)?.lastModified).toEqual(NOW);
    expect(byUrl.get(`${BASE}/cities`)?.lastModified).toEqual(NOW);
    expect(byUrl.get(`${BASE}/privacy`)?.lastModified).toEqual(NOW);
    expect(byUrl.get(`${BASE}/city/makati`)?.lastModified).toEqual(
      new Date('2026-03-01T00:00:00.000Z'),
    );
    expect(byUrl.get(`${BASE}/barangay/poblacion-makati`)?.lastModified).toEqual(
      new Date('2026-03-01T00:00:00.000Z'),
    );
  });

  test('uses the latest estimatedRestoration timestamp when it is the newest real timestamp', () => {
    const outage = makeOutage({
      id: 'restoration',
      city: 'Makati',
      barangay: 'Poblacion',
      fetchedAt: '2026-01-01T00:00:00.000Z',
      startsAt: '2026-01-02T00:00:00.000Z',
      estimatedRestoration: '2026-01-05T00:00:00.000Z',
    });

    const result = buildSitemapEntries([outage], BASE, null);
    const byUrl = new Map(result.map((entry) => [entry.url, entry]));

    expect(byUrl.get(`${BASE}/city/makati`)?.lastModified).toEqual(
      new Date('2026-01-05T00:00:00.000Z'),
    );
    expect(byUrl.get(`${BASE}/barangay/poblacion-makati`)?.lastModified).toEqual(
      new Date('2026-01-05T00:00:00.000Z'),
    );
  });

  test('omits lastModified for static routes when the snapshot timestamp is null or invalid', () => {
    for (const snapshotAt of [null, 0, Number.NaN]) {
      const result = buildSitemapEntries([], BASE, snapshotAt);
      expect(result.map((entry) => entry.url)).toEqual([
        `${BASE}/`,
        `${BASE}/map`,
        `${BASE}/cities`,
        `${BASE}/privacy`,
      ]);
      for (const entry of result) {
        expect(Object.prototype.hasOwnProperty.call(entry, 'lastModified')).toBe(false);
      }
    }
  });

  test('omits lastModified for static routes but keeps real outage timestamps when the snapshot is null', () => {
    const outage = makeOutage({
      id: 'historical-only',
      city: 'Makati',
      barangay: 'Poblacion',
      fetchedAt: '2026-04-01T00:00:00.000Z',
      startsAt: '2026-04-02T00:00:00.000Z',
    });

    const result = buildSitemapEntries([outage], BASE, null);
    const byUrl = new Map(result.map((entry) => [entry.url, entry]));

    for (const route of [`${BASE}/`, `${BASE}/map`, `${BASE}/cities`, `${BASE}/privacy`]) {
      expect(Object.prototype.hasOwnProperty.call(byUrl.get(route) ?? {}, 'lastModified')).toBe(false);
    }
    expect(byUrl.get(`${BASE}/city/makati`)?.lastModified).toEqual(
      new Date('2026-04-02T00:00:00.000Z'),
    );
    expect(byUrl.get(`${BASE}/barangay/poblacion-makati`)?.lastModified).toEqual(
      new Date('2026-04-02T00:00:00.000Z'),
    );
  });
});
