  function getThemePref() {
    const v = readStore(THEME_KEY);
    return v === 'dark' ? 'dark' : 'light';
  }

  function getLangPref() {
    const v = readStore(LANG_KEY);
    return v === 'en' ? 'en' : 'ar';
  }

  function resetDefaultPrefsOnOpen() {
    if (!readStore(THEME_KEY)) writeStore(THEME_KEY, 'light');
    if (!readStore(LANG_KEY)) writeStore(LANG_KEY, 'ar');
  }

  function t(key) {
    const lang = getLangPref();
    return (I18N[lang] && I18N[lang][key]) || I18N.ar[key] || key;
  }


  function applyThemePref(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    writeStore(THEME_KEY, mode);
    document.documentElement.setAttribute('data-theme', mode);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', mode === 'dark' ? '#121e1b' : '#0d7369');
    ['prefThemeSelect', 'teacherThemeSelect'].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) sel.value = mode;
    });
  }


  function applyLangPref(lang) {
    const l = lang === 'en' ? 'en' : 'ar';
    writeStore(LANG_KEY, l);
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'en' ? 'ltr' : 'rtl';
    ['prefLangSelect', 'teacherLangSelect'].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) sel.value = l;
    });

    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt('loginTitle', t('title'));
    setTxt('loginSub', t('loginSub'));
    setTxt('loginUserLbl', t('loginUser'));
    setTxt('loginPassLbl', t('loginPass'));
    setTxt('loginBtn', t('loginBtn'));
    setTxt('prefTitle', t('prefTitle')); setTxt('teacherPrefTitle', t('prefTitle'));
    setTxt('prefThemeLabel', t('prefThemeLabel')); setTxt('teacherPrefThemeLabel', t('prefThemeLabel'));
    setTxt('prefLangLabel', t('prefLangLabel')); setTxt('teacherPrefLangLabel', t('prefLangLabel'));
    setTxt('accPrefTitle', t('prefTitle'));
    setTxt('accPrefThemeLabel', t('prefThemeLabel'));
    setTxt('accPrefLangLabel', t('prefLangLabel'));
    setTxt('openWaReportBtn', t('waBtn'));
    setTxt('studentsTabAddBtn', t('addStudent'));
    setTxt('bulkAddBtn', t('bulkAddBtn'));
    setTxt('importCsvTxt', t('importCsv'));
    setTxt('backupJsonBtn', t('backupJson'));
    setTxt('exportCsvBtn', t('exportCsv'));
    setTxt('printBtn', t('printBtn'));
    setTxt('attExportCsvBtn', t('exportCsv'));
    setTxt('accInfoTitle', t('accountInfo'));
    setTxt('sessionMgmtTitle', t('sessionMgmt'));
    setTxt('logoutHint', t('logoutHint'));
    setTxt('logoutBtn', t('logoutBtn'));
    setTxt('logoutModalTitle', t('logoutModalTitle'));
    setTxt('logoutModalText', t('logoutConfirmText'));
    setTxt('cancelLogoutBtn', t('cancel'));
    setTxt('confirmLogoutBtn', t('confirmLogout'));
    setTxt('halaqasTitle', t('halaqasTitle'));
    setTxt('addHalaqaBtn', t('addHalaqaBtn'));
    setTxt('accountsTitle', t('accountsTitle'));
    setTxt('addAccBtn', t('addAccBtn'));
    setTxt('cloudTitle', t('cloudTitle'));
    setTxt('cfgTitle', t('cfgTitle'));
    setTxt('saveCfgBtn', t('saveCfgBtn'));
    setTxt('waModalTitle', t('waModalTitle'));
    setTxt('waModeHalaqa', t('waModeHalaqa'));
    setTxt('waModeSingle', t('waModeSingle'));
    setTxt('waModeSupervisor', t('waModeSupervisor'));
    setTxt('waCloseBtn', t('waCloseBtn'));
    setTxt('waCopyBtn', t('waCopyBtn'));
    setTxt('waSendBtn', t('waSendBtn'));

    updateHeaderGreeting();

    ['prefThemeSelect', 'teacherThemeSelect'].forEach(id => {
      const themeSel = document.getElementById(id);
      if (themeSel && themeSel.options.length >= 2) {
        themeSel.options[0].textContent = t('themeLight');
        themeSel.options[1].textContent = t('themeDark');
      }
    });
    ['prefLangSelect', 'teacherLangSelect'].forEach(id => {
      const langSel = document.getElementById(id);
      if (langSel && langSel.options.length >= 2) {
        langSel.options[0].textContent = t('langAr');
        langSel.options[1].textContent = t('langEn');
      }
    });

    const honorRange = document.getElementById('honorRange');
    if (honorRange && honorRange.options.length >= 4) {
      honorRange.options[0].textContent = t('honorRangeDay');
      honorRange.options[1].textContent = t('honorRangeWeek');
      honorRange.options[2].textContent = t('honorRangeMonth');
      honorRange.options[3].textContent = t('honorRangeAll');
    }
    const attRange = document.getElementById('attRangeSelect');
    if (attRange && attRange.options.length >= 4) {
      attRange.options[0].textContent = t('honorRangeAll');
      attRange.options[1].textContent = t('honorRangeMonth');
      attRange.options[2].textContent = t('honorRangeWeek');
      attRange.options[3].textContent = t('honorRangeDay');
    }

    const navLabels = {
      teacher: t('navTeacher'),
      honor: t('navHonor'),
      students: t('navStudents'),
      attendance: t('navAttendance'),
      settings: t('navSettings'),
      account: t('navAccount')
    };
    document.querySelectorAll('.nav button[data-tab]').forEach(b => {
      const lbl = b.querySelector('.nav-label');
      if (lbl && navLabels[b.dataset.tab]) lbl.textContent = navLabels[b.dataset.tab];
    });
    const fabSpan = document.querySelector('#stickyAddBtn span');
    if (fabSpan) fabSpan.textContent = t('fabAdd');
    const attSearch = document.getElementById('attSearchInput');
    if (attSearch) attSearch.placeholder = t('attSearch');
    const bulkInp = document.getElementById('bulkNamesInput');
    if (bulkInp) bulkInp.placeholder = t('bulkPlaceholder');
    const newHInp = document.getElementById('newHalaqaName');
    if (newHInp) newHInp.placeholder = t('newHalaqaPh');
    setTxt('bulkTitle', t('bulkTitle'));
    setTxt('restoreJsonTxt', t('restoreJson'));
    setTxt('roleTeacherOpt', t('roleTeacherOpt'));
    setTxt('roleAdminOpt', t('roleAdminOpt'));
    setTxt('roleSupervisorOpt', t('roleSupervisorOpt'));
    setTxt('cloudSyncToggleLbl', t('cloudSyncToggle'));
    setTxt('cloudPushBtn', t('cloudPushBtn'));
    setTxt('cloudPullBtn', t('cloudPullBtn'));
    setTxt('autoSyncLbl', t('autoSyncLbl'));
    setTimeout(applyExtraLabels, 0);
    setTxt('teacherPullBtn', t('cloudPullBtn'));
    setTxt('exportStudentsCsvBtn', t('exportStudentsCsv'));
    setTxt('exportStudentsJsonBtn', t('exportStudentsJson'));
    setTxt('cfgCapacityLbl', t('cfgCapacityLbl'));
    setTxt('cfgQuietLbl', t('cfgQuietLbl'));
    setTxt('cfgReciteLbl', t('cfgReciteLbl'));
    setTxt('cfgReadLbl', t('cfgReadLbl'));
    setTxt('cfgMushafLbl', t('cfgMushafLbl'));
    setTxt('cfgSeatLbl', t('cfgSeatLbl'));
    const uInp = document.getElementById('newAccUser');
    if (uInp) uInp.placeholder = t('newAccUserPh');
    const eInp = document.getElementById('newAccEmail');
    if (eInp) eInp.placeholder = 'name@email.com';
    const pInp = document.getElementById('newAccPass');
    if (pInp) pInp.placeholder = t('newAccPassPh');
    const secInp = document.getElementById('cloudSecret');
    if (secInp) secInp.placeholder = t('cloudSecretPh');
    const cloudSt = document.getElementById('cloudSyncStatus');
    if (cloudSt && (cloudSt.textContent.includes('محلي فقط') || cloudSt.textContent.includes('Disabled'))) {
      cloudSt.textContent = t('cloudOff');
    }
    const honorTh = document.querySelector('#tab-honor thead tr');
    if (honorTh) {
      honorTh.innerHTML = `<th>${esc(t('colRank'))}</th><th>${esc(t('colStudent'))}</th><th>${esc(t('colAtt'))}</th><th>${esc(t('colQuiet'))}</th><th>${esc(t('colRecite'))}</th><th>${esc(t('colRead'))}</th><th>${esc(t('colMushaf'))}</th><th>${esc(t('colSeat'))}</th><th>${esc(t('colTotal'))}</th>`;
    }
    document.title = t('title');
    try {
      syncRoleHalaqaVisibility('newAccRole', 'newAccHalaqaWrap', 'newAccHalaqa');
      ['prefThemeSelect','teacherThemeSelect','prefLangSelect','teacherLangSelect','newAccRole','newAccHalaqa','honorRange','attRangeSelect','stHalaqa','waStudentSelect'].forEach(id => {
        const s = document.getElementById(id);
        if (s) syncAppSelectBtn(s);
      });
    } catch (_) {}
  }


  function appSelectTitleFor(sel) {
    const id = sel && sel.id;
    const map = APP_SELECT_TITLES[id];
    const isAr = (typeof getLangPref === 'function' ? getLangPref() : 'ar') !== 'en';
    if (map) return isAr ? map.ar : map.en;
    return isAr ? 'اختيار' : 'Select';
  }


  function syncAppSelectBtn(sel) {
    if (!sel || !sel._appSelectBtn) return;
    const opt = sel.options[sel.selectedIndex];
    const label = sel._appSelectBtn.querySelector('.app-select-label');
    if (label) label.textContent = opt ? (opt.textContent || '').trim() : '—';
    sel._appSelectBtn.disabled = !!sel.disabled;
  }


  function openAppSelect(sel) {
    if (!sel || sel.disabled) return;
    _appSelectTarget = sel;
    const modal = document.getElementById('appSelectModal');
    const list = document.getElementById('appSelectList');
    const title = document.getElementById('appSelectTitle');
    if (!modal || !list) return;
    if (title) title.textContent = appSelectTitleFor(sel);
    const opts = Array.from(sel.options || []);
    if (!opts.length) {
      list.innerHTML = `<div style="text-align:center;color:var(--muted);padding:16px;">—</div>`;
    } else {
      list.innerHTML = opts.map(opt => {
        const selOn = opt.selected || opt.value === sel.value;
        return `<button type="button" class="hp-item${selOn ? ' selected' : ''}" role="option" data-value="${esc(opt.value)}"><span>${esc((opt.textContent || '').trim())}</span><span class="hp-radio" aria-hidden="true"></span></button>`;
      }).join('');
    }
    modal.classList.remove('hidden');
  }


  function closeAppSelect() {
    const modal = document.getElementById('appSelectModal');
    if (modal) modal.classList.add('hidden');
    _appSelectTarget = null;
  }


  function enhanceSelect(sel, opts) {
    if (!sel || sel.dataset.appSelect === '1') return;
    if (sel.id === 'halaqaSelect') return; // already custom
    sel.dataset.appSelect = '1';
    sel.classList.add('app-select-native');
    const wrap = document.createElement('div');
    wrap.className = 'app-select-wrap';
    const compact = !!(opts && opts.compact);
    if (compact) wrap.classList.add('is-compact-wrap');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'app-select-btn' + (compact ? ' is-compact' : '');
    btn.innerHTML = '<span class="app-select-label">—</span><svg class="app-select-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
    const parent = sel.parentNode;
    parent.insertBefore(wrap, sel);
    wrap.appendChild(btn);
    wrap.appendChild(sel);
    sel._appSelectBtn = btn;
    const open = (e) => { e.preventDefault(); e.stopPropagation(); openAppSelect(sel); };
    btn.addEventListener('click', open);
    btn.addEventListener('touchend', open, { passive: false });
    sel.addEventListener('change', () => syncAppSelectBtn(sel));
    const mo = new MutationObserver(() => syncAppSelectBtn(sel));
    mo.observe(sel, { childList: true, subtree: true, characterData: true, attributes: true });
    syncAppSelectBtn(sel);
  }


  function initAppSelects() {
    const ids = [
      'prefThemeSelect', 'teacherThemeSelect',
      'prefLangSelect', 'teacherLangSelect',
      'newAccRole', 'newAccHalaqa',
      'honorRange', 'attRangeSelect',
      'stHalaqa', 'waStudentSelect', 'statusFilter'
    ];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const compact = id === 'honorRange' || id === 'attRangeSelect' || id === 'statusFilter';
      enhanceSelect(el, { compact });
    });
    const modal = document.getElementById('appSelectModal');
    document.getElementById('appSelectCloseBtn')?.addEventListener('click', closeAppSelect);
    modal?.addEventListener('click', e => { if (e.target.id === 'appSelectModal') closeAppSelect(); });
    document.getElementById('appSelectList')?.addEventListener('click', e => {
      const item = e.target.closest('.hp-item[data-value]');
      if (!item || !_appSelectTarget) return;
      const val = item.getAttribute('data-value');
      const sel = _appSelectTarget;
      const prev = sel.value;
      sel.value = val;
      // ensure option selected flags
      Array.from(sel.options).forEach(o => { o.selected = (o.value === val); });
      if (sel.value !== prev) {
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      syncAppSelectBtn(sel);
      // twin theme/lang selects stay in sync
      if (sel.id === 'prefThemeSelect' || sel.id === 'teacherThemeSelect') {
        ['prefThemeSelect', 'teacherThemeSelect'].forEach(id => {
          const o = document.getElementById(id);
          if (o && o !== sel) { o.value = val; Array.from(o.options).forEach(op => { op.selected = op.value === val; }); syncAppSelectBtn(o); }
        });
      }
      if (sel.id === 'prefLangSelect' || sel.id === 'teacherLangSelect') {
        ['prefLangSelect', 'teacherLangSelect'].forEach(id => {
          const o = document.getElementById(id);
          if (o && o !== sel) { o.value = val; Array.from(o.options).forEach(op => { op.selected = op.value === val; }); syncAppSelectBtn(o); }
        });
      }
      closeAppSelect();
    });
  }


  function initPreferencesUI() {
    resetDefaultPrefsOnOpen();
    applyThemePref(getThemePref());
    applyLangPref(getLangPref());
    ['prefThemeSelect', 'teacherThemeSelect'].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) {
        sel.addEventListener('change', e => {
          applyThemePref(e.target.value);
          toast(e.target.value === 'dark' ? t('themeDark') : t('themeLight'));
        });
      }
    });
    ['prefLangSelect', 'teacherLangSelect'].forEach(id => {
      const sel = document.getElementById(id);
      if (sel) {
        sel.addEventListener('change', e => {
          applyLangPref(e.target.value);
          try { syncDatePickerUI(); } catch (_) {}
          if (session) renderAll();
          toast(e.target.value === 'en' ? 'English' : 'العربية');
        });
      }
    });
  }
