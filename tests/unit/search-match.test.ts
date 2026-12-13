import { describe, expect, it } from 'vitest';

import { foldSearchText, matchesDashboardSearch } from '@/lib/utils/search-match';

describe('foldSearchText', () => {
  it('folds case, diacritics and padding', () => {
    expect(foldSearchText('  Parañaque ')).toBe('paranaque');
    expect(foldSearchText('LAS PIÑAS')).toBe('las pinas');
  });
});

describe('matchesDashboardSearch', () => {
  it('matches an unaccented query against an accented city', () => {
    expect(matchesDashboardSearch('Paranaque', ['Parañaque'])).toBe(true);
    expect(matchesDashboardSearch('Las Pinas', ['Las Piñas'])).toBe(true);
  });

  it('resolves the upstream spellings from the canonical city table', () => {
    expect(matchesDashboardSearch('Montalban', ['Rodriguez, Rizal'])).toBe(true);
    expect(matchesDashboardSearch('Binganonan', ['Binangonan, Rizal'])).toBe(true);
    expect(matchesDashboardSearch('Binangonan', ['Binganonan, Rizal'])).toBe(true);
  });

  it('folds diacritics in barangay names and reasons too', () => {
    expect(matchesDashboardSearch('nino', ['Sto. Niño'])).toBe(true);
    expect(matchesDashboardSearch('reparacion', ['Reparación de tubería principal'])).toBe(true);
  });

  it('keeps case-insensitive substring matching', () => {
    expect(matchesDashboardSearch('MAKATI', ['Poblacion, Makati'])).toBe(true);
    expect(matchesDashboardSearch('valve', ['Scheduled valve replacement'])).toBe(true);
  });

  it('rejects an unrelated query but lets an empty query through', () => {
    expect(matchesDashboardSearch('atlantis', ['Parañaque', 'Poblacion, Makati'])).toBe(false);
    expect(matchesDashboardSearch('   ', ['anything'])).toBe(true);
    expect(matchesDashboardSearch('paranaque', [])).toBe(false);
    expect(matchesDashboardSearch('paranaque', [undefined, null])).toBe(false);
  });
});
