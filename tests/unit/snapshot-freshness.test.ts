import { describe, expect, it } from 'vitest';

import { formatSnapshotStamp, relativeSnapshotAge } from '@/lib/utils/snapshot-freshness';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.parse('2026-12-13T06:00:00Z');

describe('relativeSnapshotAge', () => {
  it('says just now for a snapshot younger than a minute', () => {
    expect(relativeSnapshotAge(0)).toBe('just now');
    expect(relativeSnapshotAge(59_000)).toBe('just now');
  });

  it('counts whole minutes, hours and days', () => {
    expect(relativeSnapshotAge(12 * MINUTE)).toBe('12m ago');
    expect(relativeSnapshotAge(2 * HOUR)).toBe('2h ago');
    expect(relativeSnapshotAge(25 * HOUR)).toBe('1d ago');
  });

  it('never reports a future timestamp as an age', () => {
    expect(relativeSnapshotAge(-5 * MINUTE)).toBe('just now');
  });
});

describe('formatSnapshotStamp', () => {
  it('formats the stored snapshot time in Asia/Manila with a relative cue', () => {
    const stamp = formatSnapshotStamp(NOW - 12 * MINUTE, NOW);
    if (stamp.kind !== 'exact') throw new Error('expected an exact stamp');

    // 05:48Z is 1:48 PM in Manila, whatever timezone the machine runs in.
    expect(stamp.time).toMatch(/^0?1:48\s?PM$/i);
    expect(stamp.relative).toBe('12m ago');
    expect(stamp.iso).toBe('2026-12-13T05:48:00.000Z');
  });

  it('reports an honest unavailable stamp when no snapshot time is stored', () => {
    expect(formatSnapshotStamp(null, NOW)).toEqual({
      kind: 'unavailable',
      label: 'Snapshot time unavailable',
    });
    expect(formatSnapshotStamp(undefined, NOW)).toEqual({
      kind: 'unavailable',
      label: 'Snapshot time unavailable',
    });
  });

  it('labels a fixtures snapshot as demo data instead of formatting the wall clock', () => {
    expect(formatSnapshotStamp(null, NOW, { fixtures: true })).toEqual({
      kind: 'fixtures',
      label: 'Demo snapshot',
    });
  });
});
