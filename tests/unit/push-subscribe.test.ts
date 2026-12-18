import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { set, limit } = vi.hoisted(() => ({
  set: vi.fn(async () => 'OK'),
  limit: vi.fn(async () => ({ success: true })),
}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = vi.fn(() => '10 m');
    limit = limit;
  },
}));

vi.mock('@upstash/redis', () => ({
  Redis: class {
    set = set;
  },
}));

import { NextRequest } from 'next/server';

import { POST } from '@/app/api/push/subscribe/route';

const VALID_BODY = {
  subscription: {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-sub-1',
    expirationTime: null,
    keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
  },
  favorites: [{ type: 'barangay' as const, name: 'baesa' }],
};

function request(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/push/subscribe', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9', ...headers },
  });
}

beforeEach(() => {
  set.mockClear();
  set.mockResolvedValue('OK');
  limit.mockClear();
  limit.mockResolvedValue({ success: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('push subscription route', () => {
  test('stores a valid subscription under its endpoint', async () => {
    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(set).toHaveBeenCalledWith(
      'push-sub:https://fcm.googleapis.com/fcm/send/test-sub-1',
      VALID_BODY,
    );
  });

  test('rejects an invalid payload without writing', async () => {
    const response = await POST(
      request({
        subscription: { endpoint: 'not-a-url', keys: { p256dh: '', auth: '' } },
        favorites: [{ type: 'street', name: 'baesa' }],
      }),
    );

    expect(response.status).toBe(400);
    expect(set).not.toHaveBeenCalled();
  });

  test.each([
    'https://evil.example.com/hook',
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://169.254.169.254/latest',
    'https://fcm.googleapis.com:8443/x',
    'https://user:pass@fcm.googleapis.com/x',
  ])('rejects a disallowed endpoint host %s with 400', async (endpoint) => {
    const response = await POST(
      request({
        ...VALID_BODY,
        subscription: { ...VALID_BODY.subscription, endpoint },
      }),
    );

    expect(response.status).toBe(400);
    expect(set).not.toHaveBeenCalled();
  });

  test('rejects a body larger than 16 KB with 413', async () => {
    const oversized = JSON.stringify({ ...VALID_BODY, padding: 'x'.repeat(17 * 1024) });

    const response = await POST(request(oversized));

    expect(response.status).toBe(413);
    expect(set).not.toHaveBeenCalled();
  });

  test('rejects an oversized content-length header before reading the body', async () => {
    const response = await POST(
      request(VALID_BODY, { 'content-length': String(16 * 1024 + 1) }),
    );

    expect(response.status).toBe(413);
    expect(set).not.toHaveBeenCalled();
  });

  test('returns 429 with Retry-After when the limiter refuses the request', async () => {
    limit.mockResolvedValueOnce({ success: false });

    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBeTruthy();
    expect(await response.json()).toEqual({ error: 'Too many requests. Please try again later.' });
    expect(set).not.toHaveBeenCalled();
  });

  test('fails open on the limiter, but still validates the payload', async () => {
    limit.mockRejectedValueOnce(new Error('redis unavailable'));

    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(200);
  });

  test('reports a storage failure without leaking a success', async () => {
    set.mockRejectedValueOnce(new Error('redis down'));

    const response = await POST(request(VALID_BODY));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Could not save subscription.' });
  });
});
