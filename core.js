  function ensureAdminEmailLink() {
    try {
      const adm = db.users.find(x => x.username === 'owner' || x.username === 'admin' || getUserRole(x) === 'admin');
      if (adm) {
        adm.email = ADMIN_EMAIL;
        adm.role = 'admin';
      }
    } catch (_) {}
  }


  function resolveLocalUserFromFirebase(fbUser) {
    ensureAdminEmailLink();
    const email = String((fbUser && fbUser.email) || '').trim().toLowerCase();
    if (!email) return null;
    let found = db.users.find(x => String(x.email || '').trim().toLowerCase() === email);
    if (found) return found;
    // Always map primary admin email to admin account
    if (email === ADMIN_EMAIL) {
      found = db.users.find(x => x.username === 'owner' || x.username === 'admin' || getUserRole(x) === 'admin');
      if (found) {
        found.email = ADMIN_EMAIL;
        found.role = 'admin';
      }
      return found || null;
    }
    // Match strictly by exact email (never by local-part) to prevent account takeover via external domains.
    return null;
  }

  function getQuranPageEntries() {
    if (_quranPageEntries) return _quranPageEntries;
    const byPage = Array.from({ length: 605 }, () => []);
    for (let i = 0; i < QURAN_SURAHS.length; i++) {
      const [p, name] = QURAN_SURAHS[i];
      byPage[p].push(name);
    }
    const list = [];
    let last = '';
    for (let p = 1; p <= 604; p++) {
      if (byPage[p].length === 0) {
        list.push(`صفحة ${p} - سورة ${last}`);
      } else {
        for (let j = 0; j < byPage[p].length; j++) {
          list.push(`صفحة ${p} - سورة ${byPage[p][j]}`);
        }
        last = byPage[p][byPage[p].length - 1];
      }
    }
    _quranPageEntries = list;
    return list;
  }


  function quranPageOptionsHtml(selectedVal) {
    getQuranPageEntries();
    const sel = String(selectedVal || '');
    if (!sel) return _quranBaseOptionsHtml;
    const needle = `<option value="${sel}">`;
    return _quranBaseOptionsHtml.replace(needle, `<option value="${sel}" selected>`);
  }


  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }


  function emptyDeletedMap() {
    return { students: {}, halaqas: {}, users: {}, records: {} };
  }


  function defaultDB() {
    return {
      config: { capacity: 500, quietPts: 5, recitePts: 10, readPts: 5, mushafPts: 2, seatPts: 2 },
      halaqas: [
        { id: 'h1', name: 'الحلقة الأولى' }
      ],
      users: [
        { username: 'owner', password: '', halaqaId: 'h1', role: 'owner', email: ADMIN_EMAIL }
      ],
      students: [],
      records: {},
      _deleted: emptyDeletedMap()
    };
  }

  function readStore(k) {
    if (unsaved.has(k)) return mem[k] || null;
    try { const v = window.localStorage.getItem(k); if (v !== null) return v; } catch (_) {}
    return mem[k] || null;
  }

  // IndexedDB: نسخة كاملة دائمة من البيانات، تحمي من امتلاء localStorage
  const IDB_FLAG = 'mosque_db_in_idb';
  let recordsReady = true;
  try { recordsReady = window.localStorage.getItem(IDB_FLAG) !== '1'; } catch (_) {}

  function idb(mode, run) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('mosque', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('kv');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('kv', mode);
        const req = run(tx.objectStore('kv'));
        tx.oncomplete = () => { open.result.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
      };
    });
  }

  function writeDb(v) {
    mem[PRIMARY_KEY] = v;
    if (recordsReady) idb('readwrite', s => s.put(v, 'db')).catch(() => {});
    const ls = window.localStorage;
    try { ls.removeItem('mosque_db_last_good'); } catch (_) {}
    try { ls.setItem(PRIMARY_KEY, v); if (recordsReady) ls.removeItem(IDB_FLAG); return true; } catch (_) {}
    // امتلأ localStorage: يبقى فيه كل شيء عدا السجلات، والسجلات في IndexedDB
    try {
      ls.removeItem('mosque_weekly_backup_file_v1');
      ls.setItem(PRIMARY_KEY, JSON.stringify(Object.assign(JSON.parse(v), { records: {} })));
      ls.setItem(IDB_FLAG, '1');
      return true;
    } catch (_) {}
    setTimeout(() => { try { toast('تعذر الحفظ على الجهاز، ارفع البيانات للسحابة أو صدّر نسخة', 6000); } catch (_) {} }, 0);
    return false;
  }

  function writeStore(k, v) {
    if (k === PRIMARY_KEY) return writeDb(v);
    mem[k] = v;
    try { window.localStorage.setItem(k, v); unsaved.delete(k); return true; } catch (_) {}
    // الذاكرة ممتلئة: احذف النسخ الاحتياطية المحلية ثم أعد المحاولة
    try {
      window.localStorage.removeItem('mosque_weekly_backup_file_v1');
      window.localStorage.removeItem('mosque_db_last_good');
      window.localStorage.setItem(k, v); unsaved.delete(k); return true;
    } catch (_) {}
    unsaved.add(k);
    if (Date.now() - storageWarnedAt > 60000) {
      storageWarnedAt = Date.now();
      setTimeout(() => { try { toast('تعذر الحفظ على الجهاز، ارفع البيانات للسحابة أو صدّر نسخة', 6000); } catch (_) {} }, 0);
    }
    return false;
  }

  function removeStore(k) {
    unsaved.delete(k);
    delete mem[k];
    try { window.localStorage.removeItem(k); } catch (_) {}
  }

  function flushLocalDb() {
    _cachedDbJson = JSON.stringify(db);
    writeStore(PRIMARY_KEY, _cachedDbJson);
    writeStore(PENDING_CLOUD_SYNC_KEY, '1');
  }

  function scheduleSave() {
    hasPendingLocal = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushLocalDb();
      scheduleCloudPush();
    }, 180);
  }

  function saveNow() {
    hasPendingLocal = true;
    clearTimeout(saveTimer);
    saveTimer = null;
    flushLocalDb();
    scheduleCloudPush();
  }


  function getUserRole(u) {
    if (!u) return 'teacher';
    const uname = String(u.username || '').trim().toLowerCase();
    const email = String(u.email || '').trim().toLowerCase();
    const adminEmail = String(typeof ADMIN_EMAIL !== 'undefined' ? ADMIN_EMAIL : '').trim().toLowerCase();
    if (uname === 'owner' || (adminEmail && email === adminEmail)) return 'owner';
    const r = String(u.role || '').toLowerCase();
    if (r === 'owner' || r === 'مالك') return 'owner';
    if (r === 'admin' || r === 'مدير') return 'admin';
    if (r === 'supervisor' || r === 'مشرف') return 'supervisor';
    return 'teacher';
  }


  function roleRank(roleOrUser) {
    const role = typeof roleOrUser === 'string' ? roleOrUser : getUserRole(roleOrUser);
    return ROLE_RANK[role] || 1;
  }


  function hasMinRole(minRank) {
    if (!session) return false;
    return roleRank(session) >= minRank;
  }


  function isOwner() { return hasMinRole(RBAC_POLICY.minRankForCloudConfig); }

  function isAdmin() { return hasMinRole(RBAC_POLICY.minRankForHalaqaSwitch); }

  function isPureAdmin() { return session && getUserRole(session) === 'admin'; }

  function isSupervisor() { return session && getUserRole(session) === 'supervisor'; }


  function isOwnerAccount(u) {
    return getUserRole(u) === 'owner';
  }


  function canManageAccounts() { return hasMinRole(RBAC_POLICY.minRankForAccountManage); }

  function canManageStudents() { return hasMinRole(RBAC_POLICY.minRankForStudentManage); }

  function canTransferStudents() { return hasMinRole(RBAC_POLICY.minRankForStudentTransfer); }

  function canManageHalaqas() { return hasMinRole(RBAC_POLICY.minRankForHalaqaManage); }

  function canDeleteStudents() { return hasMinRole(RBAC_POLICY.minRankForStudentDelete); }
  function canDeleteHalaqas() { return hasMinRole(RBAC_POLICY.minRankForHalaqaDelete); }
  function canRestoreBackup() { return hasMinRole(RBAC_POLICY.minRankForBackupRestore); }
  function canRunWeeklyBackup() { return hasMinRole(RBAC_POLICY.minRankForWeeklyBackup); }
  let adminRoleOption = null;

  function canEditScoringConfig() { return hasMinRole(RBAC_POLICY.minRankForScoringConfig); }


  function roleLabel(role, userObj) {
    const norm = userObj ? getUserRole(userObj) : (ROLE_RANK[role] ? role : 'teacher');
    if (norm === 'owner') return 'owner';
    if (norm === 'admin') return (getLangPref() === 'en' ? 'Admin' : 'مدير');
    if (norm === 'supervisor') return t('roleSupervisor');
    return t('roleTeacher');
  }


  function displayUserName(u) {
    if (!u) return '';
    const uname = String(u.username || '').trim();
    if (uname && !uname.includes('@') && uname.toLowerCase() !== 'admin') return uname;
    if (uname && uname.toLowerCase() === 'admin' && u.displayName) return String(u.displayName).trim();
    if (uname) return uname;
    const email = String(u.email || '').trim().toLowerCase();
    return email;
  }


  function nextStudentCode() {
    let max = 0;
    (db.students || []).forEach(s => {
      const raw = String(s.code || '').trim();
      const n = parseInt(raw.replace(/\D/g, ''), 10);
      if (!isNaN(n) && n > max) max = n;
    });
    return String(max + 1).padStart(3, '0');
  }


  function displaySessionName() {
    if (!session) return '';
    if (isOwner()) {
      try {
        const prefs = loadOwnerPrefs();
        if (prefs && prefs.alias) return String(prefs.alias).trim();
      } catch (_) {}
    }
    try {
      const email = String(session.email || '').trim().toLowerCase();
      const found = (db.users || []).find(x =>
        (session.username && x.username === session.username) ||
        (email && String(x.email || '').trim().toLowerCase() === email)
      );
      if (found) {
        const uname = displayUserName(found);
        if (uname) return uname;
      }
    } catch (_) {}
    const sUser = String(session.username || '').trim();
    if (sUser && !sUser.includes('@')) return sUser;
    return String(session.email || sUser || '');
  }


  function updateHeaderGreeting() {
    const el = document.getElementById('headerGreeting');
    if (!el) return;
    const name = String(displaySessionName() || '').trim();
    if (!name) {
      el.textContent = t('welcomeFallback');
      return;
    }
    const bdi = document.createElement('bdi');
    bdi.textContent = name;
    el.textContent = `${t('welcomePrefix')} `;
    el.appendChild(bdi);
  }

  function makeUniqueId(prefix) {
    _idSeq = (_idSeq + 1) % 100000;
    return `${prefix}_${Date.now()}_${_idSeq}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function normalizeDeletedMap(rawDel) {
    const out = emptyDeletedMap();
    const src = (rawDel && typeof rawDel === 'object' && !Array.isArray(rawDel)) ? rawDel : {};
    const cutoff = Date.now() - TOMBSTONE_TTL_MS;
    ['students', 'halaqas', 'users', 'records'].forEach(bucket => {
      const b = src[bucket];
      if (!b || typeof b !== 'object' || Array.isArray(b)) return;
      Object.keys(b).forEach(k => {
        const ts = Number(b[k] || 0);
        if (ts && ts >= cutoff) out[bucket][k] = ts;
      });
    });
    return out;
  }


  function markDeleted(bucket, key) {
    if (!key) return;
    if (!db._deleted || typeof db._deleted !== 'object') db._deleted = emptyDeletedMap();
    if (!db._deleted[bucket] || typeof db._deleted[bucket] !== 'object') db._deleted[bucket] = {};
    db._deleted[bucket][String(key)] = Date.now();
  }


  function clearDeleted(bucket, key) {
    if (!key || !db._deleted || !db._deleted[bucket]) return;
    delete db._deleted[bucket][String(key)];
  }


  function csvSafeCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
    const escaped = s.replace(/"/g, '""');
    return /[",\n\r]/.test(escaped) ? '"' + escaped + '"' : escaped;
  }


  function validHalaqaId(hid, halaqas) {
    const list = halaqas || db.halaqas;
    return list.some(h => h.id === hid) ? hid : list[0].id;
  }


  function normalizeUsersList(users, halaqas, baseUsers) {
    const list = Array.isArray(users) && users.length ? users.map(u => Object.assign({}, u)) : baseUsers.map(u => Object.assign({}, u));
    if (!list.some(u => u.username === 'owner' || u.username === 'admin')) {
      list.unshift({ username: 'admin', password: '', halaqaId: halaqas[0].id, role: 'admin', email: (typeof ADMIN_EMAIL !== 'undefined' ? ADMIN_EMAIL : '') });
    }
    return list.map(u => {
      const row = {
        username: String(u.username || '').trim(),
        password: '', // Passwords are managed exclusively by Firebase Authentication
        halaqaId: validHalaqaId(u.halaqaId, halaqas),
        role: getUserRole(u),
        email: String(u.email || '').trim().toLowerCase()
      };
      if (u.updatedAt) row.updatedAt = Number(u.updatedAt) || 0;
      return row;
    }).filter(u => u.username);
  }


  function normalizeDb(rawDb) {
    const base = defaultDB();
    const src = (rawDb && typeof rawDb === 'object' && !Array.isArray(rawDb)) ? rawDb : {};
    const p = Object.assign({}, base, src);
    p.config = Object.assign({}, base.config, (src.config && typeof src.config === 'object' && !Array.isArray(src.config)) ? src.config : {});
    p.halaqas = Array.isArray(src.halaqas) && src.halaqas.length
      ? src.halaqas.filter(h => h && h.id && h.name).map(h => Object.assign({}, h, { id: String(h.id), name: String(h.name) }))
      : base.halaqas;
    if (!p.halaqas.length) p.halaqas = base.halaqas;
    p.users = normalizeUsersList(src.users, p.halaqas, base.users);
    p.students = Array.isArray(src.students)
      ? src.students.filter(s => s && s.id && s.name).map(s => Object.assign({}, s, {
          id: String(s.id),
          name: String(s.name),
          code: String(s.code || ''),
          halaqaId: validHalaqaId(s.halaqaId, p.halaqas)
        }))
      : [];
    p.records = (src.records && typeof src.records === 'object' && !Array.isArray(src.records)) ? src.records : {};
    p._deleted = normalizeDeletedMap(src._deleted);
    return p;
  }


  function loadDB() {
    const base = defaultDB();
    const raw = readStore(PRIMARY_KEY);
    if (raw) {
      try {
        const parsed = normalizeDb(JSON.parse(raw));
        return parsed;
      } catch (_) {
        try { window.localStorage.setItem('mosque_db_corrupt', raw); } catch (_) {}
        recordsReady = false;
        try { window.localStorage.setItem(IDB_FLAG, '1'); } catch (_) {}
      }
    }
    // تصفير مؤشرات المزامنة ليُجلب كل شيء من السحابة من جديد
    if (raw) { removeStore('mosque_cloud_rev_v1'); removeStore('mosque_sync_base_v1'); }
    try {
      const good = readStore('mosque_db_last_good');
      if (good) {
        const restored = normalizeDb(JSON.parse(good));
        writeStore(PRIMARY_KEY, good);
        return restored;
      }
    } catch (_) {}
    writeStore(PRIMARY_KEY, JSON.stringify(base));
    return base;
  }


  function loadSession() {
    try {
      const raw = readStore(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      const u = db.users.find(x => x.username === s.username);
      if (!u) return null;
      return {
        username: u.username,
        halaqaId: validHalaqaId(u.halaqaId),
        role: getUserRole(u),
        email: String(s.email || u.email || '').trim().toLowerCase(),
        auth: s.auth || (String(s.email || u.email || '').includes('@') ? 'firebase' : 'local')
      };
    } catch (_) { return null; }
  }


  function forceLogout(msg) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      try { flushLocalDb(); } catch (_) {}
    }
    if (typeof pushTimer !== 'undefined' && pushTimer) {
      clearTimeout(pushTimer);
      pushTimer = null;
    }
    try { if (fbAuth) fbAuth.signOut(); } catch (_) {}
    session = null;
    removeStore(SESSION_KEY);
    state.tab = 'teacher';
    state.page = 1;
    document.getElementById('loginUser').value = '';
    document.getElementById('loginPass').value = '';
    document.getElementById('studentModal').classList.add('hidden');
    const qm = document.getElementById('quranModal');
    if (qm) qm.classList.add('hidden');
    document.getElementById('waModal').classList.add('hidden');
    document.getElementById('logoutModal').classList.add('hidden');
    document.getElementById('tab-settings').classList.add('hidden');
    document.querySelectorAll('.admin-only').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.owner-only').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.accounts-only').forEach(el => el.classList.add('hidden'));
    document.querySelectorAll('.restore-only').forEach(el => el.classList.add('hidden'));
    document.getElementById('appView').classList.add('hidden');
    const _npr = document.getElementById('newPassReveal');
    if (_npr) { clearTimeout(_npr._hideT); _npr.textContent = ''; _npr.classList.add('hidden'); }
    document.getElementById('loginView').classList.remove('hidden');
    if (msg) toast(msg);
  }


  function applyRoleConstraints() {
    const admin = isAdmin();
    const owner = isOwner();
    const canAcc = canManageAccounts();
    const canSt = canManageStudents();
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', !admin));
    document.querySelectorAll('.owner-only').forEach(el => el.classList.toggle('hidden', !owner));
    document.querySelectorAll('.accounts-only').forEach(el => el.classList.toggle('hidden', !canAcc));
    document.querySelectorAll('.restore-only').forEach(el => el.classList.toggle('hidden', !canRestoreBackup()));
    document.querySelectorAll('.teacher-only').forEach(el => el.classList.toggle('hidden', admin));
    document.querySelectorAll('.student-manage-only').forEach(el => el.classList.toggle('hidden', !canSt));
    const tabAddBtn = document.getElementById('studentsTabAddBtn');
    if (tabAddBtn) tabAddBtn.classList.toggle('hidden', !canSt);
    const bulkCard = document.getElementById('bulkAddCard');
    if (bulkCard) bulkCard.classList.toggle('hidden', !canSt);
    const pullBtn = document.getElementById('cloudPullBtn');
    if (pullBtn) pullBtn.classList.toggle('hidden', !admin);
    const cfgCard = document.getElementById('cfgTitle')?.closest('.card');
    if (cfgCard) {
      // المدير يرى إعدادات النقاط والسعة فقط، دون إعدادات المالك
      cfgCard.classList.toggle('hidden', !canEditScoringConfig());
      for (const el of cfgCard.children) {
        if (el.id === 'cfgTitle') break;
        el.classList.toggle('hidden', !owner);
      }
    }
    const roleSel = document.getElementById('newAccRole');
    if (roleSel) {
      adminRoleOption = adminRoleOption || roleSel.querySelector('option[value="admin"]');
      if (adminRoleOption && !owner) { adminRoleOption.remove(); }
      else if (adminRoleOption && !adminRoleOption.isConnected) roleSel.appendChild(adminRoleOption);
    }
    if (!admin) {
      if (session) {
        const assigned = validHalaqaId(session.halaqaId);
        session.halaqaId = assigned;
        state.activeHalaqa = assigned;
      }
    } else if (!db.halaqas.some(h => h.id === state.activeHalaqa)) {
      state.activeHalaqa = db.halaqas[0].id;
    }
  }


  function syncSessionWithDb() {
    if (!session) return false;
    const u = db.users.find(x => x.username === session.username);
    if (!u) {
      forceLogout('تم إنهاء الجلسة لأن هذا الحساب لم يعد موجوداً');
      return false;
    }
    session = {
      username: u.username,
      halaqaId: validHalaqaId(u.halaqaId),
      role: getUserRole(u),
      email: String(u.email || (session && session.email) || '').trim().toLowerCase(),
      auth: (session && session.auth) || ''
    };
    writeStore(SESSION_KEY, JSON.stringify(session));
    applyRoleConstraints();
    return true;
  }

  function appConfirm(opts) {
    const o = opts || {};
    const modal = document.getElementById('appConfirmModal');
    if (!modal) return Promise.resolve(true);
    const titleEl = document.getElementById('appConfirmTitle');
    const msgEl = document.getElementById('appConfirmMsg');
    const okBtn = document.getElementById('appConfirmOk');
    const cancelBtn = document.getElementById('appConfirmCancel');
    const badgeEl = document.getElementById('appConfirmBadge');
    if (titleEl) titleEl.textContent = o.title || 'تأكيد الإجراء';
    if (msgEl) msgEl.textContent = o.message || '';
    if (okBtn) {
      okBtn.textContent = o.okText || 'تأكيد';
      okBtn.className = o.danger ? 'btn-danger' : 'btn-primary';
    }
    if (cancelBtn) cancelBtn.textContent = o.cancelText || 'إلغاء';
    if (badgeEl) {
      badgeEl.classList.toggle('is-danger', !!o.danger);
      badgeEl.textContent = o.danger ? '⚠️' : '🕌';
    }
    modal.classList.remove('hidden');
    return new Promise(resolve => {
      _confirmResolver = resolve;
    });
  }
