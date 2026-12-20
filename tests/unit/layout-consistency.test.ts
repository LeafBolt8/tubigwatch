import fs from 'node:fs';
import path from 'node:path';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { pathnameRef } = vi.hoisted(() => ({ pathnameRef: { current: '/' } }));

vi.mock('next/navigation', () => ({
  usePathname: () => pathnameRef.current,
}));

vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({
      href,
      children,
      ...rest
    }: {
      href: string;
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => React.createElement('a', { href, ...rest }, children),
  };
});

vi.mock('next/image', async () => {
  const React = await import('react');
  return {
    default: (props: Record<string, unknown>) => React.createElement('img', props),
  };
});

import SiteHeader from '@/components/site-header';
import { PAGE_CONTAINER } from '@/components/site-shell';

const ROUTES = [
  '/',
  '/map',
  '/cities',
  '/city/makati',
  '/barangay/kalusugan-quezon-city',
  '/privacy',
  '/admin',
] as const;

function render(pathname: string): string {
  pathnameRef.current = pathname;
  return renderToStaticMarkup(createElement(SiteHeader));
}

function anchorTags(html: string): Array<string> {
  return html.match(/<a\b[^>]*>/g) ?? [];
}

function navAnchors(html: string): Array<string> {
  return anchorTags(html).filter((tag) => tag.includes('data-nav-item='));
}

function navLabel(tag: string): string {
  const match = tag.match(/data-nav-item="([^"]+)"/);
  if (!match) throw new Error(`nav anchor without label: ${tag}`);
  return match[1]!;
}

function isCurrent(tag: string): boolean {
  return tag.includes('aria-current="page"');
}

describe('shared SiteHeader', () => {
  it('renders the same brand lockup on every route', () => {
    const baseline = render('/');
    const brand = baseline.match(/<img\b[^>]*alt="TubigWatch"[^>]*>/)?.[0];
    expect(brand).toBeDefined();
    expect(brand).toContain('tubigwatch.png');
    expect(brand).toContain('width="1777"');
    expect(brand).toContain('height="372"');
    expect(brand).toContain('md:h-10');
    expect(brand).not.toContain('md:h-[70px]');

    for (const route of ROUTES) {
      const html = render(route);
      const routeBrand = html.match(/<img\b[^>]*alt="TubigWatch"[^>]*>/)?.[0];
      expect(routeBrand).toBe(brand);
      expect(html).not.toContain('Metro Manila water service advisories');
      expect(html).toContain('data-site-header');
    }
  });

  it('keeps the brand as the single h1 on home and not on subpages', () => {
    expect(render('/')).toMatch(/<h1[^>]*>[\s\S]*tubigwatch\.png[\s\S]*<\/h1>/);
    for (const route of ['/map', '/cities', '/city/makati', '/barangay/kalusugan-quezon-city', '/privacy', '/admin']) {
      expect(render(route)).not.toContain('<h1');
    }
  });

  it('renders the same nav items in the same order with active state per route', () => {
    for (const route of ROUTES) {
      const anchors = navAnchors(render(route));
      expect(anchors.map(navLabel)).toEqual(['Dashboard', 'Map', 'Cities']);
      expect(anchors.map((tag) => tag.match(/href="([^"]+)"/)?.[1])).toEqual(['/', '/map', '/cities']);
    }

    const currentLabels = (route: string) =>
      navAnchors(render(route)).filter(isCurrent).map(navLabel);

    expect(currentLabels('/')).toEqual(['Dashboard']);
    expect(currentLabels('/map')).toEqual(['Map']);
    expect(currentLabels('/cities')).toEqual(['Cities']);
    expect(currentLabels('/city/makati')).toEqual(['Cities']);
    expect(currentLabels('/barangay/kalusugan-quezon-city')).toEqual(['Cities']);
    expect(currentLabels('/privacy')).toEqual([]);
    expect(currentLabels('/admin')).toEqual([]);
  });

  it('gives every nav link at least a 44px touch target', () => {
    for (const tag of navAnchors(render('/'))) {
      expect(tag).toContain('min-h-11');
      expect(tag).toContain('min-w-11');
    }
  });

  it('renders one decorative icon inside each primary nav tab and keeps the accessible label', () => {
    const html = render('/');
    for (const label of ['Dashboard', 'Map', 'Cities']) {
      const inner = html.match(
        new RegExp(`<a\\b[^>]*data-nav-item="${label}"[^>]*>([\\s\\S]*?)<\\/a>`),
      )?.[1];
      expect(inner, label).toBeDefined();
      const svgs = inner!.match(/<svg\b[^>]*>/g) ?? [];
      expect(svgs, label).toHaveLength(1);
      expect(svgs[0], label).toContain('aria-hidden="true"');
      // Only the label text remains, so the link's accessible name is exactly the tab label.
      const text = inner!.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim();
      expect(text).toBe(label);
    }
  });

  it('uses compact mobile header padding and a tighter gap under the header', () => {
    const html = render('/');
    expect(html).toContain('p-3');
    expect(html).toContain('sm:px-5');
    expect(html).toContain('sm:py-3');
    expect(html).toContain('mb-3');
    expect(html).toContain('md:mb-4');
    expect(html).not.toContain('md:p-8 shadow-xl');
  });

  it('balances the three nav tabs as an equal-width row on mobile', () => {
    const html = render('/');
    const nav = html.match(/<nav\b[^>]*aria-label="Primary"[^>]*>/)?.[0];
    expect(nav).toBeDefined();
    expect(nav).toContain('grid');
    expect(nav).toContain('w-full');
    expect(nav).toContain('grid-cols-3');
    expect(nav).toContain('sm:flex');
    for (const tag of navAnchors(html)) {
      expect(tag).toContain('justify-center');
      expect(tag).toContain('text-xs');
    }
  });

  it('renders no subtitle under the brand logo and no leftover stack spacing', () => {
    for (const route of ROUTES) {
      const html = render(route);
      expect(html).not.toContain('Metro Manila water service advisories');
      expect(html).not.toContain('mt-0.5');
    }
    const html = render('/');
    const brandBlock = html.match(/<div data-site-brand[^>]*>[\s\S]*?<\/(?:h1|div)>/)?.[0];
    expect(brandBlock).toBeDefined();
    expect(brandBlock).not.toContain('flex-col');
    expect(brandBlock).not.toContain('<p');
  });
});

describe('shared page shell across routes', () => {
  const ROUTE_FILES = [
    'src/app/(home)/page.tsx',
    'src/app/(home)/loading.tsx',
    'src/app/map/page.tsx',
    'src/app/map/loading.tsx',
    'src/app/cities/page.tsx',
    'src/app/cities/loading.tsx',
    'src/app/city/[slug]/page.tsx',
    'src/app/barangay/[slug]/page.tsx',
    'src/app/privacy/page.tsx',
    'src/app/admin/page.tsx',
  ];

  it('uses the shared container width everywhere', () => {
    expect(PAGE_CONTAINER).toContain('max-w-[90rem]');
    expect(PAGE_CONTAINER).toContain('mx-auto');
    // Pass 15: narrower mobile side gutters (12px) so a 390px phone gets a 366px card.
    expect(PAGE_CONTAINER).toContain('px-3');
    expect(PAGE_CONTAINER).toContain('sm:px-6');
    expect(PAGE_CONTAINER).toContain('md:px-8');
    expect(PAGE_CONTAINER).toContain('pt-3');
    expect(PAGE_CONTAINER).toContain('md:pt-5');
    expect(PAGE_CONTAINER).toContain('pb-8');
    expect(PAGE_CONTAINER).not.toContain('mx-4');
    expect(PAGE_CONTAINER).not.toContain('py-8');
    expect(PAGE_CONTAINER).not.toContain('my-8');
  });

  it('renders the shared SiteHeader inside the shared container on every route', () => {
    for (const file of ROUTE_FILES) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source, file).toContain("import SiteHeader from '@/components/site-header'");
      expect(source, file).toContain("import { PAGE_CONTAINER } from '@/components/site-shell'");
      expect(source, file).toMatch(/<main className=\{PAGE_CONTAINER\}/);
      expect(source, file).toContain('<SiteHeader');
      expect(source, file).not.toMatch(/max-w-(?:3xl|5xl|7xl)/);
    }
  });

  it('keeps the dashboard toolbar actions but removes the duplicate nav links and brand header', () => {
    const dashboard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dashboard.tsx'),
      'utf8',
    );
    expect(dashboard).not.toContain('tubigwatch.png');
    expect(dashboard).toContain('Near Me');
    expect(dashboard).toContain('<EnablePush');
    expect(dashboard).not.toContain('View Map');
    expect(dashboard).not.toContain('Browse all cities');
  });

  it('keeps the mobile dashboard controls on single rows with a shorter search placeholder', () => {
    const dashboard = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/dashboard.tsx'),
      'utf8',
    );
    // Near Me and EnablePush share one non-wrapping row on mobile.
    expect(dashboard).toContain('flex-row flex-nowrap');
    // Status tabs scroll horizontally on one row instead of wrapping into a 2x2 box.
    expect(dashboard).toContain('overflow-x-auto');
    expect(dashboard).not.toContain('grid-cols-2 gap-1 rounded-lg');
    // Provider selector is three equal columns on mobile, with no full-width All Providers.
    expect(dashboard).toContain('grid w-full grid-cols-3');
    expect(dashboard).not.toContain('col-span-2');
    // Shorter placeholder fits the narrow search input.
    expect(dashboard).toContain('placeholder="Search by city, barangay…"');
    expect(dashboard).not.toContain('Search by city, barangay, or reason');
    // Tighter mobile card padding.
    expect(dashboard).toContain('p-3.5 sm:p-5 md:p-6');
    expect(dashboard).toContain('mb-3 sm:mb-4');
  });

  it('aligns the outage card schedule text left on mobile and right on desktop', () => {
    const card = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/outage-card.tsx'),
      'utf8',
    );
    // Root cause of the stray right-aligned "06:00 AM": the schedule span was text-right at all sizes.
    expect(card).toContain('text-left md:text-right');
    expect(card).not.toMatch(/text-xl md:text-2xl font-semibold text-zinc-700 text-right/);
    expect(card).toContain('p-4 sm:p-6');
  });

  it('removes duplicate top-level navigation buttons from subpages while keeping hierarchy and recovery links', () => {
    const noBackPages = [
      'src/app/map/page.tsx',
      'src/app/cities/page.tsx',
      'src/app/privacy/page.tsx',
      'src/app/admin/page.tsx',
      'src/app/city/[slug]/page.tsx',
      'src/app/barangay/[slug]/page.tsx',
    ];
    for (const file of noBackPages) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source, file).not.toContain('Back to Dashboard');
      expect(source, file).not.toContain('Browse all cities');
    }

    for (const file of ['src/app/city/[slug]/page.tsx', 'src/app/barangay/[slug]/page.tsx']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source, file).toContain('View on Map');
    }

    for (const file of ['src/app/not-found.tsx', 'src/app/error.tsx', 'src/app/global-error.tsx']) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source, file).toContain('Back to Dashboard');
    }
  });
});
