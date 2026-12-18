import { describe, expect, test, vi } from 'vitest';

import { notifyNewOutages } from '@/lib/push/notify';
import type { Outage } from '@/lib/schemas/outage';
import { maybeNotifyNewOutages } from '../../scripts/sync-maynilad';

type PushRecord = {
  subscription: { endpoint: string; expirationTime?: number | null; keys: { p256dh: string; auth: string } };
  favorites: Array<{ type: 'city' | 'barangay'; name: string }>;
};

const NOW = new Date('2026-12-18T02:00:00Z');

function makeOutage(id: string, concessionaire: Outage['concessionaire'] = 'maynilad'): Outage {
  return {
    id,
    concessionaire,
    status: 'active',
    reason: 'Water Service Interruption',
    startsAt: NOW,
    endsAt: new Date(NOW.getTime() + 6 * 3600 * 1000),
    affectedAreas: [
      {
        barangays: [{ name: 'Baesa', city: 'Quezon City', province: 'Metro Manila' }],
        streets: [],
        notes: '',
      },
    ],
    source: { url: 'https://example.com/advisories', fetchedAt: NOW },
    confidence: 'official',
  };
}

function record(endpoint: string, favorites: PushRecord['favorites']): PushRecord {
  return {
    subscription: { endpoint, expirationTime: null, keys: { p256dh: 'key', auth: 'auth' } },
    favorites,
  };
}

const VAPID = { subject: 'mailto:test@example.com', publicKey: 'public', privateKey: 'private' };

function makeStore(records: Record<string, PushRecord>) {
  return {
    keys: vi.fn(async () => Object.keys(records)),
    get: vi.fn(async (key: string) => records[key] ?? null),
    del: vi.fn(async () => 1),
  };
}

describe('notifyNewOutages', () => {
  test('notifies for a newly added Maynilad outage and matches favorites', async () => {
    const store = makeStore({
      'push-sub:https://fcm.googleapis.com/fcm/send/one': record(
        'https://fcm.googleapis.com/fcm/send/one',
        [{ type: 'barangay', name: 'baesa' }],
      ),
    });
    const send = vi.fn(async () => undefined);

    const stats = await notifyNewOutages([makeOutage('maynilad-new-1')], {
      redis: store,
      sendNotification: send,
      vapid: VAPID,
    });

    expect(stats).toEqual({ sent: 1, skipped: 0, removed: 0, invalid: 0 });
    expect(send).toHaveBeenCalledTimes(1);
    const [subscription, payload] = send.mock.calls[0] as unknown as [PushRecord['subscription'], string];
    expect(subscription.endpoint).toBe('https://fcm.googleapis.com/fcm/send/one');
    expect(payload).toContain('Baesa');
  });

  test('skips a subscription whose endpoint host is not allowlisted', async () => {
    const store = makeStore({
      'push-sub:https://evil.example.com/hook': record('https://evil.example.com/hook', [
        { type: 'barangay', name: 'baesa' },
      ]),
    });
    const send = vi.fn(async () => undefined);

    const stats = await notifyNewOutages([makeOutage('maynilad-new-1')], {
      redis: store,
      sendNotification: send,
      vapid: VAPID,
    });

    expect(stats.sent).toBe(0);
    expect(stats.invalid).toBe(1);
    expect(send).not.toHaveBeenCalled();
  });

  test('prunes 404 and 410 dead subscriptions, and isolates other send errors', async () => {
    const dead404 = 'https://fcm.googleapis.com/fcm/send/dead-404';
    const dead410 = 'https://fcm.googleapis.com/fcm/send/dead-410';
    const broken = 'https://fcm.googleapis.com/fcm/send/broken';
    const ok = 'https://fcm.googleapis.com/fcm/send/ok';
    const favorite = [{ type: 'barangay' as const, name: 'baesa' }];
    const store = makeStore({
      [`push-sub:${dead404}`]: record(dead404, favorite),
      [`push-sub:${dead410}`]: record(dead410, favorite),
      [`push-sub:${broken}`]: record(broken, favorite),
      [`push-sub:${ok}`]: record(ok, favorite),
    });
    const send = vi.fn(async (subscription: { endpoint: string }) => {
      if (subscription.endpoint === dead404) throw Object.assign(new Error('gone'), { statusCode: 404 });
      if (subscription.endpoint === dead410) throw Object.assign(new Error('gone'), { statusCode: 410 });
      if (subscription.endpoint === broken) throw new Error('temporary failure');
    });

    const stats = await notifyNewOutages([makeOutage('maynilad-new-1')], {
      redis: store,
      sendNotification: send,
      vapid: VAPID,
    });

    expect(stats.sent).toBe(1);
    expect(stats.removed).toBe(2);
    expect(store.del).toHaveBeenCalledWith(`push-sub:${dead404}`);
    expect(store.del).toHaveBeenCalledWith(`push-sub:${dead410}`);
    expect(store.del).not.toHaveBeenCalledWith(`push-sub:${broken}`);
    expect(send).toHaveBeenCalledTimes(4);
  });
});

describe('sync-maynilad push parity wiring', () => {
  test('skips notifications on --dry-run', async () => {
    const notify = vi.fn(async () => undefined);

    const result = await maybeNotifyNewOutages([makeOutage('maynilad-new-1')], true, notify);

    expect(result).toBe(false);
    expect(notify).not.toHaveBeenCalled();
  });

  test('notifies after a real sync and isolates push failures', async () => {
    const okNotify = vi.fn(async () => undefined);
    const failingNotify = vi.fn(async () => {
      throw new Error('push down');
    });

    const sent = await maybeNotifyNewOutages([makeOutage('maynilad-new-1')], false, okNotify);
    const failed = await maybeNotifyNewOutages([makeOutage('maynilad-new-1')], false, failingNotify);

    expect(sent).toBe(true);
    expect(okNotify).toHaveBeenCalledTimes(1);
    expect(failed).toBe(false);
  });
});
