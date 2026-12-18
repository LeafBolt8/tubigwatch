const CACHE_NAME = 'tubigwatch-v2';
// The home page is rendered from live upstream data and can take minutes, so it
// is left out of install and cached by the network-first handler on the first
// navigation instead.
const SHELL_ASSETS = ['/manifest.json', '/icon.svg', '/offline.html'];
const STATIC_DESTINATIONS = ['style', 'script', 'font', 'image'];
const BYPASS_PREFIXES = ['/admin', '/api/admin', '/api/cron', '/api/push'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

// Build assets are immutable, so serve them from the cache first.
async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

// Pages and API responses should be as fresh as possible, but the last known
// copy is better than nothing during a typhoon. Navigations get the offline
// page when neither the network nor a cached copy can answer.
async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;

    if (request.mode === 'navigate') {
      const offline = await cache.match('/offline.html');
      if (offline) return offline;
    }
    throw error;
  }
}

function isBypassedPath(pathname) {
  return BYPASS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Admin, cron and push routes must always reach the network. Cached overrides
  // would be stale, and an authenticated GET or subscription call must never be
  // stored in the shared Cache API.
  if (isBypassedPath(url.pathname)) return;

  if (request.mode === 'navigate' || url.pathname.startsWith('/api/')) {
    event.respondWith(networkFirst(request));
    return;
  }

  if (STATIC_DESTINATIONS.includes(request.destination)) {
    event.respondWith(cacheFirst(request));
  }
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch {
    return;
  }

  if (!payload || typeof payload.title !== 'string') return;

  const options = {
    body: payload.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: payload.url || '/' },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

function safeNotificationPath(raw) {
  if (typeof raw !== 'string') return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';

  try {
    const resolved = new URL(raw, self.location.origin);
    if (resolved.origin !== self.location.origin) return '/';
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return '/';
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const targetUrl = new URL(safeNotificationPath(event.notification.data?.url), self.location.origin)
    .href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const target = new URL(targetUrl);

      for (const client of clientList) {
        try {
          const clientUrl = new URL(client.url);
          if (
            clientUrl.origin === target.origin &&
            clientUrl.pathname === target.pathname &&
            'focus' in client
          ) {
            return client.focus();
          }
        } catch {
          // Ignore a malformed client URL and keep looking for a match.
        }
      }

      return self.clients.openWindow(targetUrl);
    }),
  );
});
