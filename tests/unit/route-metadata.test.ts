import type { Metadata } from 'next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/dashboard', () => ({ default: () => null }));
vi.mock('@/components/map-client', () => ({ default: () => null }));
vi.mock('@/lib/cache/outages', () => ({
  getCachedGeminiOutages: async () => ({
    outages: [],
    errors: [],
    fetchedAt: null,
    referenceNowMs: 0,
  }),
}));
vi.mock('@/lib/cache/history', () => ({
  getHistoricalOutages: async () => [],
}));

import { metadata as homeMetadata } from '@/app/(home)/page';
import { metadata as mapMetadata } from '@/app/map/page';
import { metadata as privacyMetadata } from '@/app/privacy/page';

type ReadableMetadata = {
  title?: unknown;
  description?: unknown;
  canonical?: unknown;
  ogTitle?: unknown;
  ogDescription?: unknown;
  ogUrl?: unknown;
  ogSiteName?: unknown;
  ogType?: unknown;
  twitterCard?: unknown;
  twitterTitle?: unknown;
  twitterDescription?: unknown;
};

function readMetadata(metadata: Metadata): ReadableMetadata {
  const openGraph = (metadata.openGraph ?? {}) as Record<string, unknown>;
  const twitter = (metadata.twitter ?? {}) as Record<string, unknown>;

  return {
    title: metadata.title,
    description: metadata.description,
    canonical: metadata.alternates?.canonical,
    ogTitle: openGraph.title,
    ogDescription: openGraph.description,
    ogUrl: openGraph.url,
    ogSiteName: openGraph.siteName,
    ogType: openGraph.type,
    twitterCard: twitter.card,
    twitterTitle: twitter.title,
    twitterDescription: twitter.description,
  };
}

const pages = [
  ['home', homeMetadata, '/'],
  ['map', mapMetadata, '/map'],
  ['privacy', privacyMetadata, '/privacy'],
] as const;

const originalKey = process.env.GEMINI_API_KEY;

beforeEach(() => {
  process.env.GEMINI_API_KEY = 'test-key';
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = originalKey;
});

describe('route metadata completeness', () => {
  it('exports a unique descriptive title, description, canonical, Open Graph and Twitter card for each route', () => {
    const titles: string[] = [];
    const descriptions: string[] = [];

    for (const [, metadata, canonical] of pages) {
      const fields = readMetadata(metadata);

      expect(typeof fields.title).toBe('string');
      expect(typeof fields.description).toBe('string');
      const title = String(fields.title);
      const description = String(fields.description);

      expect(title).not.toBe('TubigWatch');
      expect(title).toMatch(/TubigWatch/);
      expect(description.length).toBeGreaterThan(40);
      expect(fields.canonical).toBe(canonical);

      expect(fields.ogTitle).toBe(fields.title);
      expect(fields.ogDescription).toBe(fields.description);
      expect(fields.ogUrl).toBe(canonical);
      expect(fields.ogSiteName).toBe('TubigWatch');
      expect(fields.ogType).toBe('website');

      expect(fields.twitterCard).toBe('summary_large_image');
      expect(fields.twitterTitle).toBe(fields.title);
      expect(fields.twitterDescription).toBe(fields.description);

      titles.push(title);
      descriptions.push(description);
    }

    expect(new Set(titles).size).toBe(pages.length);
    expect(new Set(descriptions).size).toBe(pages.length);
    expect(new Set(pages.map(([, , canonical]) => canonical)).size).toBe(pages.length);
  });
});

