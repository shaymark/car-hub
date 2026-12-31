const pp = require('/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = process.env.ROOT || require('path').join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(d); }); }).listen(0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (n, c, x) => { if (c) { pass++; console.log('  PASS ' + n); } else { fail++; console.log('  FAIL ' + n + ' ' + JSON.stringify(x)); } };
(async () => {
  await new Promise(r => srv.on('listening', r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  for (const [label, w, h] of [['phone', 412, 915], ['car', 1280, 720]]) for (const kind of ['mirror', 'iptv']) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: h, hasTouch: true });
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.evaluateOnNewDocument(() => {
      window.__swipes = [];
      const log = Array.from({ length: 80 }, (_, i) => 'line ' + i);
      window.AACar = { smDiag: () => JSON.stringify({ app: '2.51', log }), smState: () => JSON.stringify({ st: 'error', why: 'noconfirm' }), smStart() {}, smStop() {}, smRect() {}, smPause() {}, smSwipe(a, b2) { window.__swipes.push([a, b2]); return '{}'; } };
    });
    const tag = kind + ' ' + label;
    const panel = kind === 'mirror' ? '#diagBack' : '#iptvDiag', pre = kind === 'mirror' ? '#diagText' : '#iptvDiagText', close = kind === 'mirror' ? '#diagClose' : '#iptvDiagClose';
    await p.goto('http://127.0.0.1:' + srv.address().port + (kind === 'mirror' ? '/mirror/?sim=stop' : '/iptv/'), { waitUntil: 'load' });
    await sleep(500);
    if (kind === 'iptv') { await sleep(4000); }
    await p.$eval('#diagBtn', e => e.scrollIntoView());
    await p.click('#diagBtn'); await sleep(300);
    if (kind === 'iptv') await p.$eval(pre, e => { e.textContent += '\n' + Array.from({ length: 80 }, (_, i) => 'extra ' + i).join('\n'); });
    const st = await p.evaluate((panel) => {
      const P = document.querySelector(panel), r = P.getBoundingClientRect();
      return { parent: P.parentElement === document.body, lock: document.body.classList.contains('diaglock') && document.documentElement.classList.contains('diaglock'), pe: getComputedStyle(P).pointerEvents, covers: r.left <= 0 && r.top <= 0 && r.right >= innerWidth - 1 && r.bottom >= innerHeight - 1, bodyOv: getComputedStyle(document.body).overflowY };
    }, panel);
    ok(tag + ': overlay is a direct child of body', st.parent, st);
    ok(tag + ': overlay covers the full viewport', st.covers, st);
    ok(tag + ': background scroll locked while open', st.lock && st.bodyOv === 'hidden', st);
    ok(tag + ': overlay pointer-events not none', st.pe !== 'none', st);
    // touch on the backdrop padding / outside the text must not scroll anything behind
    const bg = () => p.evaluate(() => ({ list: (document.getElementById('chList') || {}).scrollTop || 0, win: scrollY, body: document.body.scrollTop }));
    const before = await bg();
    const edge = await p.evaluate((panel) => { const P = document.querySelector(panel); const pts = [[3, 3], [innerWidth - 3, innerHeight - 3], [innerWidth / 2, 2]]; for (const [x, y] of pts) { const el = document.elementFromPoint(x, y); if (el && (el === P || P.contains(el))) return { x, y }; } return null; }, panel);
    ok(tag + ': backdrop edge belongs to the overlay', !!edge, edge);
    if (edge) { const t = p.touchscreen; await t.touchStart(edge.x, edge.y); for (let i = 1; i <= 6; i++) { await t.touchMove(edge.x, Math.max(1, edge.y - i * 15) + (edge.y < 10 ? i * 15 : 0)); await sleep(16); } await t.touchEnd(); await sleep(400); }
    const after = await bg();
    ok(tag + ': swipe on backdrop does not scroll background', JSON.stringify(before) === JSON.stringify(after), { before, after });
    // car drag relay (AAInput.steer) while open scrolls the panel text, not the background
    await p.$eval(pre, e => { e.scrollTop = 0; });
    const b2 = await bg();
    await p.evaluate(() => { for (let i = 0; i < 5; i++) window.AAInput && AAInput.steer(0, -40); window.AAInput && AAInput.end && AAInput.end(); });
    await sleep(500);
    const carPre = await p.$eval(pre, e => e.scrollTop);
    const a2 = await bg();
    const sw = await p.evaluate(() => window.__swipes.length);
    ok(tag + ': car drag scrolls panel text', carPre > 0, carPre);
    ok(tag + ': car drag does not scroll background or reach mirrored phone', JSON.stringify(b2) === JSON.stringify(a2) && sw === 0, { b2, a2, sw });
    await p.click(close); await sleep(150);
    const unlocked = await p.evaluate(() => !document.body.classList.contains('diaglock') && !document.documentElement.classList.contains('diaglock'));
    ok(tag + ': lock removed on close', unlocked);
    // after close, car drag behaves as before (IPTV: channel list scrolls)
    if (kind === 'iptv') {
      const l0 = await p.$eval('#chList', e => e.scrollTop);
      await p.evaluate(() => { for (let i = 0; i < 5; i++) AAInput.steer(0, -40); });
      const l1 = await p.$eval('#chList', e => e.scrollTop);
      ok(tag + ': after close, car drag scrolls channel list again', l1 > l0, { l0, l1 });
    }
    ok(tag + ': no page errors', errs.length === 0, errs);
    await p.close();
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED ' + fail : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
