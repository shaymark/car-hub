#!/usr/bin/env python3
"""בודק את נוסחי brachot/data.js מול ספריא (שולחן ערוך או"ח, מהדורת Lemberg 1893 + סידור אשכנז דעת): הנוסח (בלי ניקוד) חייב להופיע במקור.
שימוש: python3 tools/verify-brachot.py  (דורש רשת). משווה עיצורים בלבד; הניקוד נבדק מול הסידור בעין."""
import json, re, subprocess, sys, os
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, '..', 'brachot', 'data.js'), encoding='utf-8').read()
data = json.loads(re.search(r'window\.CarHubBrachotData = (\{.*\});', src, re.S).group(1)) if False else None
# data.js is JS, not JSON: extract with node
data = json.loads(subprocess.run(['node', '-e', "global.window={};require(process.argv[1]);console.log(JSON.stringify(window.CarHubBrachotData))", os.path.join(here, '..', 'brachot', 'data.js')], capture_output=True, text=True).stdout)
def norm(t):
    t = re.sub(r'<[^>]*>', '', t); t = re.sub(r'[\u0591-\u05C7]', '', t); t = t.replace('־', ' ').replace('\u2011', ' ')
    t = re.sub(r'[^\u05D0-\u05EA ]', ' ', t); return re.sub(r'\s+', ' ', t).strip()
def skel(t): return re.sub(r'[יוא]', '', norm(t))   # שלד עיצורי: מתעלם מכתיב מלא/חסר (י, ו) ומאל"ף (חסר/חיסר, טובות/טוֹבוֹת)
def get(u): return json.loads(subprocess.run(['curl', '-s', u], capture_output=True, text=True).stdout)
siddur = ''
d = get('https://www.sefaria.org/api/v3/texts/Siddur_Ashkenaz,_Berachot,_Birkat_Hanehenin,_Blessings_on_Sights_Sounds_and_Smells?version=hebrew')
def flat(x):
    if isinstance(x, list):
        for y in x: yield from flat(y)
    elif isinstance(x, str): yield x
siddur = norm(' '.join(flat(d['versions'][0]['text'])))
bad = 0
for it in data['items']:
    m = re.search(r'Orach_Chayim\.(\d+)\.(\d+)(?:-(\d+))?', it['url'])
    s, a, b = int(m.group(1)), int(m.group(2)), int(m.group(3) or m.group(2))
    t = get('https://www.sefaria.org/api/v3/texts/Shulchan_Arukh,_Orach_Chayim.%d?version=hebrew' % s)['versions'][0]['text']
    sa = norm(' '.join(t[a - 1:b]))
    want = skel(it['verify'])
    ok_mine = want in skel(it['text'])                       # הנוסח המנוקד שלנו = ה-verify
    in_sa = skel(it.get('verifyAlt') or it['verify']) in skel(sa) or want in skel(siddur)   # וה-verify מופיע בשו"ע/בסידור שבספריא
    ans_ok = True
    if it.get('verifyAnswer'): ans_ok = skel(it['verifyAnswer']) in skel(it.get('answer', '')) and skel(it['verifyAnswer']) in skel(sa)
    print(('OK  ' if ok_mine and in_sa and ans_ok else 'FAIL'), it['id'], 'mine=%s source=%s answer=%s' % (ok_mine, in_sa, ans_ok))
    if not (ok_mine and in_sa and ans_ok): bad += 1
sys.exit(1 if bad else 0)
