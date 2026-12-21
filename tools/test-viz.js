// Headless-Chrome check of /viz/ (visualizer): fake AACar 2.35 bridge pushing a synthetic song, browser mic via fake device + AnalyserNode, old-app / permission / unavailable / silence messages. usage: OUT=/tmp/ node tools/test-viz.js
const pp = require(process.env.PP || '/workspace/shot-tool/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = process.env.OUT || '/tmp/';
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon'};
const srv = http.createServer((q, s) => {
  const u = q.url.split('?')[0];
  if (u.startsWith('/api/')) { s.writeHead(404); return s.end(); }
  let f = path.join(ROOT, decodeURIComponent(u)); if (u.endsWith('/')) f = path.join(f, 'index.html');
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': mime[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const res = [];
const ok = (n, c, x) => { res.push((c ? 'PASS ' : 'FAIL ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (!c) fail = 1; };
// Fake app bridge: Car Hub 2.35 with a synthetic "song" (120 bpm kick, bass line, chords, hats) pushed like the native Visualizer.
function fakeApp(opts) {
  window.__calls = [];
  const A = { appVersion: () => opts.ver || '2.35', anSurface: () => 'car' };
  if (opts.native) {
    let timer = 0, cur = null;
    const b64 = u => { let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
    function frame(t, srcName) {
      const f = new Uint8Array(256), w = new Uint8Array(256), rate = srcName === 'mic' ? 22050 : 44100, ny = rate / 2;
      const beatPh = (t * 2) % 1, kick = Math.exp(-beatPh * 7), hat = Math.exp(-((t * 4 + 0.5) % 1) * 12);
      const notes = [55, 110, 220 * (1 + 0.25 * Math.floor(t / 2 % 4)), 330, 440, 660, 880, 1320, 2640];
      for (let i = 0; i < 256; i++) {
        const hz = i / 256 * ny; let db = -14 - hz / 650 - 6 * Math.abs(Math.sin(i * 0.37 + t * 3)) + 8 * Math.sin(t * 1.3 + i / 20);
        notes.forEach((n, k) => { db = Math.max(db, -8 - k * 4.5 - Math.abs(hz - n) / (8 + n * 0.04) * 9); });
        if (hz < 140) db = Math.max(db, -2 - (1 - kick) * 30);
        if (hz > 6000 && hz < 14000) db = Math.max(db, -32 - (1 - hat) * 25 + Math.random() * 4);
        db += Math.random() * 3;
        f[i] = Math.max(0, Math.min(255, Math.round((db + 50) / 50 * 255)));
      }
      for (let j = 0; j < 256; j++) { const x = j / 256 * 0.023; w[j] = 128 + Math.round(90 * (0.5 * kick * Math.sin(2 * Math.PI * 55 * x) + 0.3 * Math.sin(2 * Math.PI * 220 * x + t) + 0.15 * Math.sin(2 * Math.PI * 660 * x))); }
      return [b64(opts.silent ? new Uint8Array(256) : f), b64(opts.silent ? new Uint8Array(256).fill(128) : w), rate];
    }
    A.vizStart = s => {
      window.__calls.push('start:' + s);
      if (opts.perm === false) return JSON.stringify({ ok: false, error: 'permission' });
      clearInterval(timer); cur = s; const t0 = performance.now();
      if (opts.unavailable && s === 'media') { setTimeout(() => window.__aaVizSt({ st: 'err', src: 'media', error: 'unavailable' }), 200); return JSON.stringify({ ok: true, src: s }); }
      timer = setInterval(() => { const [f, w, r] = frame((performance.now() - t0) / 1000, cur); window.__aaViz && window.__aaViz(f, w, r, cur); }, s === 'mic' ? 33 : 50);
      return JSON.stringify({ ok: true, src: s });
    };
    A.vizStop = () => { window.__calls.push('stop'); clearInterval(timer); cur = null; };
    A.vizPing = () => { window.__calls.push('ping'); };
    A.vizState = () => JSON.stringify({ mic: opts.perm !== false });
    A.vizAskMic = () => window.__calls.push('ask');
    A.openOnPhone = u => { window.__calls.push('open:' + u); return '{}'; };
  }
  window.AACar = A;
}
srv.listen(8831, async () => {
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  async function page(opts, ls, w = 800, h = 480, url = '/viz/') {
    const ctx = await b.createBrowserContext(); const p = await ctx.newPage(); await p.setViewport({ width: w, height: h });
    p.__err = []; p.on('pageerror', e => p.__err.push(String(e))); p.on('console', m => {
      if (m.type() !== 'error') return;
      const t = m.text();
      const loc = (m.location() && m.location().url) || '';
      // The static test server has no /api/speed-cameras; the client falls back to the snapshot. Chrome still logs the 404.
      if (/Failed to load resource/.test(t) && /speed-cameras/.test(loc + '\n' + t)) return;
      p.__err.push(loc ? (t + ' @ ' + loc) : t);
    });
    if (opts) await p.evaluateOnNewDocument(fakeApp, opts);
    if (ls) await p.evaluateOnNewDocument(l => { if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1'); for (const k in l) localStorage.setItem(k, l[k]); }, ls);
    await p.goto('http://localhost:8831' + url, { waitUntil: 'load' });
    return p;
  }
  const st = p => p.evaluate(() => window.__viz && window.__viz.state());

  // 1) app 2.35, phone media, all four styles
  let p = await page({ native: true }, { 'carhub.vizSrc': 'media' });
  await sleep(1500);
  let s = await st(p); ok('2.35 media starts native', s.mode === 'native' && s.running && s.frames > 10, s);
  for (const style of ['bars', 'wave', 'radial', 'particles']) {
    await p.evaluate(x => window.__viz.setStyle(x), style);
    await p.evaluate(() => document.body.classList.add('idle'));
    await sleep(2300);
    await p.screenshot({ path: OUT + 'viz-' + style + '-800x480.png' });
    s = await st(p); ok('style ' + style + ' rendering', s.style === style && s.energy > 0.2, { energy: s.energy, parts: s.parts });
  }
  await p.evaluate(() => window.__viz.setStyle('radial'));
  await p.evaluate(() => { document.body.classList.remove('idle'); });
  await p.mouse.click(400, 300); await sleep(200);   // tap canvas toggles controls
  await p.mouse.click(400, 300); await sleep(400);
  await p.screenshot({ path: OUT + 'viz-controls-800x480.png' });
  const f0 = (await st(p)).fps; await sleep(2000); const f1 = (await st(p)).fps;
  ok('frame rate (headless, 2 s)', f1 - f0 > 60, { fps: (f1 - f0) / 2 });
  const calls = await p.evaluate(() => window.__calls);
  ok('heartbeat pings', calls.filter(c => c === 'ping').length >= 3, calls.filter(c => c === 'ping').length);
  // remember choice
  await p.click('[data-src="mic"]'); await sleep(900);
  s = await st(p); ok('switch to mic (native)', s.src === 'mic' && s.mode === 'native' && s.frames > 5, s);
  ok('vizStop + vizStart(mic) called', (await p.evaluate(() => window.__calls)).includes('start:mic'));
  await p.reload({ waitUntil: 'load' }); await sleep(800);
  s = await st(p); ok('remembers style+source', s.style === 'radial' && s.src === 'mic', s);
  ok('no page errors', p.__err.length === 0, p.__err);
  await p.close();

  // 2) browser (no app): mic via getUserMedia + AnalyserNode (fake 1 kHz-ish beep device)
  p = await page(null, { 'carhub.vizSrc': 'mic', 'carhub.vizStyle': 'bars' });
  await sleep(2500);
  s = await st(p); ok('browser mic uses Web Audio AnalyserNode', s.mode === 'web' && s.running && s.frames > 20, s);
  await p.evaluate(() => document.body.classList.add('idle')); await sleep(300);
  await p.screenshot({ path: OUT + 'viz-browser-mic-analyser-800x480.png' });
  await p.click('[data-src="media"]').catch(() => {}); await p.evaluate(() => window.__viz.setSrc('media')); await sleep(400);
  s = await st(p); ok('browser media -> Hebrew "app only" note', /רק באפליקציית Car Hub/.test(s.msg), s.msg);
  await p.screenshot({ path: OUT + 'viz-browser-media-note-800x480.png' });
  ok('no page errors (browser)', p.__err.length === 0, p.__err); await p.close();

  // 3) old app (2.34: AACar without vizStart)
  p = await page({ native: false, ver: '2.34' }, { 'carhub.vizSrc': 'media' }); await sleep(700);
  s = await st(p); ok('old app media -> needs 2.35 note', /דורש את גרסה 2.35/.test(s.msg), s.msg);
  await p.screenshot({ path: OUT + 'viz-old-app-media-note-800x480.png' });
  await p.evaluate(() => window.__viz.setSrc('mic')); await sleep(2000);
  s = await st(p); ok('old app mic falls back to getUserMedia', s.mode === 'web' && s.running, s);
  await p.close();

  // 4) permission missing
  p = await page({ native: true, perm: false }, { 'carhub.vizSrc': 'media' }); await sleep(600);
  s = await st(p); ok('no RECORD_AUDIO -> Hebrew permission message', /הרשאת מיקרופון/.test(s.msg), s.msg);
  await p.screenshot({ path: OUT + 'viz-permission-800x480.png' });
  await p.evaluate(() => document.querySelector('#msgBtns .btn').click()); await sleep(200);
  ok('ask button -> AACar.vizAskMic', (await p.evaluate(() => window.__calls)).includes('ask'));
  await p.close();

  // 5) Visualizer unavailable on this phone
  p = await page({ native: true, unavailable: true }, { 'carhub.vizSrc': 'media' }); await sleep(800);
  s = await st(p); ok('Visualizer unavailable -> message + switch to mic', /לא מאפשר/.test(s.msg) && !s.running, s.msg);
  await p.screenshot({ path: OUT + 'viz-unavailable-800x480.png' });
  await p.close();

  // 6) silence -> hint after 6 s
  p = await page({ native: true, silent: true }, { 'carhub.vizSrc': 'media', 'carhub.vizStyle': 'wave' }); await sleep(7500);
  s = await st(p); ok('silent media -> hint', /לא מגיע צליל/.test(s.msg), s.msg);
  await p.screenshot({ path: OUT + 'viz-silent-hint-800x480.png' }); await p.close();

  // 7) phone portrait + car 640x720 + home tile
  p = await page({ native: true }, { 'carhub.vizSrc': 'media', 'carhub.vizStyle': 'particles' }, 412, 915); await sleep(2500);
  await p.screenshot({ path: OUT + 'viz-phone-412x915.png' }); await p.close();
  p = await page({ native: true }, { 'carhub.vizSrc': 'media', 'carhub.vizStyle': 'bars' }, 640, 720); await sleep(2000);
  await p.screenshot({ path: OUT + 'viz-car-640x720.png' }); await p.close();
  p = await page({ native: true }, {}, 800, 480, '/'); await sleep(800);
  const tile = await p.evaluate(() => { const t = document.querySelector('[data-tile="viz"]'); return t && !t.classList.contains('hid') && t.getBoundingClientRect().width > 50; });
  ok('home tile visible', tile);
  await p.evaluate(() => document.querySelector('[data-tile="viz"]').scrollIntoView({ block: 'center' })); await sleep(300);
  await p.screenshot({ path: OUT + 'home-tile-800x480.png' }); await p.close();

  console.log(res.join('\n')); console.log(fail ? 'SOME FAILED' : 'ALL PASS');
  await b.close(); srv.close(); process.exit(fail);
});
