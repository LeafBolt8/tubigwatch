import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import SourceHealthBanner from '@/components/source-health-banner';
import type { ConcessionaireHealth, SourceHealthMap } from '@/lib/schemas/source-health';

const NOW = new Date('2026-12-09T04:00:00Z').getTime();

function health(overrides: Partial<ConcessionaireHealth> = {}): ConcessionaireHealth {
  return {
    status: 'ok',
    outageCount: 3,
    lastSuccessAt: NOW,
    lastAttemptAt: NOW,
    preservedStale: false,
    ...overrides,
  };
}

// The Vitest include glob covers `*.test.ts`, so this file uses createElement rather than JSX.
function render(sourceStatus?: SourceHealthMap, referenceNowMs?: number): string {
  return renderToStaticMarkup(createElement(SourceHealthBanner, { sourceStatus, referenceNowMs }));
}

describe('SourceHealthBanner', () => {
  it('renders nothing when no health map was stored', () => {
    expect(render(undefined)).toBe('');
  });

  it('renders nothing when both concessionaires are ok', () => {
    expect(render({ maynilad: health(), manila_water: health() })).toBe('');
  });

  it('names an unavailable source and what is still shown', () => {
    const html = render({
      maynilad: health({
        status: 'unavailable',
        outageCount: 0,
        preservedStale: false,
        lastSuccessAt: null,
        error: 'emergency: returned 403 Forbidden',
      }),
      manila_water: health(),
    });

    expect(html).toContain('role="status"');
    expect(html).toContain('Maynilad live advisories are currently unavailable');
    expect(html).toContain('Showing Manila Water advisories only');
    expect(html).toContain('403 Forbidden');
    expect(html).not.toContain('Manila Water live advisories');
  });

  it('explains a carried-forward stale list with the last confirmed Manila time', () => {
    const html = render({
      maynilad: health({ status: 'degraded', preservedStale: true, lastSuccessAt: NOW }),
      manila_water: health(),
    });

    expect(html).toContain('Showing the last confirmed advisories from');
    expect(html).toContain('(Manila time)');
    expect(html).toContain('Dec 9, 12:00');
  });

  it('explains a search-grounded fallback without looking like a stale list', () => {
    const html = render({
      maynilad: health({ status: 'degraded', outageCount: 2, preservedStale: false, fallbackUsed: true }),
      manila_water: health(),
    });

    expect(html).toContain('role="status"');
    expect(html).toContain('temporarily blocked');
    expect(html).toContain('confirmed by Google Search');
    expect(html).not.toContain('Showing the last confirmed advisories from');
  });

  it('warns that a truncated list may be incomplete', () => {
    const html = render({
      maynilad: health({ status: 'degraded', preservedStale: false, truncated: true }),
      manila_water: health(),
    });

    expect(html).toContain('The Maynilad list may be incomplete');
    expect(html).toContain('the fetch stopped before the last page');
  });

  it('flags a Maynilad source marked ok whose last success is older than 36 hours', () => {
    const staleAt = NOW - 37 * 60 * 60 * 1000;
    const html = render(
      {
        maynilad: health({ lastSuccessAt: staleAt }),
        manila_water: health(),
      },
      NOW,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('Maynilad');
    expect(html).toContain('36 hours');
    expect(html).not.toContain('Manila Water live updates');
  });

  it('flags a stale Manila Water source in reverse', () => {
    const html = render(
      {
        maynilad: health(),
        manila_water: health({ lastSuccessAt: NOW - 40 * 60 * 60 * 1000 }),
      },
      NOW,
    );

    expect(html).toContain('role="status"');
    expect(html).toContain('Manila Water');
    expect(html).toContain('36 hours');
    expect(html).not.toContain('Maynilad has not updated');
  });
});
