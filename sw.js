const APP_VERSION = 'v110';
const APP_VERSION_CODE = 110;
const APP_BUILD_ID = '20261228-v110';
const CACHE_PREFIX = 'mosque-attendance-';
const CACHE_NAME = `${CACHE_PREFIX}${APP_VERSION}`;
const PENDING_CACHE = `${CACHE_PREFIX}pending`;
const META_KEY = './__mosque_meta__.json';
const PENDING_META_KEY = './__mosque_pending_meta__.json';
const CORE = ['./index.html', './manifest.json', './cloud-config.json', './version.json'];
const ICONS = ['./icon-192.png', './icon-512.png'];
const ASSETS = [...CORE, ...ICONS];
let activeCheck = null;

function parseCode(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const m = String(v || '').match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}
function noStoreUrl(url) {
  const u = new URL(url, self.location.href);
  u.searchParams.set('_sw', `${Date.now()}_${Math.random().toString(36).slice(2)}`);
  return u.toString();
}
async function fetchFresh(url, timeout = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(noStoreUrl(url), { cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return res;
  } finally { clearTimeout(timer); }
}
async function hashHex(buf) {
  try {
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch (_) { return ''; }
}
function validHtml(text) {
  const x = String(text || '').toLowerCase();
  return x.includes('<!doctype html') && x.includes('<html');
}
async function readJson(cache, key) {
  try { const r = await cache.match(key); return r ? await r.json() : null; } catch (_) { return null; }
}
async function writeJson(cache, key, value) {
  await cache.put(key, new Response(JSON.stringify(value), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  }));
}
async function reply(event, data) {
  try {
    if (event.ports && event.ports[0]) event.ports[0].postMessage(data);
    else event.source?.postMessage(data);
  } catch (_) {}
}
async function getMeta(cache) {
  return (await readJson(cache, META_KEY)) || {
    version: APP_VERSION, versionCode: APP_VERSION_CODE, buildId: APP_BUILD_ID, assets: {}
  };
}
async function installAssets(cache) {
  const hashes = {};
  for (const path of ASSETS) {
    const res = await fetchFresh(path, path.endsWith('index.html') ? 25000 : 15000);
    const buf = await res.clone().arrayBuffer();
    if (path.endsWith('.html') && !validHtml(new TextDecoder().decode(buf))) throw new Error('INVALID_HTML');
    if (path.endsWith('.json')) JSON.parse(new TextDecoder().decode(buf));
    await cache.put(path, res.clone());
    hashes[path.replace('./', '')] = { sha256: await hashHex(buf), size: buf.byteLength };
  }
  await cache.put('./', await cache.match('./index.html'));
  await writeJson(cache, META_KEY, {
    version: APP_VERSION, versionCode: APP_VERSION_CODE, buildId: APP_BUILD_ID,
    assets: hashes, installedAt: Date.now()
  });
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await installAssets(cache);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== PENDING_CACHE).map(k => caches.delete(k)));
  })());
});
async function checkUpdate() {
  if (activeCheck) return activeCheck;
  activeCheck = (async () => {
    const cache = await caches.open(CACHE_NAME);
    const local = await getMeta(cache);
    const res = await fetchFresh('./version.json', 12000);
    const remote = await res.json();
    const code = parseCode(remote.versionCode || remote.version);
    const newer = code > Number(local.versionCode || 0) ||
      (code === Number(local.versionCode || 0) && remote.buildId && remote.buildId !== local.buildId);
    if (!newer) {
      await caches.delete(PENDING_CACHE);
      return { ok: true, status: 'up-to-date', version: local.version, buildId: local.buildId };
    }
    const pending = await caches.open(PENDING_CACHE);
    const assets = remote.assets && Object.keys(remote.assets).length ? remote.assets :
      { 'index.html': {}, 'manifest.json': {}, 'cloud-config.json': {}, 'icon-192.png': {}, 'icon-512.png': {} };
    const staged = [];
    const merged = Object.assign({}, local.assets || {});
    let bytes = 0;
    for (const name of Object.keys(assets)) {
      const path = './' + name.replace(/^\.\//, '');
      const expected = assets[name] || {};
      const r = await fetchFresh(path, name === 'index.html' ? 25000 : 15000);
      const buf = await r.clone().arrayBuffer();
      if (expected.size && buf.byteLength !== Number(expected.size)) throw new Error('SIZE_MISMATCH:' + name);
      const hash = await hashHex(buf);
      if (expected.sha256 && hash && hash !== expected.sha256) throw new Error('HASH_MISMATCH:' + name);
      if (name.endsWith('.html') && !validHtml(new TextDecoder().decode(buf))) throw new Error('INVALID_HTML');
      if (name.endsWith('.json')) JSON.parse(new TextDecoder().decode(buf));
      await pending.put(path, r.clone());
      staged.push(path);
      merged[name] = { sha256: hash || expected.sha256 || '', size: buf.byteLength };
      bytes += buf.byteLength;
      await self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs =>
        cs.forEach(c => c.postMessage({ type: 'UPDATE_PROGRESS', file: name, done: staged.length, total: Object.keys(assets).length, bytes })));
    }
    await pending.put('./version.json', res.clone());
    staged.push('./version.json');
    await writeJson(pending, PENDING_META_KEY, {
      ready: true, version: String(remote.version || `v${code}`), versionCode: code,
      buildId: String(remote.buildId || ''), mandatory: remote.mandatory !== false,
      notesAr: remote.notesAr || '', notesEn: remote.notesEn || '',
      stagedFiles: staged, assets: merged, bytes, files: staged.length - 1
    });
    const info = {
      ok: true, status: 'update-available', type: 'UPDATE_AVAILABLE',
      version: String(remote.version || `v${code}`), fromVersion: local.version,
      versionCode: code, buildId: String(remote.buildId || ''),
      mandatory: remote.mandatory !== false, notesAr: remote.notesAr || '',
      notesEn: remote.notesEn || '', bytes, files: staged.length - 1
    };
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach(c => c.postMessage(info));
    return info;
  })().catch(err => ({ ok: false, status: 'error', error: String(err.message || err) }))
    .finally(() => { activeCheck = null; });
  return activeCheck;
}
async function applyUpdate() {
  const cache = await caches.open(CACHE_NAME);
  const pending = await caches.open(PENDING_CACHE);
  const meta = await readJson(pending, PENDING_META_KEY);
  if (!meta || !meta.ready || !Array.isArray(meta.stagedFiles)) return { ok: false, error: 'NO_VERIFIED_PENDING_UPDATE' };
  for (const path of meta.stagedFiles) {
    const item = await pending.match(path);
    if (!item) return { ok: false, error: 'MISSING_STAGED:' + path };
    await cache.put(path, item.clone());
    if (path === './index.html') await cache.put('./', item.clone());
  }
  await writeJson(cache, META_KEY, {
    version: meta.version, versionCode: meta.versionCode, buildId: meta.buildId,
    assets: meta.assets || {}, installedAt: Date.now()
  });
  await caches.delete(PENDING_CACHE);
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clients.forEach(c => c.postMessage({ type: 'UPDATE_APPLIED', version: meta.version, buildId: meta.buildId }));
  return { ok: true, version: meta.version, buildId: meta.buildId };
}
self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (data.type === 'CHECK_UPDATE') event.waitUntil(checkUpdate().then(x => reply(event, x)));
  if (data.type === 'APPLY_UPDATE') event.waitUntil(applyUpdate().then(x => reply(event, x)));
  if (data.type === 'PURGE_CACHES') event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX)).map(k => caches.delete(k)));
    await reply(event, { ok: true });
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/cloud-config.json')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(async () => {
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(url.pathname.endsWith('/version.json') ? './version.json' : './cloud-config.json')) ||
        new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } });
    }));
    return;
  }
  const doc = event.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  if (doc && url.searchParams.has('_upd_force')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).then(async r => {
      if (r.ok && validHtml(await r.clone().text())) {
        const c = await caches.open(CACHE_NAME);
        await c.put('./index.html', r.clone()); await c.put('./', r.clone());
      }
      return r;
    }).catch(async () => (await caches.open(CACHE_NAME)).match('./index.html')));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const key = doc ? './index.html' : event.request;
    const cached = await cache.match(key, doc ? { ignoreSearch: true } : undefined);
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && ASSETS.some(a => url.pathname.endsWith(a.slice(2)))) await cache.put(key, response.clone());
      return response;
    } catch (_) {
      return doc ? new Response('غير متصل بالإنترنت', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }) : new Response('', { status: 503 });
    }
  })());
});
