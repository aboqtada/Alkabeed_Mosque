  function toast(msg, ms) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms || 2200);
  }


  function esc(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }


  function recKey(date, sid) { return `${date}__${sid}`; }

  function getRec(date, sid) {
    const k = recKey(date, sid);
    if (!db.records[k]) db.records[k] = { status: 'none', quiet: false, recite: 0, recitePage: '', read: 0, mushaf: false, seat: false, note: '' };
    if (typeof db.records[k].recitePage !== 'string') db.records[k].recitePage = String(db.records[k].recitePage || '');
    if (typeof db.records[k].note !== 'string') db.records[k].note = String(db.records[k].note || '');
    return db.records[k];
  }

  function calcPoints(r) {
    if (isAttLocked(r)) return 0;
    const c = db.config;
    const pts = (r.quiet ? Number(c.quietPts || 0) : 0)
      + Number(r.recite || 0) * Number(c.recitePts || 0)
      + Number(r.read || 0) * Number(c.readPts || 0)
      + (r.mushaf ? Number(c.mushafPts || 0) : 0)
      + (r.seat ? Number(c.seatPts || 0) : 0);
    return Math.round(pts * 10) / 10;
  }

  function currentHalaqa() {
    return db.halaqas.find(h => h.id === state.activeHalaqa) || db.halaqas[0];
  }


  function enterApp() {
    state.tab = 'teacher';
    state.page = 1;
    state.activeHalaqa = validHalaqaId(session ? session.halaqaId : db.halaqas[0].id);
    applyRoleConstraints();
    document.getElementById('loginView').classList.add('hidden');
    document.getElementById('appView').classList.remove('hidden');
    syncDatePickerUI();
    renderAll();
    if (canRunWeeklyBackup() && fbAuth && fbAuth.currentUser) setTimeout(() => { runWeeklyBackupOnAdminLogin(); }, 2500);
  }


  function renderAll() {
    if (!session) return;
    applyRoleConstraints();
    const admin = isAdmin();
    const hSel = document.getElementById('halaqaSelect');
    const hBtn = document.getElementById('halaqaSelectBtn');
    const hLbl = document.getElementById('halaqaSelectLabel');
    const hSig = admin
      ? ('A:' + state.activeHalaqa + ':' + db.halaqas.map(h => h.id + '=' + h.name).join('|'))
      : ('T:' + state.activeHalaqa + ':' + ((db.halaqas.find(h => h.id === state.activeHalaqa) || db.halaqas[0]).name));
    if (hSel && hSel.dataset.sig !== hSig) {
      if (admin) {
        hSel.innerHTML = db.halaqas.map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
        hSel.disabled = false;
      } else {
        const assignedH = db.halaqas.find(h => h.id === state.activeHalaqa) || db.halaqas[0];
        hSel.innerHTML = `<option value="${esc(assignedH.id)}">${esc(assignedH.name)}</option>`;
        hSel.disabled = true;
      }
      hSel.dataset.sig = hSig;
    }
    if (hSel && hSel.value !== state.activeHalaqa) hSel.value = state.activeHalaqa;
    const curName = ((db.halaqas.find(h => h.id === state.activeHalaqa) || db.halaqas[0]) || {}).name || '—';
    if (hLbl) hLbl.textContent = curName;
    if (hBtn) {
      hBtn.disabled = false;
      hBtn.classList.toggle('is-locked', !admin);
      hBtn.setAttribute('aria-disabled', admin ? 'false' : 'true');
      hBtn.setAttribute('aria-expanded', 'false');
    }

    updateHeaderGreeting();

    document.querySelectorAll('.nav button').forEach(b => {
      const isAct = b.dataset.tab === state.tab;
      b.classList.toggle('active', isAct);
      if (isAct) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    const fabBtn = document.getElementById('stickyAddBtn');
    if (fabBtn) fabBtn.classList.toggle('hidden', state.tab !== 'students' || !canManageStudents());
    ['teacher', 'honor', 'students', 'attendance', 'account', 'settings'].forEach(t => {
      document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== state.tab);
    });

    if (state.tab === 'teacher') renderTeacher();
    if (state.tab === 'students') renderStudentsManage();
    if (state.tab === 'honor') renderHonor();
    if (state.tab === 'attendance') renderAttendanceLog();
    if (state.tab === 'account') renderAccount();
    if (state.tab === 'settings') { if (admin) renderSettings(); }
    updateSticky();
  }


  function filteredStudents() {
    const q = state.search.trim().toLowerCase();
    return db.students.filter(s => {
      if (s.halaqaId !== state.activeHalaqa) return false;
      const r = db.records[recKey(state.date, s.id)] || { status: 'none' };
      if (state.statusFilter !== 'all' && r.status !== state.statusFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !String(s.code || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function renderTeacherStats() {
    const datePrefix = state.date + '__';
    let count = 0, present = 0;
    const students = db.students;
    const records = db.records;
    const hId = state.activeHalaqa;
    for (let i = 0; i < students.length; i++) {
      const s = students[i];
      if (s.halaqaId !== hId) continue;
      count++;
      const r = records[datePrefix + s.id];
      if (r && (r.status === 'present' || r.status === 'late')) present++;
    }
    const html = `
      <div class="stat"><b>${count}</b><span>${esc(t('studentsCount'))}</span></div>
      <div class="stat"><b>${present}</b><span>${esc(t('presentToday'))}</span></div>
    `;
    if (html !== _lastStatsHtml) {
      _lastStatsHtml = html;
      document.getElementById('teacherStats').innerHTML = html;
    }
  }


  function isAttLocked(r) { return !r || (r.status !== 'present' && r.status !== 'late'); }


  function studentCardHtml(s) {
    const r = getRec(state.date, s.id);
    const locked = isAttLocked(r);
    const unlocked = !locked;
    const pts = locked ? 0 : calcPoints(r);
    const lockMsg = r.status === 'excused'
      ? 'الطالب بعذر — تم إغلاق خانات النقاط لتجنب الإضافة بالخطأ'
      : (r.status === 'absent'
        ? 'الطالب غائب — تم إغلاق خانات النقاط لتجنب الإضافة بالخطأ'
        : 'اختر حالة الطالب أولاً (حاضر أو متأخر) لفتح خانات النقاط');
    return `
      <div class="student-card ${locked ? 'is-locked-att' : ''} ${unlocked ? 'is-unlocked-att' : ''}" data-sid="${esc(s.id)}">
        <div class="student-head">
          <div>
            <div class="student-name">${esc(s.name)}</div>
          </div>
        </div>
        <div class="att-row">
          <button type="button" class="btn-sm att-btn ${r.status === 'present' ? 'active-present' : ''}" data-act="att" data-val="present">${esc(t('present'))}</button>
          <button type="button" class="btn-sm att-btn ${r.status === 'absent' ? 'active-absent' : ''}" data-act="att" data-val="absent">${esc(t('absent'))}</button>
          <button type="button" class="btn-sm att-btn ${r.status === 'late' ? 'active-late' : ''}" data-act="att" data-val="late">${esc(t('late'))}</button>
          <button type="button" class="btn-sm att-btn ${r.status === 'excused' ? 'active-excused' : ''}" data-act="att" data-val="excused">${esc(t('excused'))}</button>
        </div>
        <div class="att-lock-note ${locked ? '' : 'hidden'}">${esc(lockMsg)}</div>
        <div class="att-controls">
          <button type="button" class="btn-sm quiet-btn ${r.quiet ? 'on' : ''}" data-act="toggle" data-field="quiet">
            ${esc(t('quietLabel'))} (${r.quiet ? '✓' : esc(t('no'))})
          </button>
          <div class="page-grid">
            <div class="page-box">
              <label>${esc(t('reciteLabel'))}</label>
              <div class="stepper">
                <button type="button" class="btn-sm" data-act="step" data-field="recite" data-d="-0.5">-</button>
                <span class="val-recite">${r.recite}</span>
                <button type="button" class="btn-sm" data-act="step" data-field="recite" data-d="0.5">+</button>
              </div>
              ${(() => {
                const canPick = Number(r.recite || 0) > 0;
                const label = canPick
                  ? (r.recitePage ? esc(r.recitePage) : '-- اختر الصفحة أو السورة --')
                  : 'حدد عدد الصفحات أولاً';
                return `<button type="button" class="recite-picker-btn ${canPick ? '' : 'locked'}" data-act="openQuran" ${canPick ? '' : 'disabled aria-disabled="true"'} aria-label="اختيار الصفحة والسورة"><span>${label}</span></button>`;
              })()}
            </div>
            <div class="page-box">
              <label>${esc(t('readLabel'))}</label>
              <div class="stepper">
                <button type="button" class="btn-sm" data-act="step" data-field="read" data-d="-0.5">-</button>
                <span class="val-read">${r.read}</span>
                <button type="button" class="btn-sm" data-act="step" data-field="read" data-d="0.5">+</button>
              </div>
            </div>
          </div>
          <div class="bottom-criteria">
            <button type="button" class="btn-sm crit-btn ${r.mushaf ? 'on-mushaf' : ''}" data-act="toggle" data-field="mushaf">
              📖 ${esc(t('mushafLabel'))} ${r.mushaf ? '✓' : ''}
            </button>
            <button type="button" class="btn-sm crit-btn ${r.seat ? 'on-seat' : ''}" data-act="toggle" data-field="seat">
              🙋 ${esc(t('seatLabel'))} ${r.seat ? '✓' : ''}
            </button>
          </div>
          <div class="note-box">
            <label>${esc(t('noteLabel'))}</label>
            <input type="text" class="student-note" data-act="note" placeholder="${esc(t('notePh'))}" value="${esc(r.note || '')}">
          </div>
        </div>
        <div class="student-foot">
          <span class="student-meta">${esc(t('dayTotalLabel'))}</span>
          <span class="score-badge">${esc(t('totalPrefix'))} ${pts}</span>
        </div>
      </div>
    `;
  }


  function patchStudentCardDOM(card, s, r) {
    const pts = calcPoints(r);
    const map = { present: 'active-present', absent: 'active-absent', late: 'active-late', excused: 'active-excused' };
    card.querySelectorAll('.att-btn').forEach(b => {
      const val = b.dataset.val;
      b.classList.toggle(map[val], r.status === val);
    });
    const qBtn = card.querySelector('.quiet-btn');
    if (qBtn) {
      qBtn.classList.toggle('on', !!r.quiet);
      qBtn.textContent = `${t('quietLabel')} (${r.quiet ? '✓' : t('no')})`;
    }
    const vr = card.querySelector('.val-recite');
    if (vr) vr.textContent = String(r.recite);
    const vd = card.querySelector('.val-read');
    if (vd) vd.textContent = String(r.read);
    const qPick = card.querySelector('.recite-picker-btn');
    if (qPick) {
      const canPick = Number(r.recite || 0) > 0;
      qPick.classList.toggle('locked', !canPick);
      qPick.disabled = !canPick;
      if (canPick) qPick.removeAttribute('aria-disabled');
      else qPick.setAttribute('aria-disabled', 'true');
      const sp = qPick.querySelector('span');
      if (sp) sp.textContent = canPick ? (r.recitePage || t('pickPage')) : t('setPagesFirst');
    }
    const mBtn = card.querySelector('.crit-btn[data-field="mushaf"]');
    if (mBtn) {
      mBtn.classList.toggle('on-mushaf', !!r.mushaf);
      mBtn.textContent = `📖 ${t('mushafLabel')} ${r.mushaf ? '✓' : ''}`;
    }
    const sBtn = card.querySelector('.crit-btn[data-field="seat"]');
    if (sBtn) {
      sBtn.classList.toggle('on-seat', !!r.seat);
      sBtn.textContent = `🙋 ${t('seatLabel')} ${r.seat ? '✓' : ''}`;
    }
    const badge = card.querySelector('.score-badge');
    if (badge) badge.textContent = `${t('totalPrefix')} ${pts}`;
  }

  function renderTeacher() {
    renderTeacherStats();
    const list = filteredStudents();
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;
    const slice = list.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    const box = document.getElementById('studentsList');
    box.innerHTML = slice.length
      ? slice.map(studentCardHtml).join('')
      : `<div class="card" style="text-align:center; color:var(--muted);">لا يوجد طلاب في هذه الحلقة.</div>`;
    document.getElementById('paginationBar').innerHTML = totalPages > 1
      ? `<button type="button" class="btn-sm" id="prevPage" ${state.page <= 1 ? 'disabled' : ''}>السابق</button>
         <span style="font-size:13px;">صفحة ${state.page} من ${totalPages}</span>
         <button type="button" class="btn-sm" id="nextPage" ${state.page >= totalPages ? 'disabled' : ''}>التالي</button>`
      : '';
  }


  function isoToUtcDayMs(dateStr) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }


  function inRange(dateStr, range) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return false;
    if (range === 'all') return true;
    if (range === 'day') return dateStr === state.date;
    const days = range === 'week' ? 7 : 30;
    const diff = (isoToUtcDayMs(state.date) - isoToUtcDayMs(dateStr)) / 86400000;
    return diff >= 0 && diff < days;
  }


  function renderHonor() {
    const curH = currentHalaqa();
    document.getElementById('honorTitle').textContent = `${t('honorTitle')}: ${curH ? curH.name : ''}`;
    const rLbl = state.honorRange === 'day' ? t('honorRangeDay') : state.honorRange === 'week' ? t('honorRangeWeek') : state.honorRange === 'month' ? t('honorRangeMonth') : t('honorRangeAll');
    document.getElementById('honorSub').textContent = `${t('honorSubPrefix')}${rLbl} (${state.date})`;
    const students = db.students.filter(s => s.halaqaId === state.activeHalaqa);
    const accMap = {};
    for (const s of students) {
      accMap[s.id] = { s, days: 0, quiet: 0, recite: 0, read: 0, mushaf: 0, seat: 0, total: 0 };
    }
    const c = db.config;
    const qPts = Number(c.quietPts || 0), rPts = Number(c.recitePts || 0), rdPts = Number(c.readPts || 0), mPts = Number(c.mushafPts || 0), sPts = Number(c.seatPts || 0);
    for (const k of Object.keys(db.records || {})) {
      const parsed = parseRecKey(k);
      if (!parsed) continue;
      const acc = accMap[parsed.sid];
      if (!acc || !inRange(parsed.date, state.honorRange)) continue;
      const r = db.records[k];
      if (isAttLocked(r)) continue;
      acc.days++;
      if (r.quiet) acc.quiet++;
      const recN = Math.max(0, Number(r.recite || 0) || 0);
      const readN = Math.max(0, Number(r.read || 0) || 0);
      acc.recite += recN;
      acc.read += readN;
      if (r.mushaf) acc.mushaf++;
      if (r.seat) acc.seat++;
      acc.total += (r.quiet ? qPts : 0) + recN * rPts + readN * rdPts + (r.mushaf ? mPts : 0) + (r.seat ? sPts : 0);
    }
    const rows = Object.values(accMap).map(x => {
      x.recite = Math.round(x.recite * 10) / 10;
      x.read = Math.round(x.read * 10) / 10;
      x.total = Math.round(x.total * 10) / 10;
      return x;
    }).sort((a, b) => (b.total - a.total) || (b.days - a.days) || String(a.s.name || '').localeCompare(String(b.s.name || ''), 'ar'));

    const top = rows.length ? rows[0].total : 0;
    const avg = rows.length ? Math.round((rows.reduce((a, x) => a + x.total, 0) / rows.length) * 10) / 10 : 0;
    document.getElementById('honorStats').innerHTML = `
      <div class="stat"><b>${rows.length}</b><span>${esc(t('studentsCount'))}</span></div>
      <div class="stat"><b>${top}</b><span>${esc(t('highestTotal'))}</span></div>
      <div class="stat"><b>${avg}</b><span>${esc(t('avgPoints'))}</span></div>
    `;
    const medals = [t('top1'), t('top2'), t('top3')];
    document.getElementById('podiumBox').innerHTML = rows.slice(0, 3).map((x, i) => `
      <div class="podium-item ${i === 0 ? 'first' : ''}">
        <div style="font-weight:800;">${medals[i]}</div>
        <div style="font-size:16px; margin:4px 0;">${esc(x.s.name)}</div>
        <div class="score-badge">${x.total} ${esc(t('ptsWord'))}</div>
      </div>
    `).join('');
    document.getElementById('honorBody').innerHTML = rows.map((x, i) => `
      <tr>
        <td>${i + 1}</td><td>${esc(x.s.name)}</td><td>${x.days}</td><td>${x.quiet}</td>
        <td>${x.recite}</td><td>${x.read}</td><td>${x.mushaf}</td><td>${x.seat}</td><td><b>${x.total}</b></td>
      </tr>
    `).join('') || `<tr><td colspan="9" style="text-align:center;">لا توجد بيانات</td></tr>`;
  }



  function roleNeedsAssignedHalaqa(role) {
    return String(role || 'teacher').toLowerCase() === 'teacher';
  }

  function syncRoleHalaqaVisibility(roleSelId, wrapId, halaqaSelId) {
    const rSel = document.getElementById(roleSelId);
    const wrap = document.getElementById(wrapId);
    const hSel = document.getElementById(halaqaSelId);
    if (!rSel || !wrap) return;
    const needs = roleNeedsAssignedHalaqa(rSel.value);
    wrap.classList.toggle('hidden', !needs);
    if (hSel) {
      hSel.disabled = !needs;
      if (!needs && db && Array.isArray(db.halaqas) && db.halaqas.length) {
        hSel.value = validHalaqaId(hSel.value || db.halaqas[0].id);
      }
      try { syncAppSelectBtn(hSel); } catch (_) {}
    }
  }

  function initRoleHalaqaRules() {
    const newRole = document.getElementById('newAccRole');
    const editRole = document.getElementById('editAccRole');
    if (newRole && !newRole.dataset.roleRuleBound) {
      newRole.dataset.roleRuleBound = '1';
      newRole.addEventListener('change', () => syncRoleHalaqaVisibility('newAccRole', 'newAccHalaqaWrap', 'newAccHalaqa'));
    }
    if (editRole && !editRole.dataset.roleRuleBound) {
      editRole.dataset.roleRuleBound = '1';
      editRole.addEventListener('change', () => syncRoleHalaqaVisibility('editAccRole', 'editAccHalaqaField', 'editAccHalaqa'));
    }
    syncRoleHalaqaVisibility('newAccRole', 'newAccHalaqaWrap', 'newAccHalaqa');
    syncRoleHalaqaVisibility('editAccRole', 'editAccHalaqaField', 'editAccHalaqa');
  }


  function renderSettings() {
    document.getElementById('halaqasList').innerHTML = db.halaqas.map(h => {
      const cnt = db.students.filter(s => s.halaqaId === h.id).length;
      return `<div class="row" style="justify-content:space-between; padding:7px 0; border-bottom:1px solid var(--border);">
        <span><b>${esc(h.name)}</b> (${cnt} طالب)</span>
        ${db.halaqas.length > 1 && canDeleteHalaqas() ? `<button type="button" class="btn-sm btn-danger" data-del-h="${esc(h.id)}">${esc(t('deleteBtn'))}</button>` : ''}
      </div>`;
    }).join('');
    try { const p=document.getElementById('newAccPass'); if (p && !p.value) refreshGeneratedAccPass(); } catch(_){}
    document.getElementById('newAccHalaqa').innerHTML = db.halaqas.map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
    syncRoleHalaqaVisibility('newAccRole', 'newAccHalaqaWrap', 'newAccHalaqa');
    const visibleUsers = db.users.filter(u => !isOwnerAccount(u));
    document.getElementById('accountsList').innerHTML = visibleUsers.length ? visibleUsers.map(u => {
      const r = getUserRole(u);
      const badge = `<span class="role-badge ${r === 'owner' ? 'role-owner' : (r === 'admin' ? 'role-admin' : (r === 'supervisor' ? 'role-supervisor' : 'role-teacher'))}">${roleLabel(r, u)}</span>`;
      const hName = (db.halaqas.find(h => h.id === u.halaqaId) || {}).name || '';
      const scopeTxt = (r === 'admin' || r === 'supervisor') ? (getLangPref() === 'en' ? 'All halaqas' : 'كل الحلقات') : esc(hName);
      const canDel = isOwner() && (!session || u.username !== session.username);
      const uEmail = String(u.email || '').trim().toLowerCase();
      const emBadge = uEmail ? ` <span dir="ltr" style="color:var(--muted); font-size:11.5px; unicode-bidi:isolate;">${esc(uEmail)}</span>` : '';
      const canEditAcc = isOwner();
      const editBtnHtml = canEditAcc ? `<button type="button" class="btn-sm" data-edit-u="${esc(u.username)}">${esc(t('editBtn'))}</button>` : '';
      const delBtnHtml = canDel ? `<button type="button" class="btn-sm btn-danger" data-del-u="${esc(u.username)}">${esc(t('deleteBtn'))}</button>` : '';
      return `<div class="row" style="justify-content:space-between; padding:7px 0; border-bottom:1px solid var(--border); gap:6px;">
        <span style="flex:1 1 auto;min-width:0;"><b>${esc(displayUserName(u))}</b>${emBadge} ${badge} <span style="color:var(--muted); font-size:12.5px;">(${scopeTxt})</span></span>
        <div class="row" style="gap:6px;flex-shrink:0;">${editBtnHtml}${delBtnHtml}</div>
      </div>`;
    }).join('') : `<div style="text-align:center;color:var(--muted);padding:12px;">لا توجد حسابات أخرى مسجلة.</div>`;
    const c = db.config;
    document.getElementById('cfgCapacity').value = c.capacity;
    document.getElementById('cfgQuiet').value = c.quietPts;
    document.getElementById('cfgRecite').value = c.recitePts;
    document.getElementById('cfgRead').value = c.readPts;
    document.getElementById('cfgMushaf').value = c.mushafPts;
    document.getElementById('cfgSeat').value = c.seatPts;
    const pEl = document.getElementById('newAccPass');
    if (pEl && !pEl.value) refreshGeneratedAccPass();
  }


  function renderAccount() {
    const box = document.getElementById('accountInfoBox');
    if (!box || !session) return;
    const shown = isOwner() ? loadOwnerPrefs().alias : displaySessionName();
    const roleTxt = roleLabel(getUserRole(session), session);
    const curH = currentHalaqa();
    const accEmail = String((session && session.email) || '').trim().toLowerCase();
    const emailRow = accEmail ? `<div><b>${esc(t('loginUser'))}:</b> <span dir="ltr" style="unicode-bidi:isolate;">${esc(accEmail)}</span></div>` : '';
    box.innerHTML = `
      <div><b>${esc(t('userLbl'))}:</b> <span>${esc(shown)}</span></div>
      ${emailRow}
      <div><b>${esc(t('roleLbl'))}:</b> ${esc(roleTxt)}</div>
      <div><b>${esc(t('curHalaqaLbl'))}:</b> ${esc(curH ? curH.name : '-')}</div>
      <div><b>الإصدار:</b> <span dir="ltr">${esc(APP_VERSION)}</span></div>
    `;
  }


  function updateSticky() {
    const h = currentHalaqa();
    const cnt = db.students.filter(s => s.halaqaId === state.activeHalaqa).length;
    document.getElementById('stickySummary').textContent = `${h ? h.name : ''} • ${cnt} ${t('studentsShort')} • ${state.date}`;
  }


  function getAuthLockState(email) {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return { fails: 0, until: 0 };
    try {
      const map = JSON.parse(readStore(AUTH_LOCK_KEY) || '{}');
      return map[key] || { fails: 0, until: 0 };
    } catch (_) { return { fails: 0, until: 0 }; }
  }

  function setAuthLockState(email, entry) {
    const key = String(email || '').trim().toLowerCase();
    if (!key) return;
    try {
      const map = JSON.parse(readStore(AUTH_LOCK_KEY) || '{}');
      if (!entry || entry.fails === 0) delete map[key];
      else map[key] = entry;
      writeStore(AUTH_LOCK_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function hideVerifyBox() {
    pendingVerifyUser = null;
    pendingVerifyEmail = '';
    document.getElementById('verifyBox')?.classList.add('hidden');
  }

  function showVerifyBox(fbUser, email) {
    pendingVerifyUser = fbUser;
    pendingVerifyEmail = email;
    const desc = document.getElementById('verifyDesc');
    if (desc) desc.textContent = `تم إرسال/تأكيد طلب التحقق للبريد ${email}. افتح بريدك (أو الرسائل غير المرغوب فيها) واضغط على رابط التفعيل ثم اضغط «تحققت الآن».`;
    document.getElementById('verifyBox')?.classList.remove('hidden');
  }

  async function completeVerifiedFirebaseLogin(fbUser, email) {
    const found = resolveLocalUserFromFirebase(fbUser);
    if (!found) {
      try { await fbAuth.signOut(); } catch (_) {}
      const err = document.getElementById('loginError');
      err.textContent = 'الحساب غير مرتبط بصلاحية في التطبيق.';
      err.classList.remove('hidden');
      return false;
    }
    found.email = String(fbUser.email || email).toLowerCase();
    if (found.email === ADMIN_EMAIL) found.role = 'owner';
    setAuthLockState(found.email, { fails: 0, until: 0 });
    hideVerifyBox();
    try { saveNow(); } catch (_) {}
    session = {
      username: found.username,
      halaqaId: validHalaqaId(found.halaqaId),
      role: getUserRole(found),
      auth: 'firebase',
      email: found.email,
      emailVerified: true
    };
    writeStore(SESSION_KEY, JSON.stringify(session));
    enterApp();
    return true;
  }


  function openHalaqaPicker() {
    if (!isAdmin()) return;
    const modal = document.getElementById('halaqaPickerModal');
    const list = document.getElementById('hpList');
    const title = document.getElementById('hpTitle');
    if (!modal || !list) return;
    const isAr = (typeof getLangPref === 'function' ? getLangPref() : 'ar') !== 'en';
    if (title) title.textContent = isAr ? 'اختيار الحلقة' : 'Select Halaqa';
    list.innerHTML = (db.halaqas || []).map(h => {
      const sel = h.id === state.activeHalaqa;
      return `<button type="button" class="hp-item${sel ? ' selected' : ''}" role="option" aria-selected="${sel ? 'true' : 'false'}" data-hid="${esc(h.id)}"><span>${esc(h.name)}</span><span class="hp-radio" aria-hidden="true"></span></button>`;
    }).join('') || `<div style="text-align:center;color:var(--muted);padding:16px;">${isAr ? 'لا توجد حلقات' : 'No halaqas'}</div>`;
    modal.classList.remove('hidden');
    const btn = document.getElementById('halaqaSelectBtn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  function closeHalaqaPicker() {
    const modal = document.getElementById('halaqaPickerModal');
    if (modal) modal.classList.add('hidden');
    const btn = document.getElementById('halaqaSelectBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function initHalaqaPicker() {
    const btn = document.getElementById('halaqaSelectBtn');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      const open = (e) => { e.preventDefault(); e.stopPropagation(); openHalaqaPicker(); };
      btn.addEventListener('click', open);
      btn.addEventListener('touchend', open, { passive: false });
    }
    document.getElementById('hpCloseBtn')?.addEventListener('click', closeHalaqaPicker);
    document.getElementById('halaqaPickerModal')?.addEventListener('click', e => {
      if (e.target.id === 'halaqaPickerModal') closeHalaqaPicker();
    });
    document.getElementById('hpList')?.addEventListener('click', e => {
      const item = e.target.closest('.hp-item[data-hid]');
      if (!item || !isAdmin()) return;
      state.activeHalaqa = validHalaqaId(item.dataset.hid);
      state.page = 1;
      const hSel = document.getElementById('halaqaSelect');
      if (hSel) hSel.value = state.activeHalaqa;
      closeHalaqaPicker();
      renderAll();
    });
  }


  function normalizeArSearch(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }


  function extractQuranPageNum(entryStr) {
    const m = String(entryStr || '').match(/^صفحة\s+(\d+)/);
    return m ? Number(m[1]) : 0;
  }


  function computeRangePages(startPage, neededPages) {
    const entries = getQuranPageEntries();
    const start = Number(startPage || 0);
    const count = Math.max(1, Math.ceil(Number(neededPages || 1)));
    if (!start) return [];
    const out = [];
    for (let p = start; p <= 604 && out.length < count; p++) {
      const found = entries.find(item => extractQuranPageNum(item) === p);
      if (found) out.push(found);
    }
    return out;
  }


  function formatSelectedQuranLabel(rec) {
    const pages = Array.isArray(rec.recitePages) ? rec.recitePages.filter(Boolean) : [];
    if (pages.length > 1) {
      const nums = pages.map(extractQuranPageNum).filter(Boolean);
      const sorted = pages.slice().sort((a, b) => extractQuranPageNum(a) - extractQuranPageNum(b));
      let consecutive = nums.length === pages.length;
      for (let i = 1; i < nums.length; i++) {
        if (nums[i] !== nums[i - 1] + 1) { consecutive = false; break; }
      }
      if (consecutive) {
        const p1 = extractQuranPageNum(sorted[0]);
        const p2 = extractQuranPageNum(sorted[sorted.length - 1]);
        const sLast = (sorted[sorted.length - 1].split(' - ')[1] || '').trim();
        return `صفحة ${p1}–${p2}${sLast ? ' (' + sLast + ')' : ''}`;
      }
      const shortNums = sorted.map(x => extractQuranPageNum(x)).filter(Boolean);
      return `صفحات ${shortNums.join('، ')}`;
    }
    if (pages.length === 1) return pages[0];
    return rec.recitePage || '';
  }


  function applyQuranSelection(sid, pagesList) {
    const rec = getRec(state.date, sid);
    clearDeleted('records', recKey(state.date, sid));
    const clean = (pagesList || []).filter(Boolean);
    rec.recitePages = clean;
    rec.recitePage = clean.length ? formatSelectedQuranLabel(Object.assign({}, rec, { recitePages: clean })) : '';
    rec.updatedAt = Date.now();
    scheduleSave();
    const card = Array.from(document.querySelectorAll('.student-card')).find(el => el.dataset.sid === sid);
    const s = db.students.find(x => x.id === sid);
    if (card && s) patchStudentCardDOM(card, s, rec);
  }


  function renderQuranRangeBar() {
    const bar = document.getElementById('quranRangeBar');
    const confirmBtn = document.getElementById('quranConfirmRangeBtn');
    const needed = quranPickerState.neededPages;
    const sel = quranPickerState.selectedPages;
    if (needed <= 1) {
      bar.classList.add('hidden');
      confirmBtn.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    confirmBtn.classList.remove('hidden');
    confirmBtn.textContent = 'اعتماد الاختيار';
    if (!sel.length) {
      bar.innerHTML = `<span>المطلوب: <b>${needed} صفحات</b> — اختر الصفحات يدوياً (قد تكون متفرقة)</span>`;
      confirmBtn.disabled = true;
    } else {
      const nums = sel.map(extractQuranPageNum).filter(Boolean).join('، ');
      bar.innerHTML = `<span>المحدد: <b>${nums}</b> (${sel.length} من ${needed})</span>`;
      confirmBtn.disabled = false;
    }
  }

  function getQuranIndexed() {
    if (_quranIndexed) return _quranIndexed;
    const entries = getQuranPageEntries();
    _quranIndexed = entries.map(item => ({
      item,
      norm: normalizeArSearch(item),
      page: extractQuranPageNum(item)
    }));
    const seenS = new Set();
    _quranUniqueSurahs = [];
    for (let i = 0; i < QURAN_SURAHS.length; i++) {
      const name = QURAN_SURAHS[i][1];
      if (!seenS.has(name)) { seenS.add(name); _quranUniqueSurahs.push(name); }
    }
    return _quranIndexed;
  }


  function renderQuranModalList() {
    const indexed = getQuranIndexed();
    const qRaw = document.getElementById('quranSearchInput').value.trim();
    const qNorm = normalizeArSearch(qRaw);
    const selSet = new Set(quranPickerState.selectedPages);

    const chipsEl = document.getElementById('quranSurahChips');
    if (!chipsEl.dataset.ready) {
      chipsEl.innerHTML = `<button type="button" class="quran-chip active" data-q-surah="">الكل</button>` +
        _quranUniqueSurahs.map(name => `<button type="button" class="quran-chip" data-q-surah="${esc(name)}">${esc(name)}</button>`).join('');
      chipsEl.dataset.ready = '1';
    }
    chipsEl.querySelectorAll('.quran-chip').forEach(ch => {
      ch.classList.toggle('active', (ch.dataset.qSurah || '') === (quranPickerState.surah || ''));
    });

    const isNum = /^\d+$/.test(qNorm);
    const numVal = isNum ? Number(qNorm) : 0;
    const filtered = [];
    for (let i = 0; i < indexed.length; i++) {
      const row = indexed[i];
      if (quranPickerState.surah && !row.item.includes('سورة ' + quranPickerState.surah)) continue;
      if (qNorm) {
        if (isNum) {
          if (row.page !== numVal && !row.norm.includes(qNorm)) continue;
        } else if (qNorm.length <= 2) {
          const words = row.norm.split(/\s+/);
          if (!words.includes(qNorm)) continue;
        } else if (!row.norm.includes(qNorm)) continue;
      }
      filtered.push(row.item);
    }

    renderQuranRangeBar();
    const box = document.getElementById('quranResults');
    if (!filtered.length) {
      box.innerHTML = `<div style="padding:14px; text-align:center; color:var(--muted);">لا توجد نتائج مطابقة</div>`;
      return;
    }
    const shown = filtered.slice(0, 120);
    box.innerHTML = shown.map(item => {
      const isAct = selSet.has(item);
      return `<button type="button" class="quran-opt ${isAct ? 'active' : ''}" data-q-val="${esc(item)}"><span>${esc(item)}</span><span>${isAct ? '✓' : ''}</span></button>`;
    }).join('') + (filtered.length > shown.length ? `<div style="padding:8px; text-align:center; font-size:12px; color:var(--muted);">اكتب رقم الصفحة أو اسم السورة لتضييق النتائج (${filtered.length} نتيجة)</div>` : '');
  }


  function openQuranPicker(sid) {
    const rec = getRec(state.date, sid);
    const reciteNum = Number(rec.recite || 0);
    if (reciteNum <= 0) {
      toast('حدد عدد صفحات التسميع أولاً');
      return;
    }
    quranPickerState.sid = sid;
    quranPickerState.surah = '';
    quranPickerState.neededPages = Math.max(1, Math.ceil(reciteNum));
    quranPickerState.selectedPages = Array.isArray(rec.recitePages) && rec.recitePages.length
      ? rec.recitePages.slice()
      : (rec.recitePage ? [rec.recitePage] : []);
    const inp = document.getElementById('quranSearchInput');
    inp.value = '';
    renderQuranModalList();
    document.getElementById('quranModal').classList.remove('hidden');
    requestAnimationFrame(() => inp.focus());
  }

  function applyExtraLabels() {
    const en = document.documentElement.lang === 'en';
    const L = en ? ['Search by name or code', 'All', 'Unmarked', 'Present', 'Absent', 'Late', 'Excused', 'Mark the rest present']
      : ['بحث بالاسم أو الرقم', 'الكل', 'لم يُسجَّل', 'حاضر', 'غائب', 'متأخر', 'بعذر', 'تحضير الباقين'];
    document.getElementById('searchInput').placeholder = L[0];
    Array.from(document.getElementById('statusFilter').options).forEach((o, i) => { o.textContent = L[i + 1]; });
    document.getElementById('markAllPresentBtn').textContent = L[7];
  }


  function openModal(s) {
    const admin = isAdmin();
    if (s && !admin && s.halaqaId !== state.activeHalaqa) return;
    const sel = document.getElementById('stHalaqa');
    if (admin) {
      sel.innerHTML = db.halaqas.map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
      sel.disabled = false;
    } else {
      const assignedH = db.halaqas.find(h => h.id === state.activeHalaqa) || db.halaqas[0];
      sel.innerHTML = `<option value="${esc(assignedH.id)}">${esc(assignedH.name)}</option>`;
      sel.disabled = true;
    }
    if (s) {
      document.getElementById('modalTitle').textContent = 'تعديل طالب';
      document.getElementById('editStudentId').value = s.id;
      document.getElementById('stName').value = s.name;
      document.getElementById('stCode').value = s.code || '';
      sel.value = admin ? s.halaqaId : state.activeHalaqa;
      sel.disabled = !canTransferStudents();
    } else {
      document.getElementById('modalTitle').textContent = 'إضافة طالب';
      document.getElementById('editStudentId').value = '';
      document.getElementById('stName').value = '';
      document.getElementById('stCode').value = nextStudentCode();
      sel.value = state.activeHalaqa;
    }
    document.getElementById('studentModal').classList.remove('hidden');
  }

  function renderStudentsManage() {
    const box = document.getElementById('studentsManageList');
    if (!box) return;
    const curH = currentHalaqa();
    const list = db.students.filter(s => s.halaqaId === state.activeHalaqa);
    document.getElementById('studentsTabTitle').textContent = `${t('studentsTitle')}: ${curH ? curH.name : ''}`;
    document.getElementById('studentsTabSub').textContent = `${t('studentsCountPrefix')}${list.length}`;
    if (!list.length) {
      box.innerHTML = `<div style="text-align:center; color:var(--muted); padding:12px;">لا يوجد طلاب في هذه الحلقة.</div>`;
      return;
    }
    box.innerHTML = list.map(s => `
      <div class="row" style="justify-content:space-between; padding:9px 4px; border-bottom:1px solid var(--border);">
        <div>
          <div style="font-weight:800;">${esc(s.name)}</div>
          <div class="student-meta">${esc(curH ? curH.name : '')} • ${esc(t('codeLbl'))}: ${esc(s.code || '-')}</div>
        </div>
        <div class="row no-print">
          ${canTransferStudents() ? `<button type="button" class="btn-sm btn-soft" data-manage-act="transfer" data-sid="${esc(s.id)}">نقل لحلقة</button>` : ''}
          ${canManageStudents() ? `<button type="button" class="btn-sm" data-manage-act="edit" data-sid="${esc(s.id)}">${esc(t('editBtn'))}</button>` : ''}
          ${canDeleteStudents() ? `<button type="button" class="btn-sm btn-danger" data-manage-act="del" data-sid="${esc(s.id)}">${esc(t('deleteBtn'))}</button>` : ''}
        </div>
      </div>
    `).join('');
  }


  function deleteStudentById(sid) {
    if (!canDeleteStudents()) return toast('حذف الطلاب متاح للمدير و owner فقط');
    db.students = db.students.filter(x => x.id !== sid);
    markDeleted('students', sid);
    const rec = db.records || {};
    Object.keys(rec).forEach(k => {
      const parsed = parseRecKey(k);
      if ((parsed && parsed.sid === sid) || k.endsWith('__' + sid)) {
        delete rec[k];
        markDeleted('records', k);
      }
    });
    saveNow();
    renderAll();
    toast('تم حذف الطالب');
  }


  function openTransferStudentModal(student) {
    if (!canTransferStudents()) return toast('نقل الطلاب متاح لحساب المدير و owner فقط');
    if (!student) return;
    const modal = document.getElementById('transferStudentModal');
    if (!modal) return;
    const others = (db.halaqas || []).filter(h => h.id !== student.halaqaId);
    if (!others.length) return toast('لا توجد حلقة أخرى لنقل الطالب إليها');
    const curH = (db.halaqas || []).find(h => h.id === student.halaqaId);
    document.getElementById('transferStudentId').value = student.id;
    document.getElementById('transferStudentInfo').textContent = 'الطالب: ' + student.name + ' • الحلقة الحالية: ' + (curH ? curH.name : '—');
    const sel = document.getElementById('transferTargetHalaqa');
    sel.innerHTML = others.map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
    try {
      if (typeof enhanceSelect === 'function') {
        enhanceSelect(sel, { compact: false });
        syncAppSelectBtn(sel);
      }
    } catch (_) {}
    modal.classList.remove('hidden');
  }

  function closeTransferStudentModal() {
    document.getElementById('transferStudentModal')?.classList.add('hidden');
  }


  function parseCsvFirstColumn(line) {
    const s = String(line || '').trim();
    if (!s) return '';
    if (s[0] === '"') {
      let out = '';
      for (let i = 1; i < s.length; i++) {
        if (s[i] === '"' && s[i + 1] === '"') { out += '"'; i++; }
        else if (s[i] === '"') break;
        else out += s[i];
      }
      return out.trim();
    }
    return s.split(',')[0].trim();
  }


  
  function downloadBlob(filename, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { URL.revokeObjectURL(a.href); } catch (_) {} a.remove(); }, 800);
  }


  function buildStudentsExportRows() {
    const hMap = {};
    (db.halaqas || []).forEach(h => { hMap[h.id] = h.name; });
    return (db.students || []).slice().sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'ar', { numeric: true })).map(s => ({
      name: s.name || '',
      code: s.code || '',
      halaqa: hMap[s.halaqaId] || '',
      halaqaId: s.halaqaId || '',
      id: s.id || ''
    }));
  }


  function exportStudentsCsv() {
    if (!isAdmin()) return toast('هذه الصلاحية للمدير والمشرف و owner فقط');
    const rows = buildStudentsExportRows();
    const lines = [['الاسم', 'الرقم', 'الحلقة'].join(',')];
    rows.forEach(r => {
      lines.push([r.name, r.code, r.halaqa].map(csvSafeCell).join(','));
    });
    downloadBlob('students_' + todayStr() + '.csv', new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    toast('تم تحميل Excel (CSV) — ' + rows.length + ' طالب');
  }


  function exportStudentsJson() {
    if (!isAdmin()) return toast('هذه الصلاحية للمدير والمشرف و owner فقط');
    const payload = {
      exportedAt: new Date().toISOString(),
      students: buildStudentsExportRows(),
      halaqas: (db.halaqas || []).map(h => ({ id: h.id, name: h.name })),
      count: (db.students || []).length
    };
    downloadBlob('students_' + todayStr() + '.json', new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    toast('تم تحميل JSON — ' + payload.count + ' طالب');
  }


  function generatePass16() {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghjkmnpqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%&*_+-=?';
    const all = upper + lower + digits + symbols;
    const randInt = (max) => {
      if (window.crypto && window.crypto.getRandomValues) {
        const limit = Math.floor(0x100000000 / max) * max;
        const a = new Uint32Array(1);
        do { window.crypto.getRandomValues(a); } while (a[0] >= limit);
        return a[0] % max;
      }
      return Math.floor(Math.random() * max);
    };
    const pick = (set) => set[randInt(set.length)];
    // Ensure at least one of each type
    let chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
    while (chars.length < 16) chars.push(pick(all));
    // Fisher-Yates shuffle without modulo bias
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      const tmp = chars[i]; chars[i] = chars[j]; chars[j] = tmp;
    }
    return chars.join('');
  }

  function generatePass8() { return generatePass16(); }

  function refreshGeneratedAccPass() {
    const pEl = document.getElementById('newAccPass');
    if (pEl) pEl.value = generatePass16();
  }


  async function createFirebaseAuthUser(email, password) {
    const key = (FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) || '';
    if (!key) throw { message: 'MISSING_API_KEY' };
    const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + encodeURIComponent(key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: password, returnSecureToken: false })
    });
    const data = await res.json().catch(() => ({}));
    if (data && data.error) {
      const msg = String(data.error.message || data.error || 'UNKNOWN');
      throw { message: msg };
    }
    return data;
  }


  function openEditAccountModal(username) {
    if (!isOwner()) return toast('تعديل الحسابات لـ owner فقط');
    const target = db.users.find(x => x.username === username);
    if (!target) return;
    const modal = document.getElementById('editAccountModal');
    if (!modal) return;
    const isOwnerAcc = target.username === 'owner' || target.username === 'admin' || String(target.email || '').trim().toLowerCase() === ADMIN_EMAIL;
    document.getElementById('editAccOrigUsername').value = target.username;
    const uInp = document.getElementById('editAccUser');
    uInp.value = target.username || '';
    uInp.disabled = isOwnerAcc;
    const eInp = document.getElementById('editAccEmail');
    eInp.value = String(target.email || '').trim().toLowerCase();
    eInp.disabled = isOwnerAcc;
    const hSel = document.getElementById('editAccHalaqa');
    hSel.innerHTML = db.halaqas.map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('');
    hSel.value = validHalaqaId(target.halaqaId);
    const rSel = document.getElementById('editAccRole');
    rSel.value = getUserRole(target);
    rSel.disabled = isOwnerAcc;
    syncRoleHalaqaVisibility('editAccRole', 'editAccHalaqaField', 'editAccHalaqa');
    const resetBox = document.getElementById('editAccResetBox');
    if (resetBox) resetBox.classList.toggle('hidden', !isOwner());
    try {
      if (typeof enhanceSelect === 'function') {
        enhanceSelect(hSel, { compact: false });
        enhanceSelect(rSel, { compact: false });
        syncAppSelectBtn(hSel);
        syncAppSelectBtn(rSel);
      }
    } catch (_) {}
    modal.classList.remove('hidden');
  }


  function closeEditAccountModal() {
    document.getElementById('editAccountModal')?.classList.add('hidden');
  }

  function loadOwnerPrefs() {
    try {
      const p = JSON.parse(readStore(OWNER_PREFS_KEY) || '{}');
      return { alias: String(p.alias || 'owner').trim() || 'owner', autoBackup: p.autoBackup !== '0' };
    } catch (_) { return { alias: 'owner', autoBackup: true }; }
  }

  function syncOwnerPrefsUI() {
    const p = loadOwnerPrefs();
    const aliasInp = document.getElementById('ownerDisplayAlias');
    const bakSel = document.getElementById('ownerAutoBackupToggle');
    if (aliasInp) aliasInp.value = p.alias;
    if (bakSel) bakSel.value = p.autoBackup ? '1' : '0';
  }
