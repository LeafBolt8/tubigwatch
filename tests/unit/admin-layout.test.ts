import { describe, expect, test } from 'vitest';

import { metadata } from '@/app/admin/layout';

describe('/admin metadata', () => {
  test('keeps the admin panel out of search indexes', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(metadata.title).toBe('Admin · TubigWatch');
  });
});
