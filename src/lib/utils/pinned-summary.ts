/**
 * One plain sentence for the pinned areas status strip. `null` means the resident has pinned
 * nothing, and the strip is not rendered at all.
 */
export function pinnedSummaryText(pinnedCount: number, outageCount: number): string | null {
  if (pinnedCount <= 0) return null;

  if (outageCount <= 0) {
    return `All clear in your ${pinnedCount} pinned ${pinnedCount === 1 ? 'area' : 'areas'}`;
  }
  if (outageCount === 1) {
    return '1 active or scheduled outage in your pinned areas';
  }
  return `${outageCount} outages in your pinned areas`;
}
