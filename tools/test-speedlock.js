// Headless-Chrome check: every speed-locked page follows the shared «נעילת נסיעה» setting (/common/speedlock.js).
// usage: node tools/test-speedlock.js   (needs puppeteer-core + /usr/bin/google-chrome; serves the repo on :8799)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8799;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
const PAGES = {
  youtube: { url: '/youtube/', locked: p => p.evaluate(() => window.__yt.state().locked), body: true },
  media: { url: '/media/', locked: p => p.evaluate(() => window.__media.lock()), body: true },
  mirror: { url: '/mirror/', locked: p => p.evaluate(() => window.__mr.state().locked), body: true },
};
const setLS = (p, v) => p.evaluate(v => { if (v == null) localStorage.removeItem('carhub.speedLock'); else localStorage.setItem('carhub.speedLock', v); }, v);
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core').launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });
  async function open(u) { const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 }); p.__e = []; p.on('pageerror', e => p.__e.push(String(e))); await p.goto(B + u, { waitUntil: 'load' }); await sleep(500); return p; }
  const car = async (p, kmh) => p.evaluate(k => window.__aaLoc({ lat: 31.6, lon: 34.56, speed: k / 3.6, acc: 5, time: Date.now() + Math.random(), src: 'car' }), kmh);

  // ---- shared module ----
  { const p = await open('/settings/'); await setLS(p, null);
    ok('module: default (no stored value) = ON', await p.evaluate(() => CarHubSpeedLock.enabled()) === true);
    await setLS(p, '0'); ok('module: stored 0 = OFF', await p.evaluate(() => CarHubSpeedLock.enabled()) === false);
    await setLS(p, 'garbage'); ok('module: garbage value falls back to ON', await p.evaluate(() => CarHubSpeedLock.enabled()) === true);
    await setLS(p, null); await p.close(); }

  // ---- locked pages: demo mode (?sim=fast) and real speed feed ----
  for (const [name, c] of Object.entries(PAGES)) {
    console.log('# ' + name);
    // sim=fast, default ON -> locked ; OFF -> unlocked ; ON -> locked again
    const s = await open(c.url + '?sim=fast'); await setLS(s, null); await s.reload({ waitUntil: 'load' }); await sleep(500);
    ok('sim=fast default ON -> locked', await c.locked(s) === true);
    await setLS(s, '0'); await sleep(1300);
    ok('sim=fast setting OFF -> unlocked (within 1.3s)', await c.locked(s) === false);
    ok('sim=fast OFF -> body has no .locked', await s.evaluate(() => !document.body.classList.contains('locked')));
    ok('sim=fast OFF -> chip says no lock', /ללא נעילה/.test(await s.evaluate(() => document.getElementById('spd').textContent)));
    await s.reload({ waitUntil: 'load' }); await sleep(500);
    ok('reload with OFF stays unlocked', await c.locked(s) === false);
    await setLS(s, '1'); await sleep(1300);
    ok('sim=fast setting ON again -> locked', await c.locked(s) === true);
    ok('no page errors', s.__e.length === 0, s.__e.join('|'));
    await s.close();

    // real feed: 72 km/h
    const r = await open(c.url); await setLS(r, null); await r.reload({ waitUntil: 'load' }); await sleep(500);
    await car(r, 72); await sleep(300);
    ok('72 km/h, default ON -> locked', await c.locked(r) === true);
    await setLS(r, '0'); await sleep(1300);
    ok('72 km/h, setting OFF -> unlocked', await c.locked(r) === false);
    await car(r, 90); await sleep(300);
    ok('90 km/h, setting OFF stays unlocked', await c.locked(r) === false);
    await setLS(r, '1'); await sleep(1300);
    ok('setting ON while still driving -> locks again', await c.locked(r) === true);
    await car(r, 5); await car(r, 5); await car(r, 5); await sleep(300);
    // (unlock takes smoothing/hold – only check OFF path above)
    await r.close();

    // OFF set before the page opens + fast driving never locks
    const o = await open(c.url); await setLS(o, '0'); await o.reload({ waitUntil: 'load' }); await sleep(500);
    await car(o, 100); await sleep(300);
    ok('OFF from the start, 100 km/h -> not locked', await c.locked(o) === false);
    await setLS(o, null); await o.close();
  }

  // ---- settings page UI ----
  console.log('# settings page');
  const st = await open('/settings/'); await setLS(st, null); await st.reload({ waitUntil: 'load' }); await sleep(400);
  const on = () => st.evaluate(() => window.__st.on()), dlg = () => st.evaluate(() => window.__st.dlg());
  ok('default: switch ON, state פעילה', await on() && /פעילה/.test(await st.$eval('#slState', e => e.textContent)));
  await st.click('#slSw'); await sleep(100);
  ok('click switch -> confirm dialog (still ON)', await dlg() && await on());
  const dtxt = await st.$eval('#dlg', e => e.textContent);
  ok('dialog says passenger + driver must not use screen', /נוסע/.test(dtxt) && /הנהג אסור/.test(dtxt));
  await st.click('#dlgNo'); await sleep(100);
  ok('cancel -> still ON, dialog closed', !(await dlg()) && await on() && await st.evaluate(() => localStorage.getItem('carhub.speedLock')) !== '0');
  await st.click('#slSw'); await st.click('#dlgYes'); await sleep(100);
  ok('confirm -> OFF, stored 0, warning shown', !(await on()) && await st.evaluate(() => localStorage.getItem('carhub.speedLock')) === '0' && await st.$eval('#slWarn', e => !e.classList.contains('hidden')));
  await st.screenshot({ path: '/workspace/carhub-settings-off.png' });
  await st.click('#slSw'); await sleep(100);
  ok('turn back ON = instant (no dialog)', !(await dlg()) && await on() && await st.evaluate(() => localStorage.getItem('carhub.speedLock')) === '1');
  await st.close();
  // cross-window propagation: settings window toggles, open youtube window follows
  const yt = await open('/youtube/?sim=fast'); await setLS(yt, null); await yt.reload({ waitUntil: 'load' }); await sleep(400);
  const st2 = await open('/settings/'); await st2.click('#slSw'); await st2.click('#dlgYes'); await sleep(1500);
  ok('cross-window: OFF in settings window unlocks open YouTube window', await PAGES.youtube.locked(yt) === false);
  await st2.click('#slSw'); await sleep(1500);
  ok('cross-window: ON in settings window re-locks YouTube window', await PAGES.youtube.locked(yt) === true);
  await st2.close(); await yt.close();
  // moving: turning OFF is refused
  const mv = await open('/settings/?speed=62'); await setLS(mv, null); await mv.reload({ waitUntil: 'load' }); await sleep(400);
  await mv.click('#slSw'); await sleep(100);
  ok('driving (62 km/h): OFF refused, no dialog, stays ON', !(await mv.evaluate(() => window.__st.dlg())) && await mv.evaluate(() => window.__st.on()) && await mv.$eval('#slBlk', e => !e.classList.contains('hidden')));
  await mv.close();
  // home tile
  const h = await open('/'); await setLS(h, null); await h.reload({ waitUntil: 'load' });
  ok('home has הגדרות tile -> /settings/', await h.$eval('a[href="/settings/"] b', e => e.textContent) === 'הגדרות');
  await setLS(h, '0'); await h.reload({ waitUntil: 'load' });
  ok('home tile shows lock off', /כבויה/.test(await h.$eval('#stSub', e => e.textContent)));
  await setLS(h, null); await h.close();
  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(1); });
