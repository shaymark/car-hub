// 2.41: fullscreen on a narrow Coolwalk half-screen surface with Android Auto's strip / fullscreen button on the RIGHT
// (--aa-right: 88px; --aa-top: 72px) must not shrink or shift the page: no horizontal overflow, the full-bleed media
// (video box / canvas / mirror frame / body) keeps the same rect as with no insets, on every page, in RTL and LTR.
// usage: node tools/test-halfscreen-insets.js
const pp = require(process.env.PP || '/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0, passes = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x !== undefined ? '  ' + JSON.stringify(x) : '')); if (c) passes++; else fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8900 + (process.pid % 90);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); } s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const PAGES = { '/': 'body', '/iptv/': '.pbox, #pbox, video', '/mirror/': '#fbox', '/viz/': '#cv', '/youtube/': '#watch .pbox', '/media/': '#player .pbox' };
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  for (const [w, h] of [[400, 480], [480, 480], [534, 480]]) for (const dir of ['rtl', 'ltr']) for (const pg of Object.keys(PAGES)) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: h });
    const errs = []; p.on('pageerror', e => errs.push(String(e)));
    await p.goto('http://localhost:' + PORT + pg, { waitUntil: 'load' });
    await p.evaluate((dir) => { document.documentElement.dir = dir; document.documentElement.classList.add('aafs'); document.body.classList.add('fs', 'truefs'); }, dir);
    await sleep(350);
    const m = () => p.evaluate((sel) => {
      const e = document.querySelector(sel) || document.body; const r = e.getBoundingClientRect();
      return { box: [r.x, r.y, r.width, r.height].map(v => Math.round(v)), sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, scale: +(window.visualViewport ? visualViewport.scale : 1).toFixed(3) };
    }, PAGES[pg]);
    const base = await m();
    const set = (l, r) => p.evaluate((l, r) => { const s = document.documentElement.style; s.setProperty('--aa-top', '72px'); s.setProperty('--aa-left', l + 'px'); s.setProperty('--aa-right', r + 'px'); s.setProperty('--aa-bottom', '0px'); }, l, r);
    await set(0, 88); await sleep(200); const right = await m();
    await set(88, 0); await sleep(200); const left = await m();
    const tag = w + 'x' + h + ' ' + dir + ' ' + pg;
    ok(tag + ': right inset - media rect unchanged', JSON.stringify(right.box) === JSON.stringify(base.box), { base: base.box, right: right.box });
    ok(tag + ': left inset - media rect unchanged', JSON.stringify(left.box) === JSON.stringify(base.box), { left: left.box });
    ok(tag + ': no horizontal overflow / zoom', right.sw <= w && right.bw <= w && left.sw <= w && right.scale === 1, right);
    ok(tag + ': 0 page errors', errs.length === 0, errs);
    await p.close();
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASS (' + passes + ')');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(1); });
