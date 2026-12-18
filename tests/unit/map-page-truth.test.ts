import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { cacheResult, mapClientProps } = vi.hoisted(() => ({
  cacheResult: {
    current: {
      outages: [] as unknown[],
      errors: [] as string[],
      fetchedAt: null as number | null,
      referenceNowMs: Date.UTC(2026, 11, 13, 4, 0, 0),
    },
  },
  mapClientProps: { current: undefined as Record<string, unknown> | undefined },
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) =>
    createElement('a', { href }, children),
}));

vi.mock('@/lib/cache/outages', () => ({
  getCachedGeminiOutages: async () => cacheResult.current,
}));

vi.mock('@/components/map-client', () => ({
  default: (props: Record<string, unknown>) => {
    mapClientProps.current = props;
    return createElement('div', { 'data-testid': 'map-client-stub' });
  },
}));

import MapPage from '@/app/map/page';
import type { Outage } from '@/lib/schemas/outage';

const NOW = Date.UTC(2026, 11, 13, 4, 0, 0);

function makeOutage(): Outage {
  return {
    id: 'maynilad-qc-kalusugan-20261213',
    concessionaire: 'maynilad',
    status: 'scheduled',
    reason: 'Scheduled valve repair along Quirino Highway.',
    startsAt: new Date(NOW + 2 * 60 * 60 * 1000),
    endsAt: new Date(NOW + 6 * 60 * 60 * 1000),
    affectedAreas: [
      {
        barangays: [{ name: 'Kalusugan', city: 'Quezon City', province: 'Metro Manila' }],
        streets: ['Quirino Highway'],
      },
    ],
    source: {
      url: 'https://www.mayniladwater.com.ph/advisories/qc-kalusugan',
      fetchedAt: new Date(NOW),
    },
    confidence: 'official',
    city: 'Quezon City',
  };
}

describe('Map page data truth', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    mapClientProps.current = undefined;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it('removes AI Extraction copy and derives real snapshot freshness on the map', async () => {
    cacheResult.current = {
      outages: [],
      errors: ['Database connection failed.'],
      fetchedAt: null,
      referenceNowMs: NOW,
    };

    const element = await MapPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(element);

    expect(html).not.toContain('AI Extraction');
    expect(html).toContain('Updated: Snapshot time unavailable');
    expect(html).toContain('Database connection failed.');
    expect(mapClientProps.current?.sourceErrors).toEqual(['Database connection failed.']);
  });

  it('formats a real stored snapshot timestamp on the live map', async () => {
    cacheResult.current = {
      outages: [makeOutage()],
      errors: [],
      fetchedAt: NOW,
      referenceNowMs: NOW,
    };

    const element = await MapPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(element);

    expect(html).not.toContain('AI Extraction');
    expect(html).toMatch(/Updated:\s*12:00\s*PM/i);
    expect(mapClientProps.current?.sourceErrors).toEqual([]);
  });
});
