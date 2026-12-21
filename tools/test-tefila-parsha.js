// Headless-Chrome checks for the «תפילת הדרך» and «פרשת השבוע» tiles + the drive-start prayer trigger.
// usage: node tools/test-tefila-parsha.js   (no real network: Hebcal is mocked through request interception)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8805, SHOT = process.env.SHOT || '';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
const HEB = /[\u0591-\u05C7]/;

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });
  let hebcal = null;            // function(url) -> {status, body} | null = network down
  async function open(u, o) {
    o = o || {};
    const p = await b.newPage();
    await p.setViewport({ width: o.w || 1280, height: o.h || 720, deviceScaleFactor: 1 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.setRequestInterception(true);
    p.on('request', r => {
      if (/hebcal\.com/.test(r.url())) {
        const res = hebcal ? hebcal(r.url()) : null;
        if (!res) return r.abort('failed');
        return r.respond({ status: res.status || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res.body) });
      }
      r.continue();
    });
    await p.evaluateOnNewDocument((ls, native, noWeb) => {
      for (const k of Object.keys(ls || {})) { if (ls[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]); }
      window.__spoken = []; window.__stopped = 0;
      if (native) window.AACar = { speak: (t, id) => { window.__spoken.push({ t, id, kind: 'native' }); }, stop: () => { window.__stopped++; } };
      else {
        window.__web = [];
        window.SpeechSynthesisUtterance = function (t) { this.text = t; };
        const ss = { speak: u => { window.__web.push(u); }, cancel: () => { window.__webCancel = (window.__webCancel || 0) + 1; }, getVoices: () => [{ lang: 'he-IL', name: 'he' }] };
        Object.defineProperty(window, 'speechSynthesis', { value: ss, configurable: true });
      }
    }, o.ls || {}, o.native !== false);
    await p.goto(B + u, { waitUntil: 'load' });
    await sleep(o.wait || 350);
    return p;
  }
  const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, name + '.png') }); };
  const txt = (p, sel) => p.$eval(sel, e => e.textContent);

  console.log('# folder «יהדות»: the two tiles live there now');
  { const p = await open('/yahadut/', { ls: { 'carhub.homeTiles': null } });
    ok('no page errors on folder', p.__e.length === 0, p.__e.join('|'));
    ok('tefila sub-tile: square tile with icon + label, links /tefila/', await p.evaluate(() => { const a = document.querySelector('[data-sub="tefila"]'); return a && a.classList.contains('tile') && a.getAttribute('href') === '/tefila/' && a.querySelector('.ic').textContent === '🤲' && a.querySelector('b').textContent === 'תפילת הדרך'; }));
    ok('parsha sub-tile: links /parsha/', await p.evaluate(() => { const a = document.querySelector('[data-sub="parsha"]'); return a && a.getAttribute('href') === '/parsha/' && a.querySelector('.ic').textContent === '📖' && a.querySelector('b').textContent === 'פרשת השבוע'; }));
    ok('sub-tiles are square', await p.evaluate(() => ['tefila', 'parsha'].map(id => { const r = document.querySelector('[data-sub="' + id + '"]').getBoundingClientRect(); return Math.abs(r.width - r.height) < 2; }).every(Boolean)));
    ok('parsha sub-tile subtitle shows the parsha computed offline', await p.evaluate(() => { const s = document.getElementById('psSub').textContent; return s && s !== 'תקציר והקראה' && /[\u05d0-\u05ea]/.test(s); }), await txt(p, '#psSub'));
    await p.close(); }
  { const p = await open('/', { ls: { 'carhub.homeTiles': null } });
    ok('home: no tefila/parsha tiles any more, one judaism folder tile -> /yahadut/', await p.evaluate(() => !document.querySelector('[data-tile="tefila"]') && !document.querySelector('[data-tile="parsha"]') && document.querySelector('[data-tile="judaism"]').getAttribute('href') === '/yahadut/'));
    ok('home grid includes the judaism folder and the newer tiles', await p.evaluate(() => document.querySelectorAll('a.tile').length) === 25);
    await shot(p, 'home-v2.25');
    await p.close(); }
  { const p = await open('/settings/', { ls: { 'carhub.homeTiles': null } });
    ok('settings list has a row for the folder, none for the old two', await p.evaluate(() => !!document.querySelector('.trow[data-tile="judaism"] .sw') && !document.querySelector('.trow[data-tile="tefila"]') && !document.querySelector('.trow[data-tile="parsha"]')));
    await p.evaluate(() => CarHubHomeTiles.setHidden('judaism', true));
    const h = await open('/', {});
    ok('hiding יהדות hides the folder tile on home', await h.evaluate(() => getComputedStyle(document.querySelector('[data-tile="judaism"]')).display === 'none'));
    await h.evaluate(() => CarHubHomeTiles.showAll());
    await h.close(); await p.close(); }

  console.log('# תפילת הדרך page');
  { const p = await open('/tefila/', { ls: { 'carhub.tefila.ret': null } });
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    const text = await txt(p, '#txt');
    ok('full prayer text with nikud is on screen', /יְהִי רָצוֹן/.test(text) && /שֶׁתּוֹלִיכֵנוּ לְשָׁלוֹם/.test(text) && /שׁוֹמֵעַ תְּפִלָּה/.test(text) && HEB.test(text));
    ok('verses after the prayer are shown (מלאכיו, ויעקב הלך, ברכת כהנים)', /מַלְאָכָיו/.test(text) && /וְיַעֲקֹב הָלַךְ/.test(text) && /יְבָרֶכְךָ/.test(text));
    ok('divine name shown as ה׳ (not spelled out)', /ה׳/.test(text));
    ok('source line names Sefaria / Daat and nusach note says אשכנז', /Sefaria/.test(await txt(p, '#src')) && /אשכנז/.test(await txt(p, '#note')));
    ok('page has a big read button', await p.evaluate(() => { const r = document.getElementById('readBtn').getBoundingClientRect(); return r.height > 50 && r.width > 100; }));
    await shot(p, 'tefila-landscape');
    await p.click('#readBtn'); await sleep(100);
    const sp = await p.evaluate(() => window.__spoken);
    ok('read button calls AACar.speak once with id tefila', sp.length === 1 && sp[0].id === 'tefila', JSON.stringify(sp.map(s => s.id)));
    ok('spoken text is cleaned: no nikud, ה׳ -> השם, contains the prayer and the verses', sp[0] && !HEB.test(sp[0].t) && /השם/.test(sp[0].t) && !/ה׳/.test(sp[0].t) && /יהי רצון מלפניך השם אלהינו/.test(sp[0].t) && /ותחזירנו לשלום/.test(sp[0].t) && /מחנה אלהים זה/.test(sp[0].t), sp[0] && sp[0].t.slice(0, 60));
    ok('button shows ■ עצור while reading', /עצור/.test(await txt(p, '#readBtn')));
    await p.click('#readBtn'); await sleep(50);
    ok('second tap stops (AACar.stop) and the label returns', (await p.evaluate(() => window.__stopped)) >= 1 && /הקרא/.test(await txt(p, '#readBtn')));
    await p.click('#readBtn'); await sleep(50);
    await p.evaluate(() => window.__aaTtsEvent('tefila', 'done')); await sleep(50);
    ok('native "done" event resets the button', /הקרא/.test(await txt(p, '#readBtn')));
    await p.click('#retBtn'); await sleep(50);
    ok('"לא חוזר היום" hides ותחזירנו from the screen', await p.evaluate(() => getComputedStyle(document.querySelector('#txt .opt')).display === 'none') && await p.evaluate(() => localStorage.getItem('carhub.tefila.ret')) === '0');
    await p.evaluate(() => { window.__spoken.length = 0; }); await p.click('#readBtn'); await sleep(50);
    ok('...and from the spoken text', !/ותחזירנו/.test((await p.evaluate(() => window.__spoken))[0].t));
    await p.close(); }
  { const p = await open('/tefila/', { ls: { 'carhub.tefila.ret': null } });
    ok('2.30: credit line «קול התפילות: ElevenLabs (elevenlabs.io)» is shown', /קול התפילות: ElevenLabs \(elevenlabs\.io\)/.test(await txt(p, '#ttsCredit')) && await p.evaluate(() => document.getElementById('ttsCredit').getBoundingClientRect().height > 0));
    await p.evaluate(() => { window.__clips = []; window.AACar.playClips = (j, id) => window.__clips.push({ f: JSON.parse(j), id }); window.__spoken.length = 0; });
    await p.click('#readBtn'); await sleep(100);
    const c = await p.evaluate(() => window.__clips);
    ok('2.30: app with playClips plays the recording /tts/v1/<sha1>.mp3 (no TTS)', c.length === 1 && c[0].id === 'tefila' && c[0].f.length === 1 && /^\/tts\/v1\/[0-9a-f]{40}\.mp3$/.test(c[0].f[0]) && (await p.evaluate(() => window.__spoken.length)) === 0, JSON.stringify(c));
    const st = await p.evaluate(async f => (await fetch(f)).status, c[0] && c[0].f[0]);
    ok('2.30: the recording file exists', st === 200, String(st));
    await p.evaluate(() => window.__aaTtsEvent('tefila', 'cliperr')); await sleep(50);
    const sp = await p.evaluate(() => window.__spoken);
    ok('2.30: cliperr -> phone voice reads the same text, button still ■ עצור', sp.length === 1 && sp[0].id === 'tefila' && /יהי רצון/.test(sp[0].t) && /עצור/.test(await txt(p, '#readBtn')));
    await p.close(); }
  { const p = await open('/tefila/', { native: false });
    await p.evaluate(() => { window.__aud = []; window.Audio = function (src) { window.__aud.push(src); this.pause = function () {}; this.play = function () { return Promise.resolve(); }; }; });
    await p.click('#readBtn'); await sleep(100);
    const a = await p.evaluate(() => window.__aud);
    ok('2.30: browser plays the recording with <audio>, no Web Speech', a.length === 1 && /^\/tts\/v1\/[0-9a-f]{40}\.mp3$/.test(a[0]) && (await p.evaluate(() => window.__web.length)) === 0, JSON.stringify(a));
    await p.close(); }
  { const p = await open('/tefila/', { native: false });
    await p.evaluate(() => { window.Audio = function () { this.pause = function () {}; this.play = function () { return Promise.reject(new Error('blocked')); }; }; });
    await p.click('#readBtn'); await sleep(100);
    const w = await p.evaluate(() => window.__web.map(u => ({ t: u.text, lang: u.lang })));
    ok('no native TTS (recording fails to play): Web Speech fallback speaks Hebrew (he-IL), in chunks', w.length >= 2 && w.every(u => u.lang === 'he-IL' && !HEB.test(u.t)), 'chunks=' + w.length);
    await p.evaluate(() => window.__web.forEach(u => u.onend && u.onend())); await sleep(50);
    ok('when all chunks end the button resets', /הקרא/.test(await txt(p, '#readBtn')));
    await p.close(); }
  { const p = await open('/tefila/', { w: 412, h: 800, ls: { 'carhub.tefila.ret': null } });
    ok('portrait phone: no horizontal overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await shot(p, 'tefila-portrait'); await p.close(); }

  console.log('# פרשת השבוע page');
  { const p = await open('/parsha/?date=2026-12-07&offline=1');
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    ok('title = פרשת מקץ (next Shabbat 12 Dec 2026)', /^פרשת מִקֵּץ$/.test(await txt(p, '#ttl')), await txt(p, '#ttl'));
    const dates = await txt(p, '#dates');
    ok('shows the Hebrew + Gregorian date of that Shabbat', /ב׳ בטבת התשפ״ז/.test(dates) && /12\.12\.2026/.test(dates), dates);
    ok('shows the Torah range', /בראשית 41:1–44:17/.test(await txt(p, '#rng')), await txt(p, '#rng'));
    const card = await txt(p, '#cards');
    ok('has a Hebrew summary (פרעה / יוסף)', /פרעה/.test(card) && /יוסף/.test(card) && card.length > 80);
    ok('source says local calculation when offline', /חישוב מקומי/.test(await txt(p, '#src')));
    await shot(p, 'parsha-landscape');
    await p.click('#readBtn'); await sleep(100);
    const sp = await p.evaluate(() => window.__spoken);
    ok('read button calls AACar.speak with id parsha; text starts "פרשת מקץ" and has the summary, no nikud', sp.length === 1 && sp[0].id === 'parsha' && /^פרשת מקץ\./.test(sp[0].t) && /פרעה/.test(sp[0].t) && !HEB.test(sp[0].t), sp[0] && sp[0].t.slice(0, 50));
    ok('button shows ■ עצור', /עצור/.test(await txt(p, '#readBtn')));
    await p.click('#readBtn'); await sleep(50);
    ok('tap again stops speech', (await p.evaluate(() => window.__stopped)) >= 1 && /הקרא/.test(await txt(p, '#readBtn')));
    await p.click('#nextBtn'); await sleep(80);
    ok('next Shabbat button -> ויגש', /ויגש|וַיִּגַּשׁ/.test(await txt(p, '#ttl')) && /19\.12\.2026/.test(await txt(p, '#dates')));
    await p.click('#nowBtn'); await sleep(80);
    ok('"השבת הקרובה" returns to מקץ', /מִקֵּץ/.test(await txt(p, '#ttl')));
    await p.close(); }
  { const p = await open('/parsha/?date=2026-12-12&offline=1');
    ok('on Shabbat itself it shows today\'s parsha with a "היום שבת" label', /מִקֵּץ/.test(await txt(p, '#ttl')) && /היום שבת/.test(await txt(p, '#kick')));
    await p.close(); }
  { const p = await open('/parsha/?date=2026-09-05&offline=1');
    const rd = await txt(p, '#ttl');
    ok('combined parsha 5 Sep 2026: נצבים־וילך with both summaries', /נִצָּבִים־וַיֵּלֶךְ/.test(rd) && (await p.evaluate(() => document.querySelectorAll('#cards .card').length)) === 2, rd);
    ok('combined: spoken text reads both parts', await (async () => { await p.click('#readBtn'); await sleep(60); const t = (await p.evaluate(() => window.__spoken))[0].t; return /נצבים/.test(t) && /וילך/.test(t); })());
    await p.close(); }
  { const p = await open('/parsha/?date=2026-04-01&offline=1');
    ok('Shabbat Chol HaMoed Pesach: holiday card, no regular parsha, next parsha shown', /חול המועד פסח/.test(await txt(p, '#ttl')) && /שמיני|שְּׁמִינִי/.test(await txt(p, '#cards')));
    await p.close(); }
  { const p = await open('/parsha/?date=2026-06-15&offline=1');   // Israel: Shabbat 20 Jun = חקת (abroad still קרח)
    ok('Israel schedule: Shabbat 20 Jun 2026 = חקת', /חֻקַּת/.test(await txt(p, '#ttl')), await txt(p, '#ttl'));
    await p.close(); }

  console.log('# פרשת השבוע – Hebcal online / cache / offline');
  const item = (code, he) => ({ items: [{ date: '2026-12-12', hdate: '2 Tevet 5787', name: { en: 'x', he }, type: 'shabbat', parshaNum: code, summary: 'Genesis 41:1-44:17' }] });
  { hebcal = u => { hebcal.urls.push(u); return { body: item(10, 'מִקֵּץ') }; }; hebcal.urls = [];
    const p = await open('/parsha/?date=2026-12-07', { wait: 600 });
    ok('online: asks Hebcal leyning API with i=on (Israel) for that Shabbat', hebcal.urls.length >= 1 && /leyning\?cfg=json&i=on&start=2026-12-12&end=2026-12-12/.test(hebcal.urls[0]), hebcal.urls[0]);
    ok('online: source label is Hebcal', /Hebcal/.test(await txt(p, '#src')) && !/חישוב מקומי/.test(await txt(p, '#src')));
    ok('online: result cached in localStorage', await p.evaluate(() => { const c = JSON.parse(localStorage.getItem('carhub.parsha.v1') || '{}'); return c['2026-12-12'] && c['2026-12-12'].code === '10'; }));
    await p.close(); }
  { hebcal = null;   // network down, cache from the previous run (same origin storage is per-browser-context; seed it explicitly)
    const seed = JSON.stringify({ '2026-12-12': { kind: 'parsha', code: '10', nameHe: 'מִקֵּץ', hdate: '2 Tevet 5787' } });
    const p = await open('/parsha/?date=2026-12-07', { ls: { 'carhub.parsha.v1': seed }, wait: 600 });
    ok('offline + cache: shows cached Hebcal result', /מִקֵּץ/.test(await txt(p, '#ttl')) && /נשמר במכשיר/.test(await txt(p, '#src')), await txt(p, '#src'));
    await p.close(); }
  { hebcal = null;
    const p = await open('/parsha/?date=2026-12-07', { ls: { 'carhub.parsha.v1': null }, wait: 600 });
    ok('offline, no cache: falls back to local calculation, still מקץ', /מִקֵּץ/.test(await txt(p, '#ttl')) && /חישוב מקומי/.test(await txt(p, '#src')));
    await p.close(); }
  { hebcal = () => ({ body: item(11, 'וַיִּגַּשׁ') });   // online disagrees with the local calc -> trust Hebcal
    const p = await open('/parsha/?date=2026-12-07', { ls: { 'carhub.parsha.v1': null }, wait: 600 });
    ok('online answer wins over local calc if they differ', /וַיִּגַּשׁ/.test(await txt(p, '#ttl')) && (await p.evaluate(() => window.__parsha.cur().mismatch)) === true);
    await p.close(); }
  { hebcal = () => ({ status: 500, body: {} });
    const p = await open('/parsha/?date=2026-12-07', { ls: { 'carhub.parsha.v1': null }, wait: 600 });
    ok('Hebcal HTTP 500: falls back quietly to local calculation', /מִקֵּץ/.test(await txt(p, '#ttl')) && p.__e.length === 0);
    await p.close(); }
  { hebcal = () => ({ body: { items: [{ date: '2026-04-04', hdate: '17 Nisan 5786', name: { en: 'Pesach Shabbat Chol ha-Moed', he: 'שַׁבַּת חֹל הַמּוֹעֵד פֶּסַח' }, type: 'holiday' }] } });
    const p = await open('/parsha/?date=2026-04-01', { ls: { 'carhub.parsha.v1': null }, wait: 600 });
    ok('online holiday Shabbat shows Hebcal\'s holiday name', /שַׁבַּת חֹל הַמּוֹעֵד פֶּסַח/.test(await txt(p, '#ttl')));
    await p.close(); }
  hebcal = null;

  console.log('# drive-start prayer trigger (default OFF)');
  const fix = (p, kmh) => p.evaluate(k => { window.dispatchEvent(new CustomEvent('carlocation', { detail: { lat: 31.6, lon: 34.56, speed: k / 3.6, acc: 5, time: Date.now() + Math.random(), src: 'car' } })); }, kmh);
  const spokenN = p => p.evaluate(() => window.__spoken.length);
  const setState = (p, s) => p.evaluate(s => localStorage.setItem('carhub.tefilaAuto.state', JSON.stringify(s)), s);
  { const p = await open('/', { ls: { 'carhub.tefilaAuto': null, 'carhub.tefilaAuto.state': null } });
    ok('default mode is off', await p.evaluate(() => CarHubDrivePrayer.mode()) === 'off');
    for (const k of [0, 0, 20, 30, 40]) await fix(p, k);
    await sleep(150);
    ok('mode off: driving off never speaks', await spokenN(p) === 0);
    await p.close(); }
  { const p = await open('/', { ls: { 'carhub.tefilaAuto': 'drive', 'carhub.tefilaAuto.state': null } });
    await fix(p, 0); await fix(p, 0); await fix(p, 25);
    await sleep(100); ok('one fast fix is not enough (GPS noise guard)', await spokenN(p) === 0);
    await fix(p, 26); await sleep(300);
    ok('stopped then 2 fixes > 10 km/h: speaks once', await spokenN(p) === 1);
    const sp = await p.evaluate(() => window.__spoken[0]);
    ok('uses AACar.speak with the prayer only (no verses), cleaned', sp.id === 'tefila-auto' && /יהי רצון מלפניך השם/.test(sp.t) && !/מחנה אלהים/.test(sp.t) && !HEB.test(sp.t));
    ok('a banner with a stop button is shown', await p.evaluate(() => !!document.querySelector('#dpBanner button')));
    for (const k of [35, 50, 60, 70]) await fix(p, k);
    await sleep(100); ok('continuing the drive does not repeat it', await spokenN(p) === 1);
    // traffic light: 40 s stop, then off again -> no repeat
    await fix(p, 0); await fix(p, 0); await fix(p, 30); await fix(p, 30); await sleep(100);
    ok('short stop (red light) then moving: no repeat', await spokenN(p) === 1);
    await p.click('#dpBanner button'); await sleep(50);
    ok('banner stop button calls AACar.stop and removes the banner', (await p.evaluate(() => window.__stopped)) >= 1 && await p.evaluate(() => !document.getElementById('dpBanner')));
    // parked for 3+ min -> next departure is a new drive
    await setState(p, { lastSeen: Date.now() - 1000, stillSince: Date.now() - 4 * 60000, armed: 0, day: '2000-1-1' });
    await fix(p, 0); await fix(p, 20); await fix(p, 20); await sleep(300);
    ok('parked 4 minutes then driving: speaks again (mode drive)', await spokenN(p) === 2);
    await p.close(); }
  { const p = await open('/', { ls: { 'carhub.tefilaAuto': 'drive', 'carhub.tefilaAuto.state': null } });
    for (const k of [50, 55, 60, 65]) await fix(p, k);
    await sleep(150);
    ok('app opened while already driving (no stop seen): silent', await spokenN(p) === 0);
    await p.close(); }
  { const p = await open('/', { ls: { 'carhub.tefilaAuto': 'day', 'carhub.tefilaAuto.state': null } });
    await fix(p, 0); await fix(p, 22); await fix(p, 22); await sleep(300);
    ok('mode day: first drive of the day speaks', await spokenN(p) === 1);
    await p.evaluate(() => window.__aaTtsEvent('tefila-auto', 'done'));   // first reading finished
    await setState(p, { lastSeen: Date.now() - 1000, stillSince: Date.now() - 5 * 60000, armed: 1, day: await p.evaluate(() => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }), lastSpoken: Date.now() - 3600000 });
    await fix(p, 0); await fix(p, 22); await fix(p, 22); await sleep(300);
    ok('mode day: a second drive the same day is silent', await spokenN(p) === 1);
    await setState(p, { lastSeen: Date.now() - 1000, stillSince: Date.now() - 5 * 60000, armed: 1, day: '2000-1-1' });
    await fix(p, 0); await fix(p, 22); await fix(p, 22); await sleep(300);
    ok('mode day: next calendar day speaks again', await spokenN(p) === 2);
    await p.close(); }
  { const p = await open('/poi/', { ls: { 'carhub.tefilaAuto': 'drive', 'carhub.tefilaAuto.state': null } });
    await fix(p, 0); await fix(p, 20); await fix(p, 20); await sleep(400);
    ok('also works from another page (POI) that receives carlocation', await spokenN(p) === 1);
    await p.close(); }
  { const p = await open('/settings/', { ls: { 'carhub.tefilaAuto': null } });
    ok('settings: auto-prayer card shows "כבויה"', /כבויה/.test(await txt(p, '#tfState')));
    await p.click('#tfSeg [data-mode="day"]'); await sleep(50);
    ok('settings: choosing "פעם ביום" stores day', await p.evaluate(() => localStorage.getItem('carhub.tefilaAuto')) === 'day' && /פעם ביום/.test(await txt(p, '#tfState')));
    await p.click('#tfSeg [data-mode="drive"]'); await sleep(50);
    ok('settings: choosing "בתחילת כל נסיעה" stores drive', await p.evaluate(() => localStorage.getItem('carhub.tefilaAuto')) === 'drive');
    await shot(p, 'settings-auto');
    await p.click('#tfSeg [data-mode="off"]'); await sleep(50);
    ok('settings: back to off', await p.evaluate(() => localStorage.getItem('carhub.tefilaAuto')) === 'off');
    ok('no page errors in settings', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  await b.close(); srv.close();
  console.log(fail ? '\nFAILED' : '\nALL PASSED'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
