import { describe, expect, it } from 'vitest';

import nextConfig from '../../next.config';

async function getHeaderMap(): Promise<Map<string, string>> {
  const groups = (await nextConfig.headers?.()) ?? [];
  expect(groups.length).toBeGreaterThan(0);

  const headers = new Map<string, string>();
  for (const group of groups) {
    for (const header of group.headers) {
      headers.set(header.key.toLowerCase(), header.value);
    }
  }
  return headers;
}

describe('security headers', () => {
  it('explicitly blocks plugins in the CSP and keeps the other directives and unsafe-inline bootstrap support', async () => {
    const headers = await getHeaderMap();
    const csp = headers.get('content-security-policy') ?? '';

    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it('removes deprecated X-XSS-Protection', async () => {
    const headers = await getHeaderMap();
    expect(headers.has('x-xss-protection')).toBe(false);
  });

  it('keeps nosniff, referrer policy, COOP, CORP, HSTS, frame denial and permissions policy', async () => {
    const headers = await getHeaderMap();

    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('strict-transport-security')).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(headers.get('permissions-policy')).toBe(
      'camera=(), microphone=(), geolocation=(self)',
    );
  });
});
