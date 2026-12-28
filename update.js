(function () {
  const CURRENT_VERSION = '1.9.2';
  const CURRENT_VERSION_CODE = 190200;
  const CURRENT_BUILD_ID = '20261228-1.9.2';

  const ATTEMPT_KEY = 'mosque_upd_attempt_v1';
  const DISMISSED_KEY = 'mosque_upd_dismissed_v1';
  const POLL_INTERVAL_MS = 5 * 60 * 1000;
  const CHECK_COOLDOWN_MS = 45 * 1000;
  const VISIBILITY_COOLDOWN_MS = 60 * 1000;
  const BACKOFF_STEPS = [30000, 60000, 120000, 300000, 900000];

  const isEn = () => document.documentElement.lang === 'en';
  const L = {
    ar: {
      mandatoryTitle: 'تحديث إلزامي',
      mandatoryMsg: 'يتوفر تحديث جديد للتطبيق. يجب التحديث للمتابعة.',
      optionalBanner: (v) => `يتوفر تحديث جديد (${v})`,
      updateNow: 'تحديث الآن',
      later: 'لاحقاً',
      updating: 'جاري التحديث...',
      checking: 'جاري التحقق من التحديثات...',
      upToDate: (v, t) => `أنت على أحدث إصدار (${v})${t ? ' • آخر فحص: ' + t : ''}`,
      offline: 'غير متصل — سيتم الفحص تلقائياً عند عودة الإنترنت',
      checkErr: (e) => `تعذر التحقق الآن (${e})`,
      checkBtn: 'التحقق من التحديثات',
      preparing: 'جاري تجهيز حزمة التحديث...',
      sizeLbl: (s, f) => `حجم التحديث: ${s}${f ? ' • ' + f + ' ملف' : ''}`,
      progressLbl: (d, tot) => `جاري تحميل التحديث (${d}/${tot})...`,
      applyErr: (e) => `فشل تطبيق التحديث: ${e}. يمكنك إعادة المحاولة.`,
      loopWarn: (v) => `أعدنا التحميل لكن الخادم ما زال يعرض النسخة القديمة بدلاً من ${v}. اضغط «مسح الذاكرة المؤقتة وإعادة التحميل» أو حاول بعد قليل.`,
      recoverBtn: 'مسح الذاكرة المؤقتة وإعادة التحميل',
      continueTemp: 'المتابعة مؤقتاً'
    },
    en: {
      mandatoryTitle: 'Mandatory Update',
      mandatoryMsg: 'A new version is available. Please update to continue.',
      optionalBanner: (v) => `New update available (${v})`,
      updateNow: 'Update Now',
      later: 'Later',
      updating: 'Updating...',
      checking: 'Checking for updates...',
      upToDate: (v, t) => `You are on the latest version (${v})${t ? ' • Checked: ' + t : ''}`,
      offline: 'Offline — will check automatically when online',
      checkErr: (e) => `Check failed (${e})`,
      checkBtn: 'Check for Updates',
      preparing: 'Preparing update package...',
      sizeLbl: (s, f) => `Update size: ${s}${f ? ' • ' + f + ' file(s)' : ''}`,
      progressLbl: (d, tot) => `Downloading update (${d}/${tot})...`,
      applyErr: (e) => `Update failed: ${e}. Please retry.`,
      loopWarn: (v) => `Reloaded, but the server is still serving the old version instead of ${v}. Tap "Clear Cache & Reload" or try shortly.`,
      recoverBtn: 'Clear Cache & Reload',
      continueTemp: 'Continue Temporarily'
    }
  };
  const txt = () => (isEn() ? L.en : L.ar);

  try {
    const cleanUrl = new URL(window.location.href);
    if (cleanUrl.searchParams.has('_upd_force')) {
      cleanUrl.searchParams.delete('_upd_force');
      history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
  } catch (_) {}

  let swReg = null;
  let applyingUpdate = false;
  let reloadingForUpdate = false;
  let updatePending = false;
  let pendingMandatory = true;
  let pendingMode = '';
  let pendingInfo = {};
  let checkInFlight = false;
  let lastCheckAt = 0;
  let lastHiddenAt = 0;
  let failCount = 0;
  let backoffTimer = null;
  let loopBlocked = false;

  const formatBytes = (n) => {
    const b = Number(n) || 0;
    if (b < 1024) return b + (isEn() ? ' B' : ' بايت');
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + (isEn() ? ' KB' : ' ك.ب');
    return (b / (1024 * 1024)).toFixed(2) + (isEn() ? ' MB' : ' م.ب');
  };

  function readAttempt() {
    try { return JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null'); } catch (_) { return null; }
  }
  function saveAttempt(obj) {
    try { sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify(obj)); } catch (_) {}
  }
  function clearAttempt() {
    try { sessionStorage.removeItem(ATTEMPT_KEY); } catch (_) {}
  }
  function isReloadLoop(targetVersion, targetBuildId) {
    const a = readAttempt();
    if (!a) return false;
    const recent = (Date.now() - Number(a.at || 0)) < 90 * 1000;
    const sameTarget = (a.targetVersion === targetVersion) && (!targetBuildId || a.buildId === targetBuildId);
    return recent && sameTarget && Number(a.count || 0) >= 2;
  }

  const prevAttempt = readAttempt();
  if (prevAttempt && prevAttempt.targetVersion === CURRENT_VERSION && (!prevAttempt.buildId || prevAttempt.buildId === CURRENT_BUILD_ID)) {
    clearAttempt();
  }

  const el = (id) => document.getElementById(id);

  function setStatusLine(message, isErr) {
    const line = el('updateStatusLine');
    if (!line) return;
    line.textContent = message;
    line.style.color = isErr ? 'var(--danger)' : 'var(--muted)';
  }

  function unlockAppUI() {
    try {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      ['loginView', 'appView'].forEach((id) => {
        const node = el(id);
        if (node) {
          node.removeAttribute('aria-hidden');
          node.style.pointerEvents = '';
        }
      });
    } catch (_) {}
  }

  function hideAllUpdateUI() {
    updatePending = false;
    el('updateLock')?.classList.add('hidden');
    el('updateBanner')?.classList.add('hidden');
    unlockAppUI();
  }

  function showProgress(done, total) {
    const wrap = el('updateLockProgressWrap');
    const bar = el('updateLockProgressBar');
    const sizeEl = el('updateLockSize');
    if (!wrap || !bar) return;
    wrap.classList.remove('hidden');
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 20;
    bar.style.width = pct + '%';
    if (sizeEl && total > 0) sizeEl.textContent = txt().progressLbl(done, total);
  }

  function showUpdateUI(info, mode) {
    const d = txt();
    pendingInfo = Object.assign({}, pendingInfo, info || {});
    if (mode) pendingMode = mode;
    const targetVer = pendingInfo.version || '';
    const targetBuild = pendingInfo.buildId || '';
    const mandatory = pendingInfo.mandatory !== false;

    if (!mandatory) {
      const dismissed = (() => { try { return localStorage.getItem(DISMISSED_KEY); } catch (_) { return ''; } })();
      const key = `${targetVer}|${targetBuild}`;
      if (dismissed && dismissed === key && !info.forceShow) return;
    }

    pendingMandatory = mandatory;
    loopBlocked = !!(targetVer && isReloadLoop(targetVer, targetBuild));

    const lock = el('updateLock');
    const ban = el('updateBanner');
    const errEl = el('updateLockError');
    const recoverBtn = el('forceRecoverUpdateBtn');
    const contBtn = el('dismissLockTemporarilyBtn');
    const b1 = el('applyUpdateBtn');
    const b2 = el('applyUpdateBtn2');

    if (errEl) errEl.classList.add('hidden');
    if (b1) { b1.disabled = false; b1.textContent = d.updateNow; }
    if (b2) { b2.disabled = false; b2.textContent = d.updateNow; }
    if (recoverBtn) { recoverBtn.textContent = d.recoverBtn; recoverBtn.classList.toggle('hidden', !loopBlocked); }
    if (contBtn) { contBtn.textContent = d.continueTemp; contBtn.classList.toggle('hidden', !loopBlocked); }

    if (mandatory) {
      updatePending = !loopBlocked;
      if (ban) ban.classList.add('hidden');
      if (el('updateLockTitle')) el('updateLockTitle').textContent = d.mandatoryTitle;
      if (el('updateLockMsg')) el('updateLockMsg').textContent = loopBlocked ? d.loopWarn(targetVer) : d.mandatoryMsg;

      const verPill = el('updateLockVersion');
      if (verPill) {
        if (targetVer) {
          verPill.textContent = `${CURRENT_VERSION} → ${targetVer}`;
          verPill.classList.remove('hidden');
        } else {
          verPill.classList.add('hidden');
        }
      }

      const notesEl = el('updateLockNotes');
      const notesTxt = isEn() ? (pendingInfo.notesEn || pendingInfo.notesAr) : (pendingInfo.notesAr || pendingInfo.notesEn);
      if (notesEl) {
        if (notesTxt) {
          notesEl.textContent = notesTxt;
          notesEl.classList.remove('hidden');
        } else {
          notesEl.classList.add('hidden');
        }
      }

      const sizeEl = el('updateLockSize');
      if (sizeEl) {
        sizeEl.textContent = (pendingInfo.bytes > 0)
          ? d.sizeLbl(formatBytes(pendingInfo.bytes), pendingInfo.files || 0)
          : (pendingMode === 'waiting-sw' ? '' : d.preparing);
      }

      el('updateLockProgressWrap')?.classList.add('hidden');
      if (lock) lock.classList.remove('hidden');
      if (!loopBlocked) {
        try {
          document.documentElement.style.overflow = 'hidden';
          document.body.style.overflow = 'hidden';
          el('loginView')?.setAttribute('aria-hidden', 'true');
          el('appView')?.setAttribute('aria-hidden', 'true');
          if (el('appView')) el('appView').style.pointerEvents = 'none';
          if (el('loginView')) el('loginView').style.pointerEvents = 'none';
          b2?.focus();
        } catch (_) {}
      }
    } else {
      updatePending = false;
      unlockAppUI();
      if (lock) lock.classList.add('hidden');
      if (el('updateBannerTxt')) el('updateBannerTxt').textContent = d.optionalBanner(targetVer || 'new');
      if (el('dismissUpdateBtn')) el('dismissUpdateBtn').textContent = d.later;
      if (ban) ban.classList.remove('hidden');
    }
  }

  function showApplyError(msg) {
    applyingUpdate = false;
    const d = txt();
    const errEl = el('updateLockError');
    if (errEl) {
      errEl.textContent = d.applyErr(msg);
      errEl.classList.remove('hidden');
    }
    ['applyUpdateBtn', 'applyUpdateBtn2'].forEach((id) => {
      const b = el(id);
      if (b) { b.disabled = false; b.textContent = d.updateNow; }
    });
    el('forceRecoverUpdateBtn')?.classList.remove('hidden');
    if (!pendingMandatory) {
      el('updateBanner')?.classList.add('hidden');
      el('updateLock')?.classList.remove('hidden');
    }
  }

  function recordReloadAttempt() {
    const prev = readAttempt();
    const targetVersion = pendingInfo.version || '';
    const buildId = pendingInfo.buildId || '';
    const count = (prev && prev.targetVersion === targetVersion && (Date.now() - Number(prev.at || 0)) < 90 * 1000)
      ? Number(prev.count || 0) + 1
      : 1;
    saveAttempt({ targetVersion, buildId, at: Date.now(), count });
  }

  function flushAndReload(forceQuery) {
    if (reloadingForUpdate) return;
    reloadingForUpdate = true;
    try { if (typeof window.__mosqueFlushBeforeReload === 'function') window.__mosqueFlushBeforeReload(); } catch (_) {}
    recordReloadAttempt();
    if (forceQuery) {
      const u = new URL(window.location.href);
      u.searchParams.set('_upd_force', String(Date.now()));
      window.location.replace(u.toString());
    } else {
      window.location.reload();
    }
  }

  function sendSwRequest(target, message, timeoutMs) {
    return new Promise((resolve, reject) => {
      if (!target || typeof target.postMessage !== 'function') return reject(new Error('NO_SW_TARGET'));
      const ch = new MessageChannel();
      const tid = setTimeout(() => {
        try { ch.port1.close(); } catch (_) {}
        reject(new Error('TIMEOUT'));
      }, timeoutMs || 15000);
      ch.port1.onmessage = (ev) => {
        clearTimeout(tid);
        resolve(ev.data);
      };
      try {
        target.postMessage(message, [ch.port2]);
      } catch (e) {
        clearTimeout(tid);
        reject(e);
      }
    });
  }

  async function applyUpdate() {
    if (applyingUpdate || reloadingForUpdate) return;
    applyingUpdate = true;
    const d = txt();
    ['applyUpdateBtn', 'applyUpdateBtn2'].forEach((id) => {
      const b = el(id);
      if (b) { b.disabled = true; b.textContent = d.updating; }
    });
    el('updateLockError')?.classList.add('hidden');

    try {
      if (pendingMode === 'staged-cache' && navigator.serviceWorker && navigator.serviceWorker.controller) {
        const res = await sendSwRequest(navigator.serviceWorker.controller, { type: 'APPLY_UPDATE' }, 18000);
        if (!res || !res.ok) throw new Error((res && res.error) || 'APPLY_FAILED');
        flushAndReload(false);
        return;
      }

      if (swReg && swReg.waiting) {
        await new Promise((resolve, reject) => {
          const tid = setTimeout(() => reject(new Error('SW_ACTIVATE_TIMEOUT')), 8000);
          navigator.serviceWorker.addEventListener('controllerchange', () => {
            clearTimeout(tid);
            resolve();
          }, { once: true });
          try {
            swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch (e) {
            clearTimeout(tid);
            reject(e);
          }
        });
        flushAndReload(false);
        return;
      }

      flushAndReload(true);
    } catch (err) {
      showApplyError(String((err && err.message) || err || 'UNKNOWN'));
    }
  }

  async function forcePurgeAndReload() {
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        await sendSwRequest(navigator.serviceWorker.controller, { type: 'PURGE_CACHES' }, 6000).catch(() => {});
      } else if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k.startsWith('mosque-attendance-')).map((k) => caches.delete(k)));
      }
      if (swReg) await swReg.update().catch(() => {});
    } catch (_) {}
    clearAttempt();
    flushAndReload(true);
  }

  async function checkDirectFallback(manual) {
    const res = await fetch(`./version.json?_u=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const remoteCode = Number(data.versionCode || 0);
    const remoteBuild = String(data.buildId || '');
    const newer = remoteCode > CURRENT_VERSION_CODE || (remoteCode === CURRENT_VERSION_CODE && remoteBuild && remoteBuild !== CURRENT_BUILD_ID);
    const nowStr = new Date().toLocaleTimeString(isEn() ? 'en-US' : 'ar-SY', { hour: '2-digit', minute: '2-digit' });
    if (newer) {
      showUpdateUI({
        version: String(data.version || `1.0.0`),
        versionCode: remoteCode,
        buildId: remoteBuild,
        mandatory: data.mandatory !== false || (Number(data.minVersionCode || 0) > CURRENT_VERSION_CODE),
        notesAr: data.notesAr || '',
        notesEn: data.notesEn || '',
        bytes: Number(data.totalSize || 0),
        forceShow: !!manual
      }, 'direct-reload');
      return { ok: true, status: 'update-available' };
    }
    setStatusLine(txt().upToDate(CURRENT_VERSION, nowStr), false);
    if (manual) hideAllUpdateUI();
    return { ok: true, status: 'up-to-date' };
  }

  function scheduleBackoff() {
    clearTimeout(backoffTimer);
    const wait = BACKOFF_STEPS[Math.min(failCount, BACKOFF_STEPS.length - 1)];
    failCount++;
    backoffTimer = setTimeout(() => { triggerCheck(false); }, wait);
  }

  async function triggerCheck(manual) {
    if (!navigator.onLine) {
      setStatusLine(txt().offline, false);
      return;
    }
    const now = Date.now();
    if (checkInFlight) return;
    if (!manual && (now - lastCheckAt) < CHECK_COOLDOWN_MS) return;

    checkInFlight = true;
    lastCheckAt = now;
    if (manual) setStatusLine(txt().checking, false);

    try {
      if (swReg) {
        swReg.update().catch(() => {});
        if (swReg.waiting) {
          showUpdateUI({ version: pendingInfo.version || '', mandatory: true, forceShow: !!manual }, 'waiting-sw');
          failCount = 0;
          return;
        }
      }

      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        const result = await sendSwRequest(navigator.serviceWorker.controller, { type: 'CHECK_UPDATE' }, 30000);
        if (result && result.ok) {
          failCount = 0;
          clearTimeout(backoffTimer);
          const timeStr = new Date().toLocaleTimeString(isEn() ? 'en-US' : 'ar-SY', { hour: '2-digit', minute: '2-digit' });
          if (result.status === 'update-available') {
            showUpdateUI(Object.assign({}, result, { forceShow: !!manual }), 'staged-cache');
          } else {
            hideAllUpdateUI();
            setStatusLine(txt().upToDate(CURRENT_VERSION, timeStr), false);
          }
        } else {
          throw new Error((result && result.error) || 'CHECK_FAILED');
        }
      } else {
        await checkDirectFallback(manual);
        failCount = 0;
        clearTimeout(backoffTimer);
      }
    } catch (err) {
      setStatusLine(txt().checkErr(String((err && err.message) || err || 'ERR')), true);
      if (!manual) scheduleBackoff();
    } finally {
      checkInFlight = false;
    }
  }

  ['applyUpdateBtn', 'applyUpdateBtn2'].forEach((id) => {
    el(id)?.addEventListener('click', applyUpdate);
  });
  el('forceRecoverUpdateBtn')?.addEventListener('click', forcePurgeAndReload);
  el('dismissLockTemporarilyBtn')?.addEventListener('click', () => {
    loopBlocked = false;
    hideAllUpdateUI();
  });
  el('dismissUpdateBtn')?.addEventListener('click', () => {
    try { localStorage.setItem(DISMISSED_KEY, `${pendingInfo.version || ''}|${pendingInfo.buildId || ''}`); } catch (_) {}
    el('updateBanner')?.classList.add('hidden');
  });
  el('manualCheckUpdateBtn')?.addEventListener('click', () => triggerCheck(true));

  document.addEventListener('click', (e) => {
    if (!updatePending || !pendingMandatory || loopBlocked) return;
    const t = e.target;
    if (t && (t.id === 'applyUpdateBtn' || t.id === 'applyUpdateBtn2' || (t.closest && t.closest('#updateLock')))) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  setStatusLine(txt().upToDate(CURRENT_VERSION, ''), false);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      const data = event.data || {};
      if (data.type === 'UPDATE_PROGRESS') {
        showProgress(data.done, data.total);
      } else if (data.type === 'UPDATE_AVAILABLE') {
        showUpdateUI(data, 'staged-cache');
      } else if (data.type === 'UPDATE_CLEARED') {
        hideAllUpdateUI();
      } else if (data.type === 'UPDATE_APPLIED') {
        if (applyingUpdate) flushAndReload(false);
      }
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applyingUpdate) flushAndReload(false);
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          swReg = reg;
          if (reg.waiting) showUpdateUI({ mandatory: true }, 'waiting-sw');
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                showUpdateUI({ mandatory: true }, 'waiting-sw');
              }
            });
          });
          setTimeout(() => triggerCheck(false), 1800);
        })
        .catch(() => {
          setTimeout(() => triggerCheck(false), 1800);
        });
    });
  } else {
    window.addEventListener('load', () => setTimeout(() => triggerCheck(false), 1800));
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      lastHiddenAt = Date.now();
      return;
    }
    if ((Date.now() - lastHiddenAt) >= VISIBILITY_COOLDOWN_MS) triggerCheck(false);
  });
  window.addEventListener('online', () => {
    failCount = 0;
    clearTimeout(backoffTimer);
    triggerCheck(false);
  });
  setInterval(() => {
    if (!document.hidden && navigator.onLine) triggerCheck(false);
  }, POLL_INTERVAL_MS);
})();
