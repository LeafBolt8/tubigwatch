import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://tubigwatch.example';

type FakeResponse = {
  ok: boolean;
  status: number;
  body: string;
  clone: () => FakeResponse;
};

type FakeRequest = {
  method?: string;
  url: string;
  mode?: string;
  destination?: string;
};

type ClickEvent = {
  notification: { close: () => void; data?: { url?: unknown } };
  waitUntil: (promise: Promise<unknown>) => void;
};

type FetchEvent = {
  request: FakeRequest;
  respondWith: (promise: Promise<unknown>) => void;
};

type LifecycleEvent = { waitUntil: (promise: Promise<unknown>) => void };

type Listeners = {
  install?: (event: LifecycleEvent) => void;
  activate?: (event: LifecycleEvent) => void;
  fetch?: (event: FetchEvent) => void;
  notificationclick?: (event: ClickEvent) => void;
};

function responseFor(body: string): FakeResponse {
  const response: FakeResponse = {
    ok: true,
    status: 200,
    body,
    clone: () => response,
  };
  return response;
}

function createHarness(options: { clients?: Array<{ url: string; focus: () => Promise<void> }>; fetchImpl?: () => Promise<FakeResponse> } = {}) {
  const source = fs.readFileSync(path.resolve(process.cwd(), 'public/sw.js'), 'utf8');
  const stores = new Map<string, Map<string, FakeResponse>>();
  const listeners: Listeners = {};

  const normalize = (request: unknown): string => {
    const raw =
      typeof request === 'string'
        ? request
        : typeof request === 'object' && request !== null && 'url' in request
          ? String((request as { url: unknown }).url)
          : String(request);
    return new URL(raw, ORIGIN).href;
  };

  const cacheFor = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    if (!store) throw new Error('cache store missing');
    return {
      addAll: async (assets: string[]) => {
        for (const asset of assets) store.set(normalize(asset), responseFor(asset));
      },
      put: async (request: unknown, response: FakeResponse) => {
        store.set(normalize(request), response);
      },
      match: async (request: unknown) => store.get(normalize(request)),
    };
  };

  const deleteCache = vi.fn(async (name: string) => stores.delete(name));
  const caches = {
    open: async (name: string) => cacheFor(name),
    keys: async () => [...stores.keys()],
    delete: deleteCache,
    match: async (request: unknown) => {
      const key = normalize(request);
      for (const store of stores.values()) {
        const hit = store.get(key);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  const skipWaiting = vi.fn(() => Promise.resolve());
  const claim = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(async () => null);
  const focusClients = options.clients ?? [];
  const focusSpies = focusClients.map((client) => client.focus);
  const matchAll = vi.fn(async () => focusClients);
  const fetchMock = vi.fn(options.fetchImpl ?? (async () => responseFor('/fresh')));

  const self = {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      if (type === 'install') listeners.install = listener;
      else if (type === 'activate') listeners.activate = listener;
      else if (type === 'fetch') listeners.fetch = listener;
      else if (type === 'notificationclick') listeners.notificationclick = listener;
    },
    skipWaiting,
    clients: { claim, matchAll, openWindow },
  };

  vm.runInNewContext(source, { self, caches, fetch: fetchMock, URL, Promise });

  const wait = async (event: LifecycleEvent, listener?: (event: LifecycleEvent) => void) => {
    if (!listener) throw new Error('listener missing');
    const promises: Promise<unknown>[] = [];
    listener({ waitUntil: (promise) => promises.push(promise) });
    await Promise.all(promises);
  };

  return {
    source,
    listeners,
    stores,
    deleteCache,
    skipWaiting,
    claim,
    matchAll,
    openWindow,
    fetchMock,
    focusSpies,
    wait,
  };
}

function dispatchClick(harness: ReturnType<typeof createHarness>, url?: unknown) {
  const listener = harness.listeners.notificationclick;
  if (!listener) throw new Error('notificationclick listener missing');
  const promises: Promise<unknown>[] = [];
  const close = vi.fn();
  listener({
    notification: { close, data: { url } },
    waitUntil: (promise) => promises.push(promise),
  });
  return Promise.all(promises).then(() => close);
}

describe('PWA assets and manifest', () => {
  it('lists existing 192, 512 and maskable icons and removes the unused logo.jpg', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      icons?: Array<{ src?: string; sizes?: string; type?: string; purpose?: string }>;
    };
    const icons = manifest.icons ?? [];

    for (const icon of icons) {
      expect(typeof icon.src).toBe('string');
      expect(fs.existsSync(path.resolve(process.cwd(), 'public', String(icon.src).replace(/^\//, '')))).toBe(true);
    }

    expect(icons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }),
        expect.objectContaining({ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
      ]),
    );
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/logo.jpg'))).toBe(false);
  });

  it('ships a 512x512 app icon and a 180x180 Apple touch icon', () => {
    const dimensions = (file: string) => {
      const bytes = fs.readFileSync(path.resolve(process.cwd(), 'public', file));
      expect(bytes.subarray(1, 4).toString()).toBe('PNG');
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    };

    expect(dimensions('icon-512.png')).toEqual({ width: 512, height: 512 });
    expect(dimensions('apple-touch-icon.png')).toEqual({ width: 180, height: 180 });
    expect(fs.existsSync(path.resolve(process.cwd(), 'public/offline.html'))).toBe(true);
  });
});

describe('service worker hardening', () => {
  it('bumps the cache name, precaches the offline page and cleans old caches on activate', async () => {
    const harness = createHarness();
    expect(harness.source).toContain("tubigwatch-v2");
    expect(harness.source).toContain('/offline.html');

    await harness.wait({ waitUntil: () => {} }, harness.listeners.install);
    expect(harness.skipWaiting).toHaveBeenCalled();
    expect(harness.stores.get('tubigwatch-v2')?.has(`${ORIGIN}/offline.html`)).toBe(true);
    expect(harness.stores.get('tubigwatch-v2')?.has(`${ORIGIN}/manifest.json`)).toBe(true);

    harness.stores.set('tubigwatch-v1', new Map());
    await harness.wait({ waitUntil: () => {} }, harness.listeners.activate);
    expect(harness.deleteCache).toHaveBeenCalledWith('tubigwatch-v1');
    expect(harness.claim).toHaveBeenCalled();
    expect(harness.stores.has('tubigwatch-v1')).toBe(false);
  });

  it('never intercepts non-GET or admin/cron/push APIs', () => {
    const harness = createHarness();
    const listener = harness.listeners.fetch;
    if (!listener) throw new Error('fetch listener missing');

    const bypass: FakeRequest[] = [
      { method: 'POST', url: `${ORIGIN}/api/outages`, mode: 'cors' },
      { method: 'GET', url: `${ORIGIN}/admin`, mode: 'navigate' },
      { method: 'GET', url: `${ORIGIN}/api/admin`, mode: 'cors' },
      { method: 'GET', url: `${ORIGIN}/api/cron/warm`, mode: 'cors' },
      { method: 'GET', url: `${ORIGIN}/api/push/subscribe`, mode: 'cors' },
    ];

    for (const request of bypass) {
      const respondWith = vi.fn();
      listener({ request, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }

    const respondWith = vi.fn();
    listener({ request: { method: 'GET', url: `${ORIGIN}/api/outages`, mode: 'cors' }, respondWith });
    expect(respondWith).toHaveBeenCalledTimes(1);
  });

  it('serves the offline page when a navigation fails and nothing is cached', async () => {
    const harness = createHarness({
      fetchImpl: async () => {
        throw new Error('offline');
      },
    });
    const listener = harness.listeners.fetch;
    if (!listener) throw new Error('fetch listener missing');

    await harness.wait({ waitUntil: () => {} }, harness.listeners.install);

    let handled: Promise<unknown> | undefined;
    listener({
      request: { method: 'GET', url: `${ORIGIN}/map`, mode: 'navigate', destination: 'document' },
      respondWith: (promise) => {
        handled = promise;
      },
    });
    if (!handled) throw new Error('fetch was not handled');

    const response = (await handled) as FakeResponse;
    expect(response.body).toBe('/offline.html');
  });

  it('only allows safe same-origin relative notification click URLs', async () => {
    const rejected = [
      'https://evil.example.com',
      '//evil.example.com',
      'javascript:alert(1)',
      '/\\evil.example.com',
      'http://tubigwatch.example/map',
    ];

    for (const url of rejected) {
      const harness = createHarness();
      await dispatchClick(harness, url);
      expect(harness.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);
    }

    for (const [url, expected] of [
      ['/', `${ORIGIN}/`],
      ['/city/las-pinas', `${ORIGIN}/city/las-pinas`],
      ['/map', `${ORIGIN}/map`],
    ] as const) {
      const harness = createHarness();
      await dispatchClick(harness, url);
      expect(harness.openWindow).toHaveBeenCalledWith(expected);
    }
  });

  it('focuses an existing matching window before opening a new one', async () => {
    const focus = vi.fn(async () => {});
    const harness = createHarness({
      clients: [{ url: `${ORIGIN}/city/las-pinas`, focus }],
    });

    await dispatchClick(harness, '/city/las-pinas');

    expect(focus).toHaveBeenCalledTimes(1);
    expect(harness.openWindow).not.toHaveBeenCalled();
  });
});
