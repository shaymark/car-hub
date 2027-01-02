// Headless-Chrome check of the «תזכורת חנייה» tile (/parking/) and its settings card with a mocked AACar bridge.
// usage: node tools/test-parking.js   (PP=path to puppeteer-core; SHOTS=dir to save screenshots)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8807;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
// Mock of the native side (Parking.kt) – just enough state for the page.
function mock() {
  var S = JSON.parse(sessionStorage.getItem('pkMock') || 'null') || { mode: 'lots', lots: [], car: false, perm: true, notif: true, radiusM: 80, fix: { acc: 8, ageS: 2 } }, n = 0;
  window.__calls = [];
  function j() { var x = JSON.stringify(S); sessionStorage.setItem('pkMock', x); return x; }
  function c(name) { window.__calls.push(name); }
  window.AACar = {
    pkState: function () { return j(); },
    pkPark: function (f, note) { c('park'); S.spot = { at: Date.now() - 125000, lat: 32.07, lon: 34.79, acc: 9, floor: f, floorLabel: f, note: note, auto: false, photo: false, askFloor: !f, agoS: 125 }; return j(); },
    pkSetFloor: function (f) { c('floor:' + f); S.spot.floor = f; S.spot.askFloor = false; return j(); },
    pkSetNote: function (v) { c('note'); S.spot.note = v; return j(); },
    pkSetPhoto: function (b) { c('photo'); S.spot.photo = true; S.spot.photoAt = Date.now(); return j(); },
    pkClearPhoto: function () { S.spot.photo = false; return j(); },
    pkPhoto: function () { return ''; },
    pkClear: function () { c('clear'); delete S.spot; return j(); },
    pkSaveLot: function () { c('savelot'); var id = 'l' + (++n); S.lots.push({ id: id, name: 'חניון ' + n, lat: 32.07, lon: 34.79, lastFloor: '' }); if (S.spot) { S.spot.lotId = id; S.spot.lotName = 'חניון ' + n; } return j(); },
    pkRenameLot: function (id, nm) { c('rename'); S.lots.forEach(function (l) { if (l.id === id) l.name = nm; }); return j(); },
    pkDeleteLot: function (id) { c('del'); S.lots = S.lots.filter(function (l) { return l.id !== id; }); return j(); },
    pkSetMode: function (m) { c('mode:' + m); S.mode = m; return j(); },
    pkWalk: function () { c('walk'); }, pkAskNotif: function () {}, pkNotifSettings: function () {},
    dtState: function () { return '{}'; }
  };
}
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const shots = process.env.SHOTS;
  async function open(u, w, h, withBridge) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: h });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    if (withBridge) await p.evaluateOnNewDocument(mock);
    await p.goto('http://localhost:' + PORT + u, { waitUntil: 'load' }); await sleep(300); return p;
  }
  const txt = (p, sel) => p.$eval(sel, e => e.textContent.replace(/[\u200e\u2066-\u2069]/g, ''));   // bidi marks around «-2»
  const shown = (p, sel) => p.$eval(sel, e => getComputedStyle(e).display !== 'none');

  console.log('# browser without the app');
  { const p = await open('/parking/', 800, 480, false);
    ok('explains that it needs the app', /רק בתוך אפליקציית Car Hub/.test(await txt(p, '#msg')));
    ok('«חניתי» disabled', await p.$eval('#parkBtn', e => e.disabled));
    ok('no page errors', p.__e.length === 0, p.__e.join('|')); await p.close(); }

  console.log('# tile flow (car screen 800x480)');
  { const p = await open('/parking/', 800, 480, true);
    ok('park box shown, spot box hidden', await shown(p, '#parkBox') && !(await shown(p, '#spotBox')));
    ok('7 floor buttons (0,-1,-2,-3,-4,+1,אחר)', (await p.$$eval('.floors[data-for=park] .btn', a => a.length)) === 7);
    ok('GPS chip ok', /GPS ±8/.test(await txt(p, '#gps')));
    if (shots) await p.screenshot({ path: shots + '/parking-empty-800x480.png' });
    await p.click('.floors[data-for=park] .btn:nth-child(3)'); // -2
    await p.click('#parkBtn'); await sleep(100);
    ok('spot shown after «חניתי»', await shown(p, '#spotBox'));
    ok('big floor reads קומה -2', /קומה\s*-2/.test(await txt(p, '#floorBig')), await txt(p, '#floorBig'));
    ok('time ago shown', /לפני 2 דק׳/.test(await txt(p, '#ago')), await txt(p, '#ago'));
    ok('«שמור כחניון שלי» offered', await shown(p, '#saveLotBtn'));
    if (shots) await p.screenshot({ path: shots + '/parking-spot-800x480.png' });
    await p.click('#saveLotBtn'); await sleep(100);
    ok('lot saved and listed', (await p.$$eval('.lot', a => a.length)) === 1 && /חניון 1/.test(await txt(p, '#lots')));
    ok('spot now names the lot', /חניון 1/.test(await txt(p, '#lotName')));
    await p.click('.lot .btn'); await sleep(100); // ✏️
    await p.$eval('.lot input', e => { e.value = 'עבודה – עזריאלי'; });
    await p.click('.lot .btn.go'); await sleep(100);
    ok('lot renamed', /עבודה – עזריאלי/.test(await txt(p, '#lots')));
    await p.click('#floorBtn'); await sleep(50);
    await p.click('.floors[data-for=spot] .btn.oth'); await sleep(50);
    ok('«אחר» opens the other-floor panel', await shown(p, '#other'));
    await p.click('#oMinus'); await p.click('#oNum'); await sleep(100);
    ok('other floor -6 chosen', /-6/.test(await txt(p, '#floorBig')), await txt(p, '#floorBig'));
    await p.click('#navBtn');
    await p.click('#ch-navpicker .ch-np-waze');
    ok('נווט calls pkWalk', (await p.evaluate(() => window.__calls)).includes('walk'));
    await p.click('.lot .btn.del'); await sleep(50);
    ok('delete asks to confirm', /בטוח/.test(await txt(p, '.lot .btn.del')));
    await p.click('.lot .btn.del'); await sleep(100);
    ok('lot deleted', (await p.$$eval('.lot', a => a.length)) === 0);
    await p.click('#foundBtn'); await sleep(100);
    ok('«נמצא / מחק» clears the spot', await shown(p, '#parkBox') && !(await shown(p, '#spotBox')));
    ok('no page errors', p.__e.length === 0, p.__e.join('|')); await p.close(); }

  console.log('# notification «אחר» (pick=1) on the phone, portrait');
  { const p = await open('/parking/?pick=1', 412, 880, true);
    await p.evaluate(() => { AACar.pkPark('', ''); window.__aaPk(AACar.pkState()); }); await sleep(100);
    ok('floor question shown', await shown(p, '#askBox') && /באיזו קומה חנית/.test(await txt(p, '#askLbl')));
    ok('«לא נבחרה קומה»', /לא נבחרה קומה/.test(await txt(p, '#floorBig')));
    if (shots) await p.screenshot({ path: shots + '/parking-ask-phone.png' });
    ok('no page errors', p.__e.length === 0, p.__e.join('|')); await p.close(); }

  console.log('# settings card');
  { const p = await open('/settings/', 800, 480, true);
    ok('default mode «רק בחניונים שלי» checked', await p.$eval('#pkSeg .opt[data-pk=lots]', e => e.getAttribute('aria-checked')) === 'true');
    await p.click('#pkSeg .opt[data-pk=all]'); await sleep(50);
    ok('choosing «לשאול בכל חניה» calls pkSetMode(all)', (await p.evaluate(() => window.__calls)).includes('mode:all') &&
      await p.$eval('#pkSeg .opt[data-pk=all]', e => e.getAttribute('aria-checked')) === 'true');
    if (shots) { await p.$eval('#pkCard', e => e.scrollIntoView()); await p.screenshot({ path: shots + '/parking-settings.png' }); }
    ok('no page errors', p.__e.length === 0, p.__e.join('|')); await p.close(); }
  { const p = await open('/settings/', 800, 480, false);
    ok('settings without the app: disabled + note', await p.$eval('#pkSeg .opt', e => e.disabled) && await shown(p, '#pkNoApp'));
    await p.close(); }

  console.log('# home tile');
  { const p = await open('/', 1280, 900, true);
    await p.evaluate(() => AACar.pkPark('-1', ''));
    await p.reload({ waitUntil: 'load' }); await sleep(300);
    ok('home tile shows the floor', /קומה -1 · לפני 2 דק׳/.test(await txt(p, '#pkSub')), await txt(p, '#pkSub'));
    ok('no page errors', p.__e.length === 0, p.__e.join('|')); await p.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED'); process.exit(fail);
})();
