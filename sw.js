const APP_VERSION = '1.200.0';
const APP_VERSION_CODE = 120000;
const APP_BUILD_ID = '20261228-1.200.0';

const CACHE_PREFIX = 'mosque-attendance-';
const CACHE_NAME = `${CACHE_PREFIX}${APP_VERSION}`;
const PENDING_CACHE = `${CACHE_PREFIX}pending`;

const META_KEY = './__mosque_meta__.json';
const PENDING_META_KEY = './__mosque_pending_meta__.json';

const CORE_ASSETS = ['./index.html', './manifest.json', './cloud-config.json', './version.json'];
const ICON_ASSETS = ['./icon-192.png', './icon-512.png'];
const ALL_ASSETS = [...CORE_ASSETS, ...ICON_ASSETS];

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
button:active{transform:scale(0.98);opacity:.92;}
@media(prefers-color-scheme:dark){
  body{background:linear-gradient(180deg,#10201c 0%,#0c1412 100%);color:#e6f2ed;}
  .card{background:#15221e;border-color:rgba(255,255,255,0.10);box-shadow:0 14px 36px rgba(0,0,0,0.42);}
  .badge{background:#143631;color:#58d4c5;}
  p{color:#93aba2;}
  button{background:#1ca898;color:#091a16;}
}
</style></head><body><div class="card"><div class="badge" aria-hidden="true">📴</div><h3>غير متصل بالإنترنت</h3>${msg}<button type="button" onclick="location.reload()">إعادة المحاولة</button></div></body></html>`;
  return new Response(body, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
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
  try {
    return await fetch(url, Object.assign({}, options || {}, { signal: ctrl.signal }));
  } finally {
    clearTimeout(tid);
  }
}

async function fetchNoStore(url, timeoutMs) {
  const sep = url.includes('?') ? '&' : '?';
  const busted = `${url}${sep}_u=${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const res = await fetchWithTimeout(busted, { cache: 'no-store' }, timeoutMs || 12000);
  if (!res || !res.ok) throw new Error(`HTTP ${res ? res.status : 0} for ${url}`);
  return res;
}

async function sha256Hex(buf) {
  try {
    if (!self.crypto || !self.crypto.subtle) return '';
    const digest = await self.crypto.subtle.digest('SHA-256', buf);
    const bytes = new Uint8Array(digest);
    let out = '';
    for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
    return out;
  } catch (_) {
    return '';
  }
}

function isValidHtml(text) {
  const lower = String(text || '').toLowerCase();
  return (lower.includes('<!doctype html') || lower.includes('<html')) && lower.includes('</html>');
}

async function readJsonFromCache(cache, key) {
  try {
    const res = await cache.match(key);
    if (!res) return null;
    return await res.json();
  } catch (_) {
    return null;
  }
}

async function writeJsonToCache(cache, key, obj) {
  await cache.put(
    key,
    new Response(JSON.stringify(obj), {
      headers: { 'Content-Type': 'application/json; charset=utf-8' }
    })
  );
}

async function broadcast(msg) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clients.forEach((c) => {
    try { c.postMessage(msg); } catch (_) {}
  });
}

function reply(event, payload) {
  try {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
    } else if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage(payload);
    }
  } catch (_) {}
}

async function copyIconFallback(targetCache, iconPath) {
  const keys = await caches.keys();
  for (const k of keys) {
    if (!k.startsWith(CACHE_PREFIX) || k === CACHE_NAME || k === PENDING_CACHE) continue;
    const oldCache = await caches.open(k);
    const match = await oldCache.match(iconPath);
    if (match) {
      await targetCache.put(iconPath, match.clone());
      return true;
    }
  }
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const assetHashes = {};

    const idxRes = await fetchNoStore('./index.html', 20000);
    const idxBuf = await idxRes.clone().arrayBuffer();
    const idxText = new TextDecoder().decode(idxBuf);
    if (!isValidHtml(idxText)) throw new Error('Invalid index.html received during install');
    await cache.put('./index.html', idxRes.clone());
    await cache.put('./', idxRes.clone());
    assetHashes['index.html'] = { sha256: await sha256Hex(idxBuf), size: idxBuf.byteLength };

    for (const url of ['./manifest.json', './cloud-config.json']) {
      const res = await fetchNoStore(url, 12000);
      const buf = await res.clone().arrayBuffer();
      JSON.parse(new TextDecoder().decode(buf));
      await cache.put(url, res.clone());
      assetHashes[url.replace('./', '')] = { sha256: await sha256Hex(buf), size: buf.byteLength };
    }

    let installedVersion = APP_VERSION;
    let installedVersionCode = APP_VERSION_CODE;
    let installedBuildId = APP_BUILD_ID;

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
      } catch (_) {
        await copyIconFallback(cache, icon);
      }
    }

    await writeJsonToCache(cache, META_KEY, {
      version: installedVersion,
      versionCode: installedVersionCode,
      buildId: installedBuildId,
      assets: assetHashes,
      installedAt: Date.now()
    });
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

async function getCurrentMeta(cache) {
  const meta = await readJsonFromCache(cache, META_KEY);
  return meta || {
    version: APP_VERSION,
    versionCode: APP_VERSION_CODE,
    buildId: APP_BUILD_ID,
    assets: {}
  };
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
        mandatory: data.mandatory !== false,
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
  if (!cfg || !cfg.appVersion) throw new Error('MANIFEST_UNAVAILABLE');
  const vc = parseVersionCode(cfg.versionCode || cfg.appVersion);
  return {
    source: 'cloud-config.json',
    version: String(cfg.appVersion),
    versionCode: vc,
    minVersionCode: vc,
    buildId: String(cfg.buildId || cfg.appVersion),
    mandatory: true,
    notesAr: '',
    notesEn: '',
    assets: {},
    totalSize: 0,
    raw: cfg
  };
}

function isRemoteNewer(remote, local) {
  if (remote.versionCode > local.versionCode) return true;
  if (remote.versionCode === local.versionCode && remote.buildId && local.buildId && remote.buildId !== local.buildId) {
    return true;
  }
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
      const pending = await caches.open(PENDING_CACHE);
      const existingPending = await readJsonFromCache(pending, PENDING_META_KEY);

      if (
        existingPending &&
        existingPending.ready === true &&
        existingPending.version === remote.version &&
        existingPending.buildId === remote.buildId
      ) {
        const info = {
          type: 'UPDATE_AVAILABLE',
          version: remote.version,
          fromVersion: local.version,
          versionCode: remote.versionCode,
          buildId: remote.buildId,
          mandatory,
          notesAr: remote.notesAr,
          notesEn: remote.notesEn,
          bytes: existingPending.bytes || remote.totalSize || 0,
          files: existingPending.files || 0,
          checkedAt
        };
        await broadcast(info);
        return Object.assign({ ok: true, status: 'update-available' }, info);
      }

      await caches.delete(PENDING_CACHE);
      const staging = await caches.open(PENDING_CACHE);
      const remoteAssets = remote.assets || {};
      const localAssets = local.assets || {};
      const candidateNames = Object.keys(remoteAssets).length
        ? Object.keys(remoteAssets)
        : ['index.html', 'manifest.json', 'cloud-config.json'];

      const toDownload = [];
      for (const rawName of candidateNames) {
        const name = rawName.replace(/^\.\//, '');
        const rInfo = remoteAssets[name] || {};
        const lInfo = localAssets[name] || {};
        if (rInfo.sha256 && lInfo.sha256 && rInfo.sha256 === lInfo.sha256) continue;
        toDownload.push(name);
      }
      if (!toDownload.includes('index.html') && remote.source !== 'version.json') {
        toDownload.unshift('index.html');
      }

      let downloadedBytes = 0;
      const stagedFiles = [];
      const newAssetMeta = Object.assign({}, localAssets);
      const totalFiles = toDownload.length;

      for (let i = 0; i < totalFiles; i++) {
        const name = toDownload[i];
        const path = normalizeAssetPath(name);
        const expected = remoteAssets[name] || {};

        await broadcast({
          type: 'UPDATE_PROGRESS',
          version: remote.version,
          file: name,
          done: i,
          total: totalFiles,
          bytes: downloadedBytes
        });

        const res = await fetchNoStore(path, name === 'index.html' ? 25000 : 15000);
        const buf = await res.clone().arrayBuffer();

        if (expected.size && buf.byteLength !== Number(expected.size)) {
          throw new Error(`SIZE_MISMATCH:${name}`);
        }
        const actualHash = await sha256Hex(buf);
        if (expected.sha256 && actualHash && actualHash !== expected.sha256) {
          throw new Error(`HASH_MISMATCH:${name}`);
        }
        if (name === 'index.html') {
          const html = new TextDecoder().decode(buf);
          if (!isValidHtml(html)) throw new Error('INVALID_HTML');
        } else if (name.endsWith('.json')) {
          JSON.parse(new TextDecoder().decode(buf));
        }

        await staging.put(path, res.clone());
        stagedFiles.push(path);
        downloadedBytes += buf.byteLength;
        newAssetMeta[name] = { sha256: actualHash || expected.sha256 || '', size: buf.byteLength };
      }

      if (remote.source === 'version.json') {
        await writeJsonToCache(staging, './version.json', remote.raw);
        stagedFiles.push('./version.json');
      }

      const pendingMeta = {
        ready: true,
        version: remote.version,
        fromVersion: local.version,
        versionCode: remote.versionCode,
        buildId: remote.buildId,
        mandatory,
        notesAr: remote.notesAr,
        notesEn: remote.notesEn,
        stagedFiles,
        assets: newAssetMeta,
        bytes: downloadedBytes,
        files: stagedFiles.filter((p) => p !== './version.json').length,
        stagedAt: Date.now()
      };
      await writeJsonToCache(staging, PENDING_META_KEY, pendingMeta);

      const info = {
        type: 'UPDATE_AVAILABLE',
        version: pendingMeta.version,
        fromVersion: pendingMeta.fromVersion,
        versionCode: pendingMeta.versionCode,
        buildId: pendingMeta.buildId,
        mandatory: pendingMeta.mandatory,
        notesAr: pendingMeta.notesAr,
        notesEn: pendingMeta.notesEn,
        bytes: pendingMeta.bytes,
        files: pendingMeta.files,
        checkedAt
      };
      await broadcast(info);
      return Object.assign({ ok: true, status: 'update-available' }, info);
    } catch (err) {
      await caches.delete(PENDING_CACHE).catch(() => {});
      return {
        ok: false,
        status: 'error',
        error: String((err && err.message) || err || 'UPDATE_CHECK_FAILED'),
        checkedAt
      };
    } finally {
      activeCheckPromise = null;
    }
  })();
  return activeCheckPromise;
}

async function applyPendingUpdate() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const pending = await caches.open(PENDING_CACHE);
    const meta = await readJsonFromCache(pending, PENDING_META_KEY);
    if (!meta || !meta.ready || !Array.isArray(meta.stagedFiles)) {
      return { ok: false, error: 'NO_VERIFIED_PENDING_UPDATE' };
    }

    const pairs = [];
    for (const path of meta.stagedFiles) {
      const res = await pending.match(path);
      if (!res) return { ok: false, error: `MISSING_STAGED:${path}` };
      pairs.push([path, res]);
    }

    for (const [path, res] of pairs) {
      await cache.put(path, res.clone());
      if (path === './index.html') await cache.put('./', res.clone());
    }

    await writeJsonToCache(cache, META_KEY, {
      version: meta.version,
      versionCode: meta.versionCode,
      buildId: meta.buildId,
      assets: meta.assets || {},
      installedAt: Date.now()
    });

    await caches.delete(PENDING_CACHE);
    await broadcast({ type: 'UPDATE_APPLIED', version: meta.version, buildId: meta.buildId });
    return { ok: true, version: meta.version, buildId: meta.buildId };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err || 'APPLY_FAILED') };
  }
}

async function purgeAppCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX)).map((k) => caches.delete(k)));
  return { ok: true };
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'GET_META') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      reply(event, { ok: true, meta: await getCurrentMeta(cache) });
    })());
    return;
  }
  if (data.type === 'CHECK_UPDATE') {
    event.waitUntil((async () => {
      reply(event, await checkForUpdate());
    })());
    return;
  }
  if (data.type === 'APPLY_UPDATE') {
    event.waitUntil((async () => {
      reply(event, await applyPendingUpdate());
    })());
    return;
  }
  if (data.type === 'PURGE_CACHES') {
    event.waitUntil((async () => {
      reply(event, await purgeAppCaches());
    })());
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  if (reqUrl.pathname.endsWith('/version.json') || reqUrl.pathname.endsWith('/cloud-config.json')) {
    event.respondWith((async () => {
      try {
        return await fetch(event.request, { cache: 'no-store' });
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        const fallbackKey = reqUrl.pathname.endsWith('/version.json') ? './version.json' : './cloud-config.json';
        const cached = await cache.match(fallbackKey);
        return cached || new Response(JSON.stringify({ offline: true }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      }
    })());
    return;
  }

  const isDoc = event.request.mode === 'navigate' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('/index.html');
  if (isDoc && reqUrl.searchParams.has('_upd_force')) {
    event.respondWith((async () => {
      try {
        const res = await fetch(event.request, { cache: 'no-store' });
        if (res && res.ok) {
          const text = await res.clone().text();
          if (isValidHtml(text)) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('./index.html', res.clone());
            await cache.put('./', res.clone());
          }
        }
        return res;
      } catch (_) {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match('./index.html');
        return cached || buildOfflineResponse('تحقق من الشبكة وأعد المحاولة.');
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cacheKey = isDoc ? './index.html' : event.request;
    const cached = await cache.match(cacheKey, isDoc ? { ignoreSearch: true } : undefined);
    if (cached) return cached;

    try {
      const res = await fetch(event.request);
      if (res && res.ok && ALL_ASSETS.some((a) => reqUrl.pathname.endsWith(a.replace('./', '')))) {
        if (!isDoc || isValidHtml(await res.clone().text())) {
          await cache.put(cacheKey, res.clone());
        }
      }
      return res;
    } catch (_) {
      return isDoc
        ? buildOfflineResponse('تحقق من اتصال الشبكة ثم أعد المحاولة.')
        : new Response('', { status: 504, statusText: 'Gateway Timeout' });
    }
  })());
});
