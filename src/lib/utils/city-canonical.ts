import type { Outage } from '@/lib/schemas/outage';

import { cityKey } from './barangay-geo';

/**
 * The one display name per LGU this app reports on: the Metro Manila cities and the Rizal and
 * Cavite towns Maynilad and Manila Water serve. Advisory HTML spells the same place several ways
 * ("Makati City", "Paranaque", "Binganonan, Rizal"), so every consumer of a city label reads it
 * through this table instead of guessing from the row.
 */
export const CANONICAL_CITIES = [
  // Metro Manila. Only Quezon City and Cavite City keep a "City" word that is part of the name.
  'Quezon City',
  'Manila',
  'Caloocan',
  'Makati',
  'Taguig',
  'Pasig',
  'Valenzuela',
  'Parañaque',
  'Las Piñas',
  'Muntinlupa',
  'Marikina',
  'Pasay',
  'Malabon',
  'Navotas',
  'San Juan',
  'Mandaluyong',
  'Pateros',
  // Rizal. The advisory format carries the province, so the canonical label keeps it.
  'Antipolo, Rizal',
  'Angono, Rizal',
  'Baras, Rizal',
  'Binangonan, Rizal',
  'Cainta, Rizal',
  'Cardona, Rizal',
  'Jalajala, Rizal',
  'Morong, Rizal',
  'Pililla, Rizal',
  'Rodriguez, Rizal',
  'San Mateo, Rizal',
  'Tanay, Rizal',
  'Taytay, Rizal',
  'Teresa, Rizal',
  // Cavite
  'Bacoor',
  'Imus',
  'Cavite City',
  'Dasmariñas',
  'Kawit',
  'Noveleta',
] as const;

/**
 * `cityKey` deletes a character it cannot fold, so "Parañaque" and "Paranaque" would not meet.
 * Folding the diacritic first makes the ASCII spelling of an advisory find the accented name.
 */
function canonicalKey(label: string): string {
  return cityKey(label.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

const CANONICAL_BY_KEY: ReadonlyMap<string, string> = new Map(
  CANONICAL_CITIES.map((name) => [canonicalKey(name), name]),
);

/**
 * Spellings that no rule can derive: an upstream typo and the former name of a municipality.
 * Keyed by `cityKey` so case, diacritics and a province suffix do not matter.
 */
const ALIASES: ReadonlyMap<string, string> = new Map([
  ['binganonan', 'Binangonan, Rizal'],
  ['montalban', 'Rodriguez, Rizal'],
]);

const PLACEHOLDER_LABELS: ReadonlySet<string> = new Set(['', 'n/a', 'na', 'unknown']);

const PROVINCE_TAIL = /\s*,\s*(rizal|cavite|laguna|bulacan)$/i;

function trailingProvince(raw: string): string | null {
  const match = raw.match(PROVINCE_TAIL);
  return match?.[1] ?? null;
}

function isKnownCity(label: string): boolean {
  const key = canonicalKey(label);
  return ALIASES.has(key) || CANONICAL_BY_KEY.has(key);
}

/**
 * Splits one label on "and" only when its first side names a city. Prose such as "Portions of
 * Brgy. X and Y" therefore stays one label, which is what an unrecognised value must remain so
 * no advisory disappears from the directory.
 */
function splitOnCityConjunction(piece: string): string[] {
  if (!/\sand\s/i.test(piece)) return [piece];

  const parts = piece
    .split(/\s+and\s+/i)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length < 2) return [piece];

  const [head] = parts;
  if (head === undefined || !isKnownCity(head)) return [piece];
  return parts;
}

function withProvince(piece: string, province: string | null): string {
  if (province === null || piece.includes(',')) return piece;
  return `${piece}, ${province}`;
}

/**
 * Canonical label for ONE city. An unknown label is returned unchanged: a city the table has not
 * seen yet must still be listed rather than merged into nothing.
 */
export function canonicalCityLabel(label: string): string {
  const trimmed = label.trim();
  if (trimmed === '') return trimmed;

  const key = canonicalKey(trimmed);
  return ALIASES.get(key) ?? CANONICAL_BY_KEY.get(key) ?? trimmed;
}

/**
 * Every canonical city a raw city field names. Semicolons and ampersands always separate; the word
 * "and" separates when its first side is a city. The trailing province is copied onto the parts
 * that omit it ("Angono and Binangonan, Rizal"), so each city keeps the row in its own history and
 * one advisory is never counted twice under two spellings.
 */
export function canonicalCityLabels(raw: string): string[] {
  const province = trailingProvince(raw);
  const labels: string[] = [];
  const seen = new Set<string>();

  for (const base of raw.split(/[;&]/)) {
    for (const piece of splitOnCityConjunction(base)) {
      const trimmed = piece.trim();
      if (PLACEHOLDER_LABELS.has(trimmed.toLowerCase())) continue;

      const label = canonicalCityLabel(withProvince(trimmed, province));
      const key = label.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      labels.push(label);
    }
  }

  return labels;
}

/** One field value for a set of labels, in the compound form `normalizeOutages` already uses. */
function cityField(value: string): string {
  const labels = canonicalCityLabels(value);
  return labels.length === 0 ? value : labels.join(' & ');
}

/**
 * Write-time cleanup: stores the canonical city on the row and on every barangay, so a new scrape
 * never adds a typo or an unsuffixed variant to the archive again.
 */
export function canonicalizeOutageCities(outages: Outage[]): Outage[] {
  return outages.map((outage) => ({
    ...outage,
    ...(outage.city === undefined ? {} : { city: cityField(outage.city) }),
    affectedAreas: outage.affectedAreas.map((area) => ({
      ...area,
      barangays: area.barangays.map((barangay) => ({
        ...barangay,
        city: cityField(barangay.city),
      })),
    })),
  }));
}
