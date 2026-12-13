/**
 * The dashboard header used to print the browser clock, which looked like a fresh snapshot even
 * when the stored one was hours old. This module formats the timestamp the snapshot really carries
 * and says how old it is, with `nowMs` injected so the wording is deterministic in a test.
 */

const MANILA_TIME = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export type SnapshotStamp =
  | { kind: 'exact'; time: string; relative: string; iso: string }
  | { kind: 'fixtures'; label: string }
  | { kind: 'unavailable'; label: string };

/** Plain relative cue: `just now`, `12m ago`, `2h ago`, `1d ago`. A future stamp reads `just now`. */
export function relativeSnapshotAge(ageMs: number): string {
  if (!Number.isFinite(ageMs) || ageMs < MINUTE_MS) return 'just now';
  if (ageMs < HOUR_MS) return `${Math.floor(ageMs / MINUTE_MS)}m ago`;
  if (ageMs < DAY_MS) return `${Math.floor(ageMs / HOUR_MS)}h ago`;
  return `${Math.floor(ageMs / DAY_MS)}d ago`;
}

/**
 * Formats a stored snapshot timestamp. A missing timestamp is never replaced by the wall clock: it
 * becomes an honest "Snapshot time unavailable" label, or "Demo snapshot" in fixtures mode.
 */
export function formatSnapshotStamp(
  timestamp: number | null | undefined,
  nowMs: number,
  options: { fixtures?: boolean } = {},
): SnapshotStamp {
  if (timestamp === null || timestamp === undefined || !Number.isFinite(timestamp) || timestamp <= 0) {
    return options.fixtures
      ? { kind: 'fixtures', label: 'Demo snapshot' }
      : { kind: 'unavailable', label: 'Snapshot time unavailable' };
  }

  return {
    kind: 'exact',
    time: MANILA_TIME.format(new Date(timestamp)),
    relative: relativeSnapshotAge(nowMs - timestamp),
    iso: new Date(timestamp).toISOString(),
  };
}
