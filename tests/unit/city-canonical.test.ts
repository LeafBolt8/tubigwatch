import { describe, expect, it } from 'vitest';

import type { AffectedArea } from '@/lib/schemas/affected-area';
import type { Outage } from '@/lib/schemas/outage';
import { buildCityDirectory } from '@/lib/utils/city-directory';
import {
  canonicalCityLabel,
  canonicalCityLabels,
  canonicalizeOutageCities,
} from '@/lib/utils/city-canonical';
import { cityKey } from '@/lib/utils/barangay-geo';
import { outageAffectsCity } from '@/lib/utils/city-name';

const NOW = new Date('2026-12-10T12:00:00+08:00');

function affectedArea(city: string, name = 'Poblacion'): AffectedArea {
  return { barangays: [{ name, city, province: 'Rizal' }], streets: [], notes: '' };
}

function outage(id: string, city: string, startsAt: string): Outage {
  return {
    id,
    concessionaire: 'maynilad',
    status: 'restored',
    reason: 'Mainline repair.',
    startsAt: new Date(startsAt),
    endsAt: new Date(startsAt),
    affectedAreas: [affectedArea(city)],
    source: { url: 'https://example.com/advisories/test', fetchedAt: new Date(startsAt) },
    confidence: 'official',
    city,
  };
}

describe('canonicalCityLabels', () => {
  it('splits a compound label and carries the trailing province to every part', () => {
    expect(canonicalCityLabels('Angono and Binangonan, Rizal')).toEqual([
      'Angono, Rizal',
      'Binangonan, Rizal',
    ]);
  });

  it('splits an ampersand compound and carries the province', () => {
    expect(canonicalCityLabels('Cainta & Taytay, Rizal')).toEqual([
      'Cainta, Rizal',
      'Taytay, Rizal',
    ]);
  });

  it('keeps prose containing "and" intact because no side names a city', () => {
    expect(canonicalCityLabels('Portions of Brgy. X and Y')).toEqual([
      'Portions of Brgy. X and Y',
    ]);
  });
});

describe('canonicalCityLabel', () => {
  it('resolves an upstream misspelling to the real city', () => {
    expect(canonicalCityLabel('Binganonan, Rizal')).toBe('Binangonan, Rizal');
  });

  it('resolves the old name of a renamed municipality', () => {
    expect(canonicalCityLabel('Montalban, Rizal')).toBe('Rodriguez, Rizal');
  });

  it('gives one Metro Manila label per city whatever the "City" suffix says', () => {
    expect(canonicalCityLabel('Makati City')).toBe('Makati');
    expect(canonicalCityLabel('Makati')).toBe('Makati');
    expect(canonicalCityLabel('Manila City')).toBe('Manila');
    expect(canonicalCityLabel('City of Manila')).toBe('Manila');
    expect(canonicalCityLabel('Marikina City')).toBe('Marikina');
    expect(canonicalCityLabel('Pasig City')).toBe('Pasig');
    expect(canonicalCityLabel('Taguig City')).toBe('Taguig');
  });

  it('keeps "City" where it belongs to the name', () => {
    expect(canonicalCityLabel('Quezon City')).toBe('Quezon City');
    expect(canonicalCityLabel('Cavite City')).toBe('Cavite City');
  });

  it('restores diacritics from an ASCII spelling', () => {
    expect(canonicalCityLabel('Paranaque')).toBe('Parañaque');
    expect(canonicalCityLabel('Parañaque City')).toBe('Parañaque');
    expect(canonicalCityLabel('Las Pinas')).toBe('Las Piñas');
    expect(canonicalCityLabel('Las Piñas City')).toBe('Las Piñas');
    expect(canonicalCityLabel('Dasmarinas')).toBe('Dasmariñas');
  });

  it('adds the province a Rizal town is missing', () => {
    expect(canonicalCityLabel('Morong')).toBe('Morong, Rizal');
    expect(canonicalCityLabel('Morong, Rizal')).toBe('Morong, Rizal');
  });

  it('keeps a label it does not recognise so no advisory is lost', () => {
    expect(canonicalCityLabel('Atlantis')).toBe('Atlantis');
  });
});

describe('buildCityDirectory legacy archive cleanup', () => {
  /** The 23 city strings the live /cities page lists before this fix. */
  const LEGACY_LABELS: ReadonlyArray<[string, string]> = [
    ['Angono, Rizal', '2026-10-03T08:00:00+08:00'],
    ['Antipolo, Rizal', '2026-10-05T08:00:00+08:00'],
    ['Baras, Rizal', '2026-10-07T08:00:00+08:00'],
    ['Binangonan, Rizal', '2026-10-09T08:00:00+08:00'],
    ['Cainta, Rizal', '2026-10-11T08:00:00+08:00'],
    ['Cardona, Rizal', '2026-10-13T08:00:00+08:00'],
    ['Jalajala, Rizal', '2026-10-15T08:00:00+08:00'],
    ['Rodriguez, Rizal', '2026-10-17T08:00:00+08:00'],
    ['San Mateo, Rizal', '2026-10-19T08:00:00+08:00'],
    ['Taytay, Rizal', '2026-10-21T08:00:00+08:00'],
    ['Teresa, Rizal', '2026-10-23T08:00:00+08:00'],
    ['Morong', '2026-10-25T08:00:00+08:00'],
    ['Angono and Binangonan, Rizal', '2026-10-27T08:00:00+08:00'],
    ['Binganonan, Rizal', '2026-11-27T08:00:00+08:00'],
    ['Makati City', '2026-10-02T08:00:00+08:00'],
    ['Manila City', '2026-10-04T08:00:00+08:00'],
    ['Marikina City', '2026-10-06T08:00:00+08:00'],
    ['Quezon City', '2026-10-08T08:00:00+08:00'],
    ['Mandaluyong', '2026-10-10T08:00:00+08:00'],
    ['Paranaque', '2026-10-12T08:00:00+08:00'],
    ['Pasig', '2026-10-14T08:00:00+08:00'],
    ['San Juan', '2026-10-16T08:00:00+08:00'],
    ['Taguig', '2026-10-18T08:00:00+08:00'],
  ];

  function legacyRows(): Outage[] {
    return LEGACY_LABELS.map(([label, startsAt], index) =>
      outage(`legacy-${index}`, label, startsAt),
    );
  }

  it('turns the 23 legacy labels into 21 canonical cities', () => {
    const directory = buildCityDirectory(legacyRows(), NOW);

    expect(directory).toHaveLength(21);
    expect(directory.map((entry) => entry.city)).not.toContain('Angono and Binangonan, Rizal');
    expect(directory.map((entry) => entry.city)).not.toContain('Binganonan, Rizal');
    expect(directory.map((entry) => entry.city)).toContain('Morong, Rizal');
  });

  it('merges the typo and the compound row into Binangonan, Rizal', () => {
    const directory = buildCityDirectory(legacyRows(), NOW);
    const entry = directory.find((candidate) => candidate.cityKey === cityKey('Binangonan'));

    expect(entry?.city).toBe('Binangonan, Rizal');
    expect(entry?.slug).toBe('binangonan');
    expect(entry?.lastOutageAt).toBe(new Date('2026-11-27T08:00:00+08:00').getTime());
  });

  it('merges the compound row into Angono, Rizal without losing the newest date', () => {
    const directory = buildCityDirectory(legacyRows(), NOW);
    const entry = directory.find((candidate) => candidate.cityKey === cityKey('Angono'));

    expect(entry?.city).toBe('Angono, Rizal');
    expect(entry?.lastOutageAt).toBe(new Date('2026-10-27T08:00:00+08:00').getTime());
  });

  it('lists each Metro Manila city once under its canonical label', () => {
    const labels = buildCityDirectory(legacyRows(), NOW).map((entry) => entry.city);

    expect(labels).toContain('Makati');
    expect(labels).toContain('Manila');
    expect(labels).toContain('Marikina');
    expect(labels).toContain('Parañaque');
    expect(labels).not.toContain('Makati City');
    expect(labels).not.toContain('Manila City');
    expect(labels).not.toContain('Paranaque');
  });
});

describe('city page matching against a legacy record', () => {
  it('matches a typo row and a compound row for the city they belong to', () => {
    const typo = outage('typo', 'Binganonan, Rizal', '2026-11-27T08:00:00+08:00');
    const compound = outage(
      'compound',
      'Angono and Binangonan, Rizal',
      '2026-10-27T08:00:00+08:00',
    );

    expect(outageAffectsCity(typo, cityKey('Binangonan, Rizal'))).toBe(true);
    expect(outageAffectsCity(compound, cityKey('Binangonan, Rizal'))).toBe(true);
    expect(outageAffectsCity(compound, cityKey('Angono, Rizal'))).toBe(true);
    expect(outageAffectsCity(typo, cityKey('Angono, Rizal'))).toBe(false);
  });
});

describe('canonicalizeOutageCities', () => {
  it('writes the canonical city on the row and on every barangay', () => {
    const [cleaned] = canonicalizeOutageCities([
      outage('compound', 'Angono and Binangonan, Rizal', '2026-10-27T08:00:00+08:00'),
    ]);

    expect(cleaned?.city).toBe('Angono, Rizal & Binangonan, Rizal');
    expect(cleaned?.affectedAreas[0]?.barangays[0]?.city).toBe(
      'Angono, Rizal & Binangonan, Rizal',
    );
  });

  it('leaves an already canonical row untouched', () => {
    const [cleaned] = canonicalizeOutageCities([
      outage('clean', 'Binangonan, Rizal', '2026-11-27T08:00:00+08:00'),
    ]);

    expect(cleaned?.city).toBe('Binangonan, Rizal');
  });
});
