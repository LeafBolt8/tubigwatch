/**
 * Re-sends the browser's existing push subscription with the latest pinned favorites.
 *
 * Called from the dashboard after a pin changes, so a subscriber does not have to click
 * "Enable Notifications" again to receive alerts for the new location. Safe to call when
 * notifications were never granted or the browser has no Push API; it simply returns.
 */

export type PushFavorite = {
  type: 'city' | 'barangay';
  name: string;
};

const MAX_FAVORITES = 200;
const MAX_FAVORITE_NAME_LENGTH = 200;

/**
 * Cleans whatever localStorage holds into the strict shape `/api/push/subscribe` accepts.
 * Corrupt entries, duplicate pins and oversized caps must never turn a favorite sync into a 400.
 */
export function sanitizeFavoritesForPush(value: unknown): PushFavorite[] {
  if (!Array.isArray(value)) return [];

  const seen = new Set<string>();
  const cleaned: PushFavorite[] = [];

  for (const item of value) {
    if (cleaned.length >= MAX_FAVORITES) break;
    if (!item || typeof item !== 'object') continue;

    const candidate = item as { type?: unknown; name?: unknown };
    if (candidate.type !== 'city' && candidate.type !== 'barangay') continue;
    if (typeof candidate.name !== 'string') continue;

    const name = candidate.name.trim().slice(0, MAX_FAVORITE_NAME_LENGTH).trim();
    if (!name) continue;

    const key = `${candidate.type}:${name}`;
    if (seen.has(key)) continue;

    seen.add(key);
    cleaned.push({ type: candidate.type, name });
  }

  return cleaned;
}

export async function syncPushSubscription(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;

  let rawFavorites: unknown = [];
  const stored = localStorage.getItem('tubigwatch_favorites_v2');
  if (stored) {
    try {
      rawFavorites = JSON.parse(stored);
    } catch {
      rawFavorites = [];
    }
  }

  const favorites = sanitizeFavoritesForPush(rawFavorites);
  const response = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: subscription.toJSON(), favorites }),
  });

  if (!response.ok) {
    throw new Error(`Push subscription sync failed (${response.status}).`);
  }
}
