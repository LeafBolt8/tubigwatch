/**
 * Forgiving dashboard search. Advisories spell places several ways ("Parañaque", "Paranaque",
 * "Binganonan", "Montalban"), so a resident who types the ASCII or old spelling must still find the
 * row. Both sides are folded through the canonical city table, then compared as substrings.
 */

import { canonicalCityLabels } from './city-canonical';

const DIACRITICS = /[\u0300-\u036f]/g;

/** Lower-cases and strips diacritics, so `Parañaque` and `paranaque` become the same text. */
export function foldSearchText(value: string): string {
  return value.normalize('NFD').replace(DIACRITICS, '').toLowerCase().trim();
}

/**
 * Every spelling a text may legitimately be found under: its folded self, plus each canonical city
 * label it names and that label's city-only part. That is what lets `Montalban` reach
 * `Rodriguez, Rizal` and `Binganonan` reach `Binangonan, Rizal`.
 */
function searchForms(value: string): string[] {
  const forms = new Set<string>([foldSearchText(value)]);

  for (const label of canonicalCityLabels(value)) {
    const folded = foldSearchText(label);
    forms.add(folded);
    for (const part of folded.split(',')) {
      const cityOnly = part.trim();
      if (cityOnly !== '') forms.add(cityOnly);
    }
  }

  forms.delete('');
  return [...forms];
}

/**
 * True when the query matches any field as a case-insensitive, diacritic-insensitive substring.
 * An empty query matches everything, which is how the dashboard reads "no filter".
 */
export function matchesDashboardSearch(
  query: string,
  fields: ReadonlyArray<string | null | undefined>,
): boolean {
  if (query.trim() === '') return true;

  const terms = searchForms(query);
  for (const field of fields) {
    if (!field) continue;
    for (const form of searchForms(field)) {
      for (const term of terms) {
        if (form.includes(term)) return true;
      }
    }
  }

  return false;
}
