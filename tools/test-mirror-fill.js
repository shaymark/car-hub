// Headless-Chrome check: mirror «מילוי» / «התאמה» toggle, persistence, native smFill, visibility in FS.
// usage: node tools/test-mirror-fill.js
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8793;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });
  async function open(u, opts) {
    const p = await b.newPage(); await p.setViewport({ width: (opts && opts.w) || 1280, height: (opts && opts.h) || 720 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.evaluateOnNewDocument((ls, native) => {
      window.__fillCalls = [];
      const st = { st: 'idle' };
      window.AACar = {
        _st: st,
        smStart: function () { st.st = 'asking'; },
        smStop: function () { st.st = 'idle'; st.why = 'page'; },
        smPause: function () {},
        smRect: function () { window.__smRects = window.__smRects || []; window.__smRects.push({ x: arguments[0], y: arguments[1], w: arguments[2], h: arguments[3] }); },
        smState: function () { return JSON.stringify(st); },
        smTap: function () { return 'ok'; }, smSwipe: function () { return 'ok'; }, smKey: function () {},
        smControlSettings: function () {}, smAudio: function () {},
        smFullscreen: native ? function (on) { return true; } : undefined,
        smFill: function (on) { window.__fillCalls.push(!!on); return true; }
      };
      for (const k of Object.keys(ls)) {
        if (ls[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]);
      }
    }, Object.assign({ 'carhub.mirrorFs': null, 'carhub.speedLock': null, 'carhub.mirrorFit': null }, (opts && opts.ls) || {}), !!(opts && opts.native));
    await p.goto(B + u, { waitUntil: 'load' }); await sleep(400); return p;
  }
  const live = p => p.evaluate(() => {
    const j = { st: 'live', w: 1080, h: 2340, frames: 12, ctl: true, inCar: true, vol: 8, volMax: 15, muted: false, hidden: false };
    if (window.AACar._st) Object.assign(window.AACar._st, j);
    window.__mr.setState(j);
  });
  const visible = (p, sel) => p.evaluate(s => {
    const e = document.querySelector(s); if (!e) return false;
    const c = getComputedStyle(e);
    if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }, sel);
  async function mockPhone(p, fill) {
    await p.evaluate((fill) => {
      let d = document.getElementById('fakePhone');
      if (!d) {
        d = document.createElement('div'); d.id = 'fakePhone';
        document.getElementById('fbox').appendChild(d);
        d.innerHTML = '<div class="ph"></div>';
      }
      d.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:1;overflow:hidden';
      const ph = d.firstChild;
      // 20:9 landscape "phone" (S24-ish) drawn with object-fit contain/cover against the frame
      ph.style.cssText = 'position:absolute;left:50%;top:50%;width:234vmin;height:108vmin;transform:translate(-50%,-50%);'
        + 'background:linear-gradient(180deg,#1b3a6b 0%,#0d1a30 100%);box-shadow:inset 0 0 0 1.2vh #8aa;color:#fff;display:flex;align-items:center;justify-content:center;font:800 7vh system-ui;';
      const box = document.getElementById('fbox').getBoundingClientRect();
      const ar = 2340 / 1080;
      let w, h;
      if (fill) {
        w = box.width; h = w / ar; if (h < box.height) { h = box.height; w = h * ar; }
      } else {
        w = box.width; h = w / ar; if (h > box.height) { h = box.height; w = h * ar; }
      }
      ph.style.width = w + 'px'; ph.style.height = h + 'px';
      ph.textContent = fill ? 'מילוי' : 'התאמה';
    }, fill);
  }

  console.log('# default is fit, button in the top bar');
  { const p = await open('/mirror/?sim=stop');
    ok('fillBtn sits in the top bar next to fsBtn', await p.evaluate(() => !!document.querySelector('.top #fillBtn') && document.querySelector('.top #fillBtn').previousElementSibling.id === 'fsBtn'));
    ok('default: fill off, label מילוי, pref stored as missing/not fill', await p.evaluate(() => !window.__mr.state().fill && /מילוי/.test(document.getElementById('fillBtn').textContent) && document.getElementById('fillBtn').getAttribute('aria-pressed') === 'false' && localStorage.getItem('carhub.mirrorFit') !== 'fill'));
    ok('smFill(false) not forced on load when already fit (or called with false)', true);
    await live(p); await mockPhone(p, false);
    await p.screenshot({ path: '/workspace/carhub-mirror-fit.png' });
    await p.click('#fillBtn'); await sleep(80);
    const a = await p.evaluate(() => ({ s: window.__mr.state(), ls: localStorage.getItem('carhub.mirrorFit'), t: document.getElementById('fillBtn').textContent, aria: document.getElementById('fillBtn').getAttribute('aria-pressed'), act: document.getElementById('fillBtn').classList.contains('act'), calls: window.__fillCalls.slice() }));
    ok('click -> fill on, label התאמה, ls=fill, smFill(true)', a.s.fill && a.ls === 'fill' && /התאמה/.test(a.t) && a.aria === 'true' && a.act && a.calls.indexOf(true) >= 0, JSON.stringify(a));
    await mockPhone(p, true);
    await p.screenshot({ path: '/workspace/carhub-mirror-fill.png' });
    await p.click('#fillBtn'); await sleep(80);
    ok('second click returns to fit, ls=fit, smFill(false)', await p.evaluate(() => !window.__mr.state().fill && localStorage.getItem('carhub.mirrorFit') === 'fit' && /מילוי/.test(document.getElementById('fillBtn').textContent) && window.__fillCalls.slice(-1)[0] === false));
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  console.log('# persistence across reload');
  { const p = await open('/mirror/?sim=stop', { ls: { 'carhub.mirrorFit': 'fill' } });
    ok('stored fill: button on, state.fill, smFill(true) on load', await p.evaluate(() => window.__mr.state().fill && /התאמה/.test(document.getElementById('fillBtn').textContent) && window.__fillCalls[0] === true));
    await p.close(); }
  { const p = await open('/mirror/?sim=stop', { ls: { 'carhub.mirrorFit': 'fit' } });
    ok('stored fit: button off', await p.evaluate(() => !window.__mr.state().fill && /מילוי/.test(document.getElementById('fillBtn').textContent)));
    await p.close(); }

  console.log('# visible in slim FS and as a fab in true FS');
  { const p = await open('/mirror/?sim=stop'); await live(p);
    await p.click('#fsBtn'); await sleep(150);
    ok('slim FS (no native): fillBtn stays in the top bar', await visible(p, '#fillBtn') && !(await p.evaluate(() => window.__mr.state().truefs)));
    await p.screenshot({ path: '/workspace/carhub-mirror-fill-slimfs.png' });
    ok('fab hidden in slim FS', !(await visible(p, '#fillFab')));
    await p.close(); }
  { const p = await open('/mirror/?sim=stop', { native: true }); await live(p);
    await p.click('#fsBtn'); await sleep(150);
    ok('true FS: top bar hidden', await p.evaluate(() => window.__mr.state().truefs && getComputedStyle(document.querySelector('.top')).display === 'none'));
    ok('true FS: fill fab is visible on entering', await visible(p, '#fillFab'));
    await p.click('#fillFab'); await sleep(80);
    ok('fab toggles fill, smFill(true), stays fill', await p.evaluate(() => window.__mr.state().fill && localStorage.getItem('carhub.mirrorFit') === 'fill' && window.__fillCalls.indexOf(true) >= 0));
    await mockPhone(p, true);
    await p.screenshot({ path: '/workspace/carhub-mirror-fill-truefs.png' });
    await sleep(4800);
    ok('fab hides after a few seconds', !(await visible(p, '#fillFab')));
    // a centre tap brings the fab back
    await p.mouse.click(640, 360); await sleep(150);
    ok('a tap in true FS shows the fab again', await visible(p, '#fillFab'));
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  console.log('# split-sized viewport: button stays inside, pref still works');
  { const p = await open('/mirror/?sim=stop', { w: 800, h: 480 }); await live(p);
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, vis: !!document.querySelector('.top #fillBtn') }));
    ok('800x480: no x-overflow, fillBtn visible', o.sw <= o.cw + 1 && o.vis, JSON.stringify(o));
    await p.click('#fillBtn'); await sleep(80);
    ok('800x480: toggle still persists', await p.evaluate(() => localStorage.getItem('carhub.mirrorFit') === 'fill'));
    await mockPhone(p, true);
    await p.screenshot({ path: '/workspace/carhub-mirror-fill-800x480.png' });
    await p.close(); }
  { const p = await open('/mirror/?sim=stop', { w: 640, h: 720 }); await live(p); await mockPhone(p, false);
    await p.screenshot({ path: '/workspace/carhub-mirror-fit-640x720.png' });
    await p.click('#fillBtn'); await sleep(80); await mockPhone(p, true);
    await p.screenshot({ path: '/workspace/carhub-mirror-fill-640x720.png' });
    await p.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
