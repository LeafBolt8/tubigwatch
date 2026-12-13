import { describe, expect, it } from 'vitest';

import { getCityCoords, getClosestCity } from '@/lib/utils/geo';

describe('getClosestCity', () => {
  it('returns the city sitting at the given coordinates', () => {
    expect(getClosestCity(14.676, 121.0437)).toBe('Quezon City');
  });

  it('picks Muntinlupa for a point near Alabang', () => {
    expect(getClosestCity(14.4185, 121.0407)).toBe('Muntinlupa');
  });

  it('still returns the nearest entry for coordinates outside Metro Manila', () => {
    expect(getClosestCity(0, 0)).not.toBeNull();
  });
});

describe('getCityCoords', () => {
  it('returns coordinates for an exact city label', () => {
    expect(getCityCoords('Quezon City')).toEqual([14.676, 121.0437]);
  });

  it('matches the PSA boundary spelling of a city', () => {
    expect(getCityCoords('CITY OF LAS PIÑAS')).toEqual([14.4498, 120.983]);
  });

  it('ignores a province suffix the advisories usually omit', () => {
    expect(getCityCoords('Antipolo, Rizal')).toEqual([14.5888, 121.1768]);
  });

  it('returns undefined for a city it has no coordinates for', () => {
    expect(getCityCoords('Atlantis')).toBeUndefined();
  });
});

describe('Rizal municipal coordinates', () => {
  const towns: Array<[string, string]> = [
    ['Baras', 'Baras, Rizal'],
    ['Binangonan', 'Binangonan, Rizal'],
    ['Cardona', 'Cardona, Rizal'],
    ['Jalajala', 'Jalajala, Rizal'],
    ['Morong', 'Morong, Rizal'],
    ['Teresa', 'Teresa, Rizal'],
  ];

  it('has a pin for each of the six Rizal towns, with and without the province suffix', () => {
    for (const [plain, suffixed] of towns) {
      for (const label of [plain, suffixed]) {
        const coords = getCityCoords(label);
        if (!coords) throw new Error(`no coordinates for ${label}`);

        const [lat, lng] = coords;
        expect(lat).toBeGreaterThanOrEqual(14.3);
        expect(lat).toBeLessThanOrEqual(14.85);
        expect(lng).toBeGreaterThanOrEqual(121.1);
        expect(lng).toBeLessThanOrEqual(121.4);
      }
    }
  });

  it('keeps the six towns apart, so the closest-city lookup stays meaningful', () => {
    const points = towns.map(([plain]) => getCityCoords(plain));
    const keys = new Set(points.map((point) => point?.join(',')));
    expect(keys.size).toBe(towns.length);
  });
});
