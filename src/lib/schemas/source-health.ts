/**
 * Per-concessionaire ingestion health, stored beside the snapshot in Redis.
 *
 * `last-known-good-outages` used to be `{ outages, timestamp }` only, so a source that answered 403
 * was indistinguishable from a source with nothing to report. These schemas are additive: a legacy
 * snapshot without `sourceStatus` still parses (the map is optional in the reader), and the extra
 * fields are what let the dashboard say "Maynilad is blocked" instead of showing an empty day.
 */

import { z } from 'zod';

/** How long a blocked source may keep serving its last confirmed rows. 36 h, matching the staleness warning. */
export const MAX_CARRY_FORWARD_MS = 36 * 60 * 60 * 1000;

/** Hard cap on a stored error message, so a runaway stack trace cannot bloat the snapshot. */
export const MAX_SOURCE_ERROR_LENGTH = 240;

export const ConcessionaireHealthStateSchema = z.enum(['ok', 'degraded', 'unavailable']);

export const ConcessionaireHealthSchema = z
  .object({
    status: ConcessionaireHealthStateSchema,
    outageCount: z.number().int().min(0),
    lastSuccessAt: z.number().nullable(),
    lastAttemptAt: z.number(),
    error: z.string().max(MAX_SOURCE_ERROR_LENGTH).optional(),
    truncated: z.boolean().optional(),
    preservedStale: z.boolean().optional(),
    /**
     * True when the rows came from the search-grounded Gemini fallback because the direct feed was
     * blocked. Optional, so every snapshot written before this field still parses.
     */
    fallbackUsed: z.boolean().optional(),
  })
  .strict();

export const SourceHealthMapSchema = z
  .object({
    maynilad: ConcessionaireHealthSchema,
    manila_water: ConcessionaireHealthSchema,
  })
  .strict();

export type ConcessionaireHealthState = z.infer<typeof ConcessionaireHealthStateSchema>;
export type ConcessionaireHealth = z.infer<typeof ConcessionaireHealthSchema>;
export type SourceHealthMap = z.infer<typeof SourceHealthMapSchema>;

/**
 * A source can report `status: 'ok'` while its own last success is older than 36 hours (for example
 * the scheduled job only refreshes one source and the other snapshot stays fresh). Evaluate
 * staleness per source against the server's reference time so the banner can name the stale feed
 * without depending on the browser clock (which would cause hydration mismatches).
 */
export function staleSourceKeys(
  sourceStatus: SourceHealthMap,
  referenceNowMs: number,
): Array<keyof SourceHealthMap> {
  const stale: Array<keyof SourceHealthMap> = [];
  for (const key of ['maynilad', 'manila_water'] as const) {
    const health = sourceStatus[key];
    if (health.status !== 'ok') continue;
    if (health.lastSuccessAt === null || referenceNowMs - health.lastSuccessAt > MAX_CARRY_FORWARD_MS) {
      stale.push(key);
    }
  }
  return stale;
}

const WHITESPACE_RE = /\s+/g;

/** Replaces C0 control characters and DEL with a space; a regex is not used here on purpose. */
function replaceControlChars(value: string): string {
  let out = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    out += code <= 0x1f || code === 0x7f ? ' ' : char;
  }
  return out;
}

/**
 * Makes an arbitrary error message safe to store and render: no control characters, no angle
 * brackets (so it can never look like markup), single spaces, and a bounded length.
 */
export function sanitizeSourceError(message: string): string {
  const flat = replaceControlChars(message)
    .replace(/[<>]/g, '')
    .replace(WHITESPACE_RE, ' ')
    .trim();

  if (flat.length <= MAX_SOURCE_ERROR_LENGTH) return flat;
  return `${flat.slice(0, MAX_SOURCE_ERROR_LENGTH - 1)}…`;
}
