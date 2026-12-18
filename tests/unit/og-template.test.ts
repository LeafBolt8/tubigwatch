import fs from 'node:fs';
import path from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const { capture, getCachedOutages } = vi.hoisted(() => {
  process.env.GEMINI_API_KEY = 'test-key';
  return {
    capture: { element: null as unknown, options: null as unknown },
    getCachedOutages: vi.fn(),
  };
});

vi.mock('next/og', () => ({
  ImageResponse: class ImageResponse {
    constructor(element: unknown, options: unknown) {
      capture.element = element;
      capture.options = options;
    }
  },
}));

vi.mock('@/lib/cache/outages', () => ({
  getCachedGeminiOutages: getCachedOutages,
}));

import { createOgImage, OG_CONTENT_TYPE, OG_SIZE } from '@/lib/seo/og-template';

const ogRouteFiles = [
  'src/app/opengraph-image.tsx',
  'src/app/map/opengraph-image.tsx',
  'src/app/privacy/opengraph-image.tsx',
  'src/app/city/[slug]/opengraph-image.tsx',
  'src/app/barangay/[slug]/opengraph-image.tsx',
];

describe('flat brand OG template', () => {
  it('contains no CSS gradient strings and renders a flat TubigWatch card', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/seo/og-template.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/gradient/i);

    createOgImage('Outage Map', 'Metro Manila water service advisories');

    expect(OG_SIZE).toEqual({ width: 1200, height: 630 });
    expect(OG_CONTENT_TYPE).toBe('image/png');
    expect(capture.options).toEqual(OG_SIZE);

    const markup = renderToStaticMarkup(capture.element as ReactElement);
    expect(markup).toContain('#f8fafc');
    expect(markup).toContain('#0284c7');
    expect(markup).toContain('<svg');
    expect(markup).toContain('viewBox="0 0 24 24"');
    expect(markup).toContain('TubigWatch');
    expect(markup).toContain('Outage Map');
    expect(markup).toContain('Metro Manila water service advisories');
    expect(markup.toLowerCase()).not.toContain('gradient');
  });

  it('declares the Node.js runtime on every Open Graph image route', () => {
    for (const file of ogRouteFiles) {
      const source = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(source).toMatch(/export const runtime = 'nodejs'/);
    }
  });

  it('barangay Open Graph image falls back to a clean card when the cached reader throws', async () => {
    getCachedOutages.mockRejectedValueOnce(new Error('offline Redis'));

    const mod = await import('@/app/barangay/[slug]/opengraph-image');
    await mod.default({ params: Promise.resolve({ slug: 'unknown-place' }) });

    const markup = renderToStaticMarkup(capture.element as ReactElement);
    expect(markup).toContain('TubigWatch');
    expect(markup).toContain('Unknown Place');
    expect(getCachedOutages).toHaveBeenCalledTimes(1);
  });
});
