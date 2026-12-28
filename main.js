  const STORAGE_KEYS = ['mosque_halaqa_db_1.0.0', 'mosque_halaqa_db_1.0.0'];

  const PRIMARY_KEY = 'mosque_halaqa_db_1.0.0';

  const SESSION_KEY = 'mosque_halaqa_session_1.0.0';


  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyDtd6-plfRVKV_lNB6Blc2JRBhgUUdE8BE",
    authDomain: "alkabeer-mosque-77749.firebaseapp.com",
    databaseURL: "https://alkabeer-mosque-77749-default-rtdb.firebaseio.com",
    projectId: "alkabeer-mosque-77749",
    storageBucket: "alkabeer-mosque-77749.firebasestorage.app",
    messagingSenderId: "350720582259",
    appId: "1:350720582259:web:b038e888c4b85d4a3bc006"
  };

  const APP_VERSION = '1.9.2';

  const APP_VERSION_CODE = 190200;

  const APP_BUILD_ID = '20261228-1.9.2';

  const PENDING_CLOUD_SYNC_KEY = 'mosque_pending_cloud_sync_v1';

  const DEFAULT_CLOUD_DB_URL = 'https://alkabeer-mosque-77749-default-rtdb.firebaseio.com';

  const DEFAULT_CLOUD_ROOM = 'alkabeer-mosque-9xK2mP7qL4';

  const ADMIN_EMAIL = 'mohammed.saarabia@gmail.com';

  let fbAuth = null;

  try {
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      fbAuth = firebase.auth();
    }
  } catch (e) { console.warn('Firebase Auth init failed', e); }



  const PAGE_SIZE = 25;


  // فهرس صفحات القرآن الكريم (مصحف المدينة المنورة - 604 صفحة)
  const QURAN_SURAHS = [
    [1,"الفاتحة"],[2,"البقرة"],[50,"آل عمران"],[77,"النساء"],[106,"المائدة"],
    [128,"الأنعام"],[151,"الأعراف"],[177,"الأنفال"],[187,"التوبة"],[208,"يونس"],
    [221,"هود"],[235,"يوسف"],[249,"الرعد"],[255,"إبراهيم"],[262,"الحجر"],
    [267,"النحل"],[282,"الإسراء"],[293,"الكهف"],[305,"مريم"],[312,"طه"],
    [322,"الأنبياء"],[332,"الحج"],[342,"المؤمنون"],[350,"النور"],[359,"الفرقان"],
    [367,"الشعراء"],[377,"النمل"],[385,"القصص"],[396,"العنكبوت"],[404,"الروم"],
    [411,"لقمان"],[415,"السجدة"],[418,"الأحزاب"],[428,"سبأ"],[434,"فاطر"],
    [440,"يس"],[446,"الصافات"],[453,"ص"],[458,"الزمر"],[467,"غافر"],
    [477,"فصلت"],[483,"الشورى"],[489,"الزخرف"],[496,"الدخان"],[499,"الجاثية"],
    [502,"الأحقاف"],[507,"محمد"],[511,"الفتح"],[515,"الحجرات"],[518,"ق"],
    [520,"الذاريات"],[523,"الطور"],[526,"النجم"],[528,"القمر"],[531,"الرحمن"],
    [534,"الواقعة"],[537,"الحديد"],[542,"المجادلة"],[545,"الحشر"],[549,"الممتحنة"],
    [551,"الصف"],[553,"الجمعة"],[554,"المنافقون"],[556,"التغابن"],[558,"الطلاق"],
    [560,"التحريم"],[562,"الملك"],[564,"القلم"],[566,"الحاقة"],[568,"المعارج"],
    [570,"نوح"],[572,"الجن"],[574,"المزمل"],[575,"المدثر"],[577,"القيامة"],
    [578,"الإنسان"],[580,"المرسلات"],[582,"النبأ"],[583,"النازعات"],[585,"عبس"],
    [586,"التكوير"],[587,"الانفطار"],[587,"المطففين"],[589,"الانشقاق"],[590,"البروج"],
    [591,"الطارق"],[591,"الأعلى"],[592,"الغاشية"],[593,"الفجر"],[594,"البلد"],
    [595,"الشمس"],[595,"الليل"],[596,"الضحى"],[596,"الشرح"],[597,"التين"],
    [597,"العلق"],[598,"القدر"],[598,"البينة"],[599,"الزلزلة"],[599,"العاديات"],
    [600,"القارعة"],[600,"التكاثر"],[601,"العصر"],[601,"الهمزة"],[601,"الفيل"],
    [602,"قريش"],[602,"الماعون"],[602,"الكوثر"],[603,"الكافرون"],[603,"النصر"],
    [603,"المسد"],[604,"الإخلاص"],[604,"الفلق"],[604,"الناس"]
  ];


  let _quranPageEntries = null;

  let _quranBaseOptionsHtml = '';


  const mem = {};

  const unsaved = new Set();

  let storageWarnedAt = 0;


  const ROLE_RANK = { teacher: 1, supervisor: 2, admin: 3, owner: 4 };
  const TOMBSTONE_TTL_MS = 400 * 24 * 60 * 60 * 1000;
  let db = loadDB();

  try {
    (db.users || []).forEach(u => {
      if (u && (u.username === 'owner' || u.username === 'admin' || String(u.email||'').toLowerCase() === String(ADMIN_EMAIL||'').toLowerCase())) {
        u.password = '';
        if (!u.email && typeof ADMIN_EMAIL !== 'undefined') u.email = ADMIN_EMAIL;
      }
    });
    // مسح كلمة admin القديمة من التخزين المحلي
    try {
      const raw = JSON.stringify(db);
      if (raw.includes('"password":"admin"')) {
        (db.users || []).forEach(u => { if (u && u.password === 'admin') u.password = ''; });
      }
    } catch (_) {}
  } catch (_) {}

  try { ensureAdminEmailLink(); } catch (_) {}


  let session = loadSession();

  let state = {
    activeHalaqa: db.halaqas[0].id,
    date: todayStr(),
    tab: 'teacher',
    search: '',
    statusFilter: 'all',
    page: 1,
    honorRange: 'day',
    attRange: 'all',
    attSearch: '',
    attExpandAll: null
  };


  let saveTimer = null;

  let hasPendingLocal = false;

  let _cachedDbJson = '';


  // v1.7.0 Role Hierarchy: owner (4) > admin (3) > supervisor (2) > teacher (1)

  const RBAC_POLICY = Object.freeze({
    minRankForHalaqaSwitch: 2, // supervisor, admin, owner
    minRankForStudentManage: 2, // supervisor, admin, owner
    minRankForStudentTransfer: 3, // admin, owner
    minRankForHalaqaManage: 2, // supervisor, admin, owner (add)
    minRankForHalaqaDelete: 3, // admin, owner
    minRankForBackupRestore: 3, // admin, owner
    minRankForStudentDelete: 3, // admin, owner
    minRankForWeeklyBackup: 3, // admin, owner
    minRankForCloudPull: 2, // supervisor, admin, owner
    minRankForCloudConfig: 4, // owner only
    minRankForAccountManage: 3, // admin, owner (add only)
    minRankForScoringConfig: 3 // admin, owner
  });


  let _idSeq = 0;




  let _confirmResolver = null;

  (function initAppConfirm() {
    const modal = document.getElementById('appConfirmModal');
    const okBtn = document.getElementById('appConfirmOk');
    const cancelBtn = document.getElementById('appConfirmCancel');
    const finish = (val) => {
      if (modal) modal.classList.add('hidden');
      const r = _confirmResolver;
      _confirmResolver = null;
      if (r) r(val);
    };
    okBtn?.addEventListener('click', () => finish(true));
    cancelBtn?.addEventListener('click', () => finish(false));
    modal?.addEventListener('click', e => { if (e.target.id === 'appConfirmModal') finish(false); });
  })();


  let _lastStatsHtml = '';


  // Login
  document.getElementById('toggleLoginPass')?.addEventListener('click', () => {
    const inp = document.getElementById('loginPass');
    const btn = document.getElementById('toggleLoginPass');
    if (!inp || !btn) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    btn.setAttribute('data-visible', show ? '1' : '0');
    btn.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    btn.innerHTML = show ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>` : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
  });


  const AUTH_LOCK_KEY = 'mosque_auth_lock_v1';

  let pendingVerifyUser = null;

  let pendingVerifyEmail = '';


  document.getElementById('checkVerifiedBtn')?.addEventListener('click', async () => {
    const err = document.getElementById('loginError');
    err.classList.add('hidden');
    if (!fbAuth || !fbAuth.currentUser) {
      err.textContent = 'انتهت جلسة التحقق. أدخل البريد وكلمة المرور مجدداً.';
      err.classList.remove('hidden');
      return;
    }
    try {
      await fbAuth.currentUser.reload();
      const cur = fbAuth.currentUser;
      if (!cur.emailVerified) {
        err.textContent = 'لم يتم تأكيد البريد بعد. اضغط على الرابط المرسل إلى بريدك ثم أعد المحاولة.';
        err.classList.remove('hidden');
        return;
      }
      await completeVerifiedFirebaseLogin(cur, cur.email || pendingVerifyEmail);
    } catch (_) {
      err.textContent = 'تعذر التحقق من حالة البريد الآن.';
      err.classList.remove('hidden');
    }
  });


  document.getElementById('resendVerifyBtn')?.addEventListener('click', async () => {
    const err = document.getElementById('loginError');
    if (!fbAuth || !fbAuth.currentUser) {
      toast('أدخل البريد وكلمة المرور أولاً لإرسال رابط التحقق');
      return;
    }
    try {
      await fbAuth.currentUser.sendEmailVerification({ url: window.location.href.split('#')[0] });
      err.classList.add('hidden');
      toast('تمت إعادة إرسال رابط التحقق');
    } catch (e) {
      const code = String((e && e.code) || '');
      toast(code === 'auth/too-many-requests' ? 'تم إرسال طلبات كثيرة، انتظر قليلاً' : 'تعذر إعادة الإرسال');
    }
  });


  document.getElementById('forgotPassBtn')?.addEventListener('click', async () => {
    const email = String(document.getElementById('loginUser').value || '').trim().toLowerCase();
    const err = document.getElementById('loginError');
    if (!email || !email.includes('@')) {
      err.textContent = 'اكتب بريدك الإلكتروني أولاً ثم اضغط «نسيت كلمة المرور؟».';
      err.classList.remove('hidden');
      return;
    }
    if (!fbAuth) return;
    try {
      await fbAuth.sendPasswordResetEmail(email, { url: window.location.href.split('#')[0] });
      err.classList.add('hidden');
      toast('تم إرسال رابط إعادة تعيين كلمة المرور إلى ' + email, 6000);
    } catch (e) {
      const code = String((e && e.code) || '');
      err.textContent = code === 'auth/too-many-requests' ? 'محاولات كثيرة. حاول لاحقاً.' : 'تعذر إرسال رابط الاستعادة.';
      err.classList.remove('hidden');
    }
  });


  document.getElementById('loginBtn').addEventListener('click', async () => {
    const uRaw = document.getElementById('loginUser').value.trim();
    const u = uRaw.toLowerCase();
    const p = document.getElementById('loginPass').value;
    const err = document.getElementById('loginError');
    const btn = document.getElementById('loginBtn');
    if (!u || !p) {
      err.textContent = 'أدخل البريد الإلكتروني وكلمة المرور.';
      err.classList.remove('hidden');
      return;
    }
    if (u === 'admin') {
      err.textContent = 'الحساب الافتراضي معطّل. سجّل الدخول ببريدك الإلكتروني.';
      err.classList.remove('hidden');
      return;
    }
    if (!u.includes('@')) {
      err.textContent = 'أدخل بريداً إلكترونياً صالحاً للدخول.';
      err.classList.remove('hidden');
      return;
    }
    const lock = getAuthLockState(u);
    if (lock.until && Date.now() < lock.until) {
      const sec = Math.ceil((lock.until - Date.now()) / 1000);
      err.textContent = `تم قفل المحاولات مؤقتاً لأمان الحساب. حاول بعد ${sec} ثانية.`;
      err.classList.remove('hidden');
      return;
    }
    err.classList.add('hidden');
    btn.disabled = true;
    const prevTxt = btn.textContent;
    btn.textContent = '...';
    try {
      ensureAdminEmailLink();
      if (!fbAuth || typeof firebase === 'undefined') {
        err.textContent = 'تعذر تحميل خدمة الدخول. تحقق من الإنترنت ثم أعد المحاولة.';
        err.classList.remove('hidden');
        return;
      }
      try {
        const cred = await fbAuth.signInWithEmailAndPassword(u, p);
        const fbUser = cred.user;
        if (!fbUser.emailVerified) {
          try { await fbUser.sendEmailVerification({ url: window.location.href.split('#')[0] }); } catch (_) {}
          showVerifyBox(fbUser, u);
          err.textContent = 'بريدك الإلكتروني غير مفعّل بعد. تم إرسال رابط التحقق.';
          err.classList.remove('hidden');
          return;
        }
        await completeVerifiedFirebaseLogin(fbUser, u);
        return;
      } catch (fe) {
        const code = String((fe && fe.code) || '');
        if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
          const nextFails = (lock.fails || 0) + 1;
          const waitMs = nextFails >= 3 ? Math.min(300000, 15000 * Math.pow(2, nextFails - 3)) : 0;
          setAuthLockState(u, { fails: nextFails, until: waitMs ? Date.now() + waitMs : 0 });
          err.textContent = waitMs
            ? `بيانات الدخول غير صحيحة. تم إيقاف المحاولات ${Math.ceil(waitMs / 1000)} ثانية.`
            : 'البريد أو كلمة المرور غير صحيحة.';
        } else if (code === 'auth/unauthorized-domain') {
          err.textContent = 'هذا النطاق غير مصرّح في Firebase Authentication.';
        } else if (code === 'auth/network-request-failed') {
          err.textContent = 'فشل الاتصال. تحقق من الإنترنت.';
        } else if (code === 'auth/too-many-requests') {
          setAuthLockState(u, { fails: 5, until: Date.now() + 120000 });
          err.textContent = 'محاولات كثيرة. حاول لاحقاً.';
        } else {
          err.textContent = 'تعذر تسجيل الدخول' + (code ? ' (' + code.replace('auth/', '') + ')' : '') + '.';
        }
        err.classList.remove('hidden');
        return;
      }
    } finally {
      btn.disabled = false;
      btn.textContent = prevTxt;
    }
  });


  document.getElementById('logoutBtn').addEventListener('click', () => {
    document.getElementById('logoutModal').classList.remove('hidden');
  });

  document.getElementById('cancelLogoutBtn').addEventListener('click', () => {
    document.getElementById('logoutModal').classList.add('hidden');
  });

  document.getElementById('logoutModal').addEventListener('click', e => {
    if (e.target.id === 'logoutModal') document.getElementById('logoutModal').classList.add('hidden');
  });

  document.getElementById('confirmLogoutBtn').addEventListener('click', () => {
    forceLogout('تم تسجيل الخروج');
  });


  // Events
  document.querySelector('.nav').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    
    if (state.tab === b.dataset.tab) return;
    state.tab = b.dataset.tab;
    renderAll();
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  document.getElementById('halaqaSelect')?.addEventListener('change', e => {
    if (!isAdmin()) {
      e.target.value = state.activeHalaqa;
      return;
    }
    state.activeHalaqa = validHalaqaId(e.target.value);
    state.page = 1;
    renderAll();
  });

  document.getElementById('todayBtn')?.addEventListener('click', () => { state.date = todayStr(); syncDatePickerUI(); renderTeacher(); updateSticky(); });

  document.getElementById('searchInput')?.addEventListener('input', e => { state.search = e.target.value; state.page = 1; renderTeacher(); });

  document.getElementById('statusFilter')?.addEventListener('change', e => { state.statusFilter = e.target.value; state.page = 1; renderTeacher(); });


  document.getElementById('studentsList').addEventListener('click', e => {
    const card = e.target.closest('.student-card');
    const btn = e.target.closest('button[data-act]');
    if (!card || !btn) return;
    const sid = card.dataset.sid;
    const act = btn.dataset.act;
    const targetStudent = db.students.find(x => x.id === sid);
    if (!targetStudent || (!isAdmin() && targetStudent.halaqaId !== state.activeHalaqa)) return;
    if (act === 'edit') {
      openModal(targetStudent);
      return;
    }
    if (act === 'del') {
      appConfirm({ title: 'حذف طالب', message: 'هل أنت متأكد من حذف الطالب «' + (targetStudent.name || '') + '» وجميع سجلاته؟', okText: 'حذف', cancelText: 'إلغاء', danger: true }).then(ok => { if (ok) deleteStudentById(sid); });
      return;
    }
    const r = getRec(state.date, sid);
    clearDeleted('records', recKey(state.date, sid));
    r.updatedAt = Date.now();
    if (act === 'att') {
      r.status = r.status === btn.dataset.val ? 'none' : btn.dataset.val;
      const locked = isAttLocked(r);
      if (locked) {
        r.quiet = false; r.recite = 0; r.recitePage = ''; r.recitePages = [];
        r.read = 0; r.mushaf = false; r.seat = false;
      }
      scheduleSave();
      const unlocked = !locked;
      card.classList.toggle('is-locked-att', locked);
      card.classList.toggle('is-unlocked-att', unlocked);
      let noteEl = card.querySelector('.att-lock-note');
      if (locked) {
        const msg = r.status === 'excused'
          ? 'الطالب بعذر — تم إغلاق خانات النقاط لتجنب الإضافة بالخطأ'
          : (r.status === 'absent'
            ? 'الطالب غائب — تم إغلاق خانات النقاط لتجنب الإضافة بالخطأ'
            : 'اختر حالة الطالب أولاً (حاضر أو متأخر) لفتح خانات النقاط');
        if (!noteEl) {
          noteEl = document.createElement('div');
          noteEl.className = 'att-lock-note';
          const attRow = card.querySelector('.att-row');
          if (attRow) attRow.insertAdjacentElement('afterend', noteEl);
        }
        noteEl.classList.remove('hidden');
        noteEl.textContent = msg;
      } else if (noteEl) {
        noteEl.classList.add('hidden');
      }
      patchStudentCardDOM(card, targetStudent, r);
      renderTeacherStats();
      return;
    }
    if (isAttLocked(r)) return;
    if (act === 'toggle') r[btn.dataset.field] = !r[btn.dataset.field];
    else if (act === 'step') {
      r[btn.dataset.field] = Math.max(0, Number(r[btn.dataset.field] || 0) + Number(btn.dataset.d));
      if (btn.dataset.field === 'recite' && Number(r.recite || 0) <= 0) { r.recitePage = ''; r.recitePages = []; }
    }
    scheduleSave();
    const s = db.students.find(x => x.id === sid);
    if (s) {
      patchStudentCardDOM(card, s, r);
    }
    renderTeacherStats();
  });


  let quranPickerState = { sid: '', surah: '', neededPages: 1, selectedPages: [] };


  let _quranIndexed = null;

  let _quranUniqueSurahs = null;


  document.getElementById('studentsList').addEventListener('click', e => {
    const qBtn = e.target.closest('button[data-act="openQuran"]');
    const card = e.target.closest('.student-card');
    if (!qBtn || !card) return;
    const s = db.students.find(x => x.id === card.dataset.sid);
    if (!s || (!isAdmin() && s.halaqaId !== state.activeHalaqa)) return;
    openQuranPicker(s.id);
  });


  document.getElementById('quranSearchInput').addEventListener('input', renderQuranModalList);

  document.getElementById('quranSurahChips').addEventListener('click', e => {
    const chip = e.target.closest('button[data-q-surah]');
    if (!chip) return;
    quranPickerState.surah = chip.dataset.qSurah || '';
    renderQuranModalList();
  });

  document.getElementById('quranResults').addEventListener('click', e => {
    const opt = e.target.closest('button[data-q-val]');
    if (!opt || !quranPickerState.sid) return;
    const val = opt.dataset.qVal || '';
    if (!val) return;
    if (quranPickerState.neededPages <= 1) {
      applyQuranSelection(quranPickerState.sid, [val]);
      document.getElementById('quranModal').classList.add('hidden');
      return;
    }
    const list = quranPickerState.selectedPages.slice();
    const idx = list.indexOf(val);
    if (idx >= 0) {
      list.splice(idx, 1);
    } else {
      if (list.length >= quranPickerState.neededPages) {
        toast(`الحد الأقصى ${quranPickerState.neededPages} صفحات — ألغِ اختيار صفحة أولاً`);
        return;
      }
      list.push(val);
    }
    quranPickerState.selectedPages = list;
    renderQuranModalList();
  });

  document.getElementById('quranConfirmRangeBtn').addEventListener('click', () => {
    if (!quranPickerState.sid || !quranPickerState.selectedPages.length) return;
    applyQuranSelection(quranPickerState.sid, quranPickerState.selectedPages);
    document.getElementById('quranModal').classList.add('hidden');
  });

  document.getElementById('quranClearBtn').addEventListener('click', () => {
    if (!quranPickerState.sid) return;
    quranPickerState.selectedPages = [];
    applyQuranSelection(quranPickerState.sid, []);
    document.getElementById('quranModal').classList.add('hidden');
  });

  document.getElementById('quranCloseBtn').addEventListener('click', () => document.getElementById('quranModal').classList.add('hidden'));

  document.getElementById('quranModal').addEventListener('click', e => {
    if (e.target.id === 'quranModal') document.getElementById('quranModal').classList.add('hidden');
  });


  document.getElementById('studentsList').addEventListener('input', e => {
    const inp = e.target.closest('input[data-act="note"]');
    const card = e.target.closest('.student-card');
    if (!inp || !card) return;
    const s = db.students.find(x => x.id === card.dataset.sid);
    if (!s || (!isAdmin() && s.halaqaId !== state.activeHalaqa)) return;
    const rec = getRec(state.date, s.id);
    clearDeleted('records', recKey(state.date, s.id));
    rec.note = inp.value;
    rec.updatedAt = Date.now();
    scheduleSave();
  });


  document.getElementById('paginationBar').addEventListener('click', e => {
    if (e.target.id === 'prevPage' && state.page > 1) { state.page--; renderTeacher(); }
    if (e.target.id === 'nextPage') {
      const maxP = Math.max(1, Math.ceil(filteredStudents().length / PAGE_SIZE));
      if (state.page < maxP) { state.page++; renderTeacher(); }
    }
  });


  // يسجّل من لم يُسجَّل فقط، فلا يمحو الغياب أو التأخر
  document.getElementById('markAllPresentBtn')?.addEventListener('click', () => {
    const rest = db.students.filter(s => s.halaqaId === state.activeHalaqa && !['present', 'absent', 'late', 'excused'].includes((db.records[recKey(state.date, s.id)] || {}).status));
    if (!rest.length) return toast('لا يوجد طلاب دون تسجيل');
    appConfirm({ title: 'تحضير الباقين', message: 'تسجيل ' + rest.length + ' طالباً «حاضر» بتاريخ ' + state.date + '؟', okText: 'تأكيد التحضير', cancelText: 'إلغاء' }).then(ok => { if (!ok) return; rest.forEach(s => { const r = getRec(state.date, s.id); clearDeleted('records', recKey(state.date, s.id)); r.status = 'present'; r.updatedAt = Date.now(); }); saveNow(); renderTeacher(); toast('تم تحضير ' + rest.length); });
  });

  document.getElementById('clearDayBtn')?.addEventListener('click', () => {
    db.students.filter(s => s.halaqaId === state.activeHalaqa).forEach(s => {
      const rk = recKey(state.date, s.id);
      if (db.records[rk]) { delete db.records[rk]; markDeleted('records', rk); }
    });
    saveNow(); renderTeacher(); toast('تم مسح اليوم');
  });

  document.getElementById('cancelTransferBtn')?.addEventListener('click', closeTransferStudentModal);

  document.getElementById('transferStudentModal')?.addEventListener('click', e => {
    if (e.target.id === 'transferStudentModal') closeTransferStudentModal();
  });

  document.getElementById('confirmTransferBtn')?.addEventListener('click', () => {
    if (!canTransferStudents()) return toast('نقل الطلاب متاح لحساب المدير و owner فقط');
    const sid = document.getElementById('transferStudentId').value;
    const targetH = validHalaqaId(document.getElementById('transferTargetHalaqa').value);
    const s = db.students.find(x => x.id === sid);
    if (!s) return;
    if (s.halaqaId === targetH) { closeTransferStudentModal(); return; }
    s.halaqaId = targetH;
    s.updatedAt = Date.now();
    clearDeleted('students', sid);
    saveNow();
    closeTransferStudentModal();
    renderAll();
    const newH = (db.halaqas || []).find(h => h.id === targetH);
    toast('تم نقل الطالب «' + s.name + '» إلى ' + (newH ? newH.name : 'الحلقة الجديدة'));
  });


  document.getElementById('studentsTabAddBtn').addEventListener('click', () => {
    if (!canManageStudents()) return toast('إضافة الطلاب متاحة للمشرف والمدير و owner فقط');
    openModal(null);
  });

  document.getElementById('studentsManageList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-manage-act]');
    if (!btn) return;
    const sid = btn.dataset.sid;
    const targetStudent = db.students.find(x => x.id === sid);
    if (!targetStudent || (!isAdmin() && targetStudent.halaqaId !== state.activeHalaqa)) return;
    if (btn.dataset.manageAct === 'transfer') {
      openTransferStudentModal(targetStudent);
      return;
    }
    if (btn.dataset.manageAct === 'edit') {
      if (!canManageStudents()) return toast('تعديل بيانات الطالب متاح للمشرف والمدير و owner فقط');
      openModal(targetStudent);
      return;
    }
    if (btn.dataset.manageAct === 'del') {
      if (!canDeleteStudents()) return toast('حذف الطلاب متاح للمدير و owner فقط');
      appConfirm({ title: 'حذف طالب', message: 'هل أنت متأكد من حذف الطالب «' + (targetStudent.name || '') + '» وجميع سجلاته؟', okText: 'حذف', cancelText: 'إلغاء', danger: true }).then(ok => { if (ok) deleteStudentById(sid); });
    }
  });


  document.getElementById('stickyAddBtn').addEventListener('click', () => {
    if (!canManageStudents()) return toast('إضافة الطلاب متاحة للمشرف والمدير و owner فقط');
    openModal(null);
  });

  document.getElementById('closeModalBtn').addEventListener('click', () => document.getElementById('studentModal').classList.add('hidden'));

  document.getElementById('saveStudentBtn').addEventListener('click', () => {
    if (!canManageStudents()) return toast('إضافة وتعديل الطلاب متاح للمشرف والمدير و owner فقط');
    const name = document.getElementById('stName').value.trim();
    if (!name) return toast('اكتب اسم الطالب');
    const id = document.getElementById('editStudentId').value;
    if (!id && db.students.length >= db.config.capacity) return toast('تم بلوغ السعة');
    const code = document.getElementById('stCode').value.trim();
    const halaqaId = isAdmin() ? validHalaqaId(document.getElementById('stHalaqa').value) : state.activeHalaqa;
    if (id) {
      const s = db.students.find(x => x.id === id);
      if (!s || (!isAdmin() && s.halaqaId !== state.activeHalaqa)) return;
      s.name = name; s.code = code; if (canTransferStudents()) s.halaqaId = halaqaId; s.updatedAt = Date.now();
      clearDeleted('students', id);
    } else {
      const newId = makeUniqueId('s');
      db.students.push({ id: newId, name, code, halaqaId, updatedAt: Date.now() });
      clearDeleted('students', newId);
    }
    saveNow();
    document.getElementById('studentModal').classList.add('hidden');
    renderAll();
    toast('تم الحفظ');
  });


  document.getElementById('bulkAddBtn').addEventListener('click', () => {
    if (!canManageStudents()) return toast('إضافة الطلاب متاحة للمشرف والمدير و owner فقط');
    const lines = document.getElementById('bulkNamesInput').value.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    let added = 0, skippedCap = 0;
    for (const name of lines) {
      if (db.students.length >= db.config.capacity) { skippedCap++; continue; }
      const newId = makeUniqueId('s');
      db.students.push({ id: newId, name, code: nextStudentCode(), halaqaId: state.activeHalaqa, updatedAt: Date.now() });
      added++;
    }
    if (added > 0) saveNow();
    document.getElementById('bulkNamesInput').value = '';
    renderAll();
    toast(skippedCap ? `تمت إضافة ${added} طالب (تجاوز السعة: ${skippedCap})` : `تمت إضافة ${added} طالب`);
  });


  document.getElementById('csvFileInput').addEventListener('change', e => {
    if (!canManageStudents()) { e.target.value = ''; return toast('استيراد الطلاب متاح للمشرف والمدير و owner فقط'); }
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      const raw = String(r.result || '').replace(/^\uFEFF/, '');
      const names = raw.split(/\r?\n/).map(parseCsvFirstColumn).filter(Boolean);
      const headerSet = new Set(['الاسم', 'اسم الطالب', 'name', 'student', 'student name']);
      let added = 0, skippedCap = 0;
      for (const name of names) {
        if (headerSet.has(name.toLowerCase())) continue;
        if (db.students.length >= db.config.capacity) { skippedCap++; continue; }
        const newId = makeUniqueId('s');
        db.students.push({ id: newId, name, code: nextStudentCode(), halaqaId: state.activeHalaqa, updatedAt: Date.now() });
        added++;
      }
      if (added > 0) saveNow();
      renderAll();
      toast(skippedCap ? `تم استيراد ${added} طالب (تجاوز السعة: ${skippedCap})` : `تم استيراد ${added} طالب`);
      e.target.value = '';
    };
    r.readAsText(f);
  });


  document.getElementById('exportStudentsCsvBtn')?.addEventListener('click', exportStudentsCsv);

  document.getElementById('exportStudentsJsonBtn')?.addEventListener('click', exportStudentsJson);


  document.getElementById('backupJsonBtn').addEventListener('click', () => {
    if (!isAdmin()) return toast('هذه الصلاحية لـ owner فقط');
    const safeDb = stripSecrets(db);
    downloadBlob(`mosque_backup_${todayStr()}.json`, new Blob([JSON.stringify(safeDb, null, 2)], { type: 'application/json' }));
    toast('تم تنزيل النسخة الاحتياطية');
  });


  // يبني قاعدة البيانات من النسخة، ويختم العناصر المسترجعة بوقت جديد حتى لا تلغيها المزامنة
  function buildRestoredDb(candidate) {
    const next = normalizeDb(candidate);
    const now = Date.now();
    const del = normalizeDeletedMap(db._deleted);
    const stamp = (bucket, key, item, current) => {
      delete del[bucket][key];
      if (!current || stableStr(item) !== stableStr(current)) item.updatedAt = now;
    };
    ['halaqas', 'students'].forEach(bucket => {
      const current = new Map((db[bucket] || []).map(x => [String(x.id), x]));
      next[bucket] = next[bucket].map(x => Object.assign({}, x));
      next[bucket].forEach(x => stamp(bucket, String(x.id), x, current.get(String(x.id))));
    });
    Object.keys(next.records).forEach(k => {
      const item = next.records[k];
      if (item && typeof item === 'object') stamp('records', k, item, db.records[k]);
    });
    next._deleted = del;
    // الحسابات يغيّرها المالك فقط؛ استعادة المدير تبقيها كما هي
    if (!isOwner()) next.users = db.users.map(u => Object.assign({}, u));
    return next;
  }


  document.getElementById('restoreJsonInput').addEventListener('change', e => {
    const input = e.target;
    const denied = 'استعادة النسخة متاحة للمدير و owner فقط';
    if (!canRestoreBackup()) { input.value = ''; return toast(denied); }
    const f = input.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      input.value = '';
      let candidate;
      try {
        const p = JSON.parse(r.result);
        candidate = (p && p.db && Array.isArray(p.db.students)) ? p.db : p;
      } catch (_) { return toast('ملف غير صالح'); }
      if (!candidate || !Array.isArray(candidate.students)) return toast('بنية الملف غير صالحة');
      appConfirm({ title: 'استعادة نسخة', message: 'ستحل بيانات النسخة محل البيانات الحالية. متابعة؟', okText: 'استعادة', cancelText: 'إلغاء', danger: true }).then(ok => {
        if (!ok) return;
        if (!canRestoreBackup()) return toast(denied);
        db = buildRestoredDb(candidate);
        if (syncSessionWithDb()) {
          state.activeHalaqa = validHalaqaId(state.activeHalaqa);
          saveNow();
          renderAll();
          toast('تمت الاستعادة');
        }
      });
    };
    r.readAsText(f);
  });


  document.getElementById('honorRange').addEventListener('change', e => { state.honorRange = e.target.value; renderHonor(); });

  document.getElementById('exportCsvBtn').addEventListener('click', () => {
    const curH = currentHalaqa();
    const students = db.students.filter(s => s.halaqaId === state.activeHalaqa);
    const totals = {};
    students.forEach(s => { totals[s.id] = 0; });
    for (const k of Object.keys(db.records || {})) {
      const parsed = parseRecKey(k);
      if (!parsed || !(parsed.sid in totals) || !inRange(parsed.date, state.honorRange)) continue;
      if (!isAttLocked(db.records[k])) totals[parsed.sid] += calcPoints(db.records[k]);
    }
    const sorted = students.map(s => ({
      name: s.name,
      code: s.code || '',
      total: Math.round((totals[s.id] || 0) * 10) / 10
    })).sort((a, b) => (b.total - a.total) || String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
    const rows = [['الاسم', 'الرقم', 'المجموع'], ...sorted.map(x => [x.name, x.code, x.total])];
    const csv = '\uFEFF' + rows.map(r => r.map(csvSafeCell).join(',')).join('\n');
    downloadBlob(`honor_${curH ? curH.name : 'halaqa'}_${todayStr()}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  });

  document.getElementById('printBtn').addEventListener('click', () => window.print());


  document.getElementById('addHalaqaBtn').addEventListener('click', () => {
    if (!canManageHalaqas()) return toast('إضافة الحلقات متاحة للمشرف والمدير و owner فقط');
    const name = document.getElementById('newHalaqaName').value.trim();
    if (!name) return;
    const newHid = makeUniqueId('h');
    db.halaqas.push({ id: newHid, name, updatedAt: Date.now() });
    clearDeleted('halaqas', newHid);
    document.getElementById('newHalaqaName').value = '';
    saveNow(); renderAll(); toast('تمت إضافة الحلقة');
  });

  document.getElementById('halaqasList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-del-h]');
    if (!btn) return;
    if (!canDeleteHalaqas()) return toast('حذف الحلقات متاح للمدير و owner فقط');
    const id = btn.dataset.delH;
    if (!id || db.halaqas.length <= 1) return;
    const hName = (db.halaqas.find(h => h.id === id) || {}).name || '';
    appConfirm({ title: 'حذف حلقة', message: 'حذف الحلقة «' + hName + '»؟ سيُنقل طلابها وحساباتها إلى أول حلقة.', okText: 'حذف الحلقة', cancelText: 'إلغاء', danger: true }).then(ok => { if (!ok) return; db.halaqas = db.halaqas.filter(h => h.id !== id); markDeleted('halaqas', id); const fallbackH = db.halaqas[0].id; db.users.forEach(u => { if (u.halaqaId === id) { u.halaqaId = fallbackH; u.updatedAt = Date.now(); } }); db.students.forEach(s => { if (s.halaqaId === id) { s.halaqaId = fallbackH; s.updatedAt = Date.now(); } }); if (session && session.halaqaId === id) { session.halaqaId = fallbackH; writeStore(SESSION_KEY, JSON.stringify(session)); } if (state.activeHalaqa === id) state.activeHalaqa = fallbackH; saveNow(); renderAll(); });
  });

  document.getElementById('genAccPassBtn').addEventListener('click', () => {
    refreshGeneratedAccPass();
    toast('تم توليد كلمة مرور من 16 خانة');
  });


  document.getElementById('addAccBtn').addEventListener('click', async () => {
    if (!canManageAccounts()) return toast('إضافة الحسابات متاحة للمدير و owner فقط');
    const email = String(document.getElementById('newAccEmail')?.value || '').trim().toLowerCase();
    let username = document.getElementById('newAccUser').value.trim();
    const password = document.getElementById('newAccPass').value || generatePass16();
    const halaqaId = validHalaqaId(document.getElementById('newAccHalaqa').value);
    const roleRaw = document.getElementById('newAccRole').value;
    if (roleRaw === 'admin' && !isOwner()) return toast('إضافة حساب مدير لـ owner فقط');
    const role = roleRaw === 'admin' ? 'admin' : (roleRaw === 'supervisor' ? 'supervisor' : 'teacher');
    const assignedHalaqaId = role === 'teacher' ? halaqaId : validHalaqaId(db.halaqas[0] && db.halaqas[0].id);
    if (!email || !email.includes('@')) return toast('أدخل بريداً إلكترونياً صالحاً');
    if (!username) return toast('أدخل اسم المستخدم');
    if (db.users.some(u => String(u.username || '').toLowerCase() === username.toLowerCase())) return toast('اسم المستخدم موجود');
    if (db.users.some(u => String(u.email || '').toLowerCase() === email)) return toast('هذا البريد مرتبط بحساب آخر');

    const btn = document.getElementById('addAccBtn');
    const prev = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '...'; }
    try {
      try {
        await createFirebaseAuthUser(email, password);
        try {
          if (fbAuth && fbAuth.currentUser && fbAuth.currentUser.email === email && !fbAuth.currentUser.emailVerified) {
            await fbAuth.currentUser.sendEmailVerification({ url: window.location.href.split('#')[0] });
          }
        } catch (_) {}
      } catch (fe) {
        const m = String((fe && fe.message) || fe || '');
        if (m.indexOf('EMAIL_EXISTS') !== -1) {
          // Account already on Firebase — still link locally
          toast('البريد موجود مسبقاً في Firebase، سيتم ربطه محلياً');
        } else if (m.indexOf('INVALID_EMAIL') !== -1) {
          return toast('صيغة البريد غير صحيحة');
        } else if (m.indexOf('WEAK_PASSWORD') !== -1) {
          return toast('كلمة المرور ضعيفة حسب Firebase');
        } else if (m.indexOf('OPERATION_NOT_ALLOWED') !== -1) {
          return toast('تسجيل الإيميل غير مفعّل في Firebase Authentication');
        } else {
          return toast('فشل إنشاء حساب Firebase: ' + m);
        }
      }

      clearDeleted('users', username);
      db.users.push({ username, password: '', halaqaId: assignedHalaqaId, role, email, updatedAt: Date.now() }); // كلمة المرور على Firebase فقط
      if (document.getElementById('newAccEmail')) document.getElementById('newAccEmail').value = '';
      document.getElementById('newAccUser').value = '';
      refreshGeneratedAccPass();
      document.getElementById('newAccRole').value = 'teacher';
      saveNow();
      renderSettings();
      const box = document.getElementById('newPassReveal');
      if (box) {
        box.classList.remove('hidden');
        box.textContent = 'كلمة مرور ' + email + ': ' + password + ' — انسخها الآن، ستُخفى تلقائياً بعد 60 ثانية ولن تُرفع للسحابة.';
        clearTimeout(box._hideT);
        box._hideT = setTimeout(() => { box.textContent = ''; box.classList.add('hidden'); }, 60000);
      }
      try { if (navigator.clipboard) navigator.clipboard.writeText(password); } catch (_) {}
      toast('تم إنشاء الحساب. كلمة المرور نُسخت: ' + password, 12000);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prev || 'إضافة حساب'; }
    }
  });

  document.getElementById('accountsList').addEventListener('click', e => {
    if (!isOwner()) return toast('حذف الحسابات لـ owner فقط');
    const btn = e.target.closest('button[data-del-u]');
    if (!btn) return;
    const u = btn.dataset.delU;
    if (!u || u === 'owner' || u === 'admin' || (session && u === session.username)) return;
    const target = db.users.find(x => x.username === u);
    if (!target) return;
    if (String(target.email || '').trim().toLowerCase() === ADMIN_EMAIL) return toast('لا يمكن حذف حساب المدير');
    appConfirm({ title: 'حذف حساب', message: 'حذف الحساب «' + u + '» من التطبيق؟\nسيبقى حساب Firebase حتى يُعطّل من لوحة Authentication.', okText: 'حذف الحساب', cancelText: 'إلغاء', danger: true }).then(ok => { if (!ok) return; db.users = db.users.filter(x => x.username !== u); markDeleted('users', u); saveNow(); renderSettings(); });
  });


  document.getElementById('accountsList').addEventListener('click', e => {
    const btn = e.target.closest('button[data-edit-u]');
    if (!btn) return;
    openEditAccountModal(btn.dataset.editU);
  });


  document.getElementById('cancelEditAccBtn')?.addEventListener('click', closeEditAccountModal);

  document.getElementById('editAccountModal')?.addEventListener('click', e => {
    if (e.target.id === 'editAccountModal') closeEditAccountModal();
  });


  document.getElementById('sendAccResetBtn')?.addEventListener('click', async () => {
    if (!isOwner()) return toast('تعديل كلمة المرور لـ owner فقط');
    const email = String(document.getElementById('editAccEmail')?.value || '').trim().toLowerCase();
    if (!email || !email.includes('@')) return toast('أدخل بريداً إلكترونياً صالحاً أولاً');
    if (!fbAuth || typeof fbAuth.sendPasswordResetEmail !== 'function') {
      return toast('خدمة Firebase Auth غير متاحة حالياً');
    }
    const btn = document.getElementById('sendAccResetBtn');
    const prev = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'جاري الإرسال...'; }
    try {
      await fbAuth.sendPasswordResetEmail(email);
      toast('تم إرسال رابط تغيير كلمة المرور إلى ' + email, 6000);
    } catch (err) {
      const code = String((err && err.code) || '');
      toast('تعذر إرسال الرابط' + (code ? ' (' + code.replace('auth/', '') + ')' : ''));
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = prev || 'إرسال رابط تغيير كلمة المرور'; }
    }
  });


  document.getElementById('saveEditAccBtn')?.addEventListener('click', () => {
    if (!isOwner()) return toast('تعديل الحسابات لـ owner فقط');
    const orig = document.getElementById('editAccOrigUsername')?.value || '';
    const target = db.users.find(x => x.username === orig);
    if (!target) return;
    const isOwnerAcc = target.username === 'owner' || target.username === 'admin' || String(target.email || '').trim().toLowerCase() === ADMIN_EMAIL;
    const nextUser = isOwnerAcc ? target.username : String(document.getElementById('editAccUser')?.value || '').trim();
    const nextEmail = isOwnerAcc ? ADMIN_EMAIL : String(document.getElementById('editAccEmail')?.value || '').trim().toLowerCase();
    const nextHalaqa = validHalaqaId(document.getElementById('editAccHalaqa')?.value);
    const roleRaw = document.getElementById('editAccRole')?.value || 'teacher';
    const nextRole = isOwnerAcc ? 'admin' : (roleRaw === 'admin' ? 'admin' : (roleRaw === 'supervisor' ? 'supervisor' : 'teacher'));

    if (!nextUser) return toast('أدخل اسم المستخدم');
    if (nextEmail && !nextEmail.includes('@')) return toast('أدخل بريداً إلكترونياً صالحاً');
    if (db.users.some(u => u !== target && String(u.username || '').toLowerCase() === nextUser.toLowerCase())) {
      return toast('اسم المستخدم مستخدم لحساب آخر');
    }
    if (nextEmail && db.users.some(u => u !== target && String(u.email || '').toLowerCase() === nextEmail)) {
      return toast('هذا البريد مرتبط بحساب آخر');
    }

    const oldUsername = target.username;
    target.username = nextUser;
    target.email = nextEmail;
    target.halaqaId = nextRole === 'teacher' ? nextHalaqa : validHalaqaId(db.halaqas[0] && db.halaqas[0].id);
    target.role = nextRole;
    target.password = '';
    target.updatedAt = Date.now();
    clearDeleted('users', nextUser);

    if (session && session.username === oldUsername) {
      session.username = nextUser;
      session.email = nextEmail;
      session.halaqaId = nextHalaqa;
      session.role = nextRole;
      writeStore(SESSION_KEY, JSON.stringify(session));
    }

    saveNow();
    closeEditAccountModal();
    renderAll();
    toast('تم تحديث الحساب');
  });


    const OWNER_PREFS_KEY = 'mosque_owner_prefs_v1';

  document.getElementById('saveOwnerCfgBtn')?.addEventListener('click', () => {
    if (!isOwner()) return toast('هذه الصلاحية للمالك فقط');
    const alias = String(document.getElementById('ownerDisplayAlias')?.value || 'owner').trim() || 'owner';
    const autoBackup = (document.getElementById('ownerAutoBackupToggle')?.value || '1') !== '0';
    writeStore(OWNER_PREFS_KEY, JSON.stringify({ alias, autoBackup: autoBackup ? '1' : '0' }));
    const ownerUser = db.users.find(u => isOwnerAccount(u));
    if (ownerUser) {
      ownerUser.username = 'owner';
      ownerUser.displayName = alias;
      ownerUser.updatedAt = Date.now();
    }
    if (session && isOwner()) {
      session.username = 'owner';
      writeStore(SESSION_KEY, JSON.stringify(session));
    }
    saveNow();
    renderAll();
    toast('تم حفظ إعدادات المالك المستقلة');
  });

  syncOwnerPrefsUI();


  document.getElementById('saveCfgBtn').addEventListener('click', () => {
    if (!canEditScoringConfig()) return toast('هذه الصلاحية للمدير و owner فقط');
    db.config.capacity = Math.max(10, Number(document.getElementById('cfgCapacity').value) || 500);
    db.config.quietPts = Number(document.getElementById('cfgQuiet').value) || 0;
    db.config.recitePts = Number(document.getElementById('cfgRecite').value) || 0;
    db.config.readPts = Number(document.getElementById('cfgRead').value) || 0;
    db.config.mushafPts = Number(document.getElementById('cfgMushaf').value) || 0;
    db.config.seatPts = Number(document.getElementById('cfgSeat').value) || 0;
    saveNow(); renderAll(); toast('تم حفظ الإعدادات');
  });


  // --- Firebase Realtime Database Sync Layer (Zero-dependency fallback to localStorage) ---
  const CLOUD_CFG_KEY = 'mosque_cloud_cfg_v1';

  const CLOUD_REV_KEY = 'mosque_cloud_rev_v1';

  const CLOUD_STATUS_ID = 'cloudSyncStatus';

  let pushTimer = null;

  let applyingRemote = false;

  let syncInFlight = false;


  // --- مزامنة موفّرة: فحص رقم النسخة أولاً، ورفع السجلات المتغيرة فقط ---
  const SYNC_BASE_KEY = 'mosque_sync_base_v1';

  let pushRetries = 0;

  const AUTO_SYNC_KEY = 'mosque_auto_sync_v1';


  const WEEKLY_BACKUP_LOCAL_KEY = 'mosque_weekly_backup_last_v1';

  const WEEKLY_BACKUP_FILE_KEY = 'mosque_weekly_backup_file_v1';

  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;


  let _weeklyBackupRunning = false;


  // --- WhatsApp Daily Report (Student & Halaqa) ---
  const WA_CFG_KEY = 'mosque_wa_cfg_v1';

  const WA_DIVIDER = '───────────────';

  const AR_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

  let waState = { mode: 'halaqa', studentId: '' };


  // أشهر التقويم السوري / الشامي
  const SY_MONTHS = [
    'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران',
    'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'
  ];

  const EN_MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const AR_WEEK_SHORT = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

  const EN_WEEK_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];


  let _dpViewY = 0, _dpViewM = 0, _dpTemp = '';



  // --- Theme (Day/Night) & Language (AR/EN) Preferences ---
  const THEME_KEY = 'mosque_theme_v1';

  const LANG_KEY = 'mosque_lang_v1';


  const I18N = {
    en: {
      title: 'Mosque Students Attendance & Points',
      welcomePrefix: 'Welcome,',
      welcomeFallback: 'Welcome',
      loginSub: 'Sign in with your account',
      loginUser: 'Email',
      loginPass: 'Password',
      loginBtn: 'Sign In',
      loginErr: 'Invalid login credentials.',
      waBtn: 'Send WhatsApp Report',
      honorTitle: 'Honor Roll',
      honorSubPrefix: 'Current halaqa only • ',
      honorRangeDay: 'Selected Day',
      honorRangeWeek: 'Last 7 Days',
      honorRangeMonth: 'Last 30 Days',
      honorRangeAll: 'All Time',
      exportCsv: 'Export CSV',
      printBtn: 'Print',
      studentsTitle: 'Halaqa Students',
      studentsCountPrefix: 'Students count: ',
      addStudent: '+ Add Student',
      fabAdd: 'Add Student',
      bulkTitle: 'Bulk Add or CSV Import for Current Halaqa',
      bulkPlaceholder: 'Enter one student name per line...',
      bulkAddBtn: 'Add List',
      importCsv: 'Import CSV',
      backupJson: 'JSON Backup',
      restoreJson: 'Restore JSON',
      attTitle: 'Attendance Log',
      attSubPrefix: 'Recorded days: ',
      attSearch: 'Search by student name or code...',
      prefTitle: 'Appearance & Language',
      prefThemeLabel: 'Display Mode',
      prefLangLabel: 'Language',
      themeLight: 'Day Mode',
      themeDark: 'Night Mode',
      langAr: 'العربية',
      langEn: 'English',
      navTeacher: 'Teacher',
      navHonor: 'Honor',
      navStudents: 'Students',
      navAttendance: 'Log',
      navSettings: 'Settings',
      navAccount: 'Account',
      present: 'Present',
      absent: 'Absent',
      late: 'Late',
      excused: 'Excused',
      quietLabel: 'Halaqa Quiet',
      yes: 'Yes',
      no: 'No',
      reciteLabel: 'Recitation (pages)',
      pickPage: '-- Choose page or surah --',
      setPagesFirst: 'Set pages first',
      readLabel: 'Reading (pages)',
      mushafLabel: 'Brought Mushaf',
      seatLabel: 'Class Participation',
      noteLabel: 'Note',
      notePh: 'Write a note for the student (shown in WhatsApp report)...',
      dayTotalLabel: 'Day total',
      totalPrefix: 'Total:',
      studentsCount: 'Halaqa Students',
      presentToday: 'Present Today',
      roleAdmin: 'owner',
      roleSupervisor: 'Supervisor',
      roleTeacher: 'Teacher',
      userLbl: 'User',
      roleLbl: 'Role',
      curHalaqaLbl: 'Current Halaqa',
      accountInfo: 'Account Info',
      sessionMgmt: 'Session Management',
      logoutHint: 'Confirmation will be requested before signing out of this device.',
      logoutModalTitle: 'Confirm Sign Out',
      logoutConfirmText: 'Are you sure you want to sign out of this account?',
      logoutBtn: 'Sign Out',
      cancel: 'Cancel',
      confirmLogout: 'Yes, Sign Out',
      logoutDone: 'Signed out',
      halaqasTitle: 'Manage Halaqas',
      newHalaqaPh: 'New halaqa name',
      addHalaqaBtn: 'Add Halaqa',
      accountsTitle: 'Accounts',
      addAccBtn: 'Add Account',
      cloudTitle: 'Cloud Sync',
      cfgTitle: 'Points & Capacity Settings',
      saveCfgBtn: 'Save Settings',
      deleteBtn: 'Delete',
      editBtn: 'Edit',
      noStudents: 'No students in this halaqa.',
      noResults: 'No matching results.',
      noRecords: 'No records',
      allRecorded: 'All Time',
      last7: 'Last 7 days until ',
      last30: 'Last 30 days until ',
      selectedDay: 'Selected day ',
      totalPresent: 'Total Present',
      totalAbsent: 'Total Absent',
      lateExcused: 'Late / Excused',
      commitment: 'Attendance: ',
      noMarking: 'No records',
      detailedDates: 'Detailed Dates List',
      presentDates: 'Present Dates',
      absentDates: 'Absent Dates',
      lateDates: 'Late Dates',
      excusedDates: 'Excused Dates',
      noPresentRec: 'No present records in this period',
      noAbsentRec: 'No absent records in this period',
      expandedToggle: 'Expanded • Collapse All',
      collapsedToggle: 'Collapsed • Expand All',
      waModalTitle: 'Send WhatsApp Report',
      waModeHalaqa: 'Full Halaqa Report',
      waModeSingle: 'Single Student',
      waModeSupervisor: 'Supervisor Report',
      waCloseBtn: 'Close',
      waCopyBtn: 'Copy Report',
      waSendBtn: 'Send via WhatsApp',
      studentsShort: 'students',
      colRank: '#',
      colStudent: 'Student',
      colAtt: 'Att.',
      colQuiet: 'Quiet',
      colRecite: 'Recite',
      colRead: 'Read',
      colMushaf: 'Mushaf',
      colSeat: 'Particip.',
      colTotal: 'Total',
      top1: '🥇 1st',
      top2: '🥈 2nd',
      top3: '🥉 3rd',
      ptsWord: 'pts',
      highestTotal: 'Highest Total',
      avgPoints: 'Average Points',
      codeLbl: 'Code',
      newAccUserPh: 'Username',
      newAccEmailPh: 'Email (Firebase login)',
      newAccPassPh: '16-char password',
      roleTeacherOpt: 'Teacher',
      roleAdminOpt: 'Admin',
      roleSupervisorOpt: 'Supervisor',
      allHalaqasDefault: 'All halaqas — default: ',
      cloudOff: 'Cloud: Disabled (local only)',
      cloudSyncToggle: 'Enable sync between teachers and admin devices',
      cloudSecretPh: 'Optional key/token (leave empty)',
      cloudPushBtn: 'Push Now',
      cloudPullBtn: 'Pull Now',
      autoSyncLbl: 'Auto sync (every minute)',
      exportStudentsCsv: 'Download Excel (CSV)',
      exportStudentsJson: 'Download JSON',
      cfgCapacityLbl: 'Max Capacity',
      cfgQuietLbl: 'Quiet Points',
      cfgReciteLbl: 'Recitation Page Points',
      cfgReadLbl: 'Reading Page Points',
      cfgMushafLbl: 'Mushaf Points',
      cfgSeatLbl: 'Participation Points',
      noStudentsSearch: 'No matching results for search.'
    },
    ar: {
      title: 'نظام حضور ونقاط طلاب المسجد',
      welcomePrefix: 'أهلاً بك',
      welcomeFallback: 'أهلاً بك',
      loginSub: 'سجّل الدخول بحسابك',
      loginUser: 'البريد الإلكتروني',
      loginPass: 'كلمة المرور',
      loginBtn: 'تسجيل الدخول',
      loginErr: 'بيانات الدخول غير صحيحة.',
      waBtn: 'إرسال تقرير واتساب',
      honorTitle: 'لائحة الشرف',
      honorSubPrefix: 'الحلقة الحالية فقط • ',
      honorRangeDay: 'اليوم المحدد',
      honorRangeWeek: 'آخر 7 أيام',
      honorRangeMonth: 'آخر 30 يوماً',
      honorRangeAll: 'التراكمي الكامل',
      exportCsv: 'تصدير CSV',
      printBtn: 'طباعة',
      studentsTitle: 'قائمة طلاب الحلقة',
      studentsCountPrefix: 'عدد الطلاب: ',
      addStudent: '+ إضافة طالب',
      fabAdd: 'إضافة طالب',
      bulkTitle: 'إضافة جماعية أو استيراد CSV للحلقة الحالية',
      bulkPlaceholder: 'اكتب اسم كل طالب في سطر...',
      bulkAddBtn: 'إضافة القائمة',
      importCsv: 'استيراد CSV',
      backupJson: 'نسخة JSON',
      restoreJson: 'استعادة JSON',
      attTitle: 'سجل الحضور والغياب',
      attSubPrefix: 'أيام مرصودة: ',
      attSearch: 'بحث باسم الطالب أو رقمه...',
      prefTitle: 'المظهر واللغة',
      prefThemeLabel: 'وضع العرض',
      prefLangLabel: 'اللغة',
      themeLight: 'الوضع النهاري',
      themeDark: 'الوضع الليلي',
      langAr: 'العربية',
      langEn: 'English',
      navTeacher: 'الأستاذ',
      navHonor: 'الشرف',
      navStudents: 'الطلاب',
      navAttendance: 'السجل',
      navSettings: 'الإعدادات',
      navAccount: 'الحساب',
      present: 'حاضر',
      absent: 'غائب',
      late: 'متأخر',
      excused: 'بعذر',
      quietLabel: 'الهدوء بالحلقة',
      yes: 'نعم',
      no: 'لا',
      reciteLabel: 'تسميع (صفحة)',
      pickPage: '-- اختر الصفحة أو السورة --',
      setPagesFirst: 'حدد عدد الصفحات أولاً',
      readLabel: 'تلاوة (صفحة)',
      mushafLabel: 'إحضار المصحف',
      seatLabel: 'المشاركة في الدرس',
      noteLabel: 'ملاحظة',
      notePh: 'اكتب ملاحظة للطالب (تظهر في تقرير الواتساب)...',
      dayTotalLabel: 'مجموع اليوم',
      totalPrefix: 'المجموع:',
      studentsCount: 'طلاب الحلقة',
      presentToday: 'حاضر اليوم',
      roleAdmin: 'owner',
      roleSupervisor: 'مشرف',
      roleTeacher: 'مدرس',
      userLbl: 'المستخدم',
      roleLbl: 'الصلاحية',
      curHalaqaLbl: 'الحلقة الحالية',
      accountInfo: 'معلومات الحساب',
      sessionMgmt: 'إدارة الجلسة',
      logoutHint: 'سيتم طلب تأكيد قبل تسجيل الخروج من هذا الجهاز.',
      logoutModalTitle: 'تأكيد تسجيل الخروج',
      logoutConfirmText: 'هل أنت متأكد أنك تريد تسجيل الخروج من الحساب؟',
      logoutBtn: 'تسجيل الخروج',
      cancel: 'إلغاء',
      confirmLogout: 'نعم، خروج',
      logoutDone: 'تم تسجيل الخروج',
      halaqasTitle: 'إدارة الحلقات',
      newHalaqaPh: 'اسم الحلقة الجديدة',
      addHalaqaBtn: 'إضافة حلقة',
      accountsTitle: 'الحسابات',
      addAccBtn: 'إضافة حساب',
      cloudTitle: 'المزامنة السحابية',
      cfgTitle: 'إعدادات النقاط والسعة',
      saveCfgBtn: 'حفظ الإعدادات',
      deleteBtn: 'حذف',
      editBtn: 'تعديل',
      noStudents: 'لا يوجد طلاب في هذه الحلقة.',
      noResults: 'لا توجد نتائج مطابقة.',
      noRecords: 'لا توجد بيانات',
      allRecorded: 'التراكمي الكامل',
      last7: 'آخر 7 أيام حتى ',
      last30: 'آخر 30 يوماً حتى ',
      selectedDay: 'اليوم المحدد ',
      totalPresent: 'إجمالي الحضور',
      totalAbsent: 'إجمالي الغياب',
      lateExcused: 'متأخر / بعذر',
      commitment: 'الالتزام: ',
      noMarking: 'لا يوجد رصد',
      detailedDates: 'القائمة التفصيلية بالتواريخ',
      presentDates: 'تواريخ الحضور',
      absentDates: 'تواريخ الغياب',
      lateDates: 'تواريخ التأخر',
      excusedDates: 'تواريخ الأعذار',
      noPresentRec: 'لا يوجد سجل حضور في هذه الفترة',
      noAbsentRec: 'لا يوجد سجل غياب في هذه الفترة',
      expandedToggle: 'موسّع • طي الكل',
      collapsedToggle: 'مطوي • توسيع الكل',
      waModalTitle: 'إرسال تقرير واتساب',
      waModeHalaqa: 'تقرير الحلقة الكامل',
      waModeSingle: 'تقرير طالب محدد',
      waModeSupervisor: 'تقرير المشرف',
      waCloseBtn: 'إغلاق',
      waCopyBtn: 'نسخ التقرير',
      waSendBtn: 'إرسال عبر واتساب',
      studentsShort: 'طالب',
      colRank: '#',
      colStudent: 'الطالب',
      colAtt: 'حضور',
      colQuiet: 'هدوء',
      colRecite: 'تسميع',
      colRead: 'تلاوة',
      colMushaf: 'مصحف',
      colSeat: 'مشاركة',
      colTotal: 'المجموع',
      top1: '🥇 الأول',
      top2: '🥈 الثاني',
      top3: '🥉 الثالث',
      ptsWord: 'نقطة',
      highestTotal: 'أعلى مجموع',
      avgPoints: 'متوسط النقاط',
      codeLbl: 'رقم',
      newAccUserPh: 'اسم المستخدم',
      newAccEmailPh: 'البريد الإلكتروني (دخول Firebase)',
      newAccPassPh: 'كلمة مرور 16 خانة',
      roleTeacherOpt: 'مدرس',
      roleAdminOpt: 'مدير',
      roleSupervisorOpt: 'مشرف',
      allHalaqasDefault: 'كل الحلقات — افتراضياً: ',
      cloudOff: 'السحابة: غير مفعلة (محلي فقط)',
      cloudSyncToggle: 'تفعيل المزامنة بين جوالات المدرسين والمدير',
      cloudSecretPh: 'مفتاح/رمز اختياري (اتركه فارغاً)',
      cloudPushBtn: 'رفع الآن',
      cloudPullBtn: 'جلب الآن',
      autoSyncLbl: 'المزامنة التلقائية (كل دقيقة)',
      exportStudentsCsv: 'تحميل Excel (CSV)',
      exportStudentsJson: 'تحميل JSON',
      cfgCapacityLbl: 'السعة القصوى',
      cfgQuietLbl: 'نقاط الهدوء',
      cfgReciteLbl: 'نقاط صفحة التسميع',
      cfgReadLbl: 'نقاط صفحة التلاوة',
      cfgMushafLbl: 'نقاط إحضار المصحف',
      cfgSeatLbl: 'نقاط المشاركة في الدرس',
      noStudentsSearch: 'لا توجد نتائج مطابقة للبحث.'
    }
  };



  // —— Unified app-styled select (replaces native black Android pickers) ——
  let _appSelectTarget = null;

  const APP_SELECT_TITLES = {
    prefThemeSelect: { ar: 'وضع العرض', en: 'Display mode' },
    teacherThemeSelect: { ar: 'وضع العرض', en: 'Display mode' },
    prefLangSelect: { ar: 'اللغة', en: 'Language' },
    teacherLangSelect: { ar: 'اللغة', en: 'Language' },
    newAccRole: { ar: 'صلاحية الحساب', en: 'Account role' },
    newAccHalaqa: { ar: 'الحلقة المسندة', en: 'Assigned halaqa' },
    honorRange: { ar: 'فترة لائحة الشرف', en: 'Honor period' },
    attRangeSelect: { ar: 'فترة السجل', en: 'Log period' },
    stHalaqa: { ar: 'الحلقة', en: 'Halaqa' },
    waStudentSelect: { ar: 'الطالب', en: 'Student' },
    statusFilter: { ar: 'تصفية الحالة', en: 'Status filter' },
    editAccRole: { ar: 'الصلاحية', en: 'Role' },
    editAccHalaqa: { ar: 'الحلقة المسندة', en: 'Assigned halaqa' }
  };


  initPreferencesUI();

  initRoleHalaqaRules();

  initAppSelects();

  initAttendanceLog();

  initWaReport();

  window.addEventListener('pagehide', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      try { flushLocalDb(); } catch (_) {}
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      try { flushLocalDb(); } catch (_) {}
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key !== PRIMARY_KEY || !e.newValue) return;
    try {
      db = normalizeDb(mergeDbs(db, JSON.parse(e.newValue)));
      if (!db.halaqas.some(h => h.id === state.activeHalaqa)) state.activeHalaqa = db.halaqas[0].id;
      const ae = document.activeElement;
      if (session && syncSessionWithDb() && !(ae && /^(INPUT|TEXTAREA)$/.test(ae.tagName))) renderAll();
    } catch (_) {}
  });

  window.__mosqueFlushBeforeReload = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      try { flushLocalDb(); } catch (_) {}
    }
    if (hasPendingLocal) {
      try { writeStore(PENDING_CLOUD_SYNC_KEY, '1'); } catch (_) {}
    }
  };


  initCloudSync();

  initDatePicker();

  initHalaqaPicker();

  try { syncDatePickerUI(); } catch (_) {}

  if (session) enterApp();

  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => { try { getQuranIndexed(); } catch (_) {} }, { timeout: 1500 });
  }

  (async function restoreFromIdb() {
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      if (!recordsReady) {
        const saved = await idb('readonly', s => s.get('db'));
        if (saved) db = normalizeDb(mergeDbs(db, JSON.parse(saved)));
      }
      recordsReady = true;
      writeStore(PRIMARY_KEY, JSON.stringify(db));
      if (session) { renderAll(); cloudPull(false); }
    } catch (_) {
      toast('تعذر تحميل السجلات المحلية، أعد فتح التطبيق', 6000);
    }
  })();
