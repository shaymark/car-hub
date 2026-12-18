// 2.41: mirror page – 12 simulated phone rotations (portrait 590x1280 <-> landscape 1280x590 capture sizes reported via
// smState w/h) in fit and fill mode, normal and true fullscreen. The mirror frame (#fbox) and the rect sent to the app
// (smRect) must stay identical for every landscape / portrait step, and the page must never scale/transform anything.
// usage: node tools/test-mirror-rotation.js
const pp = require(process.env.PP || '/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0, passes = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (c) passes++; else fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8811;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });
  for (const mode of [{ fill: false, fs: false }, { fill: true, fs: false }, { fill: false, fs: true }, { fill: true, fs: true }]) {
    const p = await b.newPage(); await p.setViewport({ width: 800, height: 480, deviceScaleFactor: 1 });
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.evaluateOnNewDocument((fill, fs) => {
      const st = { st: 'live', w: 590, h: 1280, fill: fill, paused: false };
      window.__st = st; window.__rects = [];
      window.AACar = {
        smStart: function () {}, smStop: function () { st.st = 'idle'; }, smPause: function () {},
        smRect: function () { window.__rects.push([].slice.call(arguments).map(v => typeof v === 'number' ? Math.round(v) : v)); },
        smState: function () { return JSON.stringify(st); },
        smTap: function () { return 'ok'; }, smSwipe: function () { return 'ok'; }, smKey: function () {},
        smControlSettings: function () {}, smAudio: function () {}, smFill: function () { return true; }, smAvDelay: function () {},
        smFullscreen: function (on) { return true; }
      };
      localStorage.setItem('carhub.mirrorFs', fs ? '1' : '0');
      localStorage.setItem('carhub.mirrorFit', fill ? 'fill' : 'fit');
      localStorage.setItem('carhub.speedLock', '0');
    }, mode.fill, mode.fs);
    await p.goto('http://localhost:' + PORT + '/mirror/', { waitUntil: 'load' });
    await sleep(1200);
    const tag = (mode.fill ? 'fill' : 'fit') + (mode.fs ? '/truefs' : '/normal');
    const snap = () => p.evaluate(() => {
      const r = document.getElementById('fbox').getBoundingClientRect();
      const cs = getComputedStyle(document.getElementById('fbox'));
      const last = window.__rects[window.__rects.length - 1] || null;
      return { box: [r.x, r.y, r.width, r.height].map(v => Math.round(v)), tr: cs.transform, zoom: cs.zoom, rect: last, body: document.body.className };
    });
    const land = [], port = [];
    for (let k = 1; k <= 12; k++) {
      const l = k % 2 === 1;
      await p.evaluate((w, h) => { window.__st.w = w; window.__st.h = h; window.dispatchEvent(new Event('resize')); }, l ? 1280 : 590, l ? 590 : 1280);
      await sleep(500);
      (l ? land : port).push(await snap());
    }
    const same = a => a.every(s => JSON.stringify(s.box) === JSON.stringify(a[0].box) && JSON.stringify(s.rect) === JSON.stringify(a[0].rect));
    ok(tag + ': #fbox + smRect identical for landscape rotations 1,3,5..11', same(land), land.map(s => s.box));
    ok(tag + ': #fbox + smRect identical for portrait rotations 2,4,6..12', same(port), port.map(s => s.box));
    ok(tag + ': frame is full size (not collapsed)', land[0].box[2] > 300 && land[0].box[3] > 100, land[0].box);
    ok(tag + ': no transform/zoom on the frame', land.concat(port).every(s => (s.tr === 'none' || !s.tr) && (s.zoom === '1' || !s.zoom)));
    ok(tag + ': smRect sent and visible', !!land[0].rect && land[0].rect[7] === true, land[0].rect);
    ok(tag + ': 0 page errors', errs.length === 0, errs);
    await p.close();
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASS (' + passes + ')');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(1); });
