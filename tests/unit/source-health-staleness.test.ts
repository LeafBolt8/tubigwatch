import { describe, expect, test } from 'vitest';

import { staleSourceKeys, type SourceHealthMap } from '@/lib/schemas/source-health';

const NOW = new Date('2026-12-18T04:00:00Z').getTime();
const HOUR = 60 * 60 * 1000;

function map(
  overrides: Partial<SourceHealthMap['maynilad']> = {},
  mwOverrides: Partial<SourceHealthMap['manila_water']> = {},
): SourceHealthMap {
  return {
    maynilad: {
      status: 'ok',
      outageCount: 1,
      lastSuccessAt: NOW,
      lastAttemptAt: NOW,
      ...overrides,
    },
    manila_water: {
      status: 'ok',
      outageCount: 1,
      lastSuccessAt: NOW,
      lastAttemptAt: NOW,
      ...mwOverrides,
    },
  };
}

describe('staleSourceKeys', () => {
  test('flags an ok source whose last success is older than 36 hours', () => {
    const status = map({ lastSuccessAt: NOW - 37 * HOUR });

    expect(staleSourceKeys(status, NOW)).toEqual(['maynilad']);
  });

  test('flags Manila Water in reverse when it is the stale source', () => {
    const status = map({}, { lastSuccessAt: NOW - 40 * HOUR });

    expect(staleSourceKeys(status, NOW)).toEqual(['manila_water']);
  });

  test('does not flag a non-ok source or a fresh source', () => {
    const status = map(
      { status: 'degraded', lastSuccessAt: NOW - 48 * HOUR },
      { lastSuccessAt: NOW - 35 * HOUR },
    );

    expect(staleSourceKeys(status, NOW)).toEqual([]);
  });
});
