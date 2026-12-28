  function cleanDbUrl(raw) {
    return String(raw || '').trim().replace(/\/+$/, '').replace(/\/\.json$/i, '').replace(/\/+$/, '');
  }


  function sanitizeRoom(rawRoom) {
    const cleaned = String(rawRoom || '').trim().replace(/[.#$[\]/]/g, '');
    return cleaned || DEFAULT_CLOUD_ROOM;
  }


  function loadCloudCfg() {
    const defaults = { enabled: true, dbUrl: DEFAULT_CLOUD_DB_URL, room: DEFAULT_CLOUD_ROOM, secret: '' };
    try {
      const raw = readStore(CLOUD_CFG_KEY);
      if (!raw) return defaults;
      const p = JSON.parse(raw);
      const savedUrl = cleanDbUrl(p.dbUrl);
      if (!savedUrl) return defaults;
      let room = sanitizeRoom(p.room || defaults.room);
      // Auto-migrate legacy insecure room name on the default project database.
      if (savedUrl === DEFAULT_CLOUD_DB_URL && room === 'alkabeer-mosque') room = DEFAULT_CLOUD_ROOM;
      return {
        enabled: p.enabled !== false,
        dbUrl: savedUrl,
        room,
        secret: String(p.secret || '').trim()
      };
    } catch (_) {
      return defaults;
    }
  }


  function saveCloudCfg(cfg) {
    writeStore(CLOUD_CFG_KEY, JSON.stringify(cfg));
  }


  function hasCloudAuthReady(cfg) {
    return !!(
      (typeof fbAuth !== 'undefined' && fbAuth && fbAuth.currentUser) ||
      (cfg && cfg.secret)
    );
  }


  function cloudEndpoint(cfg) {
    if (!cfg.dbUrl || !/^https:\/\//i.test(cfg.dbUrl)) return '';
    const safeRoom = encodeURIComponent(sanitizeRoom(cfg.room));
    return cfg.dbUrl + '/rooms/' + safeRoom + '/db.json';
  }


  async function withCloudAuth(url, cfg, forceRefresh) {
    if (!url) return '';
    let token = '';
    try {
      if (typeof fbAuth !== 'undefined' && fbAuth && fbAuth.currentUser) {
        token = await fbAuth.currentUser.getIdToken(!!forceRefresh);
      }
    } catch (_) {}
    const q = [];
    if (token) q.push('auth=' + encodeURIComponent(token));
    else if (cfg && cfg.secret) q.push('auth=' + encodeURIComponent(cfg.secret));
    if (!q.length) return url;
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + q.join('&');
  }


  async function cloudFetch(url, cfg, options) {
    if (!(options && options.signal)) {
      const c = new AbortController();
      setTimeout(() => c.abort(), 30000);
      options = Object.assign({}, options || {}, { signal: c.signal });
    }
    const authedUrl = await withCloudAuth(url, cfg, false);
    let res = await fetch(authedUrl, options);
    if (res.status === 401 && typeof fbAuth !== 'undefined' && fbAuth && fbAuth.currentUser) {
      const refreshedUrl = await withCloudAuth(url, cfg, true);
      res = await fetch(refreshedUrl, options);
    }
    return res;
  }


  function stripSecrets(src) {
    const copy = JSON.parse(JSON.stringify(src || {}));
    (copy.users || []).forEach(u => { if (u) delete u.password; });
    return copy;
  }


  function mergeDeletedMaps(localDel, remoteDel) {
    const a = normalizeDeletedMap(localDel);
    const b = normalizeDeletedMap(remoteDel);
    const out = emptyDeletedMap();
    ['students', 'halaqas', 'users', 'records'].forEach(bucket => {
      Object.keys(a[bucket]).forEach(k => { out[bucket][k] = a[bucket][k]; });
      Object.keys(b[bucket]).forEach(k => {
        out[bucket][k] = Math.max(out[bucket][k] || 0, b[bucket][k] || 0);
      });
    });
    return out;
  }


  function mergeById(localArr, remoteArr, key, deletedMap, protectedFn) {
    const del = deletedMap || {};
    const map = new Map();
    const putItem = (item, preferIfTie) => {
      if (!item || item[key] == null) return;
      const k = String(item[key]);
      const existing = map.get(k);
      if (!existing) {
        map.set(k, Object.assign({}, item));
      } else {
        const exTs = Number(existing.updatedAt || 0);
        const itTs = Number(item.updatedAt || 0);
        if (itTs > exTs || (itTs === exTs && preferIfTie)) {
          map.set(k, Object.assign({}, existing, item));
        }
      }
    };
    (remoteArr || []).forEach(x => putItem(x, false));
    (localArr || []).forEach(x => putItem(x, hasPendingLocal));
    map.forEach((val, k) => {
      if (protectedFn && protectedFn(val, k)) return;
      const delTs = Number(del[k] || 0);
      if (delTs && delTs >= Number(val.updatedAt || 0)) {
        map.delete(k);
      }
    });
    return Array.from(map.values());
  }


  function mergeRecords(localRec, remoteRec, deletedMap) {
    const del = deletedMap || {};
    const out = {};
    const rem = (remoteRec && typeof remoteRec === 'object' && !Array.isArray(remoteRec)) ? remoteRec : {};
    const loc = (localRec && typeof localRec === 'object' && !Array.isArray(localRec)) ? localRec : {};
    Object.keys(rem).forEach(k => { out[k] = rem[k]; });
    Object.keys(loc).forEach(k => {
      if (!(k in out)) {
        out[k] = loc[k];
      } else {
        const rTs = Number((out[k] && out[k].updatedAt) || 0);
        const lTs = Number((loc[k] && loc[k].updatedAt) || 0);
        if (lTs > rTs || (lTs === rTs && hasPendingLocal)) {
          out[k] = loc[k];
        }
      }
    });
    Object.keys(out).forEach(k => {
      const delTs = Number(del[k] || 0);
      const itemTs = Number((out[k] && out[k].updatedAt) || 0);
      if (delTs && delTs >= itemTs) delete out[k];
    });
    return out;
  }


  function mergeDbs(localDb, remoteDb) {
    const remote = remoteDb || {};
    const mergedDel = mergeDeletedMaps(localDb._deleted, remote._deleted);
    const mergedHalaqas = mergeById(localDb.halaqas, remote.halaqas, 'id', mergedDel.halaqas, null);
    const halaqas = mergedHalaqas.length ? mergedHalaqas : (remote.halaqas && remote.halaqas.length ? remote.halaqas : localDb.halaqas);
    const users = mergeById(localDb.users, remote.users, 'username', mergedDel.users, (u, k) => {
      return k === 'owner' || k === 'admin' || String((u && u.email) || '').trim().toLowerCase() === ADMIN_EMAIL;
    }).map(u => Object.assign({}, u, { password: '' }));
    return {
      config: Object.assign({}, remote.config || {}, (hasPendingLocal && canEditScoringConfig()) ? (localDb.config || {}) : {}),
      halaqas: halaqas,
      users: users,
      students: mergeById(localDb.students, remote.students, 'id', mergedDel.students, null),
      records: mergeRecords(localDb.records, remote.records, mergedDel.records),
      _deleted: mergedDel
    };
  }


  function cloudConfigEndpoint(cfg) {
    if (!cfg.dbUrl || !/^https:\/\//i.test(cfg.dbUrl)) return '';
    const safeRoom = encodeURIComponent(sanitizeRoom(cfg.room));
    return cfg.dbUrl + '/rooms/' + safeRoom + '/config.json';
  }


  async function saveCloudConfigToDatabase(cfg) {
    const endpoint = cloudConfigEndpoint(cfg);
    if (!endpoint) throw new Error('رابط قاعدة البيانات غير صالح');
    const publicConfig = {
      enabled: !!cfg.enabled,
      appVersion: APP_VERSION,
      dbUrl: cleanDbUrl(cfg.dbUrl),
      room: sanitizeRoom(cfg.room),
      updatedAt: Date.now()
    };
    const res = await cloudFetch(endpoint, cfg, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(publicConfig)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return true;
  }


  function updateSyncChip(isErr) {
    const el = document.getElementById('syncChip');
    if (!el) return;
    const pending = hasPendingLocal || readStore(PENDING_CLOUD_SYNC_KEY) === '1';
    const i = !navigator.onLine ? 0 : isErr ? 1 : pending ? 2 : 3;
    el.dataset.syncState = ['offline', 'err', 'pending', 'ok'][i];
    el.textContent = (document.documentElement.lang === 'en'
      ? ['📴 Offline', '⚠️ Sync failed', '⏳ Pending', '✅ Saved']
      : ['📴 دون إنترنت', '⚠️ تعذرت المزامنة', '⏳ بانتظار الرفع', '✅ محفوظ'])[i];
    el.classList.toggle('hidden', !loadCloudCfg().enabled);
  }


  function setCloudStatus(text, isErr) {
    updateSyncChip(isErr);
    const el = document.getElementById(CLOUD_STATUS_ID);
    if (!el) return;
    el.textContent = text;
    el.style.color = isErr ? '#b8292f' : '#0d7369';
  }


  function computeDbStamp(obj) {
    const studentsLen = Array.isArray(obj.students) ? obj.students.length : 0;
    const recKeys = obj.records ? Object.keys(obj.records).length : 0;
    const hLen = Array.isArray(obj.halaqas) ? obj.halaqas.length : 0;
    return `${hLen}:${studentsLen}:${recKeys}`;
  }


  function formatCloudErr(err) {
    const msg = (err && err.message) ? String(err.message) : 'خطأ';
    if (msg === 'HTTP 401' || msg === 'HTTP 403') {
      return msg + ' - تحقق من صلاحيات Rules';
    }
    return msg;
  }


  function stableStr(v) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'object') return JSON.stringify(v);
    const parts = Object.keys(v).sort().map(k => { const x = stableStr(v[k]); return x && x !== '{}' ? JSON.stringify(k) + ':' + x : ''; });
    return '{' + parts.filter(Boolean).join(',') + '}';
  }

  function hashStr(str) {
    let h = 2166136261;
    for (let n = 0; n < str.length; n++) { h ^= str.charCodeAt(n); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(36) + '.' + str.length.toString(36);
  }

  function syncSig(data) {
    const c = stripSecrets(data);
    const rec = {};
    Object.keys(c.records || {}).forEach(k => { rec[k] = hashStr(stableStr(c.records[k])); });
    delete c.records;
    if (c._deleted) delete c._deleted.records;
    return { rec, rest: hashStr(stableStr(c)) };
  }

  function loadSyncBase(url) {
    try { const b = JSON.parse(readStore(SYNC_BASE_KEY) || 'null'); return b && b.url === url ? b : null; } catch (_) { return null; }
  }

  function saveSyncBase(url, sig) { writeStore(SYNC_BASE_KEY, JSON.stringify({ url, rec: sig.rec, rest: sig.rest })); }


  function silentUrl(url) { return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'print=silent'; }


  async function syncRequest(url, cfg, options) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 15000);
    try {
      const opts = Object.assign({ cache: 'no-store', signal: ctrl.signal }, options || {});
      // الكتابة بصمت: لا يعيد Firebase البيانات المرفوعة فيقل الاستهلاك
      const write = opts.method === 'PUT' || opts.method === 'PATCH';
      let res = await cloudFetch(write ? silentUrl(url) : url, cfg, opts);
      if (write && res.status === 400) res = await cloudFetch(url, cfg, opts);
      if (!res.ok && res.status !== 412) throw new Error('HTTP ' + res.status);
      const body = res.status === 412 || res.status === 204 ? null : await res.json();
      return { status: res.status, etag: res.headers.get('ETag'), body };
    } finally { clearTimeout(tid); }
  }

  // كل رقم يُقرأ وحده: shallow=true يعيد true بدل القيمة
  async function fetchRemoteMeta(url, cfg, last) {
    const num = async field => Number((await syncRequest(url.replace(/\.json$/, '/' + field + '.json'), cfg)).body || 0);
    const updatedAt = await num('updatedAt');
    if (!updatedAt || updatedAt === last) return { updatedAt };
    const [logAt, fullAt] = await Promise.all([num('logAt'), num('fullAt')]);
    return { updatedAt, logAt, fullAt };
  }

  // يجلب السجلات التي تغيّرت فقط منذ آخر مزامنة (مع هامش دقيقتين)
  async function pullChanges(url, cfg, last, rev) {
    const q = url.replace(/\.json$/, '/log.json') + '?orderBy=%22%24key%22&startAt=%22' + (last - 120000) + '%22';
    const log = (await syncRequest(q, cfg)).body || {};
    const base = loadSyncBase(url);
    if (!base || !log[rev]) return false;
    if (!db._deleted) db._deleted = emptyDeletedMap();
    Object.keys(log).sort().forEach(key => {
      const e = log[key] || {};
      Object.keys(e.r || {}).forEach(k => {
        const v = e.r[k], cur = db.records[k];
        if (cur && Number(cur.updatedAt || 0) > Number(v.updatedAt || 0)) return;
        db.records[k] = v;
        base.rec[k] = hashStr(stableStr(v));
      });
      Object.keys(e.d || {}).forEach(k => {
        const cur = db.records[k];
        if (cur && Number(cur.updatedAt || 0) > Number(e.d[k])) return;
        delete db.records[k];
        delete base.rec[k];
        db._deleted.records[k] = e.d[k];
      });
    });
    writeStore(PRIMARY_KEY, JSON.stringify(db));
    saveSyncBase(url, base);
    writeStore(CLOUD_REV_KEY, String(rev));
    return true;
  }


  // تحديث members في Firebase تلقائياً من حسابات التطبيق
  let membersBusy = false;
  async function syncMembers(cfg) {
    if (membersBusy || !canManageAccounts()) return;
    membersBusy = true;
    const base = cfg.dbUrl + '/rooms/' + encodeURIComponent(sanitizeRoom(cfg.room)) + '/members/';
    const send = (key, opts) => syncRequest(base + encodeURIComponent(key) + '.json', cfg, opts);
    try {
      const done = JSON.parse(readStore('mosque_members_v1') || '{}');
      const want = {};
      db.users.forEach(u => {
        const role = getUserRole(u);
        if (u.email && role !== 'owner') want[u.email.toLowerCase().split('.').join(',')] = { r: role, u: u.username };
      });
      for (const key of Object.keys(want)) {
        const w = want[key];
        if (done[key] && done[key].r === w.r) continue;
        // المدير يضيف مدرساً أو مشرفاً جديداً فقط
        if (!isOwner() && (done[key] || w.r === 'admin')) continue;
        try {
          await send(key, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(w.r) });
          done[key] = w;
        } catch (e) { if (!isOwner() && e.message === 'HTTP 401') done[key] = w; }
      }
      if (isOwner()) for (const key of Object.keys(done)) {
        const name = done[key].u;
        // لا نسحب الصلاحية إلا لحساب حُذف أو تغيّر بريده فعلاً
        if (want[key] || !(db.users.some(x => x.username === name) || (db._deleted && db._deleted.users[name]))) continue;
        try { await send(key, { method: 'DELETE' }); delete done[key]; } catch (_) {}
      }
      writeStore('mosque_members_v1', JSON.stringify(done));
    } catch (_) {} finally { membersBusy = false; }
  }


  async function cloudPull(manual) {
    if (!recordsReady) return null;
    const cfg = loadCloudCfg();
    const url = cloudEndpoint(cfg);
    if (!cfg.enabled || !url) {
      setCloudStatus('السحابة: غير مفعلة (محلي فقط)', false);
      if (manual) toast('فعّل المزامنة وضع رابطاً صحيحاً أولاً');
      return null;
    }
    if (syncInFlight) {
      if (manual) toast('جاري مزامنة حالية، انتظر لحظة');
      return null;
    }
    if (!hasCloudAuthReady(cfg)) {
      if (!manual) {
        setCloudStatus('السحابة: بانتظار تسجيل الدخول', false);
        return null;
      }
      toast('سجّل الدخول بحساب Firebase أولاً');
      return null;
    }
    if (!manual && (applyingRemote || hasPendingLocal || pushTimer !== null)) {
      return null;
    }
    syncInFlight = true;
    syncMembers(cfg);
    try {
      setCloudStatus('السحابة: جاري الجلب...', false);
      if (!manual) {
        const last = Number(readStore(CLOUD_REV_KEY) || 0);
        const meta = await fetchRemoteMeta(url, cfg, last);
        const rev = meta.updatedAt;
        const same = rev && rev === last;
        if (same || (rev && last && meta.logAt === rev && meta.fullAt && meta.fullAt <= last && await pullChanges(url, cfg, last, rev))) {
          if (!same && session && syncSessionWithDb()) { applyingRemote = true; renderAll(); applyingRemote = false; }
          setCloudStatus('السحابة: متصلة ومحدثة', false);
          return true;
        }
      }
      const payload = (await syncRequest(url, cfg)).body;
      if (!payload || !payload.db) {
        setCloudStatus('السحابة: متصلة (لا توجد بيانات بعد)', false);
        if (manual) toast('لا توجد بيانات مرفوعة على السحابة بعد');
        return false;
      }
      const remoteRev = Number(payload.updatedAt || 0);
      const localRev = Number(readStore(CLOUD_REV_KEY) || 0);
      if (remoteRev !== localRev || manual) {
        const hadPending = hasPendingLocal || saveTimer !== null || readStore(PENDING_CLOUD_SYNC_KEY) === '1';
        const remoteSig = syncSig(normalizeDb(JSON.parse(JSON.stringify(payload.db))));
        applyingRemote = true;
        clearTimeout(pushTimer);
        pushTimer = null;
        db = normalizeDb(mergeDbs(db, payload.db));
        if (!db.halaqas.some(h => h.id === state.activeHalaqa)) {
          state.activeHalaqa = db.halaqas[0].id;
        }
        writeStore(PRIMARY_KEY, JSON.stringify(db));
        writeStore(CLOUD_REV_KEY, String(remoteRev || Date.now()));
        hasPendingLocal = false;
        if (session && syncSessionWithDb()) renderAll();
        applyingRemote = false;
        saveSyncBase(url, remoteSig);
        if (hadPending) scheduleCloudPush();
        if (manual) toast('تمت المزامنة من السحابة');
      }
      setCloudStatus('السحابة: متصلة ومحدثة', false);
      return true;
    } catch (err) {
      setCloudStatus('السحابة: تعذر الاتصال (' + formatCloudErr(err) + ')', true);
      if (manual) toast('تعذر الجلب من السحابة');
      return null;
    } finally {
      applyingRemote = false;
      syncInFlight = false;
    }
  }


  async function cloudPush(manual) {
    if (!recordsReady) return false;
    if (applyingRemote) return false;
    const cfg = loadCloudCfg();
    const url = cloudEndpoint(cfg);
    if (!cfg.enabled || !url) {
      if (manual) toast('فعّل المزامنة وضع رابطاً صحيحاً أولاً');
      return false;
    }
    if (!hasCloudAuthReady(cfg)) {
      if (manual) toast('سجّل الدخول بحساب Firebase أولاً');
      setCloudStatus('السحابة: بانتظار تسجيل الدخول', false);
      return false;
    }
    if (syncInFlight) {
      if (!manual) scheduleCloudPush();
      else toast('جاري مزامنة حالية، انتظر لحظة');
      return false;
    }
    clearTimeout(pushTimer);
    pushTimer = null;
    syncInFlight = true;
    syncMembers(cfg);
    let rev = Date.now();
    const by = (session && (session.email || session.username)) || 'unknown';
    const json = { 'Content-Type': 'application/json' };
    try {
      setCloudStatus('السحابة: جاري الرفع...', false);
      // فشل الفحص يوقف الرفع، حتى لا تُكتب البيانات المحلية فوق بيانات الآخرين
      const meta = await fetchRemoteMeta(url, cfg);
      const remoteRev = Number(meta.updatedAt || 0);
      rev = Math.max(Date.now(), remoteRev + 1);
      const base = loadSyncBase(url);
      const sig = syncSig(db);
      if (base && remoteRev && sig.rest === base.rest && Date.now() - Number(meta.fullAt || 0) < 86400000) {
        const dead = (db._deleted && db._deleted.records) || {};
        const changed = Object.keys(sig.rec).filter(k => sig.rec[k] !== base.rec[k] && db.records[k].updatedAt);
        const removed = Object.keys(base.rec).filter(k => !(k in sig.rec) && dead[k]);
        if (changed.length || removed.length) {
          const entry = { r: {}, d: {} };
          const patch = { updatedAt: rev, logAt: rev, by, ['log/' + rev]: entry };
          changed.forEach(k => { patch['db/records/' + k] = entry.r[k] = db.records[k]; });
          removed.forEach(k => {
            patch['db/records/' + k] = null;
            patch['db/_deleted/records/' + k] = entry.d[k] = dead[k];
          });
          await syncRequest(url, cfg, { method: 'PATCH', headers: json, body: JSON.stringify(patch) });
          saveSyncBase(url, sig);
          // إن كان غيرنا قد عدّل، نُبقي الرقم القديم ليجلب الفحص التالي تعديلاته
          if (remoteRev === Number(readStore(CLOUD_REV_KEY) || 0)) writeStore(CLOUD_REV_KEY, String(rev));
        }
      } else {
        let done = false;
        for (let n = 0; n < 3 && !done; n++) {
          const got = await syncRequest(url, cfg, { headers: { 'X-Firebase-ETag': 'true' } });
          if (got.body && got.body.db) db = normalizeDb(mergeDbs(db, got.body.db));
          writeStore(PRIMARY_KEY, JSON.stringify(db));
          const sent = stripSecrets(db);
          const headers = got.etag ? Object.assign({ 'if-match': got.etag }, json) : json;
          const res = await syncRequest(url, cfg, { method: 'PUT', headers, body: JSON.stringify({ updatedAt: rev, fullAt: rev, logAt: rev, stamp: computeDbStamp(sent), by, db: sent }) });
          if (res.status !== 412) {
            done = true;
            saveSyncBase(url, syncSig(sent));
            writeStore(CLOUD_REV_KEY, String(rev));
          }
        }
        if (!done) throw new Error('تعارض مع جهاز آخر');
        const ae = document.activeElement;
        if (session && syncSessionWithDb() && !(ae && ae.classList && ae.classList.contains('student-note'))) renderAll();
      }
      pushRetries = 0;
      hasPendingLocal = pushTimer !== null || saveTimer !== null;
      if (!hasPendingLocal) writeStore(PENDING_CLOUD_SYNC_KEY, '0');
      const t = new Date(rev).toLocaleTimeString('ar-SY', { hour: '2-digit', minute: '2-digit' });
      setCloudStatus('السحابة: تم الحفظ (' + t + ')', false);
      if (manual) toast('تم رفع البيانات إلى السحابة');
      return true;
    } catch (err) {
      hasPendingLocal = true;
      setCloudStatus('السحابة: فشل الرفع (' + formatCloudErr(err) + ')', true);
      if (manual) toast('فشل الرفع - البيانات محفوظة محلياً');
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => { cloudPush(false); }, Math.min(300000, 5000 * Math.pow(2, pushRetries++)));
      return false;
    } finally {
      syncInFlight = false;
    }
  }


  function weeklyBackupBase(cfg) {
    if (!cfg.dbUrl || !/^https:\/\//i.test(cfg.dbUrl)) return '';
    return cfg.dbUrl + '/rooms/' + encodeURIComponent(sanitizeRoom(cfg.room)) + '/backups';
  }


  function downloadWeeklyBackupFile(payload) {
    try {
      const json = JSON.stringify(payload, null, 2);
      writeStore(WEEKLY_BACKUP_FILE_KEY, json);
      const blobUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'mosque_weekly_backup_' + new Date(payload.createdAt).toISOString().slice(0, 10) + '.json';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function runWeeklyBackupOnAdminLogin() {
    if (!canRunWeeklyBackup() || _weeklyBackupRunning) return;
    const cfg = loadCloudCfg();
    const base = weeklyBackupBase(cfg);
    if (!cfg.enabled || !base) {
      setCloudStatus('النسخ الاحتياطي: تعذر التنفيذ لأن المزامنة السحابية غير مفعلة', true);
      return;
    }
    if (!hasCloudAuthReady(cfg)) return;
    _weeklyBackupRunning = true;
    try {
      const metaUrl = base + '/meta.json';
      const metaRes = await cloudFetch(metaUrl, cfg, { cache: 'no-store' });
      if (!metaRes.ok) throw new Error('HTTP ' + metaRes.status);
      const meta = await metaRes.json();
      const lastAt = Number((meta && meta.lastBackupAt) || readStore(WEEKLY_BACKUP_LOCAL_KEY) || 0);
      if (lastAt && Date.now() - lastAt < WEEK_MS) {
        const d = new Date(lastAt).toLocaleDateString('ar-SY');
        setCloudStatus('السحابة متصلة • آخر نسخة احتياطية: ' + d, false);
        return;
      }

      // Refresh from the shared database before taking the snapshot.
      if (!syncInFlight && !hasPendingLocal) await cloudPull(false);
      const createdAt = Date.now();
      const payload = {
        app: 'mosque-attendance',
        version: APP_VERSION,
        createdAt,
        createdBy: (session && (session.email || session.username)) || 'owner',
        db: stripSecrets(db)
      };
      const dateKey = new Date(createdAt).toISOString().slice(0, 10);
      const backupUrl = base + '/' + dateKey + '.json';
      const backupRes = await cloudFetch(silentUrl(backupUrl), cfg, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!backupRes.ok) throw new Error('HTTP ' + backupRes.status);

      const metaWrite = await cloudFetch(silentUrl(metaUrl), cfg, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lastBackupAt: createdAt, file: dateKey + '.json', createdBy: (session && (session.email || session.username)) || 'admin' })
      });
      if (!metaWrite.ok) throw new Error('HTTP ' + metaWrite.status);

      writeStore(WEEKLY_BACKUP_LOCAL_KEY, String(createdAt));
      downloadWeeklyBackupFile(payload);
      setCloudStatus('السحابة متصلة • تم إنشاء نسخة أسبوعية بتاريخ ' + new Date(createdAt).toLocaleDateString('ar-SY'), false);
      toast('تم إنشاء النسخة الاحتياطية الأسبوعية');
    } catch (err) {
      setCloudStatus('تعذر إنشاء النسخة الاحتياطية (' + formatCloudErr(err) + ')', true);
      toast('تعذر إنشاء النسخة الأسبوعية؛ تحقق من صلاحيات Firebase Rules');
    } finally {
      _weeklyBackupRunning = false;
    }
  }


  function scheduleCloudPush() {
    if (applyingRemote) return;
    const cfg = loadCloudCfg();
    if (!cfg.enabled || !cloudEndpoint(cfg)) return;
    hasPendingLocal = true;
    writeStore(PENDING_CLOUD_SYNC_KEY, '1');
    updateSyncChip();
    clearTimeout(pushTimer);
    // تجميع التعديلات المتتالية (تسجيل الحضور) في رفعة واحدة
    pushTimer = setTimeout(() => { cloudPush(false); }, 3000);
  }


  async function initCloudSync() {
    const enabledEl = document.getElementById('cloudEnabled');
    const urlEl = document.getElementById('cloudDbUrl');
    const roomEl = document.getElementById('cloudRoom');
    const secretEl = document.getElementById('cloudSecret');
    const saveBtn = document.getElementById('cloudSaveBtn');
    const pushBtn = document.getElementById('cloudPushBtn');
    const pullBtn = document.getElementById('cloudPullBtn');
    if (!saveBtn) return;
    if (readStore(PENDING_CLOUD_SYNC_KEY) === '1') hasPendingLocal = true;

    // First-run devices load the shared, version-controlled config file.
    if (!readStore(CLOUD_CFG_KEY)) {
      try {
        const cfgResponse = await fetch('./cloud-config.json', { cache: 'no-store' });
        if (cfgResponse.ok) {
          const fileCfg = await cfgResponse.json();
          if (fileCfg && fileCfg.dbUrl && fileCfg.room) {
            saveCloudCfg({
              enabled: fileCfg.enabled !== false,
              dbUrl: cleanDbUrl(fileCfg.dbUrl),
              room: String(fileCfg.room),
              secret: ''
            });
          }
        }
      } catch (_) {}
    }
    const initialCfg = loadCloudCfg();
    enabledEl.checked = initialCfg.enabled;
    urlEl.value = initialCfg.dbUrl;
    roomEl.value = initialCfg.room;
    secretEl.value = initialCfg.secret;

    saveBtn.addEventListener('click', async () => {
      if (!isOwner()) return toast('هذه الصلاحية لـ owner فقط');
      const prev = loadCloudCfg();
      const next = {
        enabled: enabledEl.checked,
        dbUrl: cleanDbUrl(urlEl.value),
        room: sanitizeRoom(roomEl.value),
        secret: secretEl.value.trim()
      };
      urlEl.value = next.dbUrl;
      roomEl.value = next.room;

      if (next.enabled && !cloudEndpoint(next)) {
        setCloudStatus('السحابة: أدخل رابطاً صحيحاً يبدأ بـ https://', true);
        toast('أدخل رابط قاعدة بيانات صحيحاً يبدأ بـ https://');
        return;
      }

      if (prev.dbUrl !== next.dbUrl || prev.room !== next.room) {
        writeStore(CLOUD_REV_KEY, '0');
        hasPendingLocal = false;
      }

      saveCloudCfg(next);
      if (next.enabled && cloudEndpoint(next)) {
        try {
          await saveCloudConfigToDatabase(next);
        } catch (configErr) {
          setCloudStatus('السحابة متصلة، لكن تعذر حفظ نسخة إعدادات الربط في قاعدة البيانات', true);
          toast('تعذر حفظ نسخة إعدادات الربط في قاعدة البيانات');
        }
        toast('تم حفظ إعدادات السحابة');
        const hasRemote = await cloudPull(false);
        if (hasRemote === false) await cloudPush(false);
      } else {
        clearTimeout(pushTimer);
        pushTimer = null;
        hasPendingLocal = false;
        setCloudStatus('السحابة: غير مفعلة (محلي فقط)', false);
        toast('تم إيقاف المزامنة السحابية');
      }
    });

    pushBtn.addEventListener('click', () => { if (!session) return toast('سجّل الدخول أولاً'); cloudPush(true); });
    pullBtn.addEventListener('click', () => { if (!isAdmin()) return toast('هذه الصلاحية لـ owner فقط'); cloudPull(true); });

    const teacherPullBtn = document.getElementById('teacherPullBtn');
    if (teacherPullBtn) teacherPullBtn.addEventListener('click', () => { if (!session) return toast('سجّل الدخول أولاً'); cloudPull(true); });

    window.addEventListener('offline', () => updateSyncChip());
    document.getElementById('syncChip')?.addEventListener('click', () => { if (hasPendingLocal) cloudPush(true); else cloudPull(false); });

    window.addEventListener('online', () => {
      const cfg = loadCloudCfg();
      if (!cfg.enabled || !cloudEndpoint(cfg)) return;
      if (hasPendingLocal) cloudPush(false);
      else cloudPull(false);
    });

    if (initialCfg.enabled && cloudEndpoint(initialCfg)) {
      if (hasCloudAuthReady(initialCfg)) {
        cloudPull(false);
      } else {
        setCloudStatus('السحابة: بانتظار تسجيل الدخول', false);
      }
    } else {
      setCloudStatus('السحابة: غير مفعلة (محلي فقط)', false);
    }

    if (typeof fbAuth !== 'undefined' && fbAuth && typeof fbAuth.onAuthStateChanged === 'function') {
      let _backupCheckedUid = '';
      fbAuth.onAuthStateChanged((user) => {
        const cfg = loadCloudCfg();
        if (!cfg.enabled || !cloudEndpoint(cfg)) return;
        if (!user || !user.emailVerified) {
          _backupCheckedUid = '';
          if (!cfg.secret) setCloudStatus('السحابة: بانتظار تسجيل الدخول وتفعيل البريد', false);
          return;
        }
        if (!hasPendingLocal && !syncInFlight) cloudPull(false);
        else if (hasPendingLocal && !syncInFlight) cloudPush(false);
        if (canRunWeeklyBackup() && _backupCheckedUid !== user.uid) {
          _backupCheckedUid = user.uid;
          setTimeout(() => { runWeeklyBackupOnAdminLogin(); }, 2500);
        }
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (!session) return;
      if (document.hidden) { if (hasPendingLocal) setTimeout(() => cloudPush(false), 250); }
      else if (hasPendingLocal) cloudPush(false);
      else if (readStore(AUTO_SYNC_KEY) !== '0') cloudPull(false);
    });

    const autoEl = document.getElementById('autoSyncToggle');
    if (autoEl) {
      autoEl.checked = readStore(AUTO_SYNC_KEY) !== '0';
      autoEl.addEventListener('change', () => {
        writeStore(AUTO_SYNC_KEY, autoEl.checked ? '1' : '0');
        if (autoEl.checked && session) { if (hasPendingLocal) cloudPush(false); else cloudPull(false); }
      });
    }

    setInterval(() => {
      const cfg = loadCloudCfg();
      if (!cfg.enabled || !cloudEndpoint(cfg) || !hasCloudAuthReady(cfg)) return;
      if (!session || readStore(AUTO_SYNC_KEY) === '0') return;
      if (!document.hidden && hasPendingLocal && pushTimer === null && !syncInFlight) cloudPush(false);
      const ae = document.activeElement;
      const editingNote = ae && ae.classList && ae.classList.contains('student-note');
      const anyModalOpen = ['waModal', 'studentModal', 'quranModal', 'logoutModal', 'editAccountModal'].some(id => {
        const el = document.getElementById(id);
        return el && !el.classList.contains('hidden');
      });
      if (!document.hidden && !hasPendingLocal && !syncInFlight && !editingNote && !anyModalOpen) {
        cloudPull(false);
      }
    }, 60000);
  }
