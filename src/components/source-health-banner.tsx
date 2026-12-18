import { staleSourceKeys, type SourceHealthMap } from '@/lib/schemas/source-health';

/**
 * States that a concessionaire feed is not fully healthy.
 *
 * The dashboard must never show a blocked source as a quiet day, but it also must not shout on a
 * healthy one: this component renders nothing unless a source is degraded or unavailable.
 */

const LABELS: Record<keyof SourceHealthMap, string> = {
  maynilad: 'Maynilad',
  manila_water: 'Manila Water',
};

const OTHER: Record<keyof SourceHealthMap, string> = {
  maynilad: 'Manila Water',
  manila_water: 'Maynilad',
};

const MANILA_TIME_ZONE = 'Asia/Manila';

/** Deterministic across machines: the timezone is explicit, never the host default. */
export function formatManilaTime(ms: number): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: MANILA_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

type Note = { text: string; error?: string };

function notesFor(sourceStatus: SourceHealthMap, referenceNowMs?: number): Note[] {
  const notes: Note[] = [];
  const staleKeys = referenceNowMs === undefined ? [] : staleSourceKeys(sourceStatus, referenceNowMs);

  for (const key of ['maynilad', 'manila_water'] as const) {
    const health = sourceStatus[key];
    const label = LABELS[key];

    if (health.status === 'ok') {
      if (!staleKeys.includes(key)) continue;
      const since =
        health.lastSuccessAt !== null
          ? ` Last confirmed advisories are from ${formatManilaTime(health.lastSuccessAt)} (Manila time).`
          : '';
      const text = `${label} has not updated for more than 36 hours.${since}`;
      notes.push(health.error ? { text, error: health.error } : { text });
      continue;
    }

    let text: string;
    if (health.status === 'unavailable') {
      text = `${label} live advisories are currently unavailable. Showing ${OTHER[key]} advisories only until the feed recovers.`;
    } else if (health.preservedStale && health.lastSuccessAt !== null) {
      text = `${label} live updates are temporarily unreachable. Showing the last confirmed advisories from ${formatManilaTime(health.lastSuccessAt)} (Manila time).`;
    } else if (health.fallbackUsed) {
      text = `${label}'s direct feed is temporarily blocked. Showing ${label} advisories confirmed by Google Search until the feed recovers.`;
    } else if (health.truncated) {
      text = `The ${label} list may be incomplete because the fetch stopped before the last page.`;
    } else {
      text = `${label} returned a partial list. Some advisories may be missing.`;
    }

    notes.push(health.error ? { text, error: health.error } : { text });
  }

  return notes;
}

export default function SourceHealthBanner({
  sourceStatus,
  referenceNowMs,
}: {
  sourceStatus?: SourceHealthMap;
  referenceNowMs?: number;
}) {
  if (!sourceStatus) return null;

  const notes = notesFor(sourceStatus, referenceNowMs);
  if (notes.length === 0) return null;

  return (
    // A div, not a section: the dashboard renders this above its only h1, so a heading here would
    // break the page's heading order. role="status" already gives it a polite live region.
    <div
      role="status"
      aria-live="polite"
      className="mb-6 rounded border border-amber-300 bg-amber-50 px-4 py-3 text-zinc-900"
    >
      <p className="text-base font-semibold">Some advisory feeds need attention</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {notes.map((note) => (
          <li key={note.text}>
            {note.text}
            {note.error ? <span className="mt-1 block text-sm text-zinc-700">{note.error}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
