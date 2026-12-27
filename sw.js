const CACHE_NAME = 'mosque-attendance-v92';
const PENDING_CACHE = CACHE_NAME + '-pending';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './cloud-config.json',
  './icon-192.png',
  './icon-512.png'
];
const TEXT_ASSETS = ['./index.html', './manifest.json', './cloud-config.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== PENDING_CACHE && !k.startsWith('mosque-attendance-'))
          .map((k) => caches.delete(k))
      ))
      .then(() => caches.keys().then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith('mosque-attendance-') && k !== CACHE_NAME && k !== PENDING_CACHE)
          .map((k) => caches.delete(k))
      )))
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

async function fetchFresh(url) {
  const sep = url.includes('?') ? '&' : '?';
  const res = await fetch(`${url}${sep}_u=${Date.now()}`, { cache: 'no-store' });
  if (!res || !res.ok) return null;
  const buf = await res.clone().arrayBuffer();
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  let text = '';
  if (ct.includes('text') || ct.includes('json') || ct.includes('javascript') || url.endsWith('.html') || url.endsWith('manifest.json') || url.endsWith('cloud-config.json')) {
    text = new TextDecoder().decode(buf);
  }
  return { res, buf, text, isText: !!text };
}

async function checkForUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(PENDING_CACHE);
    let hasUpdate = false;
    let totalBytes = 0;
    let fileCount = 0;

    for (const url of TEXT_ASSETS) {
      try {
        const fetched = await fetchFresh(url);
        if (!fetched || !fetched.isText) continue;
        const cached = (await pending.match(url)) || (await cache.match(url));
        const prevText = cached ? await cached.clone().text() : '';
        if (prevText && fetched.text !== prevText) {
          await pending.put(url, fetched.res.clone());
          hasUpdate = true;
          totalBytes += fetched.buf.byteLength;
          fileCount += 1;
        } else if (!prevText) {
          await cache.put(url, fetched.res.clone());
        } else if (await pending.match(url)) {
          hasUpdate = true;
          totalBytes += fetched.buf.byteLength;
          fileCount += 1;
        }
      } catch (_) {}
    }

    for (const url of ['./icon-192.png', './icon-512.png']) {
      try {
        const fetched = await fetchFresh(url);
        if (fetched) await cache.put(url, fetched.res.clone());
      } catch (_) {}
    }

    if (hasUpdate) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((c) => c.postMessage({ type: 'UPDATE_AVAILABLE', bytes: totalBytes, files: fileCount }));
    }
  } catch (_) {}
}

async function applyPendingUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(PENDING_CACHE);
    const keys = await pending.keys();
    for (const req of keys) {
      const res = await pending.match(req);
      if (res) {
        await cache.put(req, res.clone());
        if (new URL(req.url).pathname.endsWith('/index.html')) {
          await cache.put('./', res.clone());
        }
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

  if (reqUrl.pathname.endsWith('/cloud-config.json')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(() => caches.match(event.request))
    );
    return;
  }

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
