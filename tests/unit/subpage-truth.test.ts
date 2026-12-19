import fs from 'node:fs';
import path from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { cacheResult, historyResult, searchParamsRef } = vi.hoisted(() => ({
  cacheResult: {
    current: {
      outages: [] as unknown[],
      errors: [] as string[],
      fetchedAt: null as number | null,
      referenceNowMs: Date.UTC(2026, 11, 13, 4, 0, 0),
    },
  },
  historyResult: { current: [] as unknown[] },
  searchParamsRef: { current: new URLSearchParams() },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => searchParamsRef.current,
  usePathname: () => '/cities',
}));

vi.mock('next/dynamic', () => ({
  default: () =>
    function DynamicStub() {
      return createElement('div', { 'data-testid': 'outage-map' });
    },
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) =>
    createElement('a', { href }, children),
}));

vi.mock('@/lib/cache/outages', () => ({
  getCachedGeminiOutages: async () => cacheResult.current,
}));
vi.mock('@/lib/cache/history', () => ({
  getHistoricalOutages: async () => historyResult.current,
}));

import Dashboard from '@/components/dashboard';
import MapClient from '@/components/map-client';
import OutageCard from '@/components/outage-card';
import CitiesPage from '@/app/cities/page';
import type { Outage } from '@/lib/schemas/outage';

const NOW = Date.UTC(2026, 11, 13, 4, 0, 0);

function makeOutage(overrides: Partial<Outage> = {}): Outage {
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
    ...overrides,
  };
}

function renderDashboard(props: { outages: Outage[]; sourceErrors: string[] }) {
  return renderToStaticMarkup(
    createElement(Dashboard, {
      outages: props.outages,
      sourceErrors: props.sourceErrors,
      snapshotAt: null,
      referenceNowMs: NOW,
    }),
  );
}

describe('MapClient honest empty states', () => {
  it('says no active or scheduled outages when no filters are applied', () => {
    searchParamsRef.current = new URLSearchParams();
    const html = renderToStaticMarkup(
      createElement(MapClient, { outages: [], sourceErrors: [] }),
    );

    expect(html).toContain('No active or scheduled outages reported right now.');
    expect(html).not.toContain('No outages match your current filters.');
    expect(html).not.toContain('No outages match the selected filters.');
  });

  it('says no outages match the current filters when filters are active', () => {
    searchParamsRef.current = new URLSearchParams('status=active');
    const html = renderToStaticMarkup(
      createElement(MapClient, { outages: [makeOutage()], sourceErrors: [] }),
    );

    expect(html).toContain('No outages match your current filters.');
    expect(html).not.toContain('No active or scheduled outages reported right now.');
  });

  it('says the map data is temporarily unavailable when the store errored with no rows', () => {
    searchParamsRef.current = new URLSearchParams();
    const html = renderToStaticMarkup(
      createElement(MapClient, { outages: [], sourceErrors: ['Database connection failed.'] }),
    );

    expect(html).toContain('Map data temporarily unavailable');
    expect(html).not.toContain('No active or scheduled outages reported right now.');
    expect(html).not.toContain('No outages match your current filters.');
  });
});

describe('OutageCard and accessibility polish', () => {
  it('never calls window.alert and shows inline copy feedback with a calendar reminder button', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/outage-card.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/\balert\s*\(/);
    expect(source).not.toMatch(/window\.alert/);
    expect(source).toMatch(/aria-live="polite"/);
    expect(source).toContain('Copied');
    expect(source).toContain('buildOutageIcs');
    expect(source).toMatch(/min-h-11/);
    expect(source).toMatch(/min-w-11/);

    searchParamsRef.current = new URLSearchParams();
    const html = renderToStaticMarkup(
      createElement(OutageCard, { outage: makeOutage(), now: new Date(NOW) }),
    );
    expect(html).toContain('Remind');
    expect(html).toContain('aria-live="polite"');
  });

  it('gives the install prompt dismiss and install controls 44px hit areas', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/install-prompt.tsx'),
      'utf8',
    );
    expect(source).toMatch(/aria-label="Dismiss install prompt"[\s\S]{0,300}min-h-11 min-w-11/);
  });

  it('associates admin labels with their inputs and disables smooth scroll for reduced motion', () => {
    const admin = fs.readFileSync(path.resolve(process.cwd(), 'src/app/admin/page.tsx'), 'utf8');
    expect(admin).toContain('htmlFor="admin-password"');
    expect(admin).toContain('id="admin-password"');
    expect(admin).toContain('htmlFor="admin-outages"');
    expect(admin).toContain('id="admin-outages"');

    const dashboard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dashboard.tsx'),
      'utf8',
    );
    expect(dashboard).toContain('Official advisories &');
    expect(dashboard).toContain('prefers-reduced-motion');
  });
});

describe('Dashboard official advisories and hotlines', () => {
  it('links both concessionaires to official channels and hotlines', () => {
    const html = renderDashboard({ outages: [], sourceErrors: [] });

    expect(html).toContain('Official advisories');
    expect(html).toContain('https://www.facebook.com/MayniladWater');
    expect(html).toContain('https://www.facebook.com/manilawater');
    expect(html).toContain('1626');
    expect(html).toContain('1627');
    expect(html).toMatch(/rel="noopener noreferrer"/);
    expect(html).toMatch(/target="_blank"/);
  });
});

describe('Cities and map data truth', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it('shows a status notice and an honest unavailable timestamp when the cities store errors', async () => {
    cacheResult.current = {
      outages: [],
      errors: ['Database connection failed.'],
      fetchedAt: null,
      referenceNowMs: NOW,
    };
    historyResult.current = [];

    const element = await CitiesPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('role="status"');
    expect(html).toContain('Database connection failed.');
    expect(html).toContain('Updated: Snapshot time unavailable');
    expect(html).not.toMatch(/Updated:\s*\d{1,2}:\d{2}/);
  });

  it('shows the real formatted snapshot time and warns on stale errors', async () => {
    cacheResult.current = {
      outages: [],
      errors: ['WARNING: Data is 48 hours old. The scraper may be broken.'],
      fetchedAt: NOW,
      referenceNowMs: NOW,
    };
    historyResult.current = [];

    const element = await CitiesPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('role="status"');
    expect(html).toContain('WARNING: Data is 48 hours old.');
    expect(html).toMatch(/Updated:\s*12:00\s*PM/i);
  });

  it('warns on cities when a per-source health record is stale even without an error string', async () => {
    cacheResult.current = {
      outages: [],
      errors: [],
      fetchedAt: NOW,
      referenceNowMs: NOW,
      sourceStatus: {
        maynilad: {
          status: 'ok',
          outageCount: 0,
          lastSuccessAt: NOW - 40 * 60 * 60 * 1000,
          lastAttemptAt: NOW,
          preservedStale: false,
        },
        manila_water: {
          status: 'ok',
          outageCount: 0,
          lastSuccessAt: NOW,
          lastAttemptAt: NOW,
          preservedStale: false,
        },
      },
    } as typeof cacheResult.current;
    historyResult.current = [];

    const element = await CitiesPage({ searchParams: Promise.resolve({}) });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('role="status"');
    expect(html).toContain('Maynilad has not updated for more than 36 hours.');
  });
});

describe('Loading skeletons and error boundaries', () => {
  it('remove the stale Maynilad AI loading copy and honor reduced motion', () => {
    const homeLoading = fs.readFileSync(
      path.resolve(process.cwd(), 'src/app/(home)/loading.tsx'),
      'utf8',
    );
    expect(homeLoading).not.toContain('Contacting Maynilad AI');
    expect(homeLoading).toContain('Loading water service advisories…');
    expect(homeLoading).toMatch(/motion-reduce:animate-none/);

    for (const file of ['src/app/cities/loading.tsx', 'src/app/map/loading.tsx']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).toMatch(/motion-reduce:animate-none/);
    }
  });

  it('renders the custom not-found page with links back to the main routes', () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), 'src/app/not-found.tsx'), 'utf8');
    expect(source).toContain('Page not found');
    expect(source).toContain('tubigwatch.png');
    expect(source).toContain('href="/"');
    expect(source).toContain('href="/cities"');
    expect(source).toContain('href="/map"');
  });
});
