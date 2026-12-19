import { beforeEach, describe, expect, test, vi } from 'vitest';

const { limit, getCachedMayniladOutages, getCachedGeminiOutages } = vi.hoisted(() => ({
  limit: vi.fn(async () => ({ success: true })),
  getCachedMayniladOutages: vi.fn(async () => ({
    outages: [],
    freshness: 'unavailable' as const,
    sourceErrors: ['live scraper must not run'],
    truncated: false,
  })),
  getCachedGeminiOutages: vi.fn(async () => ({
    outages: [] as Array<Record<string, unknown>>,
    errors: [] as string[],
    fetchedAt: null as number | null,
    referenceNowMs: Date.now(),
  })),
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

const syncedMayniladOutage = {
  id: '19c59ea8149743c2-manila',
  concessionaire: 'maynilad' as const,
  status: 'scheduled' as const,
  reason: 'Network Repair Activity',
  startsAt: '2026-12-20T14:00:00.000Z',
  endsAt: '2026-12-20T22:00:00.000Z',
  affectedAreas: [
    {
      barangays: [{ name: 'Brgys. 38', city: 'Manila', province: 'Metro Manila' as const }],
    },
  ],
  source: {
    url: 'https://www.mayniladwater.com.ph/corporate/customers/service-advisories/',
    fetchedAt: '2026-12-19T07:01:40.599Z',
  },
  confidence: 'official' as const,
};

beforeEach(() => {
  limit.mockClear();
  limit.mockResolvedValue({ success: true });
  getCachedMayniladOutages.mockClear();
  getCachedGeminiOutages.mockReset();
  getCachedGeminiOutages.mockResolvedValue({
    outages: [],
    errors: [],
    fetchedAt: null,
    referenceNowMs: Date.now(),
  });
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

describe('GET /api/outages cached snapshot', () => {
  test('default request serves the Redis snapshot and never calls the live Maynilad scraper', async () => {
    getCachedGeminiOutages.mockResolvedValueOnce({
      outages: [syncedMayniladOutage],
      errors: [],
      fetchedAt: 1797663700599,
      referenceNowMs: Date.now(),
    });

    const res = await GET(request('/api/outages'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.outages).toHaveLength(1);
    expect(body.outages[0].id).toBe('19c59ea8149743c2-manila');
    expect(body.freshness).toBe('fresh');
    expect(body.sourceErrors).toEqual([]);
    expect(getCachedGeminiOutages).toHaveBeenCalledTimes(1);
    expect(getCachedMayniladOutages).not.toHaveBeenCalled();
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  test('source=gemini stays an alias for the cached snapshot', async () => {
    getCachedGeminiOutages.mockResolvedValueOnce({
      outages: [syncedMayniladOutage],
      errors: [],
      fetchedAt: 1797663700599,
      referenceNowMs: Date.now(),
    });

    const res = await GET(request('/api/outages?source=gemini'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.outages).toHaveLength(1);
    expect(getCachedGeminiOutages).toHaveBeenCalledTimes(1);
    expect(getCachedMayniladOutages).not.toHaveBeenCalled();
    expect(res.headers.get('cache-control')).toContain('no-store');
  });

  test('removes filesystem paths from sourceErrors but keeps the rest of the message', async () => {
    getCachedGeminiOutages.mockResolvedValueOnce({
      outages: [],
      errors: [
        "emergency: browserType.launch: Executable doesn't exist at /home/sbx_user1051/.cache/ms-playwright/chromium_headless_shell-1248/chr",
        'C:\\Users\\leafb\\AppData\\Local\\ms-playwright\\chromium.exe failed on https://www.mayniladwater.com.ph/wp-json/interruptions/emergency',
      ],
      fetchedAt: 1797663700599,
      referenceNowMs: Date.now(),
    });

    const res = await GET(request('/api/outages'));
    const body = await res.json();
    const errors: string[] = body.sourceErrors;

    expect(res.status).toBe(200);
    expect(body.freshness).toBe('stale');
    expect(errors).toHaveLength(2);
    for (const error of errors) {
      expect(error).not.toMatch(/\/home\//);
      expect(error).not.toMatch(/[A-Za-z]:\\/);
      expect(error).toContain('[redacted-path]');
    }
    expect(errors[1]).toContain('https://www.mayniladwater.com.ph/wp-json/interruptions/emergency');
  });
});
