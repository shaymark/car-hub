// Headless-Chrome check: shared true fullscreen (/common/fullscreen.js) on home, YouTube, «מהטלפון», mirror; v2.19 fallback.
// usage: node tools/test-truefs.js   (needs puppeteer-core + /usr/bin/google-chrome; serves the repo on :8797)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8797;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'] });
  // mode: 'v221' (smFullscreen + aaFsState), 'v220' (smFullscreen only), 'v219' (none). natOn: native state at load (sticky ⛶).
  async function open(u, mode, natOn) {
    const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.evaluateOnNewDocument((mode, natOn) => {
      try { localStorage.removeItem('carhub.speedLock'); localStorage.removeItem('carhub.homeTiles'); } catch (e) {}
      window.__fsCalls = []; window.__nat = !!natOn;
      const a = window.AACar = window.AACar || {};
      if (mode !== 'v219') a.smFullscreen = function (on) { window.__fsCalls.push(on); window.__nat = !!on; return true; };
      if (mode === 'v221') a.aaFsState = function () { return window.__nat; };
    }, mode, natOn);
    await p.goto(B + u, { waitUntil: 'load' }); await sleep(600); return p;
  }
  const aafs = p => p.evaluate(() => document.documentElement.classList.contains('aafs'));
  const calls = p => p.evaluate(() => window.__fsCalls.join());
  const dbl = async (p, x, y) => { await p.mouse.click(x, y); await sleep(120); await p.mouse.click(x, y); await sleep(200); };
  const disp = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return e ? getComputedStyle(e).display : 'missing'; }, sel);
  const rect = (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);

  console.log('# every hub page loads the shared module');
  for (const f of ['index.html', 'youtube/index.html', 'media/index.html', 'mirror/index.html', 'settings/index.html', 'games/2048.html', 'games/road.html', 'games/memory.html', 'games/sushi/index.html', 'poi/index.html', 'poi/all.html', 'foodmap/index.html', 'weather/index.html', 'money/index.html', 'karaoke/index.html', 'tenkm/index.html', 'recognize/index.html', 'spy/index.html'])
    ok(f, fs.readFileSync(path.join(ROOT, f), 'utf8').includes('/common/fullscreen.js'));

  console.log('# home page: ⛶ from the car (no own fullscreen) – whole page, exits');
  { const p = await open('/', 'v221');
    ok('module present, off at load', await p.evaluate(() => !!window.CarHubFS && !CarHubFS.isOn()) && !(await aafs(p)));
    await p.evaluate(() => window.__aaFsEnter()); await sleep(80);
    ok('__aaFsEnter -> html.aafs, no native call from the page', await aafs(p) && (await calls(p)) === '');
    await p.screenshot({ path: '/workspace/carhub-truefs-home.png' });
    await p.mouse.click(1270, 10); await sleep(600);
    ok('single corner tap does not exit', await aafs(p));
    await dbl(p, 1270, 710);
    ok('double tap in a corner exits: smFullscreen(false)', !(await aafs(p)) && (await calls(p)) === 'false');
    await p.evaluate(() => window.__aaFsEnter()); await sleep(50);
    await p.keyboard.press('Escape'); await sleep(80);
    ok('Escape exits', !(await aafs(p)) && (await calls(p)) === 'false,false');
    await p.evaluate(() => window.__aaFsEnter()); await sleep(50);
    await p.evaluate(() => window.__aaFsExit()); await sleep(50);
    ok('«יציאה»/«חזרה» from the car (__aaFsExit) -> off, no extra native call', !(await aafs(p)) && (await calls(p)) === 'false,false');
    await dbl(p, 10, 10);
    ok('double tap in a corner when not fullscreen does nothing', (await calls(p)) === 'false,false');
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  console.log('# sticky ⛶ survives page load (aaFsState)');
  { const p = await open('/settings/', 'v221', true);
    ok('loads with html.aafs when the app is in fullscreen', await aafs(p));
    await dbl(p, 10, 710);
    ok('corner double tap exits it', !(await aafs(p)) && (await calls(p)) === 'false');
    await p.close(); }

  console.log('# YouTube');
  { const p = await open('/youtube/?sim=stop&v=dQw4w9WgXcQ&t=' + encodeURIComponent('בדיקה'), 'v221');
    await sleep(800);
    ok('video open', !!(await p.evaluate(() => window.__yt.state().cur)));
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(200);
    ok('page ⛶ -> smFullscreen(true) + html.aafs', (await calls(p)) === 'true' && await aafs(p) && await p.evaluate(() => window.__yt.state().fs));
    const r = await rect(p, '#watch');
    ok('player fills the whole viewport', r.x <= 1 && r.y <= 1 && r.w >= 1279 && r.h >= 719, JSON.stringify(r));
    ok('own ✕ hidden in true fullscreen (even with chrome shown)', (await disp(p, '#fsExit')) === 'none');
    await sleep(4300);
    await p.screenshot({ path: '/workspace/carhub-truefs-youtube.png' });
    await dbl(p, 10, 10);
    const st = await p.evaluate(() => window.__yt.state());
    ok('corner double tap exits player fullscreen + native', !st.fs && !(await aafs(p)) && (await calls(p)) === 'true,false', await calls(p));
    // ⛶ from the car while a video is open -> the player's fullscreen
    await p.evaluate(() => window.__aaFsEnter()); await sleep(200);
    ok('car ⛶ with a video open -> player fullscreen', await p.evaluate(() => window.__yt.state().fs) && await aafs(p));
    await p.evaluate(() => history.back()); await sleep(300);
    ok('page Back leaves the player fullscreen but keeps the car ⛶ fullscreen', !(await p.evaluate(() => window.__yt.state().fs)) && await aafs(p) && (await calls(p)) === 'true,false', await calls(p));
    await p.evaluate(() => window.__aaFsExit()); await sleep(100);
    ok('__aaFsExit -> all off', !(await aafs(p)));
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(150);
    await p.evaluate(() => window.__aaFsExit()); await sleep(150);
    ok('__aaFsExit leaves the player fullscreen', !(await p.evaluate(() => window.__yt.state().fs)) && !(await aafs(p)));
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }
  { const p = await open('/youtube/?sim=fast&v=dQw4w9WgXcQ&t=' + encodeURIComponent('בדיקה'), 'v221');
    await sleep(800);
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(300);
    const s = await p.evaluate(() => ({ locked: window.__yt.state().locked, fs: window.__yt.state().fs, body: document.body.classList.contains('locked') }));
    ok('YouTube: speed lock still on in true fullscreen', s.locked && s.fs && (await aafs(p)), JSON.stringify(s));
    await p.screenshot({ path: '/workspace/carhub-truefs-youtube-locked.png' });
    await p.close(); }

  console.log('# «מהטלפון» (media)');
  { const p = await open('/media/?sim=1', 'v221');
    await p.evaluate(() => { const t = document.querySelector('[data-tab="video"]'); if (t) t.click(); }); await sleep(400);
    await p.evaluate(() => { const i = document.querySelector('#main [data-i]'); if (i) i.click(); }); await sleep(800);
    const cur = await p.evaluate(() => window.__media.state().cur);
    ok('video playing', /^video/.test(cur || ''), cur);
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(250);
    ok('page ⛶ -> smFullscreen(true) + html.aafs', (await calls(p)) === 'true' && await aafs(p) && await p.evaluate(() => window.__media.state().fs));
    const r = await rect(p, '#player');
    ok('player fills the whole viewport', r.x <= 1 && r.y <= 1 && r.w >= 1279 && r.h >= 719, JSON.stringify(r));
    ok('own ✕ hidden in true fullscreen', (await disp(p, '#fsExit')) === 'none');
    await sleep(4300);
    await p.screenshot({ path: '/workspace/carhub-truefs-media.png' });
    await p.keyboard.press('Escape'); await sleep(200);
    ok('Escape exits player fullscreen + native', !(await p.evaluate(() => window.__media.state().fs)) && !(await aafs(p)) && (await calls(p)) === 'true,false');
    await p.evaluate(() => window.__aaFsEnter()); await sleep(200);
    ok('car ⛶ with a video open -> player fullscreen', await p.evaluate(() => window.__media.state().fs));
    await dbl(p, 1270, 10);
    ok('corner double tap exits', !(await p.evaluate(() => window.__media.state().fs)) && !(await aafs(p)));
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    await p.close(); }

  console.log('# v2.20 (smFullscreen only) and v2.19 (no bridge)');
  { const p = await open('/youtube/?sim=stop&v=dQw4w9WgXcQ&t=x', 'v220'); await sleep(600);
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(200);
    ok('v2.20: YouTube ⛶ uses native fullscreen too', (await calls(p)) === 'true' && await aafs(p));
    await p.close(); }
  { const p = await open('/youtube/?sim=stop&v=dQw4w9WgXcQ&t=x', 'v219'); await sleep(600);
    await p.evaluate(() => document.getElementById('fsBtn').click()); await sleep(200);
    ok('v2.19: page fullscreen as before, no html.aafs', await p.evaluate(() => window.__yt.state().fs) && !(await aafs(p)));
    ok('v2.19: own ✕ still shown', (await disp(p, '#fsExit')) !== 'none');
    await p.close(); }
  { const p = await open('/', 'v219');
    ok('v2.19: request() returns false', await p.evaluate(() => CarHubFS.request(true)) === false && !(await aafs(p)));
    await p.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
