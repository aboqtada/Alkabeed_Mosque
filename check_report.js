// فحص حساب النقاط وتقرير الواتساب. التشغيل: node check_report.js
const src = require('fs').readFileSync(__dirname + '/index.html', 'utf8').replace(/\r\n/g, '\n');
const grab = n => {
  const a = src.search(new RegExp('\\n  function ' + n + '\\('));
  if (a < 0) throw new Error('الدالة غير موجودة: ' + n);
  const line = src.slice(a + 1, src.indexOf('\n', a + 1));
  return line.trimEnd().endsWith('}') ? line : src.slice(a, src.indexOf('\n  }\n', a) + 4);
};
const one = n => src.match(new RegExp('\\n  const ' + n + ' = [^\\n]+'))[0];
const db = { config: { quietPts: 1, recitePts: 2, readPts: 1, mushafPts: 1, seatPts: 1 }, records: {} };
const L = a => a;
eval([one('pageNo'), one('isRedoPage'), 'const recDates = new WeakMap();',
  ...['extractQuranPageNum', 'recordDate', 'countedRecite', 'passedRecite', 'isAttLocked', 'calcPoints', 'statusLabel', 'waResult', 'waStudentLines'].map(grab),
].join('\n').replace(/\bconst (pageNo|isRedoPage|recDates)\b/g, 'var $1'));

const base = { status: 'present', quiet: true, recite: 3, recitePages: ['صفحة 40', 'صفحة 41', 'صفحة 42'], redoPages: ['صفحة 41', 'صفحة 42'], read: 0, mushaf: true, seat: false };
const rec = o => ({ ...base, ...o });
const text = o => waStudentLines('1. طالب', rec(o)).join('\n');
const cases = [
  ['النقاط مع صفحتي إعادة', () => calcPoints(rec()) === 4],
  ['النقاط بدون إعادة', () => calcPoints(rec({ redoPages: [] })) === 8],
  ['إعادة الكل لا تعطي نقاط تسميع', () => calcPoints(rec({ redo: true })) === 2],
  ['صفحة غير محددة لا تُحسب', () => calcPoints(rec({ recite: 5, recitePages: ['صفحة 40'], redoPages: [] })) === 4],
  ['التلاوة والمشاركة تُحسب', () => calcPoints(rec({ read: 2, seat: true })) === 7],
  ['الغائب صفر نقاط', () => calcPoints(rec({ status: 'absent' })) === 0],
  ['التقرير يذكر الإعادة فقط', () => /إعادة: 41، 42/.test(text()) && !/سمع:|سمعها/.test(text())],
  ['صح فقط عند عدم الإعادة', () => /✅/.test(text({ redoPages: [] })) && !/إعادة/.test(text({ redoPages: [] }))],
  ['صح مع الإعادة الجزئية', () => /✅ — 🔁 إعادة/.test(text())],
  ['لا صح عند إعادة الكل', () => !/✅/.test(text({ redo: true }))],
  ['التلاوة بسطر مستقل', () => text().split('\n').some(l => l.trim() === '• 📚 التلاوة: 0 صفحة')],
  ['الغائب تظهر حالته فقط', () => text({ status: 'absent' }).split('\n').length === 2]
];
let failed = 0;
for (const [name, pass] of cases) {
  let good = false, note = '';
  try { good = pass(); } catch (e) { note = ' — ' + e.message; }
  console.log((good ? '✅ ' : '❌ ') + name + note);
  if (!good) failed++;
}
process.exit(failed ? 1 : 0);
