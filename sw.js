const CACHE_NAME = 'mosque-attendance-v65';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (data.type === 'CHECK_UPDATE') {
    event.waitUntil(checkForUpdate());
  } else if (data.type === 'APPLY_UPDATE') {
    event.waitUntil(applyPendingUpdate());
  }
});

async function fetchFreshText(url) {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}_u=${Date.now()}`, { cache: 'no-store' });
  if (!res || !res.ok) return null;
  const text = await res.clone().text();
  return { res, text };
}

async function checkForUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(CACHE_NAME + '-pending');
    let hasUpdate = false;

    for (const url of ASSETS) {
      try {
        const fetched = await fetchFreshText(url);
        if (!fetched) continue;
        const cached = (await pending.match(url)) || (await cache.match(url));
        const prevText = cached ? await cached.clone().text() : '';
        if (prevText && fetched.text !== prevText) {
          await pending.put(url, fetched.res.clone());
          hasUpdate = true;
        } else if (!prevText) {
          await cache.put(url, fetched.res.clone());
        }
      } catch (_) {}
    }

    if (hasUpdate) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((c) => c.postMessage({ type: 'UPDATE_AVAILABLE' }));
    }
  } catch (_) {}
}

async function applyPendingUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(CACHE_NAME + '-pending');
    const keys = await pending.keys();
    for (const req of keys) {
      const res = await pending.match(req);
      if (res) {
        await cache.put(req, res.clone());
        await pending.delete(req);
      }
    }
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => c.postMessage({ type: 'UPDATE_APPLIED' }));
  } catch (_) {}
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  const isDoc = event.request.mode === 'navigate' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('/index.html');
  const cacheKey = isDoc ? './index.html' : event.request;

  event.respondWith(
    caches.match(cacheKey).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
        }
        return res;
      });
    })
  );
});
