// فحص تسجيل الدخول على جهاز جديد (محاكاة بدون Firebase حقيقي). التشغيل: node check_login.js
const src = require('fs').readFileSync(__dirname + '/index.html', 'utf8').replace(/\r\n/g, '\n');
const grab = n => {
  const a = src.search(new RegExp('\\n  (async )?function ' + n + '\\('));
  if (a < 0) throw new Error('الدالة غير موجودة: ' + n);
  return src.slice(a, src.indexOf('\n  }\n', a) + 4);
};
const ADMIN = src.match(/const ADMIN_EMAIL\s*=\s*['"]([^'"]+)/)[1];
const ranks = src.match(/const ROLE_RANK\s*=\s*\{[^}]*\};?/)[0] + '\n';
const code = ranks + ['getUserRole', 'isPrimaryOwner', 'ensureAdminEmailLink', 'resolveLocalUserFromFirebase', 'serverAccess', 'fetchPayload', 'loginRefusalReason', 'cloudPull', 'completeVerifiedFirebaseLogin'].map(grab).join('\n');

async function login({ email, grant, users, tidx = 'h1', local }) {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let syncInFlight = false, applyingRemote = false, hasPendingLocal = false, pushTimer = null, recordsReady = true,
    session = null, saveTimer = null, _access = null, lastPullError = null, lastPullOk = false, signedIn = true, schemaOk = false;
  let db = { users: local || [{ username: 'admin', email: ADMIN, role: 'admin' }], halaqas: [{ id: 'h1' }], records: {} };
  const state = { activeHalaqa: 'h1' }, err = { textContent: '', classList: { remove() {} } };
  const ADMIN_EMAIL = ADMIN, SCOPED_KEY = 's', CLOUD_REV_KEY = 'r', PRIMARY_KEY = 'p', PENDING_CLOUD_SYNC_KEY = 'q', SESSION_KEY = 'k', EXPIRED_KEY = 'e';
  const navigator = { onLine: true }, document = { getElementById: () => err }, L = a => a;
  const fbAuth = { currentUser: { email }, signOut: async () => { signedIn = false; } };
  const emailKey = e => e.split('.').join(','), sanitizeRoom = r => r, validHalaqaId = () => 'h1';
  const syncRequest = async url => {
    await sleep(5);
    if (!signedIn) throw new Error('HTTP 401');
    if (url.includes('/roles/')) return { body: null };
    if (url.includes('/members/')) return { body: grant };
    if (!grant && email !== ADMIN) throw new Error('HTTP 401');
    if (url.includes('/tidx/')) return { body: tidx };
    if (url.includes('/updatedAt')) return { body: 1 };
    if (url.includes('/db/users')) return { body: users.filter(u => u.email === email) };
    if (url.includes('/db/halaqas')) return { body: db.halaqas };
    if (url === 'u.json') return { body: { updatedAt: 1, db: { users, halaqas: db.halaqas, records: {} } } };
    return { body: null };
  };
  const refreshSyncBase = () => sleep(1), loadCloudCfg = () => ({ enabled: true, dbUrl: '', room: 'x' }), cloudEndpoint = () => 'u.json',
    hasCloudAuthReady = () => signedIn, fetchRemoteMeta = async () => ({ updatedAt: 1 }), pullChanges = async () => false,
    normalizeDb = d => d, syncSig = () => ({}), mergeDbs = (l, r) => ({ ...l, users: r.users }), loadSyncBase = () => null,
    readStore = () => null, todayStr = () => '2027-01-01', formatCloudErr = e => e.message, syncSessionWithDb = () => false;
  const noop = () => {};
  const sidOf = k => k.split('|')[1], packRec = v => v;
  const setCloudStatus = noop, toast = noop, syncMembers = noop, syncClock = noop, writeStore = noop, removeStore = noop, pruneToHalaqa = noop,
    renderAll = noop, saveSyncBase = noop, scheduleCloudPush = noop, logError = noop, setAuthLockState = noop, hideVerifyBox = noop, saveNow = noop, recordLogin = noop, enterApp = noop;
  return eval(code + `;(async () => {
    cloudPull(false); // مثل onAuthStateChanged
    const ok = await completeVerifiedFirebaseLogin({ email }, email);
    return { ok, msg: err.textContent, users: db.users, role: session && session.role };
  })()`);
}

const acc = (role, email = role + '@x.com', username = role) => ({ username, email, role, halaqaId: 'h1' });
const all = [acc('admin'), acc('supervisor'), acc('teacher')];
const cases = [
  ['دخول المالك', { email: ADMIN, grant: 'owner', users: all }, r => r.ok && r.role === 'owner'],
  ...['admin', 'supervisor', 'teacher'].map(x => ['دخول ' + x, { email: x + '@x.com', grant: x, users: all }, r => r.ok && r.role === x]),
  ['حساب غير مضاف', { email: 'no@x.com', grant: 'admin', users: all }, r => !r.ok && r.msg.includes('قائمة الحسابات')],
  ['حساب بلا صلاحية', { email: 'no@x.com', grant: null, users: all }, r => !r.ok && r.msg.includes('صلاحية سحابية')],
  ['أستاذ بلا حلقة', { email: 'teacher@x.com', grant: 'teacher', users: all, tidx: null }, r => !r.ok && r.msg.includes('بحلقة')],
  ['بريد حساب آخر لا يتبدل', { email: ADMIN, grant: 'owner', users: [], local: [acc('teacher', 'other@x.com', 'admin')] }, r => r.ok && r.users.some(u => u.email === 'other@x.com' && u.role === 'teacher')]
];
(async () => {
  let failed = 0;
  for (const [name, input, pass] of cases) {
    let good = false, note = '';
    try { const r = await login(input); good = pass(r); note = r.msg; } catch (e) { note = e.message; }
    console.log((good ? '✅ ' : '❌ ') + name + (good ? '' : ' — ' + note));
    if (!good) failed++;
  }
  process.exit(failed ? 1 : 0);
})();
