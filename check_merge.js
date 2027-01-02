// فحص دمج تعديلات جهازين. التشغيل: node check_merge.js
const assert = require('assert');
const src = require('fs').readFileSync(__dirname + '/index.html', 'utf8').replace(/\r\n/g, '\n');
const a = src.indexOf('\n  function mergeRecords(');
const merge = new Function('hasPendingLocal', 'merge3', src.slice(a, src.indexOf('\n  }\n', a) + 4) + 'return mergeRecords;')(false);
const r = (updatedAt, status) => ({ updatedAt, status });
const out = merge({ a: r(2, 'late'), b: r(1, 'present'), d: r(1, 'present') }, { a: r(1, 'absent'), c: r(1, 'present'), d: r(3, 'absent') }, { c: 5 });
assert.strictEqual(out.a.status, 'late');   // الأحدث يفوز
assert.strictEqual(out.d.status, 'absent');
assert.ok(out.b);                           // سجل لم يُرفع لا يضيع
assert.ok(!out.c);                          // المحذوف لا يرجع
console.log('✅ دمج تعديلات جهازين');
