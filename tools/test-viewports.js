// Headless-Chrome check: hub pages at split-view-like sizes (the WebView gets only the area Android Auto gives the app).
// Normal mode: no horizontal overflow, top-bar buttons inside the viewport. True fullscreen: player/page fills exactly the
// viewport, nothing of ours is clipped. usage: node tools/test-viewports.js  (serves the repo on :8796; screenshots -> /workspace)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8796;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
const SIZES = [[1280, 720], [960, 540], [800, 480], [640, 720], [1920, 720]];
const PAGES = ['/', '/youtube/?sim=stop', '/iptv/?sim=stop', '/browser/', '/media/?sim=1', '/mirror/?sim=stop', '/settings/', '/weather/?sim=1', '/poi/?sim=1', '/foodmap/', '/money/', '/karaoke/', '/tenkm/', '/recognize/', '/spy/', '/games/2048.html', '/games/memory.html', '/games/sushi/', '/yahadut/', '/tehilim/', '/halacha/', '/zmanim/', '/shabbat/', '/limud/', '/brachot/', '/tefila/', '/parsha/', '/speedcam/', '/phone/'];
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  async function open(u, w, h, native) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: h });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.evaluateOnNewDocument((native) => {
      try { localStorage.removeItem('carhub.speedLock'); localStorage.removeItem('carhub.homeTiles'); localStorage.removeItem('carhub.mirrorFs'); } catch (e) {}
      window.__nat = false; window.__fsCalls = [];
      const a = window.AACar = window.AACar || {};
      if (native) {
        const st = a._st = { st: 'idle' };   // minimal mirror bridge so /mirror/ shows its live state
        a.smStart = function () {}; a.smStop = function () {}; a.smPause = function () {}; a.smRect = function () { (window.__smRects = window.__smRects || []).push({ x: arguments[0], y: arguments[1], w: arguments[2], h: arguments[3], ct: arguments[4], cb: arguments[5], vis: arguments[7] }); };
        a.smState = function () { return JSON.stringify(st); }; a.smTap = function () { return 'ok'; }; a.smSwipe = function () { return 'ok'; }; a.smKey = function () { return 'ok'; }; a.smControlSettings = function () {}; a.smAudio = function () {};
        a.smFullscreen = function (on) { window.__fsCalls.push(on); window.__nat = !!on; return true; };
        a.aaFsState = function () { return window.__nat; };
      }
    }, native);
    await p.goto(B + u, { waitUntil: 'load' }); await sleep(500); return p;
  }
  // offenders: visible fixed/abs elements or buttons that stick out of the viewport (not scrollable content)
  const clipped = p => p.evaluate(() => {
    const vw = innerWidth, vh = innerHeight, bad = [];
    const vis = e => { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
    for (const e of document.querySelectorAll('button,.btn,.tile,a.chip,input,[role=button]')) {
      if (!vis(e) || e.closest('.hidden,[hidden]')) continue;
      let fixed = false; for (let n = e; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') { fixed = true; break; }
      const r = e.getBoundingClientRect();
      // horizontal: always must fit; vertical: only for fixed elements (normal pages scroll)
      if (r.left < -1 || r.right > vw + 1 || (fixed && (r.top < -1 || r.bottom > vh + 1)))
        bad.push((e.id || e.className || e.tagName).toString().slice(0, 30) + '@' + [r.left, r.top, r.right, r.bottom].map(Math.round));
    }
    return bad.slice(0, 6);
  });
  const overflowX = p => p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));

  console.log('# normal mode: no horizontal overflow, nothing of ours outside the viewport');
  for (const [w, h] of SIZES) for (const u of PAGES) {
    const p = await open(u, w, h, true);
    const o = await overflowX(p), bad = await clipped(p);
    ok(`${w}x${h} ${u} no x-overflow`, o.sw <= o.cw + 1 && o.bw <= o.cw + 1, JSON.stringify(o));
    ok(`${w}x${h} ${u} controls inside viewport`, bad.length === 0, bad.join(' | '));
    if (p.__e.length) ok(`${w}x${h} ${u} no page errors`, false, p.__e.join('|'));
    await p.close();
  }

  console.log('# true fullscreen at split sizes');
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    // home / any page via the car ⛶
    { const p = await open('/', w, h, true);
      await p.evaluate(() => window.__aaFsEnter()); await sleep(100);
      const o = await overflowX(p);
      ok(`${tag} home ⛶: html.aafs, no x-overflow`, await p.evaluate(() => document.documentElement.classList.contains('aafs')) && o.sw <= o.cw + 1, JSON.stringify(o));
      // corner zone must live inside the viewport and be hit-testable
      const hit = await p.evaluate(() => { const z = Math.max(48, Math.min(innerWidth, innerHeight) * CarHubFS.CORNER_FRAC); return z * 2 < innerWidth && z * 2 < innerHeight; });
      ok(`${tag} corner zones fit and do not overlap`, hit);
      await p.mouse.click(w - 8, h - 8); await sleep(100); await p.mouse.click(w - 8, h - 8); await sleep(150);
      ok(`${tag} corner double tap exits`, !(await p.evaluate(() => CarHubFS.isOn())));
      await p.close(); }
    // youtube player
    { const p = await open('/youtube/?sim=stop&v=dQw4w9WgXcQ&t=' + encodeURIComponent('בדיקה'), w, h, true); await sleep(700);
      await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(250);
      const r = await p.evaluate(() => { const e = document.getElementById('watch').getBoundingClientRect(); return { x: e.left, y: e.top, w: e.width, h: e.height, vw: innerWidth, vh: innerHeight, sx: document.documentElement.scrollWidth }; });
      ok(`${tag} YouTube fullscreen fills the viewport exactly`, r.x <= 1 && r.y <= 1 && Math.abs(r.w - r.vw) <= 1 && Math.abs(r.h - r.vh) <= 1 && r.sx <= r.vw + 1, JSON.stringify(r));
      const bad = await clipped(p); ok(`${tag} YouTube fullscreen controls inside viewport`, bad.length === 0, bad.join(' | '));
      if (w === 800 || w === 640) await p.screenshot({ path: `/workspace/carhub-split-youtube-fs-${tag}.png` });
      await p.close(); }
    // media player
    { const p = await open('/media/?sim=1', w, h, true);
      await p.evaluate(() => { const t = document.querySelector('[data-tab="video"]'); if (t) t.click(); }); await sleep(300);
      await p.evaluate(() => { const i = document.querySelector('#main [data-i]'); if (i) i.click(); }); await sleep(700);
      await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(250);
      const r = await p.evaluate(() => { const e = document.getElementById('player').getBoundingClientRect(); return { x: e.left, y: e.top, w: e.width, h: e.height, vw: innerWidth, vh: innerHeight, fs: window.__media.state().fs }; });
      ok(`${tag} media fullscreen fills the viewport exactly`, r.fs && r.x <= 1 && r.y <= 1 && Math.abs(r.w - r.vw) <= 1 && Math.abs(r.h - r.vh) <= 1, JSON.stringify(r));
      const bad = await clipped(p); ok(`${tag} media fullscreen controls inside viewport`, bad.length === 0, bad.join(' | '));
      if (w === 800 || w === 640) await p.screenshot({ path: `/workspace/carhub-split-media-fs-${tag}.png` });
      await p.close(); }
    // mirror
    { const p = await open('/mirror/?sim=stop', w, h, true);
      await p.evaluate(() => { const j = { st: 'live', w: 1080, h: 1920, frames: 12, ctl: true, inCar: true, vol: 8, volMax: 15, muted: false, hidden: false }; Object.assign(window.AACar._st, j); window.__mr.setState(j); });
      await sleep(80); await p.click('#fsBtn'); await sleep(200);
      const r = await p.evaluate(() => { const b = window.__mr.box(); return { b, vw: innerWidth, vh: innerHeight, st: window.__mr.state() }; });
      ok(`${tag} mirror fullscreen frame = whole viewport`, r.st.truefs && r.b.x <= 1 && r.b.y <= 1 && Math.abs(r.b.w - r.vw) <= 2 && Math.abs(r.b.h - r.vh) <= 2, JSON.stringify(r.b));
      const rect = await p.evaluate(() => (window.__smRects || []).slice(-1)[0]);
      ok(`${tag} mirror rect sent to the app = whole viewport`, !rect || (rect.x <= 1 && rect.y <= 1 && Math.abs(rect.w - w) <= 2 && Math.abs(rect.h - h) <= 2), JSON.stringify(rect));
      if (w === 800 || w === 640 || w === 960) await p.screenshot({ path: `/workspace/carhub-split-mirror-fs-${tag}.png` });
      await p.close(); }
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
