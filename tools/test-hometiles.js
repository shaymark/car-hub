// Headless-Chrome check: home tile visibility follows /common/hometiles.js (hidden ids in carhub.homeTiles).
// usage: node tools/test-hometiles.js
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8803;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,900'] });

  async function open(u, opts) {
    const p = await b.newPage();
    await p.evaluateOnNewDocument(() => localStorage.setItem('carhub.analytics','0'));
    await p.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    // Only touch localStorage when the test asked: a new page shares origin storage
    // with already-open windows, so a default clear would wipe their setting.
    if (opts && Object.prototype.hasOwnProperty.call(opts, 'ls')) {
      await p.evaluateOnNewDocument(ls => {
        for (const k of Object.keys(ls)) {
          if (ls[k] == null) localStorage.removeItem(k);
          else localStorage.setItem(k, ls[k]);
        }
      }, opts.ls);
    }
    await p.goto(B + u, { waitUntil: 'load' });
    await sleep(400);
    return p;
  }
  const vis = (p, id) => p.evaluate(id => {
    const e = document.querySelector('[data-tile="' + id + '"]');
    if (!e) return false;
    if (e.classList.contains('hid')) return false;
    const c = getComputedStyle(e);
    return c.display !== 'none' && c.visibility !== 'hidden';
  }, id);
  const hidden = p => p.evaluate(() => window.CarHubHomeTiles.hidden());

  console.log('# module defaults and storage');
  { const p = await open('/settings/', { ls: { 'carhub.homeTiles': null } });
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    ok('default: no hidden tiles', (await hidden(p)).length === 0);
    ok('default: settings is not hidden', await p.evaluate(() => CarHubHomeTiles.isHidden('settings') === false));
    await p.evaluate(() => { CarHubHomeTiles.setHidden('settings', true); });
    ok('setHidden(settings) is ignored', (await hidden(p)).length === 0);
    await p.evaluate(() => { CarHubHomeTiles.setHidden('youtube', true); CarHubHomeTiles.setHidden('spy', true); });
    const h = await hidden(p);
    ok('setHidden youtube+spy stores those two', h.slice().sort().join(',') === 'spy,youtube', JSON.stringify(h));
    ok('stored as a JSON array of hidden ids', await p.evaluate(() => localStorage.getItem('carhub.homeTiles') === JSON.stringify(CarHubHomeTiles.hidden())));
    await p.evaluate(() => CarHubHomeTiles.showAll());
    ok('showAll clears the list', (await hidden(p)).length === 0 && await p.evaluate(() => localStorage.getItem('carhub.homeTiles') === '[]'));
    await p.close();
  }
  { const p = await open('/settings/', { ls: { 'carhub.homeTiles': 'not-json' } });
    ok('garbage value falls back to all visible', (await hidden(p)).length === 0);
    await p.close();
  }
  { const p = await open('/settings/', { ls: { 'carhub.homeTiles': '{"h":["youtube","settings","youtube"]}' } });
    const h = await hidden(p);
    ok('{h:[...]} form is accepted; settings and dupes stripped', h.join(',') === 'youtube', JSON.stringify(h));
    await p.close();
  }

  console.log('# home page applies the setting');
  { const p = await open('/', { ls: { 'carhub.homeTiles': JSON.stringify(['youtube', 'spy', '2048']) } });
    ok('home: youtube hidden', (await vis(p, 'youtube')) === false);
    ok('home: spy hidden', (await vis(p, 'spy')) === false);
    ok('home: 2048 hidden', (await vis(p, '2048')) === false);
    ok('home: settings still visible', (await vis(p, 'settings')) === true);
    ok('home: weather still visible', (await vis(p, 'weather')) === true);
    const n = await p.evaluate(() => [...document.querySelectorAll('a.tile')].filter(e => getComputedStyle(e).display !== 'none').length);
    ok('home: 23 of 26 tiles visible (26-3)', n === 23, 'visible=' + n);
    ok('no page errors on home', p.__e.length === 0, p.__e.join('|'));
    await p.close();
  }
  { const p = await open('/', { ls: { 'carhub.homeTiles': null } });
    ok('home default: all 26 tiles visible', await p.evaluate(() => [...document.querySelectorAll('a.tile')].filter(e => getComputedStyle(e).display !== 'none').length) === 26);
    await p.close();
  }

  console.log('# settings UI');
  const st = await open('/settings/', { ls: { 'carhub.homeTiles': null } });
  ok('speed lock section still present', await st.$('#slCard') && await st.$('#slSw'));
  ok('26 rows in the tile list (catalog)', await st.evaluate(() => document.querySelectorAll('#htList .trow').length) === 26);
  ok('settings row is locked and has no working switch', await st.evaluate(() => {
    const r = document.querySelector('.trow[data-tile="settings"]');
    return r && r.classList.contains('lock') && /תמיד/.test(r.textContent) && !r.querySelector('.sw');
  }));
  ok('note says settings always stays visible', await st.evaluate(() => /הגדרות/.test(document.querySelector('#htCard .note').textContent) && /תמיד/.test(document.querySelector('#htCard .note').textContent)));
  ok('הצג הכל is disabled when everything is shown', await st.evaluate(() => document.getElementById('htAll').disabled === true));
  ok('state says הכול מוצג', await st.$eval('#htState', e => e.textContent) === 'הכול מוצג');

  await st.click('.trow[data-tile="youtube"] .sw'); await sleep(80);
  await st.click('.trow[data-tile="spy"] .sw'); await sleep(80);
  const after = await st.evaluate(() => ({ h: window.__st.hidden().slice().sort(), yt: document.querySelector('.trow[data-tile="youtube"] .sw').classList.contains('on'), state: document.getElementById('htState').textContent, allOff: document.getElementById('htAll').disabled, ls: localStorage.getItem('carhub.homeTiles') }));
  ok('toggling two switches hides them and updates the label', after.h.join(',') === 'spy,youtube' && after.yt === false && /23 מתוך 25/.test(after.state) && after.allOff === false, JSON.stringify(after));

  await st.screenshot({ path: '/workspace/carhub-tiles-settings.png', fullPage: true });

  await st.click('#htAll'); await sleep(80);
  ok('הצג הכל restores every tile', await st.evaluate(() => window.__st.hidden().length === 0 && document.getElementById('htAll').disabled && document.getElementById('htState').textContent === 'הכול מוצג' && document.querySelector('.trow[data-tile="youtube"] .sw').classList.contains('on')));
  ok('speed lock still works after tile clicks', await st.evaluate(() => window.__st.on() === true && document.getElementById('dlg').classList.contains('hidden')));
  ok('no page errors on settings', st.__e.length === 0, st.__e.join('|'));

  // hide again for the home screenshot + cross-window
  await st.click('.trow[data-tile="youtube"] .sw');
  await st.click('.trow[data-tile="spy"] .sw');
  await st.click('.trow[data-tile="sushi"] .sw');
  await st.click('.trow[data-tile="road"] .sw');
  await sleep(200);

  console.log('# live sync to an open home window');
  const home = await open('/');  // inherit LS from the settings page (same origin)
  // home opened after those hides in another page — need shared origin LS.
  // New page may have started with evaluateOnNewDocument clearing LS. Reload after setting from st.
  const stored = await st.evaluate(() => localStorage.getItem('carhub.homeTiles'));
  await home.evaluate(v => { localStorage.setItem('carhub.homeTiles', v); }, stored);
  // trigger check via visibility or wait for 1s poll, but also call apply after storage event - setItem on same page doesn't fire storage. Wait for interval or apply directly after a Broadcast? Easier: reload home with the value.
  await home.reload({ waitUntil: 'load' }); await sleep(400);
  ok('home after hide: youtube/spy/sushi/road gone, settings stays',
    (await vis(home, 'youtube')) === false && (await vis(home, 'spy')) === false &&
    (await vis(home, 'sushi')) === false && (await vis(home, 'road')) === false &&
    (await vis(home, 'settings')) === true && (await vis(home, 'poi')) === true);
  await home.screenshot({ path: '/workspace/carhub-home-filtered.png', fullPage: true });

  // cross-window BroadcastChannel: showAll in settings, open home should follow within 1.3s
  const home2 = await open('/', { ls: { 'carhub.homeTiles': stored } });
  ok('second home window starts filtered', (await vis(home2, 'youtube')) === false);
  await st.evaluate(() => document.getElementById('htAll').click()); await sleep(1300);
  ok('cross-window: הצג הכל in settings shows tiles on an open home window', (await vis(home2, 'youtube')) === true && (await vis(home2, 'spy')) === true, JSON.stringify(await hidden(home2)));

  // a future tile (not in the hidden list) stays visible
  ok('unknown new tile id is not hidden', await home2.evaluate(() => CarHubHomeTiles.isHidden('brand-new-tile') === false));

  await st.close(); await home.close(); await home2.close();
  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(1); });
