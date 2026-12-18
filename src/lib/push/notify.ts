import { Redis } from '@upstash/redis';
import webpush from 'web-push';

import type { Outage } from '../schemas/outage';
import { cleanBarangayName } from '../utils/barangay-name';
import { isAllowedPushEndpoint } from './endpoint-allowlist';

const PUSH_KEY_PREFIX = 'push-sub:';

export type PushFavorite = { type: 'city' | 'barangay'; name: string };

export type PushSubscription = {
  endpoint: string;
  expirationTime?: number | null;
  keys: { p256dh: string; auth: string };
};

export type PushSubscriptionRecord = {
  subscription: PushSubscription;
  favorites: PushFavorite[];
};

/** The Redis calls this module needs. Narrow so tests can inject a fake store. */
export type PushSubscriptionStore = {
  keys(pattern: string): Promise<string[]>;
  get(key: string): Promise<unknown>;
  del(key: string): Promise<number>;
};

export type NotifyNewOutagesDeps = {
  redis?: PushSubscriptionStore;
  sendNotification?: (subscription: PushSubscription, payload: string) => Promise<unknown>;
  vapid?: { subject?: string; publicKey?: string; privateKey?: string };
};

export type NotifyStats = {
  sent: number;
  skipped: number;
  removed: number;
  invalid: number;
};

function createRedis(): PushSubscriptionStore {
  const client = new Redis({
    url: process.env.UPSTASH_REDIS_REST_URL || '',
    token: process.env.UPSTASH_REDIS_REST_TOKEN || '',
  });
  return client as unknown as PushSubscriptionStore;
}

function isSubscriptionRecord(value: unknown): value is PushSubscriptionRecord {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { subscription?: unknown; favorites?: unknown };
  if (!Array.isArray(candidate.favorites)) return false;
  if (!candidate.subscription || typeof candidate.subscription !== 'object') return false;
  const subscription = candidate.subscription as { endpoint?: unknown; keys?: unknown };
  return (
    typeof subscription.endpoint === 'string' &&
    subscription.keys !== null &&
    typeof subscription.keys === 'object'
  );
}

/** Returns the display location that matched, or null when this outage is outside the pins. */
function matchOutage(outage: Outage, favorites: PushFavorite[]): string | null {
  for (const favorite of favorites) {
    if (favorite.type === 'city') {
      const matchesCity =
        outage.city === favorite.name ||
        outage.affectedAreas.some((area) =>
          area.barangays.some((barangay) => barangay.city === favorite.name),
        );
      if (matchesCity) return favorite.name;
      continue;
    }

    for (const area of outage.affectedAreas) {
      for (const barangay of area.barangays) {
        if (cleanBarangayName(barangay.name) === favorite.name) {
          return barangay.name;
        }
      }
    }
  }

  return null;
}

/**
 * Sends one notification per subscription that has at least one favorite matching a newly seen
 * outage. Called after the snapshot is saved so a push failure can never roll back ingestion.
 *
 * Disallowed endpoints are skipped at send time too, so a record written before the allowlist
 * existed can never be fetched by the scraper.
 */
export async function notifyNewOutages(
  newOutages: Outage[],
  deps: NotifyNewOutagesDeps = {},
): Promise<NotifyStats> {
  const stats: NotifyStats = { sent: 0, skipped: 0, removed: 0, invalid: 0 };
  if (newOutages.length === 0) return stats;

  const redis = deps.redis ?? createRedis();

  const vapid = deps.vapid ?? {
    subject: process.env.VAPID_SUBJECT,
    publicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    privateKey: process.env.VAPID_PRIVATE_KEY,
  };

  if (!vapid.subject || !vapid.publicKey || !vapid.privateKey) {
    console.warn('Push: VAPID credentials are not configured; skipping notifications.');
    return stats;
  }

  let sendNotification = deps.sendNotification;
  if (!sendNotification) {
    try {
      webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    } catch (error) {
      console.error('Push: invalid VAPID configuration; skipping notifications.', error);
      return stats;
    }
    const subject = vapid.subject;
    const publicKey = vapid.publicKey;
    const privateKey = vapid.privateKey;
    sendNotification = (subscription, payload) => {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      return webpush.sendNotification(subscription, payload);
    };
  }

  let keys: string[];
  try {
    keys = await redis.keys(`${PUSH_KEY_PREFIX}*`);
  } catch (error) {
    console.error('Push: could not list subscriptions.', error);
    return stats;
  }

  for (const key of keys) {
    try {
      const record = await redis.get(key);
      if (!isSubscriptionRecord(record)) {
        await redis.del(key);
        stats.removed += 1;
        continue;
      }

      if (!isAllowedPushEndpoint(record.subscription.endpoint)) {
        stats.invalid += 1;
        continue;
      }

      let matchedLocation: string | null = null;
      for (const outage of newOutages) {
        matchedLocation = matchOutage(outage, record.favorites);
        if (matchedLocation) break;
      }

      if (!matchedLocation) {
        stats.skipped += 1;
        continue;
      }

      await sendNotification(
        record.subscription,
        JSON.stringify({
          title: 'TubigWatch Alert',
          body: `New outage in ${matchedLocation}`,
          url: '/',
        }),
      );
      stats.sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        try {
          await redis.del(key);
          stats.removed += 1;
        } catch (deleteError) {
          console.error('Push: could not remove a dead subscription.', deleteError);
        }
      } else {
        console.error('Push: could not send a notification.', error);
      }
    }
  }

  console.warn(
    `Push: sent ${stats.sent}, skipped ${stats.skipped}, removed ${stats.removed} dead subscription(s), skipped ${stats.invalid} invalid endpoint(s).`,
  );
  return stats;
}
