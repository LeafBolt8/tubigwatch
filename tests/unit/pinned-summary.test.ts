import { describe, expect, it } from 'vitest';

import { pinnedSummaryText } from '@/lib/utils/pinned-summary';

describe('pinnedSummaryText', () => {
  it('renders nothing when the resident has no pinned area', () => {
    expect(pinnedSummaryText(0, 0)).toBeNull();
    expect(pinnedSummaryText(0, 3)).toBeNull();
  });

  it('says all clear in plain words when no outage touches the pins', () => {
    expect(pinnedSummaryText(1, 0)).toBe('All clear in your 1 pinned area');
    expect(pinnedSummaryText(2, 0)).toBe('All clear in your 2 pinned areas');
  });

  it('counts the outbreaks that touch the pins', () => {
    expect(pinnedSummaryText(2, 1)).toBe('1 active or scheduled outage in your pinned areas');
    expect(pinnedSummaryText(1, 2)).toBe('2 outages in your pinned areas');
    expect(pinnedSummaryText(3, 7)).toBe('7 outages in your pinned areas');
  });
});
