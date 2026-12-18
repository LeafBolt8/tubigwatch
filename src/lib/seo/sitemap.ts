import type { MetadataRoute } from 'next';

import type { Outage } from '@/lib/schemas/outage';
import { barangaySlug, listBarangayLocations } from '@/lib/utils/barangay-slug';
import { canonicalCityLabels } from '@/lib/utils/city-canonical';
import { citySlug, isProvinceOnly } from '@/lib/utils/city-name';

type TimestampInput = Date | number | null | undefined;

function toRealDate(value: TimestampInput): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  // Epoch zero is the legacy "missing snapshot" value, not a real modification time.
  if (!Number.isFinite(time) || time <= 0) return null;
  return date;
}

/** Latest real timestamp on an outage row: fetch time or any advisory window timestamp. */
function latestOutageDate(outage: Outage): Date | null {
  let latest = 0;
  const consider = (value: Date | string | undefined) => {
    if (!value) return;
    const time = new Date(value).getTime();
    if (Number.isFinite(time) && time > latest) latest = time;
  };

  consider(outage.source?.fetchedAt);
  consider(outage.startsAt);
  consider(outage.endsAt);
  consider(outage.estimatedRestoration);

  return latest > 0 ? new Date(latest) : null;
}

function keepLatest(map: Map<string, Date>, key: string, date: Date | null) {
  if (date === null) return;
  const current = map.get(key);
  if (current === undefined || date.getTime() > current.getTime()) map.set(key, date);
}

function entry(url: string, lastModified: Date | null): MetadataRoute.Sitemap[number] {
  return lastModified === null ? { url } : { url, lastModified };
}

/**
 * Builds the sitemap from the rows the site can actually render. Every entry points at a dynamic
 * route that resolves against the same dataset, so an indexed URL never 404s. Static routes use the
 * real snapshot timestamp; city and barangay routes use the latest real timestamp among the rows
 * they list. Deprecated `changeFrequency` and `priority` fields are omitted.
 */
export function buildSitemapEntries(
  outages: Outage[],
  baseUrl: string,
  snapshotAt: TimestampInput,
  historicalOutages: Outage[] = [],
): MetadataRoute.Sitemap {
  const snapshotDate = toRealDate(snapshotAt);
  const routes: MetadataRoute.Sitemap = [
    entry(`${baseUrl}/`, snapshotDate),
    entry(`${baseUrl}/map`, snapshotDate),
    entry(`${baseUrl}/cities`, snapshotDate),
    entry(`${baseUrl}/privacy`, snapshotDate),
  ];

  const allOutages = [...outages, ...historicalOutages];
  const cityTimestamps = new Map<string, Date>();
  const barangayTimestamps = new Map<string, Date>();

  for (const outage of allOutages) {
    const modified = latestOutageDate(outage);
    for (const area of outage.affectedAreas) {
      for (const barangay of area.barangays) {
        if (!barangay.city) continue;

        keepLatest(barangayTimestamps, barangaySlug(barangay.name, barangay.city), modified);
        for (const label of canonicalCityLabels(barangay.city)) {
          if (isProvinceOnly(label)) continue;
          keepLatest(cityTimestamps, citySlug(label), modified);
        }
      }
    }
  }

  for (const slug of [...cityTimestamps.keys()].sort()) {
    routes.push(entry(`${baseUrl}/city/${slug}`, cityTimestamps.get(slug) ?? snapshotDate));
  }

  for (const location of listBarangayLocations(allOutages).sort((a, b) =>
    a.slug.localeCompare(b.slug),
  )) {
    routes.push(
      entry(
        `${baseUrl}/barangay/${location.slug}`,
        barangayTimestamps.get(location.slug) ?? snapshotDate,
      ),
    );
  }

  return routes;
}

/** Backwards-compatible alias for callers that still import the old helper name. */
export const buildSitemap = buildSitemapEntries;
