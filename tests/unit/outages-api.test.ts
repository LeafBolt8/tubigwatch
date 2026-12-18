import { beforeEach, describe, expect, test, vi } from 'vitest';

const { limit, getCachedMayniladOutages, getCachedGeminiOutages } = vi.hoisted(() => ({
  limit: vi.fn(async () => ({ success: true })),
  getCachedMayniladOutages: vi.fn(async () => ({
    outages: [],
    freshness: 'fresh' as const,
    sourceErrors: [],
    truncated: false,
  })),
  getCachedGeminiOutages: vi.fn(async () => ({ outages: [], errors: [] })),
}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn(() => '1 m');
    limit = limit;
  },
}));

vi.mock('@upstash/redis', () => ({
  Redis: class {},
}));

vi.mock('@/lib/cache/outages', () => ({
  getCachedMayniladOutages,
  getCachedGeminiOutages,
}));

import { NextRequest } from 'next/server';

import { GET } from '@/app/api/outages/route';

function request(path = '/api/outages?source=fixtures') {
  return new NextRequest(`http://localhost${path}`, { headers: { 'x-forwarded-for': '203.0.113.9' } });
}

beforeEach(() => {
  limit.mockClear();
  limit.mockResolvedValue({ success: true });
});

describe('GET /api/outages rate limit', () => {
  test('answers 200 for a normal fixtures request', async () => {
    const res = await GET(request());

    expect(res.status).toBe(200);
  });

  test('returns 429 when the limiter refuses the request', async () => {
    limit.mockResolvedValueOnce({ success: false });

    const res = await GET(request());

    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBeTruthy();
    expect(await res.json()).toEqual({ error: 'Too many requests. Please try again later.' });
  });

  test('keys the limiter on the first forwarded address', async () => {
    await GET(request());

    expect(limit).toHaveBeenCalledWith('203.0.113.9');
  });
});
