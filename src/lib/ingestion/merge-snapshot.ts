/**
 * Pure merger for one scrape pass.
 *
 * The rule this module exists for: a source that fails must never look like a source with no
 * outages. `scripts/scrape.ts` used to save `[...maynilad, ...manilaWater]` whenever the merged
 * total was non-empty, so a blocked Maynilad (Cloudflare 403) silently replaced real Maynilad rows
 * with nothing. Here each source is assessed on its own:
 *
 *   - failed + fresh previous rows  -> carry those rows forward, status 'degraded'
 *   - failed + nothing recent       -> 0 rows, status 'unavailable'
 *   - succeeded, no errors          -> status 'ok' (even with 0 rows: a quiet day is not an outage)
 *   - succeeded with errors/truncated -> status 'degraded', rows kept, list may be incomplete
 *
 * Everything is derived from the inputs; no clock, no network, no Redis. `nowMs` is a parameter so
 * tests are deterministic.
 */

import type { Outage } from '@/lib/schemas/outage';
import {
  MAX_CARRY_FORWARD_MS,
  sanitizeSourceError,
  type ConcessionaireHealth,
  type SourceHealthMap,
} from '@/lib/schemas/source-health';
import { normalizeOutages } from '@/lib/utils/normalize-outages';

export type SourceInput = {
  outages: Outage[];
  sourceErrors: string[];
  truncated?: boolean;
  failed?: boolean;
  /**
   * True when the rows came from a non-official but verified fallback (search-grounded Maynilad
   * advisories) instead of the source's own feed. Reported as `degraded`, never as `ok`.
   */
  fallbackUsed?: boolean;
};

export type PreviousSnapshot = {
  outages: Outage[];
  timestamp: number;
  sourceStatus?: SourceHealthMap;
};

export type MergeSnapshotInput = {
  maynilad: SourceInput;
  manilaWater: SourceInput;
  previousSnapshot?: PreviousSnapshot | null;
  nowMs: number;
};

export type MergeSnapshotResult = {
  /** Normalized rows to store and render. */
  outages: Outage[];
  /** Rows before normalization, for the history archive. */
  mergedRaw: Outage[];
  sourceStatus: SourceHealthMap;
  /** False means: do not touch Redis with this pass, it holds no news. */
  shouldWrite: boolean;
  /** Newly appeared ids only; carried-forward stale rows are never re-announced. */
  newOutages: Outage[];
};

type SourceKey = keyof SourceHealthMap;

type AssessedSource = {
  rows: Outage[];
  health: ConcessionaireHealth;
  carriedRows: Outage[];
};

function isFailed(input: SourceInput): boolean {
  if (input.failed === true) return true;
  return input.outages.length === 0 && input.sourceErrors.length > 0;
}

function firstError(input: SourceInput): string {
  const [first] = input.sourceErrors;
  return first ?? 'the source did not answer';
}

function assessSource(
  input: SourceInput,
  concessionaire: Outage['concessionaire'],
  previousSnapshot: PreviousSnapshot | null | undefined,
  key: SourceKey,
  nowMs: number,
): AssessedSource {
  const previousRows = (previousSnapshot?.outages ?? []).filter(
    (outage) => outage.concessionaire === concessionaire,
  );
  const previousHealth = previousSnapshot?.sourceStatus?.[key];
  const previousSuccessAt =
    previousHealth?.lastSuccessAt ?? (previousSnapshot ? previousSnapshot.timestamp : null);
  const withinCarryWindow =
    previousSuccessAt !== null && nowMs - previousSuccessAt <= MAX_CARRY_FORWARD_MS;

  if (isFailed(input)) {
    const error = sanitizeSourceError(firstError(input));

    if (previousRows.length > 0 && withinCarryWindow && previousSuccessAt !== null) {
      return {
        rows: previousRows,
        carriedRows: previousRows,
        health: {
          status: 'degraded',
          outageCount: previousRows.length,
          lastSuccessAt: previousSuccessAt,
          lastAttemptAt: nowMs,
          error,
          preservedStale: true,
        },
      };
    }

    return {
      rows: [],
      carriedRows: [],
      health: {
        status: 'unavailable',
        outageCount: 0,
        lastSuccessAt: previousSuccessAt,
        lastAttemptAt: nowMs,
        error,
        preservedStale: false,
        ...(input.fallbackUsed === true ? { fallbackUsed: true } : {}),
      },
    };
  }

  const incomplete = input.truncated === true || input.sourceErrors.length > 0;

  if (incomplete) {
    return {
      rows: input.outages,
      carriedRows: [],
      health: {
        status: 'degraded',
        outageCount: input.outages.length,
        lastSuccessAt: nowMs,
        lastAttemptAt: nowMs,
        error: sanitizeSourceError(
          input.sourceErrors.length > 0 ? firstError(input) : 'the source returned a partial list',
        ),
        ...(input.truncated === true ? { truncated: true } : {}),
        preservedStale: false,
        ...(input.fallbackUsed === true ? { fallbackUsed: true } : {}),
      },
    };
  }

  return {
    rows: input.outages,
    carriedRows: [],
    health: {
      status: 'ok',
      outageCount: input.outages.length,
      lastSuccessAt: nowMs,
      lastAttemptAt: nowMs,
      preservedStale: false,
    },
  };
}

/** True when `id` is a normalized form of a carried-forward row, so it must not alert again. */
function isCarriedId(id: string, carriedIds: string[]): boolean {
  return carriedIds.some((carried) => id === carried || id.startsWith(`${carried}-`));
}

export function mergeSnapshot(input: MergeSnapshotInput): MergeSnapshotResult {
  const { maynilad, manilaWater, previousSnapshot, nowMs } = input;

  const mayniladResult = assessSource(maynilad, 'maynilad', previousSnapshot, 'maynilad', nowMs);
  const manilaWaterResult = assessSource(
    manilaWater,
    'manila-water',
    previousSnapshot,
    'manila_water',
    nowMs,
  );

  const sourceStatus: SourceHealthMap = {
    maynilad: mayniladResult.health,
    manila_water: manilaWaterResult.health,
  };

  const mergedRaw = [...mayniladResult.rows, ...manilaWaterResult.rows];
  const outages = normalizeOutages(mergedRaw);

  const carriedIds = [
    ...mayniladResult.carriedRows.map((outage) => outage.id),
    ...manilaWaterResult.carriedRows.map((outage) => outage.id),
  ];
  const previousIds = new Set((previousSnapshot?.outages ?? []).map((outage) => outage.id));
  const newOutages = outages.filter(
    (outage) => !previousIds.has(outage.id) && !isCarriedId(outage.id, carriedIds),
  );

  const anySourceOk = sourceStatus.maynilad.status === 'ok' || sourceStatus.manila_water.status === 'ok';
  const shouldWrite = outages.length > 0 || anySourceOk;

  return { outages, mergedRaw, sourceStatus, shouldWrite, newOutages };
}
