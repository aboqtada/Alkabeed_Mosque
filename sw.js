const APP_VERSION = '1.300.1';
const APP_VERSION_CODE = 130001;
const APP_BUILD_ID = '20261228-1.300.1';

const CACHE_PREFIX = 'mosque-attendance-';
const CACHE_NAME = `${CACHE_PREFIX}${APP_VERSION}`;
const PENDING_CACHE = `${CACHE_PREFIX}pending`;

const META_KEY = './__mosque_meta__.json';
const PENDING_META_KEY = './__mosque_pending_meta__.json';

const CORE_ASSETS = ['./index.html', './manifest.json', './cloud-config.json', './version.json'];
const ICON_ASSETS = ['./icon-192.png', './icon-512.png'];
const ALL_ASSETS = [...CORE_ASSETS, ...ICON_ASSETS];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const urls = ['./index.html', './', './manifest.json', './cloud-config.json', './version.json'];
    for (const u of urls) {
      const res = await fetch(`${u}?_u=${Date.now()}`, { cache: 'no-store' });
      if (res && res.ok) await cache.put(u, res.clone());
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== PENDING_CACHE)
          .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CHECK_UPDATE') {
    (async () => {
      try {
        const res = await fetch(`./version.json?_u=${Date.now()}`, { cache: 'no-store' });
        const info = res.ok ? await res.json() : {};
        const remoteCode = Number(info.versionCode || 0);
        const status = remoteCode > APP_VERSION_CODE ? 'update-available' : 'up-to-date';
        const replyPayload = Object.assign({ ok: true, status }, info);
        if (event.ports && event.ports[0]) event.ports[0].postMessage(replyPayload);
      } catch (e) {
        if (event.ports && event.ports[0]) event.ports[0].postMessage({ ok: false, error: String(e.message || e) });
      }
    })();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const net = await fetch(req, { cache: 'no-store' });
      if (net && net.ok) cache.put(req, net.clone());
      return net;
    } catch (_) {
      const cached = await cache.match(req) || await cache.match('./index.html');
      if (cached) return cached;
      return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
