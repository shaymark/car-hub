// 2.27: mirror «סנכרון קול» slider, «🔄 אופקי» toggle, volume controls removed; settings «🔊 קול הקראה».
// usage: node tools/test-v227.js   (puppeteer-core + /usr/bin/google-chrome; SHOT=<dir>)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8827, SHOT = process.env.SHOT;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const BRIDGE = (o) => `
window.__calls = [];
window.__native = ${JSON.stringify(o.native)};
window.__tts = ${JSON.stringify(o.tts || {})};
window.AACar = {
  smState: function () { return JSON.stringify(window.__native); },
  smStart: function () {}, smStop: function () {}, smPause: function () {}, smRect: function () {},
  smTap: function () { window.__calls.push('tap'); }, smKey: function () {}, smControlSettings: function () {},
  smFill: function (b) { window.__calls.push('fill:' + b); }, smFullscreen: function () { return true; },
  smAudio: function (c) { window.__calls.push('audio:' + c); },
  smAvDelay: function (ms) { window.__calls.push('av:' + ms); window.__native.av = ms; },
  smLandscape: function (b) { window.__calls.push('land:' + b); },
  smRotationSettings: function () { window.__calls.push('rotSettings'); },
  ttsVoices: function () { return JSON.stringify(window.__tts); },
  ttsSetVoice: function (n) { window.__calls.push('voice:' + n); },
  ttsSetRate: function (r) { window.__calls.push('rate:' + r); },
  speak: function (t, id) { window.__calls.push('speak:' + t); }, stop: function () {}
};`;
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  async function open(url, o, w = 1280, h = 720) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.setRequestInterception(true);
    p.on('request', r => /^https?:\/\/localhost/.test(r.url()) ? r.continue() : r.abort());
    await p.evaluateOnNewDocument(BRIDGE(o));
    await p.evaluateOnNewDocument(ls => { try { if (sessionStorage.getItem('__i')) return; sessionStorage.setItem('__i', '1'); for (const k in ls) localStorage.setItem(k, ls[k]); } catch (e) {} }, o.ls || {});
    await p.goto(`http://localhost:${PORT}${url}`, { waitUntil: 'load' });
    await sleep(900); return p;
  }
  const calls = p => p.evaluate(() => window.__calls.slice());
  const live = { st: 'live', w: 1080, h: 2340, frames: 30, ctl: true, inCar: true, hidden: false, av: 0, land: false, landPerm: true };

  console.log('# mirror: volume controls removed');
  { const p = await open('/mirror/?sim=stop', { native: live });
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    const left = await p.evaluate(() => ['down', 'up', 'mute'].filter(a => document.querySelector('#rc [data-a="' + a + '"]')).concat(document.getElementById('vol') ? ['vol'] : []));
    ok('no 🔉 / 🔊 / 🔇 / volume % in the mirror controls', left.length === 0, left.join(','));
    ok('play/pause ⏯ kept', await p.$('#rc [data-a="playpause"]') !== null);

    console.log('# mirror: «סנכרון קול»');
    const r = await p.$eval('#avRange', e => [e.min, e.max, e.step, e.value].join(','));
    ok('slider 0..500 step 20, default 0', r === '0,500,20,0', r);
    ok('value label «0 ms»', (await p.$eval('#avVal', e => e.textContent)) === '0 ms');
    await p.click('#avPlus'); await p.click('#avPlus'); await p.click('#avMinus');
    ok('−/+ change by 20 ms and call smAvDelay', (await p.$eval('#avVal', e => e.textContent)) === '20 ms' && (await calls(p)).includes('av:20'), (await calls(p)).join('|'));
    await p.$eval('#avRange', e => { e.value = 500; e.dispatchEvent(new Event('input')); });
    await p.click('#avPlus');
    ok('capped at 500', (await p.$eval('#avVal', e => e.textContent)) === '500 ms');
    const hint = await p.$eval('.avhint', e => e.textContent);
    ok('Hebrew hint under the slider', /הקול מגיע אחרי התמונה/.test(hint) && /הנגיעות/.test(hint));
    ok('stored carhub.mirrorAvDelay=500', (await p.evaluate(() => localStorage.getItem('carhub.mirrorAvDelay'))) === '500');
    await p.evaluate(() => { window.__calls = []; });
    await p.reload({ waitUntil: 'load' }); await sleep(900);
    ok('after reload: 500 shown and sent to the app', (await p.$eval('#avVal', e => e.textContent)) === '500 ms' && (await calls(p)).includes('av:500'));
    if (SHOT) { await p.$eval('#avPanel', e => e.scrollIntoView()); await p.screenshot({ path: path.join(SHOT, 'mirror-av-slider-1280x720.png') }); }

    console.log('# mirror: fullscreen – panel with the auto-hide fabs');
    await p.click('#fsBtn'); await sleep(300);
    const tf = await p.evaluate(() => document.body.classList.contains('truefs'));
    await p.click('#fbox'); await sleep(200);
    const shown = await p.evaluate(() => { const e = document.getElementById('avPanel'), r = e.getBoundingClientRect(); return e.classList.contains('fab-show') && getComputedStyle(e).display !== 'none' && r.bottom <= innerHeight + 1 && r.height > 10; });
    ok(`true fullscreen (${tf}): tap shows the sync panel`, tf && shown);
    if (SHOT) await p.screenshot({ path: path.join(SHOT, 'mirror-av-fullscreen-1280x720.png') });
    await p.click('#avMinus');
    ok('fullscreen: − works', (await p.$eval('#avVal', e => e.textContent)) === '480 ms');
    await sleep(5000);
    ok('fullscreen: panel fades with the fabs after ~4 s', await p.evaluate(() => !document.getElementById('avPanel').classList.contains('fab-show')));

    console.log('# mirror: «🔄 אופקי»');
    const lb = await p.$eval('#landBtn', e => e.textContent.trim());
    ok('toggle in the top bar', /אופקי/.test(lb), lb);
    await p.evaluate(() => { window.__calls = []; });
    await p.evaluate(() => document.getElementById('landBtn').click());
    ok('toggle on → smLandscape(true), stored', (await calls(p)).includes('land:true') && (await p.evaluate(() => localStorage.getItem('carhub.mirrorLandscape'))) === '1', (await calls(p)).join('|'));
    ok('label flips to «אנכי»', /אנכי/.test(await p.$eval('#landBtn', e => e.textContent)));
    await p.close(); }

  console.log('# mirror: no WRITE_SETTINGS permission');
  { const p = await open('/mirror/?sim=stop', { native: Object.assign({}, live, { landPerm: false }) });
    await p.evaluate(() => { window.__calls = []; });
    await p.evaluate(() => document.getElementById('landBtn').click()); await sleep(300);
    const st = await p.$eval('#status', e => e.textContent);
    await sleep(17000);   // polls keep running: the permission page must not be reopened (once per toggle)
    const c = await calls(p);
    ok('asks to allow «הצגה מעל אפליקציות אחרות» and opens it on the phone', /הצגה מעל אפליקציות אחרות/.test(st) && c.filter(x => x === 'rotSettings').length === 1, st + ' | ' + c.join('|'));
    await p.close(); }

  console.log('# mirror: 2.28 car-side rotation fallback');
  { const p = await open('/mirror/?sim=stop', { native: Object.assign({}, live, { landView: false, landRes: '' }) });
    await p.evaluate(() => document.getElementById('landBtn').click()); await sleep(300);
    await p.evaluate(() => { window.__native.land = true; window.__native.landView = true; window.__native.landRes = 'overlay'; }); await sleep(1200);
    let st = await p.$eval('#status', e => e.textContent);
    ok('phone stayed portrait → explains the car rotated the picture', /התמונה ברכב סובבה לרוחב/.test(st) && /עדיין אנכי/.test(st), st);
    await p.evaluate(() => { window.__native.landView = false; }); await sleep(3000);
    st = await p.$eval('#status', e => e.textContent);
    ok('phone did rotate → no fallback notice', !/סובבה לרוחב/.test(st), st);
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  console.log('# settings: «🔊 קול הקראה»');
  { const tts = { ready: true, hebrew: true, engine: 'com.google.android.tts', engineLabel: 'Speech Services by Google',
      engines: [{ name: 'com.google.android.tts', label: 'Speech Services by Google' }, { name: 'com.samsung.SMT', label: 'Samsung TTS' }],
      voices: [{ name: 'he-il-x-hec-local', lang: 'he', quality: 400, network: false, installed: true }, { name: 'he-il-x-hed-network', lang: 'he', quality: 400, network: true, installed: true }], voice: '', rate: 1 };
    const p = await open('/settings/', { native: live, tts });
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    ok('section title', /קול הקראה/.test(await p.$eval('#tvCard .ct b', e => e.textContent)));
    const opts = await p.$$eval('#tvList .vopt', es => es.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
    ok('picker: default + 2 Hebrew voices with online/offline + engine', opts.length === 3 && /ברירת מחדל של הטלפון/.test(opts[0]) && /קול 1/.test(opts[1]) && /אופליין/.test(opts[1]) && /אונליין/.test(opts[2]) && /Google/.test(opts[1]), opts.join(' || '));
    await p.evaluate(() => { window.__calls = []; });
    await p.$$eval('#tvList .vopt', es => es[2].click());
    ok('select voice → ttsSetVoice + stored', (await calls(p)).includes('voice:he-il-x-hed-network') && (await p.evaluate(() => localStorage.getItem('carhub.ttsVoice'))) === 'he-il-x-hed-network');
    await p.click('#tvPlus'); await p.click('#tvPlus');
    ok('speed + → ×1.2, ttsSetRate', (await p.$eval('#tvRateVal', e => e.textContent)) === '×1.2' && (await calls(p)).some(c => /^rate:1\.2/.test(c)), (await calls(p)).join('|'));
    for (let i = 0; i < 8; i++) await p.click('#tvPlus');
    ok('speed capped at ×1.5', (await p.$eval('#tvRateVal', e => e.textContent)) === '×1.5');
    await p.evaluate(() => { window.__calls = []; });
    await p.click('#tvTry');
    ok('«נסה» speaks a Hebrew sample', (await calls(p)).some(c => /^speak:.*[\u0590-\u05FF]/.test(c)), (await calls(p)).join('|'));
    if (SHOT) { await p.$eval('#tvCard', e => e.scrollIntoView()); await p.screenshot({ path: path.join(SHOT, 'settings-tts-voice-1280x720.png') }); }
    // saved voice disappeared
    tts.voices = tts.voices.slice(0, 1);
    const p2 = await open('/settings/', { native: live, tts });
    ok('saved voice gone → back to phone default', (await p2.$eval('#tvState', e => e.textContent)) === 'ברירת מחדל של הטלפון', await p2.$eval('#tvState', e => e.textContent));
    await p2.close(); await p.close(); }
  { const p = await open('/settings/', { native: live, tts: { ready: true, hebrew: false, voices: [], engines: [] } });
    ok('no Hebrew voices → install hint', await p.$eval('#tvNone', e => !e.classList.contains('hidden') && /עברית/.test(e.textContent)));
    await p.close(); }
  await b.close(); srv.close();
  console.log(fail ? '\nFAILED' : '\nALL PASSED'); process.exit(fail);
})();
