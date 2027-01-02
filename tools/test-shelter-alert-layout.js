// 2.54: the Home Front Command alert opt-in must be fully visible and clickable, never covered by the
// disclaimer, also when the disclaimer wraps to 2-3 lines on narrow screens.
const pp = require(process.env.PP || '/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(path.join(ROOT, p), (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(d);
  });
}).listen(0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(n, c, x) { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + ' ' + JSON.stringify(x)); } }

const sizes = [
  ['car', 1280, 720], ['small-car', 800, 480], ['narrow-car', 480, 800],
  ['phone', 412, 915], ['phone-360', 360, 740], ['phone-320', 320, 568],
];

(async () => {
  await new Promise(r => srv.on('listening', r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  for (const [size, w, h] of sizes) {
    for (const alert of [false, true]) {
      const ctx = await b.createBrowserContext();
      const p = await ctx.newPage();
      await p.setViewport({ width: w, height: h });
      await p.setRequestInterception(true);
      p.on('request', r => r.url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
      const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.evaluateOnNewDocument(() => {
        try { localStorage.setItem('carhub.analytics', '0'); } catch (e) {}
        window.__alert = { enabled: false, ok: true };
        window.AACar = {
          orefState: () => JSON.stringify(window.__alert),
          orefSetEnabled: on => { window.__alert.enabled = on; },
          navigateWith: () => {}, dtState: () => '{}',
        };
      });
      await p.goto('http://127.0.0.1:' + srv.address().port + '/shelter/', { waitUntil: 'load' });
      await sleep(900);
      if (alert) {
        await p.evaluate(() => {
          window.__alert = { enabled: true, ok: true, checkedAt: Date.now(), alert: { active: true, title: 'ירי רקטות וטילים', areas: ['אשקלון', 'תל אביב'], desc: 'היכנסו למרחב המוגן' } };
          window.__aaOref();
        });
        await sleep(200);
      }
      const label = size + (alert ? ' alert' : '');
      const m = await p.evaluate(() => {
        const rect = e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
        const tools = document.getElementById('alertTools'), box = document.getElementById('alertOpt');
        const lab = box.closest('label'), disc = document.getElementById('disclaimer'), top = document.querySelector('.top.fbar');
        const overlap = (a, c) => a.l < c.r - 0.5 && c.l < a.r - 0.5 && a.t < c.b - 0.5 && c.t < a.b - 0.5;
        const inside = a => a.l >= -0.5 && a.t >= -0.5 && a.r <= innerWidth + 0.5 && a.b <= innerHeight + 0.5;
        const hit = e => {
          const r = e.getBoundingClientRect();
          const pts = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.85]];
          return pts.every(([fx, fy]) => { const t = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); return t && (t === e || e.contains(t)); });
        };
        const ds = getComputedStyle(disc), lh = parseFloat(ds.lineHeight) || parseFloat(ds.fontSize) * 1.25;
        const discLines = Math.round((disc.clientHeight - parseFloat(ds.paddingTop) - parseFloat(ds.paddingBottom)) / lh);
        const R = { tools: rect(tools), box: rect(box), lab: rect(lab), disc: rect(disc), top: rect(top) };
        return {
          shown: !tools.classList.contains('hidden'), discLines,
          toolsPos: getComputedStyle(tools).position, discPos: ds.position,
          boxInside: inside(R.box) && inside(R.lab), discInside: inside(R.disc),
          overlapDisc: overlap(R.tools, R.disc) || overlap(R.lab, R.disc),
          belowTop: R.tools.t >= R.top.b - 0.5, aboveDisc: R.tools.b <= R.disc.t + 0.5,
          boxHit: hit(box), labelHit: hit(lab),
          discText: disc.textContent.includes('יש לפעול לפי הנחיות פיקוד העורף'),
          banner: !document.getElementById('alertBanner').classList.contains('hidden'),
          R,
        };
      });
      ok(label + ': opt-in row is shown', m.shown, m);
      ok(label + ': checkbox and label fully inside the screen', m.boxInside, m.R);
      ok(label + ': checkbox and label are clickable (not covered)', m.boxHit && m.labelHit, m);
      ok(label + ': opt-in does not overlap the disclaimer', !m.overlapDisc && m.aboveDisc, m.R);
      ok(label + ': opt-in sits near the top, under the top bar', m.belowTop && m.R.tools.t < h * 0.35, m.R);
      ok(label + ': opt-in and disclaimer are in normal flow', m.toolsPos === 'static' && m.discPos !== 'absolute' && m.discPos !== 'fixed', m);
      ok(label + ': disclaimer stays visible', m.discInside && m.discText, m.R);
      if (alert) ok(label + ': alert banner shown', m.banner, m);
      if (w <= 480) ok(label + ': disclaimer wraps to 2-3 lines', m.discLines >= 2 && m.discLines <= 3, m.discLines);

      // Real click toggles the checkbox and calls the native opt-in.
      const before = await p.$eval('#alertOpt', e => e.checked);
      const c = await p.$eval('#alertOpt', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await p.mouse.click(c[0], c[1]);
      await sleep(150);
      const after = await p.evaluate(() => ({ checked: document.getElementById('alertOpt').checked, native: window.__alert.enabled }));
      ok(label + ': tapping the checkbox toggles it', after.checked === !before && after.native === !before, { before, after });

      // With the list open, the list starts below the opt-in row.
      await p.evaluate(() => document.getElementById('listBtn').click()); await sleep(1100);
      const lst = await p.evaluate(() => {
        const l = document.getElementById('list').getBoundingClientRect(), t = document.getElementById('alertTools').getBoundingClientRect();
        return { hidden: document.getElementById('list').classList.contains('hidden'), listTop: l.top, toolsBottom: t.bottom };
      });
      ok(label + ': open list starts below the opt-in row', !lst.hidden && lst.listTop >= lst.toolsBottom - 0.5, lst);
      ok(label + ': no page errors', errs.length === 0, errs);
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, label.replace(' ', '-') + '.png') });
      await ctx.close();
    }
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED ' + fail : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
