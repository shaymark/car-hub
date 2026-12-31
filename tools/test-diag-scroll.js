// 2.52: mirror «פרטי תקלה» and IPTV «פרטי ניגון» panels scroll (phone + car viewports).
const pp = require('/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.env.ROOT || require('path').join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + ' ' + (x === undefined ? '' : JSON.stringify(x))); } };
(async () => {
  await new Promise(r => srv.on('listening', r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const sizes = [['phone portrait', 412, 915], ['phone landscape', 915, 412], ['car', 1280, 720], ['car half-screen', 640, 720]];
  for (const [label, w, h] of sizes) {
    for (const kind of ['mirror', 'iptv']) {
      const p = await b.newPage(); await p.setViewport({ width: w, height: h, hasTouch: true });
      const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.evaluateOnNewDocument(() => {
        const log = Array.from({ length: 80 }, (_, i) => '07:20:00.000 mirror diagnostic line ' + i);
        window.AACar = { smDiag: () => JSON.stringify({ app: '2.51', sdk: 35, device: 'samsung SM-A356', st: 'error', why: 'noconfirm', log }), smState: () => JSON.stringify({ st: 'error', why: 'noconfirm' }), smStart() {}, smStop() {}, smRect() {}, smPause() {} };
      });
      const tag = kind + ' ' + label + ' ' + w + 'x' + h;
      const panel = kind === 'mirror' ? '#diagBack' : '#iptvDiag';
      const pre = kind === 'mirror' ? '#diagText' : '#iptvDiagText';
      const close = kind === 'mirror' ? '#diagClose' : '#iptvDiagClose';
      const down = kind === 'mirror' ? '#diagDown' : '#iptvDiagDown';
      await p.goto('http://127.0.0.1:' + srv.address().port + (kind === 'mirror' ? '/mirror/?sim=stop' : '/iptv/'), { waitUntil: 'load' });
      await sleep(500);
      if (kind === 'iptv') { const ch = await p.$('.chitem'); if (ch) await ch.click(); await sleep(5000); }
      await p.$eval('#diagBtn', e => e.scrollIntoView());
      await p.click('#diagBtn'); await sleep(300);
      if (kind === 'iptv') await p.$eval(pre, e => { e.textContent = e.textContent + '\n' + Array.from({ length: 80 }, (_, i) => 'extra line ' + i).join('\n'); });
      const m = await p.evaluate((panel, pre, close) => {
        const P = document.querySelector(panel), T = document.querySelector(pre), C = document.querySelector(close);
        const pr = P.getBoundingClientRect(), cr = C.getBoundingClientRect(), tr = T.getBoundingClientRect();
        const cx = tr.left + tr.width / 2, cy = tr.top + Math.min(tr.height / 2, 40);
        const hit = document.elementFromPoint(cx, cy);
        return { panelTop: pr.top, panelBottom: pr.bottom, vh: innerHeight, closeVisible: cr.top >= 0 && cr.bottom <= innerHeight + 1, sh: T.scrollHeight, ch: T.clientHeight, hit: hit && (hit === T || T.contains(hit)), pos: getComputedStyle(P).position, ta: getComputedStyle(T).touchAction, ov: getComputedStyle(T).overflowY };
      }, panel, pre, close);
      ok(tag + ': panel within viewport', m.panelTop >= -1 && m.panelBottom <= m.vh + 1, m);
      ok(tag + ': close button visible', m.closeVisible, m);
      ok(tag + ': text scrollable (scrollHeight > clientHeight)', m.sh > m.ch, m);
      ok(tag + ': text receives touches, overflow-y auto, touch-action pan-y', m.hit && m.ov === 'auto' && /pan-y/.test(m.ta), m);
      // wheel scroll over the text
      const box = await p.$eval(pre, e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 40) }; });
      await p.mouse.move(box.x, box.y); await p.mouse.wheel({ deltaY: 300 }); await sleep(300);
      const afterWheel = await p.$eval(pre, e => e.scrollTop);
      ok(tag + ': wheel scroll changes scrollTop', afterWheel > 0, afterWheel);
      // touch swipe up
      await p.$eval(pre, e => { e.scrollTop = 0; });
      try {
        const t = p.touchscreen;
        await t.touchStart(box.x, box.y + 60); for (let i = 1; i <= 6; i++) { await t.touchMove(box.x, box.y + 60 - i * 20); await sleep(16); } await t.touchEnd();
      } catch (e) {}
      await sleep(500);
      const afterTouch = await p.$eval(pre, e => e.scrollTop);
      ok(tag + ': touch swipe changes scrollTop', afterTouch > 0, afterTouch);
      // tap scroll-down button (car taps / rotary select)
      await p.$eval(pre, e => { e.scrollTop = 0; });
      await p.click(down); await sleep(200);
      const afterBtn = await p.$eval(pre, e => e.scrollTop);
      ok(tag + ': ▼ button scrolls down', afterBtn > 0, afterBtn);
      await p.click(close); await sleep(100);
      ok(tag + ': close hides panel', await p.$eval(panel, e => e.classList.contains('hidden') || getComputedStyle(e).display === 'none'));
      ok(tag + ': no page errors', errs.length === 0, errs);
      await p.close();
    }
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED ' + fail : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
