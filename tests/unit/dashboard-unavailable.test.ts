import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

import Dashboard from '@/components/dashboard';

function renderDashboard(props: { outages?: []; sourceErrors?: string[]; snapshotAt?: number | null } = {}) {
  return renderToStaticMarkup(
    createElement(Dashboard, {
      outages: props.outages ?? [],
      sourceErrors: props.sourceErrors ?? ['Database connection failed.'],
      snapshotAt: props.snapshotAt ?? null,
      sourceLabel: undefined,
    }),
  );
}

describe('Dashboard honest unavailable state', () => {
  test('does not claim All clear when sources errored and no outages are loaded', () => {
    const html = renderDashboard();

    expect(html).not.toContain('All clear!');
    expect(html).toContain('Snapshot time unavailable');
    expect(html).toMatch(/unavailable/i);
    expect(html).not.toMatch(/Updated:\s*\d{1,2}:\d{2}/);
  });

  test('still shows All clear when there are no errors and no outages', () => {
    const html = renderDashboard({ sourceErrors: [] });

    expect(html).toContain('All clear!');
  });
});
