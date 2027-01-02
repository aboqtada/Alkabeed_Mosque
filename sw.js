const APP_VERSION = '1.9.97';
const APP_VERSION_CODE = 199701;
const APP_BUILD_ID = '20270102-1.9.97';

const CACHE_PREFIX = 'mosque-attendance-';
// مخزن ثابت: ملفات التطبيق لا تتغير إلا بكبسة "تحديث الآن"
const CACHE_NAME = `${CACHE_PREFIX}shell`;
const PENDING_CACHE = `${CACHE_PREFIX}pending`;

const META_KEY = './__mosque_meta__.json';
const PENDING_META_KEY = './__mosque_pending_meta__.json';

const APP_FILES = [];
const CORE_ASSETS = [...APP_FILES, './index.html', './manifest.json', './cloud-config.json', './version.json'];
const ICON_ASSETS = ['./icon-192.png', './icon-512.png'];

function buildOfflineResponse(detailText) {
  const msg = detailText ? `<p>${detailText}</p>` : '';
  const body = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#0d7369"><title>غير متصل بالإنترنت</title><style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Tahoma,sans-serif;background:linear-gradient(180deg,#dcece6 0%,#f1f5f4 100%);color:#0f241c;}
.card{width:100%;max-width:340px;background:#fff;border-radius:22px;padding:28px 22px;text-align:center;border:0.5px solid rgba(15,36,28,0.10);box-shadow:0 12px 32px rgba(9,84,77,0.10);}
.badge{width:54px;height:54px;margin:0 auto 14px;border-radius:16px;background:#e3f5f1;color:#09544d;display:flex;align-items:center;justify-content:center;font-size:26px;}
h3{margin:0 0 8px;font-size:18px;font-weight:700;}
p{margin:0 0 18px;color:#52685f;font-size:14px;line-height:1.55;}
button{width:100%;min-height:46px;border:0;border-radius:13px;background:#0d7369;color:#fff;font:inherit;font-size:14.5px;font-weight:600;cursor:pointer;}
@media(prefers-color-scheme:dark){
  body{background:linear-gradient(180deg,#10201c 0%,#0c1412 100%);color:#e6f2ed;}
  .card{background:#15221e;border-color:rgba(255,255,255,0.10);}
  .badge{background:#143631;color:#58d4c5;}
  p{color:#93aba2;}
  button{background:#1ca898;color:#091a16;}
}
</style></head><body><div class="card"><div class="badge" aria-hidden="true">📴</div><h3>غير متصل بالإنترنت</h3>${msg}<button type="button" onclick="location.reload()">إعادة المحاولة</button></div></body></html>`;
  return new Response(body, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

let activeCheckPromise = null;

function parseVersionCode(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const m = String(v || '').match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

function normalizeAssetPath(urlOrName) {
  const s = String(urlOrName || '').trim();
  if (!s) return '';
  return s.startsWith('./') ? s : './' + s.replace(/^\/+/, '');
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs || 12000);
  try { return await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal })); }
  finally { clearTimeout(tid); }
}

async function fetchNoStore(url, timeoutMs) {
  const sep = url.includes('?') ? '&' : '?';
  const busted = `${url}${sep}_u=${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await fetchWithTimeout(busted, { cache: 'no-store' }, timeoutMs || 12000);
  if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0} for ${url}`);
  return res;
}

const clean = (r) => (r.redirected ? new Response(r.body, { status: r.status, headers: r.headers }) : r);

async function sha256Hex(buf) {
  try {
    if (!self.crypto || !self.crypto.subtle) return '';
    const digest = await self.crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(digest);
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  } catch (_) { return ''; }
}

function isValidHtml(text) {
  const lower = String(text || '').toLowerCase();
  return (lower.includes('<!doctype html') || lower.includes('<html')) && lower.includes('</html>');
}

async function readJsonFromCache(cache, key) {
  try { const res = await cache.match(key); return res ? await res.json() : null; } catch (_) { return null; }
}

async function writeJsonToCache(cache, key, obj) {
  await cache.put(key, new Response(JSON.stringify(obj), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
}

async function broadcast(msg) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clients.forEach((c) => { try { c.postMessage(msg); } catch (_) {} });
}

function reply(event, payload) {
  try {
    if (event.ports && event.ports[0]) event.ports[0].postMessage(payload);
    else if (event.source && typeof event.source.postMessage === 'function') event.source.postMessage(payload);
  } catch (_) {}
}

async function copyIconFallback(targetCache, iconPath) {
  const keys = await caches.keys();
  for (const k of keys) {
    if (!k.startsWith(CACHE_PREFIX) || k === CACHE_NAME || k === PENDING_CACHE) continue;
    const oldCache = await caches.open(k);
    const match = await oldCache.match(iconPath);
    if (match) { await targetCache.put(iconPath, match.clone()); return true; }
  }
  return false;
}

async function installedCaches() {
  const out = [];
  for (const k of await caches.keys()) {
    if (!k.startsWith(CACHE_PREFIX) || k === PENDING_CACHE) continue;
    const c = await caches.open(k);
    if (await c.match('./index.html')) out.push({ k, c, meta: await readJsonFromCache(c, META_KEY) });
  }
  return out;
}

async function freshInstall() {
    const cache = await caches.open(CACHE_NAME);
    const assetHashes = {};
    const release = await (await fetchNoStore('./version.json', 10000)).json();
    if (release.buildId !== APP_BUILD_ID) throw new Error('RELEASE_NOT_READY');
    const verify = async (name, buf) => {
      const want = ((release.assets || {})[name] || {}).sha256;
      const got = await sha256Hex(buf);
      if (want && got && want !== got) throw new Error('HASH_MISMATCH:' + name);
    };
    const idxRes = await fetchNoStore('./index.html', 20000);
    const idxBuf = await idxRes.clone().arrayBuffer();
    if (!isValidHtml(new TextDecoder().decode(idxBuf))) throw new Error('Invalid index.html');
    await verify('index.html', idxBuf);
    await cache.put('./index.html', clean(idxRes.clone()));
    await cache.put('./', clean(idxRes.clone()));
    assetHashes['index.html'] = { sha256: await sha256Hex(idxBuf), size: idxBuf.byteLength };

    for (const url of ['./manifest.json', './cloud-config.json', ...APP_FILES]) {
      const res = await fetchNoStore(url, 12000);
      const buf = await res.clone().arrayBuffer();
      await verify(url.replace('./', ''), buf);
      if (url.endsWith('.json')) JSON.parse(new TextDecoder().decode(buf));
      if (APP_FILES.includes(url)) await cache.put(`${url}?v=${APP_VERSION}`, res.clone());
      await cache.put(url, res.clone());
      assetHashes[url.replace('./', '')] = { sha256: await sha256Hex(buf), size: buf.byteLength };
    }

    let installedVersion = APP_VERSION, installedVersionCode = APP_VERSION_CODE, installedBuildId = APP_BUILD_ID;
    try {
      const vRes = await fetchNoStore('./version.json', 10000);
      const vData = await vRes.clone().json();
      await cache.put('./version.json', vRes.clone());
      if (vData && vData.version) installedVersion = String(vData.version);
      if (vData && vData.versionCode) installedVersionCode = Number(vData.versionCode);
      if (vData && vData.buildId) installedBuildId = String(vData.buildId);
    } catch (_) {}

    for (const icon of ICON_ASSETS) {
      try {
        const res = await fetchNoStore(icon, 15000);
        const buf = await res.clone().arrayBuffer();
        await cache.put(icon, res.clone());
        assetHashes[icon.replace('./', '')] = { sha256: await sha256Hex(buf), size: buf.byteLength };
      } catch (_) { await copyIconFallback(cache, icon); }
    }

    await writeJsonToCache(cache, META_KEY, {
      version: installedVersion, versionCode: installedVersionCode, buildId: installedBuildId,
      assets: assetHashes, installedAt: Date.now()
    });
}

// نسخة مخزنة معطوبة (بصمة CSP لا تطابق السكربتات) تُستبدل تلقائياً
async function cachedShellBroken() {
  try {
    const res = await (await caches.open(CACHE_NAME)).match('./index.html');
    if (!res) return false;
    const html = (await res.text()).replace(/\r\n/g, '\n');
    const csp = (html.match(/script-src [^;]*;/) || [''])[0];
    if (!csp) return false;
    for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
      const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(m[1]));
      if (!csp.includes(`'sha256-${btoa(String.fromCharCode(...new Uint8Array(d)))}'`)) return true;
    }
  } catch (_) {}
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // تطبيق مثبّت سابقاً: لا نجلب ملفاته هنا، التحديث بالزر فقط
    if (!(await installedCaches()).length || await cachedShellBroken()) await freshInstall();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const found = await installedCaches();
    if (!found.some((x) => x.k === CACHE_NAME)) {
      // انتقال من النظام السابق: انسخ النسخة الحالية كما هي
      const code = (x) => (x.meta && x.meta.versionCode) || 0;
      const src = found.sort((x, y) => code(y) - code(x))[0];
      if (src) {
        const dst = await caches.open(CACHE_NAME);
        for (const req of await src.c.keys()) await dst.put(req, await src.c.match(req));
        if (!src.meta) await writeJsonToCache(dst, META_KEY, { version: '0', versionCode: 0, buildId: '', assets: {} });
      }
    }
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== PENDING_CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function getCurrentMeta(cache) {
  return (await readJsonFromCache(cache, META_KEY)) || { version: APP_VERSION, versionCode: APP_VERSION_CODE, buildId: APP_BUILD_ID, assets: {} };
}

async function fetchRemoteManifest() {
  try {
    const res = await fetchNoStore('./version.json', 10000);
    const data = await res.json();
    if (data && (data.version || data.versionCode)) {
      return {
        source: 'version.json',
        version: String(data.version || `v${data.versionCode}`),
        versionCode: parseVersionCode(data.versionCode || data.version),
        minVersionCode: parseVersionCode(data.minVersionCode || 0),
        buildId: String(data.buildId || ''),
        mandatory: data.mandatory === true,
        notesAr: String(data.notesAr || ''),
        notesEn: String(data.notesEn || ''),
        assets: (data.assets && typeof data.assets === 'object') ? data.assets : {},
        totalSize: Number(data.totalSize || 0),
        raw: data
      };
    }
  } catch (_) {}
  const cfgRes = await fetchNoStore('./cloud-config.json', 10000);
  const cfg = await cfgRes.json();
  const vc = parseVersionCode(cfg.versionCode || cfg.appVersion);
  return { source: 'cloud-config.json', version: String(cfg.appVersion), versionCode: vc, minVersionCode: 0, buildId: String(cfg.buildId || cfg.appVersion), mandatory: false, notesAr: '', notesEn: '', assets: {}, totalSize: 0, raw: cfg };
}

function isRemoteNewer(remote, local) {
  if (remote.versionCode > local.versionCode) return true;
  if (remote.versionCode === local.versionCode && remote.buildId && local.buildId && remote.buildId !== local.buildId) return true;
  return false;
}

async function checkForUpdate() {
  if (activeCheckPromise) return activeCheckPromise;
  activeCheckPromise = (async () => {
    const checkedAt = Date.now();
    try {
      const cache = await caches.open(CACHE_NAME);
      const local = await getCurrentMeta(cache);
      const remote = await fetchRemoteManifest();
      if (!isRemoteNewer(remote, local)) {
        await caches.delete(PENDING_CACHE);
        await broadcast({ type: 'UPDATE_CLEARED', version: local.version, buildId: local.buildId, checkedAt });
        return { ok: true, status: 'up-to-date', version: local.version, buildId: local.buildId, checkedAt };
      }
      const mandatory = !!remote.mandatory || (remote.minVersionCode > 0 && local.versionCode < remote.minVersionCode);
      const staging = await caches.open(PENDING_CACHE);
      const candidateNames = Object.keys(remote.assets || {}).length ? Object.keys(remote.assets) : ['index.html', 'manifest.json', 'cloud-config.json'];
      const files = candidateNames.filter((n) => !n.endsWith('sw.js'));
      const toDownload = files.filter((raw) => {
        const name = raw.replace(/^\.\//, '');
        const rInfo = (remote.assets || {})[name] || {};
        const lInfo = (local.assets || {})[name] || {};
        return !(rInfo.sha256 && lInfo.sha256 && rInfo.sha256 === lInfo.sha256);
      });
      let downloadedBytes = 0;
      const stagedFiles = [];
      const newAssetMeta = Object.assign({}, local.assets || {});
      for (let i = 0; i < toDownload.length; i++) {
        const name = toDownload[i].replace(/^\.\//, '');
        const path = normalizeAssetPath(name);
        await broadcast({ type: 'UPDATE_PROGRESS', version: remote.version, file: name, done: i, total: toDownload.length, bytes: downloadedBytes });
        const res = await fetchNoStore(path, name === 'index.html' ? 25000 : 15000);
        const buf = await res.clone().arrayBuffer();
        const hash = await sha256Hex(buf);
        const expected = ((remote.assets || {})[name] || {}).sha256;
        if (expected && hash && expected !== hash) throw new Error(`HASH_MISMATCH:${name}`);
        await staging.put(path, clean(res.clone()));
        stagedFiles.push(path);
        downloadedBytes += buf.byteLength;
        newAssetMeta[name] = { sha256: hash, size: buf.byteLength };
      }
      if (remote.source === 'version.json') {
        await writeJsonToCache(staging, './version.json', remote.raw);
        stagedFiles.push('./version.json');
      }
      await writeJsonToCache(staging, PENDING_META_KEY, {
        ready: true, version: remote.version, fromVersion: local.version, versionCode: remote.versionCode,
        buildId: remote.buildId, mandatory, notesAr: remote.notesAr, notesEn: remote.notesEn,
        stagedFiles, assets: newAssetMeta, bytes: downloadedBytes, files: stagedFiles.length, stagedAt: Date.now()
      });
      const info = { type: 'UPDATE_AVAILABLE', version: remote.version, fromVersion: local.version, versionCode: remote.versionCode, buildId: remote.buildId, mandatory, notesAr: remote.notesAr, notesEn: remote.notesEn, bytes: downloadedBytes, files: stagedFiles.length, checkedAt };
      await broadcast(info);
      return Object.assign({ ok: true, status: 'update-available' }, info);
    } catch (err) {
      await caches.delete(PENDING_CACHE).catch(() => {});
      return { ok: false, status: 'error', error: String((err && err.message) || err || 'UPDATE_CHECK_FAILED'), checkedAt };
    } finally { activeCheckPromise = null; }
  })();
  return activeCheckPromise;
}

async function applyPendingUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(PENDING_CACHE);
    const meta = await readJsonFromCache(pending, PENDING_META_KEY);
    if (!meta || !meta.ready || !Array.isArray(meta.stagedFiles)) return { ok: false, error: 'NO_VERIFIED_PENDING_UPDATE' };
    for (const path of meta.stagedFiles) {
      const res = await pending.match(path);
      if (!res) return { ok: false, error: `MISSING_STAGED:${path}` };
      await cache.put(path, res.clone());
      if (/\.(js|css)$/.test(path)) await cache.put(`${path}?v=${meta.version}`, res.clone());
      if (path === './index.html') await cache.put('./', res.clone());
    }
    await writeJsonToCache(cache, META_KEY, { version: meta.version, versionCode: meta.versionCode, buildId: meta.buildId, assets: meta.assets || {}, installedAt: Date.now() });
    await caches.delete(PENDING_CACHE);
    await broadcast({ type: 'UPDATE_APPLIED', version: meta.version, buildId: meta.buildId });
    return { ok: true, version: meta.version, buildId: meta.buildId };
  } catch (err) { return { ok: false, error: String((err && err.message) || err || 'APPLY_FAILED') }; }
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (data.type === 'CHECK_UPDATE') { event.waitUntil((async () => reply(event, await checkForUpdate()))()); return; }
  if (data.type === 'APPLY_UPDATE') { event.waitUntil((async () => reply(event, await applyPendingUpdate()))()); return; }
  if (data.type === 'PURGE_CACHES') {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)));
      reply(event, { ok: true });
    })());
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/cloud-config.json') || url.pathname.endsWith('/sw.js')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(async () => (await caches.match(req)) || buildOfflineResponse()));
    return;
  }
  if (req.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname)) {
    // من الذاكرة أولاً: النسخة الجديدة لا تعمل إلا بعد التحقق منها
    event.respondWith((async () => {
      const c = await caches.open(CACHE_NAME);
      const hit = (await c.match('./index.html')) || (await c.match('./'));
      if (hit) return hit;
      try {
        const net = await fetchWithTimeout(req, { cache: 'no-store' }, 6000);
        if (net.ok) await c.put('./index.html', clean(net.clone()));
        return net;
      } catch (_) { return buildOfflineResponse(); }
    })());
    return;
  }

  event.respondWith((async () => {
    const c = await caches.open(CACHE_NAME);
    const cached = await c.match(req);
    if (cached) return cached;
    try {
      const net = await fetch(req);
      if (net && net.ok && CORE_ASSETS.concat(ICON_ASSETS).some((p) => url.pathname.endsWith(p.slice(1)))) {
        c.put(req, net.clone()).catch(() => {});
      }
      return net;
    } catch (_) { return (await c.match(req, { ignoreSearch: true })) || buildOfflineResponse(); }
  })());
});

// حفظ الخطوط لتعمل دون إنترنت
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !/^https:\/\/(fonts\.(googleapis|gstatic)\.com|www\.gstatic\.com\/firebasejs)\//.test(e.request.url)) return;
  e.respondWith(caches.open('mosque-fonts-v1').then(async c => {
    const hit = await c.match(e.request.url);
    if (hit) return hit;
    try {
      const res = await fetch(e.request.url, { mode: 'cors' });
      if (res && res.ok) c.put(e.request.url, res.clone());
      return res;
    } catch (_) {
      return new Response('', { status: 503 });
    }
  }));
});

// مكتبة Firebase تُخزَّن عند التفعيل لتعمل دون إنترنت من أول مرة
self.addEventListener('activate', e => {
  e.waitUntil(caches.open('mosque-fonts-v1').then(c => c.addAll(['app', 'auth'].map(n => `https://www.gstatic.com/firebasejs/10.14.1/firebase-${n}-compat.js`))).catch(() => {}));
});
