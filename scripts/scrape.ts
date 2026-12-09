import { Redis } from '@upstash/redis';
import webpush from 'web-push';

import { archiveOutages } from '../src/lib/cache/history';
import { mergeSnapshot } from '../src/lib/ingestion/merge-snapshot';
import type { PreviousSnapshot, SourceInput } from '../src/lib/ingestion/merge-snapshot';
import { fetchMayniladGeminiFallback } from '../src/lib/ingestion/gemini';
import { fetchMayniladOutages } from '../src/lib/ingestion/maynilad';
import { fetchManilaWaterOutages } from '../src/lib/ingestion/manila-water';
import { cleanBarangayName } from '../src/lib/utils/barangay-name';
import type { Outage } from '../src/lib/schemas/outage';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || '',
  token: process.env.UPSTASH_REDIS_REST_TOKEN || '',
});

const PUSH_KEY_PREFIX = 'push-sub:';

type Favorite = { type: 'city' | 'barangay'; name: string };

type PushSubscriptionRecord = {
  subscription: {
    endpoint: string;
    expirationTime?: number | null;
    keys: { p256dh: string; auth: string };
  };
  favorites: Favorite[];
};

type StoredSnapshot = PreviousSnapshot;

/** Returns the display location that matched, or null when this outage is outside the pins. */
function matchOutage(outage: Outage, favorites: Favorite[]): string | null {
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
 * outage. Runs after the snapshot is saved so a push failure can never roll back ingestion.
 */
async function notifyNewOutages(newOutages: Outage[]): Promise<void> {
  if (newOutages.length === 0) return;

  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;

  if (!subject || !publicKey || !privateKey) {
    console.warn('Push: VAPID credentials are not configured; skipping notifications.');
    return;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
  } catch (error) {
    console.error('Push: invalid VAPID configuration; skipping notifications.', error);
    return;
  }

  let keys: string[];
  try {
    keys = await redis.keys(`${PUSH_KEY_PREFIX}*`);
  } catch (error) {
    console.error('Push: could not list subscriptions.', error);
    return;
  }

  let sent = 0;
  let skipped = 0;
  let removed = 0;

  for (const key of keys) {
    try {
      const record = await redis.get<PushSubscriptionRecord>(key);
      if (!record || !Array.isArray(record.favorites)) {
        await redis.del(key);
        removed += 1;
        continue;
      }

      let matchedLocation: string | null = null;
      for (const outage of newOutages) {
        matchedLocation = matchOutage(outage, record.favorites);
        if (matchedLocation) break;
      }

      if (!matchedLocation) {
        skipped += 1;
        continue;
      }

      await webpush.sendNotification(
        record.subscription,
        JSON.stringify({
          title: 'TubigWatch Alert',
          body: `New outage in ${matchedLocation}`,
          url: '/',
        }),
      );
      sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        try {
          await redis.del(key);
          removed += 1;
        } catch (deleteError) {
          console.error('Push: could not remove a dead subscription.', deleteError);
        }
      } else {
        console.error('Push: could not send a notification.', error);
      }
    }
  }

  console.warn(
    `Push: sent ${sent}, skipped ${skipped}, removed ${removed} dead subscription(s).`,
  );
}

async function main() {
  console.warn('Starting GitHub Action scrape...');

  const nowMs = Date.now();

  // Each source is fetched and assessed on its own. A source error is data for the merger, not a
  // reason to drop the source's last confirmed rows (see merge-snapshot.ts).
  let mayniladInput: SourceInput;
  try {
    const res = await fetchMayniladOutages({ timeoutMs: 500000 }); // Allow 8 minutes
    mayniladInput = {
      outages: res.outages,
      sourceErrors: res.sourceErrors,
      truncated: res.truncated,
    };
  } catch (e) {
    mayniladInput = {
      outages: [],
      sourceErrors: [e instanceof Error ? e.message : String(e)],
      failed: true,
    };
  }

  // Last resort, and only when the official feed gave us nothing: a blocked or failed direct read
  // must not look like a quiet day. Gemini runs here and nowhere else — never on a Vercel render.
  const directMayniladFailed =
    mayniladInput.outages.length === 0 &&
    (mayniladInput.sourceErrors.length > 0 || mayniladInput.failed === true);

  if (directMayniladFailed) {
    const fallback = await fetchMayniladGeminiFallback();

    for (const issue of fallback.validationIssues) {
      console.warn(`Gemini fallback: ${issue}`);
    }

    if (fallback.outages.length > 0) {
      mayniladInput = {
        outages: fallback.outages,
        sourceErrors: [
          'Direct Maynilad feed unavailable (WAF/403); showing search-grounded advisories.',
        ],
        truncated: false,
        fallbackUsed: true,
      };
      console.warn(`Gemini fallback: ${fallback.outages.length} search-grounded Maynilad outage(s).`);
    } else {
      console.warn(
        `Gemini fallback returned no usable rows. ${fallback.sourceErrors.join('; ') || 'no row passed validation.'}`,
      );
    }
  }

  let manilaWaterInput: SourceInput;
  try {
    const res = await fetchManilaWaterOutages();
    manilaWaterInput = { outages: res.outages, sourceErrors: res.sourceErrors };
  } catch (e) {
    manilaWaterInput = {
      outages: [],
      sourceErrors: [e instanceof Error ? e.message : String(e)],
      failed: true,
    };
  }

  // Diff against the snapshot we are about to replace. A missing previous snapshot means this is
  // the first observation, not a page of new outages, so subscriptions stay quiet on a cold start.
  let previousSnapshot: StoredSnapshot | null = null;
  try {
    previousSnapshot = await redis.get<StoredSnapshot>('last-known-good-outages');
  } catch (error) {
    console.error('Could not read the previous snapshot for push matching.', error);
  }

  const result = mergeSnapshot({
    maynilad: mayniladInput,
    manilaWater: manilaWaterInput,
    previousSnapshot,
    nowMs,
  });

  for (const [source, health] of Object.entries(result.sourceStatus)) {
    const detail = [
      `${health.outageCount} outage(s)`,
      health.truncated ? 'truncated' : null,
      health.preservedStale ? 'carried forward from the last good snapshot' : null,
      health.fallbackUsed ? 'search-grounded fallback' : null,
      health.error ?? null,
    ]
      .filter(Boolean)
      .join('; ');
    console.warn(`${source}: ${health.status} — ${detail}`);
  }

  if (result.shouldWrite) {
    await redis.set('last-known-good-outages', {
      outages: result.outages,
      timestamp: nowMs,
      sourceStatus: result.sourceStatus,
    });
    console.warn(`SUCCESS: Saved ${result.outages.length} outages to Redis.`);
    await archiveOutages(result.mergedRaw);

    try {
      await notifyNewOutages(result.newOutages);
    } catch (error) {
      console.error('Push notification pass failed; the snapshot was still saved.', error);
    }
  } else {
    console.error('FAILED: Every source failed and nothing could be carried forward. Cache not updated.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
