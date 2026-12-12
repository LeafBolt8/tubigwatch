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
import { canonicalizeOutageCities } from '@/lib/utils/city-canonical';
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

export type SingleSourceSyncInput = {
  /** The source this sync refreshes. Every other concessionaire is preserved as stored. */
  concessionaire: 'maynilad' | 'manila-water';
  fresh: SourceInput;
  previousSnapshot: PreviousSnapshot | null;
  nowMs: number;
};

export type SingleSourceSyncResult = {
  outages: Outage[];
  sourceStatus: SourceHealthMap;
  /** False means: do not touch Redis with this sync, it holds no new Maynilad rows. */
  shouldWrite: boolean;
  newOutages: Outage[];
};

/**
 * Merges one source into a stored snapshot.
 *
 * run that only reads one concessionaire — a local Maynilad sync, or the scheduled Manila Water
 * scrape on a datacenter IP that Maynilad blocks — must not speak for the source it did not read.
 * The other source's rows and stored health survive untouched. A failed sync returns the previous
 * snapshot unchanged with `shouldWrite: false`, so a run that got blocked can never overwrite a
 * good snapshot.
 */
export function mergeSingleSourceSync(input: SingleSourceSyncInput): SingleSourceSyncResult {
  const { concessionaire, fresh, previousSnapshot, nowMs } = input;
  const previousRows = previousSnapshot?.outages ?? [];
  const previousStatus = previousSnapshot?.sourceStatus;
  const otherRows = previousRows.filter((outage) => outage.concessionaire !== concessionaire);

  if (isFailed(fresh)) {
    if (previousStatus !== undefined) {
      return {
        outages: previousRows,
        sourceStatus: previousStatus,
        shouldWrite: false,
        newOutages: [],
      };
    }

    // No snapshot at all: report the source that ran as unavailable, and the other one as
    // unavailable too, because this run never observed it.
    const unavailable: ConcessionaireHealth = {
      status: 'unavailable',
      outageCount: 0,
      lastSuccessAt: null,
      lastAttemptAt: nowMs,
      error: sanitizeSourceError(firstError(fresh)),
      preservedStale: false,
    };
    const neverRead: ConcessionaireHealth = {
      status: 'unavailable',
      outageCount: 0,
      lastSuccessAt: null,
      lastAttemptAt: nowMs,
      preservedStale: false,
    };

    return {
      outages: previousRows,
      sourceStatus:
        concessionaire === 'maynilad'
          ? { maynilad: unavailable, manila_water: neverRead }
          : { maynilad: neverRead, manila_water: unavailable },
      shouldWrite: false,
      newOutages: [],
    };
  }

  const incomplete = fresh.truncated === true || fresh.sourceErrors.length > 0;

  const refreshedHealth: ConcessionaireHealth = {
    status: incomplete ? 'degraded' : 'ok',
    outageCount: fresh.outages.length,
    lastSuccessAt: nowMs,
    lastAttemptAt: nowMs,
    preservedStale: false,
    // A local sync never uses the search-grounded fallback; these rows came from the feed itself.
    fallbackUsed: false,
    ...(fresh.truncated === true ? { truncated: true } : {}),
    ...(incomplete
      ? {
          error: sanitizeSourceError(
            fresh.sourceErrors.length > 0 ? firstError(fresh) : 'the source returned a partial list',
          ),
        }
      : {}),
  };

  // The source this run did not read keeps its stored health verbatim; when there is no snapshot at
  // all, say "unavailable" instead of pretending it succeeded.
  const otherHealth: ConcessionaireHealth =
    (concessionaire === 'maynilad'
      ? previousStatus?.manila_water
      : previousStatus?.maynilad) ?? {
      status: 'unavailable',
      outageCount: otherRows.length,
      lastSuccessAt: null,
      lastAttemptAt: nowMs,
      preservedStale: false,
    };

  const sourceStatus: SourceHealthMap =
    concessionaire === 'maynilad'
      ? { maynilad: refreshedHealth, manila_water: otherHealth }
      : { maynilad: otherHealth, manila_water: refreshedHealth };

  const outages = normalizeOutages([...fresh.outages, ...otherRows]);
  const previousIds = new Set(previousRows.map((outage) => outage.id));
  const previousIdList = [...previousIds];
  // Preserved rows were already published, so they must not look new after the city suffix is
  // re-applied. The same prefix rule `mergeSnapshot` uses for carried rows applies here.
  const newOutages = outages.filter(
    (outage) => !previousIds.has(outage.id) && !isCarriedId(outage.id, previousIdList),
  );

  return { outages, sourceStatus, shouldWrite: true, newOutages };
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

  // Canonical city labels before the per-city normalisation, so the snapshot and the archive both
  // store one spelling per city.
  const mergedRaw = canonicalizeOutageCities([
    ...mayniladResult.rows,
    ...manilaWaterResult.rows,
  ]);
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
