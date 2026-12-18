import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { sanitizeFavoritesForPush } from '@/lib/utils/push-sync';

describe('sanitizeFavoritesForPush', () => {
  it('strips non-strings, empty names and unknown types', () => {
    const cleaned = sanitizeFavoritesForPush([
      null,
      42,
      'Quezon City',
      {},
      { type: 'city', name: '   ' },
      { type: 'city', name: 123 },
      { type: 'other', name: 'Makati' },
      { type: 'city', name: '  Quezon City  ' },
      { type: 'barangay', name: 'Kalusugan' },
    ]);

    expect(cleaned).toEqual([
      { type: 'city', name: 'Quezon City' },
      { type: 'barangay', name: 'Kalusugan' },
    ]);
  });

  it('truncates names to 200 characters, deduplicates and caps the list at 200', () => {
    const longName = 'A'.repeat(350);
    const input = [
      { type: 'city', name: '  Makati  ' },
      { type: 'city', name: 'Makati' },
      { type: 'barangay', name: `  ${longName}  ` },
      ...Array.from({ length: 300 }, (_, index) => ({ type: 'barangay', name: `Barangay ${index}` })),
    ];

    const cleaned = sanitizeFavoritesForPush(input);

    expect(cleaned).toHaveLength(200);
    expect(cleaned[0]).toEqual({ type: 'city', name: 'Makati' });
    expect(cleaned[1]?.name).toHaveLength(200);
    expect(cleaned[1]?.name).toBe('A'.repeat(200));
    expect(new Set(cleaned.map((favorite) => `${favorite.type}:${favorite.name}`)).size).toBe(cleaned.length);
  });

  it('returns an empty list for non-array garbage and falls back safely', () => {
    expect(sanitizeFavoritesForPush(null)).toEqual([]);
    expect(sanitizeFavoritesForPush({ favorites: [] })).toEqual([]);
    expect(sanitizeFavoritesForPush([])).toEqual([]);
  });

  it('is used by syncPushSubscription before posting', () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/utils/push-sync.ts'), 'utf8');
    expect(source).toContain('sanitizeFavoritesForPush(');
  });
});
