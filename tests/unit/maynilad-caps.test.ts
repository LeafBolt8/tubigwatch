import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { fetchMayniladOutages } from '@/lib/ingestion/maynilad';

describe('Maynilad upstream response caps', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('rejects a response body larger than 2 MB without parsing it', async () => {
    const huge = `"${'a'.repeat(2 * 1024 * 1024 + 100)}"`;
    globalThis.fetch = vi.fn(async () =>
      new Response(huge, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const result = await fetchMayniladOutages({ maxPages: 1, timeoutMs: 10_000 });

    expect(result.outages).toEqual([]);
    expect(result.sourceErrors.length).toBeGreaterThan(0);
    expect(result.sourceErrors.join(' ')).toMatch(/2 MB|exceed|too large|limit/i);
  });
});
