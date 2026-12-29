#!/usr/bin/env python3
"""شغّله قبل كل رفع:  python release.py "وصف التعديل" """
import base64, datetime, hashlib, json, os, re, sys, zipfile
os.chdir(os.path.dirname(os.path.abspath(__file__)))
FILES = ['index.html', 'sw.js', 'manifest.json', 'cloud-config.json', 'version.json']
read = lambda f: open(f, encoding='utf-8', newline='').read()
def write(f, s):
    open(f, 'w', encoding='utf-8', newline='').write(s)

args = [a for a in sys.argv[1:] if a != '--mandatory']
must = True  # كل الإصدارات إلزامية
if len(sys.argv) == 1:  # تشغيل بدون أوامر (من الجوال): اسأل
    args = [input('وصف التعديل: ').strip() or 'تحسينات وإصلاحات']
d = json.loads(read('version.json'))
old, code, build = d['version'], d['versionCode'], d['buildId']
p = old.split('.'); p[-1] = str(int(p[-1]) + 1); new = '.'.join(p)
new_build = f"{datetime.date.today():%Y%m%d}-{new}"
for f in FILES:
    s = read(f).replace(build, new_build)
    s = re.sub(rf'(?<![\d.]){re.escape(old)}(?![\d.])', new, s)
    s = re.sub(r'("appVersion"\s*:\s*")[^"]+(")', rf'\g<1>{new}\2', s)
    s = re.sub(r'("version_name"\s*:\s*")[^"]+(")', rf'\g<1>{new}\2', s)
    s = re.sub(r'(<meta name="app-version" content=")[^"]+(")', rf'\g<1>{new}\2', s)
    write(f, re.sub(rf'\b{code}\b', str(code + 100), s))

# CSP: لا يعمل إلا كود index.html الأصلي، فأي كود محقون يرفضه المتصفح
html = read('index.html')
hashes = ' '.join("'sha256-%s'" % base64.b64encode(hashlib.sha256(m.replace('\r\n', '\n').encode()).digest()).decode()
                  for m in re.findall(r'<script>(.*?)</script>', html, re.S))
html, n = re.subn(r"script-src [^;]*;", f"script-src 'self' https://www.gstatic.com {hashes};", html, count=1)
assert n == 1, 'لم أجد script-src في index.html'
write('index.html', html)

d = json.loads(read('version.json'))
note = args[0] if args else 'تحسينات وإصلاحات'
if must:  # يبقى إلزامياً على من لم يثبّته حتى لو صدر بعده تحديث اختياري
    d['minVersionCode'] = d['versionCode']
d.update(mandatory=must, notesAr=f'{new}: {note}',
         notesEn=f'{new}: {args[1] if len(args) > 1 else "improvements and fixes"}')
for name in d['assets']:
    b = open(name, 'rb').read()
    d['assets'][name] = {'sha256': hashlib.sha256(b).hexdigest(), 'size': len(b)}
d['totalSize'] = sum(a['size'] for a in d['assets'].values())
write('version.json', json.dumps(d, ensure_ascii=False, indent=2))
out = f"../mosque-app-v{new.replace('.', '_')}.zip"
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    extra = [x for x in ['database.rules.json', 'icon-192.png', 'icon-512.png'] if os.path.exists(x)]
    for f in FILES + ['release.py'] + extra:
        z.write(f)
print('جاهز:', new, out)
