  function loadWaCfg() {
    try {
      const raw = readStore(WA_CFG_KEY);
      if (!raw) return { header: '', teacher: '', phone: '' };
      const p = JSON.parse(raw);
      return {
        header: String(p.header || ''),
        teacher: String(p.teacher || ''),
        phone: String(p.phone || '')
      };
    } catch (_) {
      return { header: '', teacher: '', phone: '' };
    }
  }


  function saveWaCfg() {
    const h = document.getElementById('waHeaderInput');
    const t = document.getElementById('waTeacherInput');
    const p = document.getElementById('waPhoneInput');
    if (!h || !t || !p) return;
    writeStore(WA_CFG_KEY, JSON.stringify({
      header: h.value,
      teacher: t.value.trim(),
      phone: p.value.trim()
    }));
  }


  function formatArDate(isoDate) {
    const parts = String(isoDate || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(isoDate || '');
    const [y, m, d] = parts;
    const dt = new Date(y, m - 1, d);
    const dayName = (typeof AR_DAYS !== 'undefined' ? AR_DAYS[dt.getDay()] : '') || '';
    const monthName = SY_MONTHS[m - 1] || String(m);
    const dd = String(d).padStart(2, '0');
    return `${dayName} ${dd} ${monthName} ${y}`;
  }


  function formatDisplayDate(isoDate) {
    const parts = String(isoDate || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(isoDate || '');
    const [y, m, d] = parts;
    const lang = (typeof getLangPref === 'function' ? getLangPref() : 'ar');
    if (lang === 'en') {
      return `${EN_MONTHS[m - 1]} ${d}, ${y}`;
    }
    const dt = new Date(y, m - 1, d);
    const dayName = (typeof AR_DAYS !== 'undefined' ? AR_DAYS[dt.getDay()] : '') || '';
    return `${dayName} ${d} ${SY_MONTHS[m - 1]} ${y}`;
  }


  function syncDatePickerUI() {
    const hidden = document.getElementById('dateInput');
    const label = document.getElementById('datePickerLabel');
    if (hidden) hidden.value = state.date;
    if (label) label.textContent = formatDisplayDate(state.date);
  }


  function openDatePicker() {
    const parts = String(state.date || todayStr()).split('-').map(Number);
    _dpTemp = state.date || todayStr();
    _dpViewY = parts[0];
    _dpViewM = parts[1] - 1;
    const modal = document.getElementById('datePickerModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    renderDatePicker();
  }


  function closeDatePicker() {
    const modal = document.getElementById('datePickerModal');
    if (modal) modal.classList.add('hidden');
  }


  function renderDatePicker() {
    const lang = (typeof getLangPref === 'function' ? getLangPref() : 'ar');
    const isAr = lang !== 'en';
    const title = document.getElementById('dpTitle');
    if (title) title.textContent = isAr ? 'اختيار التاريخ' : 'Select Date';
    const sel = document.getElementById('dpSelectedLabel');
    if (sel) sel.textContent = formatDisplayDate(_dpTemp);
    const monthBtn = document.getElementById('dpMonthBtn');
    if (monthBtn) {
      monthBtn.textContent = isAr
        ? `${SY_MONTHS[_dpViewM]} ${_dpViewY}`
        : `${EN_MONTHS[_dpViewM]} ${_dpViewY}`;
    }
    const todayLbl = document.getElementById('dpTodayBtn');
    if (todayLbl) todayLbl.textContent = isAr ? 'اليوم' : 'Today';
    const cancelLbl = document.getElementById('dpCancelBtn');
    if (cancelLbl) cancelLbl.textContent = isAr ? 'إلغاء' : 'Cancel';
    const okLbl = document.getElementById('dpOkBtn');
    if (okLbl) okLbl.textContent = isAr ? 'تم' : 'OK';

    const weekEl = document.getElementById('dpWeekdays');
    if (weekEl) {
      const names = isAr ? AR_WEEK_SHORT : EN_WEEK_SHORT;
      weekEl.innerHTML = names.map(n => `<span>${n}</span>`).join('');
    }

    const first = new Date(_dpViewY, _dpViewM, 1);
    const startDow = first.getDay(); // 0 Sun
    const daysInMonth = new Date(_dpViewY, _dpViewM + 1, 0).getDate();
    const prevDays = new Date(_dpViewY, _dpViewM, 0).getDate();
    const today = todayStr();
    const grid = document.getElementById('dpGrid');
    if (!grid) return;
    const cells = [];
    for (let i = 0; i < startDow; i++) {
      const d = prevDays - startDow + 1 + i;
      cells.push(`<button type="button" class="dp-day muted" disabled>${d}</button>`);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${_dpViewY}-${String(_dpViewM + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const cls = ['dp-day'];
      if (iso === today) cls.push('today');
      if (iso === _dpTemp) cls.push('selected');
      cells.push(`<button type="button" class="${cls.join(' ')}" data-iso="${iso}">${d}</button>`);
    }
    let nextD = 1;
    while (cells.length % 7 !== 0) {
      cells.push(`<button type="button" class="dp-day muted" disabled>${nextD++}</button>`);
    }
    grid.innerHTML = cells.join('');
  }


  function initDatePicker() {
    const btn = document.getElementById('datePickerBtn');
    if (btn) btn.addEventListener('click', openDatePicker);
    document.getElementById('dpCloseBtn')?.addEventListener('click', closeDatePicker);
    document.getElementById('dpCancelBtn')?.addEventListener('click', closeDatePicker);
    document.getElementById('dpPrev')?.addEventListener('click', () => {
      _dpViewM -= 1;
      if (_dpViewM < 0) { _dpViewM = 11; _dpViewY -= 1; }
      renderDatePicker();
    });
    document.getElementById('dpNext')?.addEventListener('click', () => {
      _dpViewM += 1;
      if (_dpViewM > 11) { _dpViewM = 0; _dpViewY += 1; }
      renderDatePicker();
    });
    document.getElementById('dpTodayBtn')?.addEventListener('click', () => {
      _dpTemp = todayStr();
      const p = _dpTemp.split('-').map(Number);
      _dpViewY = p[0]; _dpViewM = p[1] - 1;
      renderDatePicker();
    });
    document.getElementById('dpOkBtn')?.addEventListener('click', () => {
      state.date = _dpTemp || todayStr();
      syncDatePickerUI();
      closeDatePicker();
      if (typeof renderTeacher === 'function') renderTeacher();
      if (typeof updateSticky === 'function') updateSticky();
      if (state.tab === 'honor' && typeof renderHonor === 'function') renderHonor();
      if (state.tab === 'attendance' && typeof renderAttendanceLog === 'function') renderAttendanceLog();
    });
    document.getElementById('dpGrid')?.addEventListener('click', e => {
      const b = e.target.closest('button.dp-day[data-iso]');
      if (!b) return;
      _dpTemp = b.dataset.iso;
      renderDatePicker();
    });
    document.getElementById('datePickerModal')?.addEventListener('click', e => {
      if (e.target.id === 'datePickerModal') closeDatePicker();
    });
  }



  function statusLabel(st) {
    if (st === 'present') return 'حاضر';
    if (st === 'absent') return 'غائب';
    if (st === 'late') return 'حاضر (متأخر)';
    if (st === 'excused') return 'بعذر';
    return 'لم يُحضّر';
  }


  function peekRec(date, sid) {
    const r = db.records[recKey(date, sid)];
    if (!r) return { status: 'none', quiet: false, recite: 0, recitePage: '', read: 0, mushaf: false, seat: false, note: '' };
    return {
      status: r.status || 'none',
      quiet: !!r.quiet,
      recite: Number(r.recite || 0),
      recitePage: String(r.recitePage || '').trim(),
      read: Number(r.read || 0),
      mushaf: !!r.mushaf,
      seat: !!r.seat,
      note: String(r.note || '').trim()
    };
  }


  function cleanWaPhone(raw) {
    let digits = String(raw || '').replace(/[^\d]/g, '');
    if (!digits) return '';
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (digits.length === 10 && digits.startsWith('09')) digits = '963' + digits.slice(1);
    return digits;
  }


  function buildWaHeaderLines() {
    const headerRaw = document.getElementById('waHeaderInput').value
      .split(/\r?\n/)
      .map(x => x.trim())
      .filter(Boolean);
    const lines = [];
    lines.push('🕌 مسجد الكسوة الكبير');
    if (headerRaw.length) {
      headerRaw.forEach(h => lines.push(`🔹 ${h}`));
    }
    lines.push(`📅 التاريخ: ${formatArDate(state.date)}`);
    lines.push(WA_DIVIDER);
    return lines;
  }


  function buildWaReportText() {
    const curH = currentHalaqa();
    const hName = curH ? curH.name : '';
    const teacherName = document.getElementById('waTeacherInput').value.trim();
    const hLabel = teacherName ? `${hName} – ${teacherName}` : hName;
    const lines = buildWaHeaderLines();
    const students = db.students.filter(s => s.halaqaId === state.activeHalaqa);

    if (waState.mode === 'single') {
      const selId = document.getElementById('waStudentSelect').value || waState.studentId;
      const s = students.find(x => x.id === selId) || students[0];
      lines.push('');
      if (!s) {
        lines.push('لا يوجد طلاب في هذه الحلقة حالياً.');
        return lines.join('\n');
      }
      const r = peekRec(state.date, s.id);
      lines.push('📋 تقرير الطالب اليومي:');
      lines.push(`👤 الطالب: ${s.name}`);
      lines.push(`📌 الحالة: ${statusLabel(r.status)}`);
      lines.push(`🤫 الهدوء بالحلقة: ${r.quiet ? 'نعم' : 'لا'}`);
      lines.push(`📖 التسميع: ${r.recite} صفحة${r.recitePage ? ' (' + r.recitePage + ')' : ''}`);
      if (r.note) lines.push(`📝 ملاحظة: ${r.note}`);
      lines.push('');
      lines.push('🤍 جزاكم الله خيرًا على حسن المتابعة');
      return lines.join('\n');
    }

    if (waState.mode === 'supervisor') {
      lines.push('');
      lines.push(`🏫 الحلقة: ${hLabel}`);
      lines.push('📊 تقرير المشرف (النقاط والملاحظات):');
      if (!students.length) {
        lines.push('• لا يوجد طلاب في هذه الحلقة حالياً.');
        return lines.join('\n');
      }
      students.forEach((s, idx) => {
        const r = peekRec(state.date, s.id);
        const pts = calcPoints(r);
        lines.push(`👤 ${idx + 1}. ${s.name}`);
        lines.push(`⭐ النقاط: ${pts} نقطة`);
        if (r.note) lines.push(`📝 ملاحظة: ${r.note}`);
        if (idx < students.length - 1) lines.push('');
      });
      return lines.join('\n');
    }

    // تقرير الأهل / الحلقة بنفس تنسيق الصورة مع إيموجيات واستبدال الجلوس بالمشاركة
    const entries = students.map(s => {
      const r = peekRec(state.date, s.id);
      const pts = calcPoints(r);
      return { s, r, pts };
    });

    lines.push('');
    if (!entries.length) {
      lines.push('• لا يوجد طلاب في هذه الحلقة حالياً.');
    } else {
      entries.forEach((item, idx) => {
        const { s, r, pts } = item;
        lines.push(`${idx + 1}. ${s.name}`);
        lines.push(`  • 📌 الحالة: ${statusLabel(r.status)}`);
        lines.push(`  • 🤫 الهدوء بالحلقة: ${r.quiet ? 'نعم' : 'لا'}`);
        lines.push(`  • 📖 التسميع: ${r.recite} صفحة${r.recitePage ? ' (' + r.recitePage + ')' : ''} | 📚 التلاوة: ${r.read} صفحة`);
        lines.push(`  • 📕 إحضار المصحف: ${r.mushaf ? 'نعم' : 'لا'}`);
        lines.push(`  • 🙋 المشاركة: ${r.seat ? 'نعم' : 'لا'}`);
        lines.push(`  • ⭐ النقاط: ${pts} نقطة`);
        if (r.note) lines.push(`  • ✏️ ملاحظة: ${r.note}`);
        if (idx < entries.length - 1) lines.push('');
      });

      const topStudents = entries
        .filter(x => x.pts > 0)
        .sort((a, b) => b.pts - a.pts);
      lines.push('');
      lines.push('🏆 طلاب متميزون اليوم:');
      if (topStudents.length) {
        topStudents.forEach(x => lines.push(`  • ${x.s.name}: ${x.pts} نقطة`));
      } else {
        lines.push('  • لا يوجد');
      }
      lines.push('');
      lines.push('🤍 جزاكم الله خيرًا على حسن المتابعة');
    }
    return lines.join('\n');
  }


  function refreshWaModalUI() {
    document.getElementById('waModeHalaqa').classList.toggle('active', waState.mode === 'halaqa');
    document.getElementById('waModeSingle').classList.toggle('active', waState.mode === 'single');
    document.getElementById('waModeSupervisor').classList.toggle('active', waState.mode === 'supervisor');
    document.getElementById('waStudentWrap').classList.toggle('hidden', waState.mode !== 'single');
    document.getElementById('waPreview').value = buildWaReportText();
  }


  function openWaModal(mode, studentId) {
    const cfg = loadWaCfg();
    document.getElementById('waHeaderInput').value = cfg.header;
    document.getElementById('waTeacherInput').value = cfg.teacher;
    document.getElementById('waPhoneInput').value = cfg.phone;

    const students = db.students.filter(s => s.halaqaId === state.activeHalaqa);
    const sel = document.getElementById('waStudentSelect');
    sel.innerHTML = students.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');

    waState.mode = mode === 'single' ? 'single' : 'halaqa';
    if (studentId && students.some(s => s.id === studentId)) {
      waState.studentId = studentId;
      sel.value = studentId;
    } else if (students.length) {
      waState.studentId = students[0].id;
      sel.value = students[0].id;
    } else {
      waState.studentId = '';
    }

    refreshWaModalUI();
    document.getElementById('waModal').classList.remove('hidden');
  }


  function copyTextFallback(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
    return ok;
  }


  function initWaReport() {
    const openBtn = document.getElementById('openWaReportBtn');
    const modal = document.getElementById('waModal');
    if (!openBtn || !modal) return;

    openBtn.addEventListener('click', () => openWaModal('halaqa', ''));
    document.getElementById('waCloseBtn').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', e => { if (e.target === modal) modal.classList.add('hidden'); });

    document.getElementById('waModeHalaqa').addEventListener('click', () => {
      waState.mode = 'halaqa';
      refreshWaModalUI();
    });
    document.getElementById('waModeSingle').addEventListener('click', () => {
      waState.mode = 'single';
      refreshWaModalUI();
    });
    document.getElementById('waModeSupervisor').addEventListener('click', () => {
      waState.mode = 'supervisor';
      refreshWaModalUI();
    });
    document.getElementById('waStudentSelect').addEventListener('change', e => {
      waState.studentId = e.target.value;
      refreshWaModalUI();
    });
    document.getElementById('waHeaderInput').addEventListener('input', () => {
      saveWaCfg();
      document.getElementById('waPreview').value = buildWaReportText();
    });
    document.getElementById('waTeacherInput').addEventListener('input', () => {
      saveWaCfg();
      document.getElementById('waPreview').value = buildWaReportText();
    });
    document.getElementById('waPhoneInput').addEventListener('input', saveWaCfg);

    document.getElementById('waCopyBtn').addEventListener('click', async () => {
      const text = document.getElementById('waPreview').value;
      if (!text.trim()) return toast('التقرير فارغ');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
          toast('تم نسخ التقرير');
          return;
        }
      } catch (_) {}
      toast(copyTextFallback(text) ? 'تم نسخ التقرير' : 'تعذر النسخ، حدد النص يدوياً');
    });

    document.getElementById('waSendBtn').addEventListener('click', () => {
      saveWaCfg();
      const text = document.getElementById('waPreview').value;
      if (!text.trim()) return toast('التقرير فارغ');
      const phone = cleanWaPhone(document.getElementById('waPhoneInput').value);
      const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
      if (text.length > 6000) {
        try { navigator.clipboard && navigator.clipboard.writeText(text); } catch (_) {}
        toast('التقرير طويل جداً؛ استخدم «نسخ التقرير» والصقه في واتساب');
      }
      const win = window.open(url, '_blank', 'noopener,noreferrer');
      if (!win) {
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    });
  }


  // --- Attendance & Absence Detailed Log Tab (Read-only over existing db.records & db.students) ---
  function parseRecKey(k) {
    const sep = String(k || '').indexOf('__');
    if (sep !== 10) return null;
    const d = k.slice(0, sep);
    const sid = k.slice(sep + 2);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !sid) return null;
    return { date: d, sid };
  }


  function rangeLabelAr(range) {
    if (range === 'day') return `اليوم المحدد (${state.date})`;
    if (range === 'week') return `آخر 7 أيام حتى ${state.date}`;
    if (range === 'month') return `آخر 30 يوماً حتى ${state.date}`;
    return 'التراكمي الكامل';
  }


  function collectStudentAttendanceLog(range) {
    const students = db.students.filter(s => s.halaqaId === state.activeHalaqa);
    const bySid = {};
    students.forEach(s => {
      bySid[s.id] = {
        student: s,
        present: [],
        absent: [],
        late: [],
        excused: []
      };
    });

    const recordedDates = new Set();
    const recKeys = Object.keys(db.records || {});
    for (const k of recKeys) {
      const parsed = parseRecKey(k);
      if (!parsed) continue;
      const entry = bySid[parsed.sid];
      if (!entry) continue;
      if (!inRange(parsed.date, range)) continue;
      const r = db.records[k];
      if (!r || !r.status || r.status === 'none') continue;
      const item = { date: parsed.date, note: String(r.note || '').trim() };
      if (r.status === 'present') entry.present.push(item);
      else if (r.status === 'absent') entry.absent.push(item);
      else if (r.status === 'late') entry.late.push(item);
      else if (r.status === 'excused') entry.excused.push(item);
      else continue;
      recordedDates.add(parsed.date);
    }

    const sortDesc = (a, b) => (a.date < b.date ? 1 : (a.date > b.date ? -1 : 0));
    const list = students.map(s => {
      const e = bySid[s.id];
      e.present.sort(sortDesc);
      e.absent.sort(sortDesc);
      e.late.sort(sortDesc);
      e.excused.sort(sortDesc);
      e.totalMarked = e.present.length + e.absent.length + e.late.length + e.excused.length;
      return e;
    });

    return { list, daysCount: recordedDates.size };
  }


  function renderAttDateGroupHtml(title, items, cls, emptyText) {
    const body = items.length
      ? `<ul class="attlog-date-list">${items.map(it => `
          <li class="attlog-date-item ${cls}">
            <span class="attlog-date-ar">${esc(formatArDate(it.date))}</span>
            <span class="attlog-date-iso">${esc(it.date)}</span>
            ${it.note ? `<div class="attlog-date-note">ملاحظة: ${esc(it.note)}</div>` : ''}
          </li>`).join('')}</ul>`
      : `<div class="attlog-empty">${esc(emptyText)}</div>`;
    return `
      <div>
        <div class="attlog-group-title ${cls}">
          <span>${esc(title)}</span>
          <span>(${items.length})</span>
        </div>
        ${body}
      </div>
    `;
  }


  function renderAttendanceLog() {
    const titleEl = document.getElementById('attLogTitle');
    if (!titleEl) return;
    const curH = currentHalaqa();
    const rangeSel = document.getElementById('attRangeSelect');
    if (rangeSel && rangeSel.value !== state.attRange) rangeSel.value = state.attRange;

    const { list, daysCount } = collectStudentAttendanceLog(state.attRange);
    titleEl.textContent = `سجل الحضور والغياب: ${curH ? curH.name : ''}`;
    document.getElementById('attLogSub').textContent = `${rangeLabelAr(state.attRange)} • أيام مرصودة: ${daysCount}`;

    let totalPresent = 0, totalAbsent = 0, totalLate = 0, totalExcused = 0;
    list.forEach(e => {
      totalPresent += e.present.length;
      totalAbsent += e.absent.length;
      totalLate += e.late.length;
      totalExcused += e.excused.length;
    });

    document.getElementById('attLogStats').innerHTML = `
      <div class="stat"><b>${list.length}</b><span>طلاب الحلقة</span></div>
      <div class="stat"><b style="color:var(--ok);">${totalPresent}</b><span>إجمالي الحضور</span></div>
      <div class="stat"><b style="color:var(--danger);">${totalAbsent}</b><span>إجمالي الغياب</span></div>
      ${(totalLate > 0 || totalExcused > 0)
        ? `<div class="stat"><b style="color:var(--gold);">${totalLate} / ${totalExcused}</b><span>متأخر / بعذر</span></div>`
        : `<div class="stat"><b>${daysCount}</b><span>أيام مرصودة</span></div>`}
    `;

    const q = (state.attSearch || '').trim().toLowerCase();
    const filtered = q
      ? list.filter(e =>
          e.student.name.toLowerCase().includes(q) ||
          String(e.student.code || '').toLowerCase().includes(q))
      : list;

    const openByDefault = state.attExpandAll !== null ? !!state.attExpandAll : (filtered.length <= 10);
    const box = document.getElementById('attLogList');
    if (!filtered.length) {
      box.innerHTML = `<div class="card" style="text-align:center; color:var(--muted);">${list.length ? 'لا توجد نتائج مطابقة للبحث.' : 'لا يوجد طلاب في هذه الحلقة.'}</div>`;
      return;
    }

    const hName = curH ? curH.name : '';
    box.innerHTML = filtered.map(e => {
      const s = e.student;
      const pct = e.totalMarked ? Math.round(((e.present.length + e.late.length) / e.totalMarked) * 100) : null;
      const pctText = pct === null ? 'لا يوجد رصد' : `الالتزام: ${pct}%`;
      const extraGroups = [
        e.late.length ? renderAttDateGroupHtml('تواريخ التأخر', e.late, 'is-late', '') : '',
        e.excused.length ? renderAttDateGroupHtml('تواريخ العذر', e.excused, 'is-excused', '') : ''
      ].join('');
      return `
        <div class="attlog-card">
          <div class="attlog-head">
            <div>
              <div class="student-name">${esc(s.name)}</div>
              <div class="student-meta">${esc(hName)} • رقم: ${esc(s.code || '-')} • أيام مرصودة: ${e.totalMarked}</div>
            </div>
            <span class="score-badge" style="background:var(--primary-soft); color:var(--primary-dark); border-color:#99d6cb;">${pctText}</span>
          </div>
          <div class="attlog-badges">
            <div class="attlog-badge is-present"><b>${e.present.length}</b><span>حضور</span></div>
            <div class="attlog-badge is-absent"><b>${e.absent.length}</b><span>غياب</span></div>
            <div class="attlog-badge is-late"><b>${e.late.length}</b><span>متأخر</span></div>
            <div class="attlog-badge is-excused"><b>${e.excused.length}</b><span>بعذر</span></div>
          </div>
          <details class="attlog-details" ${openByDefault ? 'open' : ''}>
            <summary>القائمة التفصيلية بالتواريخ (${e.totalMarked})</summary>
            <div class="attlog-groups">
              ${renderAttDateGroupHtml('تواريخ الحضور', e.present, 'is-present', 'لا يوجد سجل حضور في هذه الفترة')}
              ${renderAttDateGroupHtml('تواريخ الغياب', e.absent, 'is-absent', 'لا يوجد سجل غياب في هذه الفترة')}
              ${extraGroups}
            </div>
          </details>
        </div>
      `;
    }).join('');
    syncAttToggleBtn();
  }


  function syncAttToggleBtn() {
    const btn = document.getElementById('attToggleAllBtn');
    if (!btn) return;
    const detailsEls = Array.from(document.querySelectorAll('#attLogList details.attlog-details'));
    btn.classList.remove('is-expanded', 'is-collapsed');
    if (!detailsEls.length) {
      btn.textContent = 'توسيع / طي الكل';
      return;
    }
    const allOpen = detailsEls.every(d => d.open);
    if (allOpen) {
      btn.classList.add('is-expanded');
      btn.textContent = t('expandedToggle');
    } else {
      btn.classList.add('is-collapsed');
      btn.textContent = t('collapsedToggle');
    }
  }


  function initAttendanceLog() {
    const rangeSel = document.getElementById('attRangeSelect');
    const searchEl = document.getElementById('attSearchInput');
    const toggleBtn = document.getElementById('attToggleAllBtn');
    const exportBtn = document.getElementById('attExportCsvBtn');
    if (!rangeSel) return;

    rangeSel.addEventListener('change', e => {
      state.attRange = e.target.value || 'all';
      renderAttendanceLog();
    });
    let attSearchTimer = null;
    searchEl.addEventListener('input', e => {
      state.attSearch = e.target.value;
      clearTimeout(attSearchTimer);
      attSearchTimer = setTimeout(renderAttendanceLog, 120);
    });
    toggleBtn.addEventListener('click', () => {
      const detailsEls = Array.from(document.querySelectorAll('#attLogList details.attlog-details'));
      if (!detailsEls.length) return;
      const anyClosed = detailsEls.some(d => !d.open);
      state.attExpandAll = anyClosed;
      detailsEls.forEach(d => { d.open = anyClosed; });
      syncAttToggleBtn();
    });
    document.getElementById('attLogList').addEventListener('toggle', e => {
      if (e.target && e.target.matches('details.attlog-details')) {
        const detailsEls = Array.from(document.querySelectorAll('#attLogList details.attlog-details'));
        if (detailsEls.every(d => d.open)) state.attExpandAll = true;
        else if (detailsEls.every(d => !d.open)) state.attExpandAll = false;
        else state.attExpandAll = null;
        syncAttToggleBtn();
      }
    }, true);
    exportBtn.addEventListener('click', () => {
      const curH = currentHalaqa();
      const hName = curH ? curH.name : '';
      const { list } = collectStudentAttendanceLog(state.attRange);
      const rows = [[
        'الاسم', 'الرقم', 'الحلقة',
        'عدد الحضور', 'عدد الغياب', 'عدد التأخر', 'عدد الأعذار', 'الأيام المرصودة',
        'تواريخ الحضور', 'تواريخ الغياب', 'تواريخ التأخر', 'تواريخ الأعذار'
      ]];
      list.forEach(e => {
        rows.push([
          e.student.name,
          e.student.code || '',
          hName,
          e.present.length,
          e.absent.length,
          e.late.length,
          e.excused.length,
          e.totalMarked,
          e.present.map(x => x.date).join(' | '),
          e.absent.map(x => x.date).join(' | '),
          e.late.map(x => x.date).join(' | '),
          e.excused.map(x => x.date).join(' | ')
        ]);
      });
      const csv = '\uFEFF' + rows.map(r => r.map(csvSafeCell).join(',')).join('\n');
      downloadBlob(`attendance_log_${hName || 'halaqa'}_${todayStr()}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    });
  }
