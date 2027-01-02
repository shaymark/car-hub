// 2.54: every navigation screen offers one button that opens the in-app Waze / Google Maps picker.
const pp = require(process.env.PP || '/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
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

(async () => {
  await new Promise(r => srv.on('listening', r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  for (const [size, w, h] of [['car', 1280, 720], ['small-car', 800, 480], ['phone', 412, 915], ['narrow-phone', 320, 568]]) {
    const cases = [
      { name: 'food', url: '/foodmap/?open=n267236088', w: '#cNav', ll: [32.476095, 34.893687] },
      { name: 'parking', url: '/parking/', w: '#navBtn', ll: [32.07, 34.79], parking: true },
      { name: 'poi', url: '/poi/all.html#p=299563', w: '#dNav', ll: [31.661667, 34.549722] },
      { name: 'shelter-card', url: '/shelter/', w: '#cNav', shelter: 'card' },
      { name: 'shelter-list', url: '/shelter/', w: '#lBody .lrow [data-nav]', shelter: 'list' },
    ];
    for (const c of cases) {
      const ctx = await b.createBrowserContext();
      const p = await ctx.newPage();
      await p.setViewport({ width: w, height: h });
      await p.setRequestInterception(true);
      p.on('request', r => r.url().startsWith('http://127.0.0.1') ? r.continue() : r.abort());
      const errs = []; p.on('pageerror', e => errs.push(String(e)));
      await p.evaluateOnNewDocument(() => {
        try { localStorage.setItem('carhub.analytics', '0'); } catch (e) {}
        window.__calls = [];
        const pk = JSON.stringify({ mode: 'lots', lots: [], perm: true, notif: true, spot: { at: Date.now(), lat: 32.07, lon: 34.79, acc: 9, floor: '1', agoS: 60 } });
        window.AACar = {
          navigateWith: (app, lat, lon, name) => window.__calls.push([app, lat, lon, name]),
          pkNavigate: app => window.__calls.push([app, 32.07, 34.79, 'הרכב שלי']),
          navigate: () => window.__calls.push(['legacy-waze']),
          navigateGoogleMaps: () => window.__calls.push(['legacy-google']),
          pkState: () => pk, dtState: () => '{}',
          orefState: () => '{}',
        };
      });
      await p.goto('http://127.0.0.1:' + srv.address().port + c.url, { waitUntil: 'load' });
      await sleep(c.shelter ? 1200 : 700);
      let ll = c.ll;
      if (c.shelter) {
        ll = await p.evaluate(kind => {
          window.__shelter.setFix({ lat: 31.6688, lon: 34.5743 });
          if (document.getElementById('list').classList.contains('hidden')) document.getElementById('listBtn').click();
          const n = window.__shelter.nearest(15)[0];
          if (kind === 'card') document.querySelector('#lBody .lrow').click();
          return [n.lat, n.lon];
        }, c.shelter);
        await sleep(200);
      }
      const label = size + ' ' + c.name;
      const info = await p.evaluate(sel => {
        const e = document.querySelector(sel);
        if (!e) return null;
        e.scrollIntoView({ block: 'center', inline: 'center' });
        const r = e.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        const group = e.closest('.ch-navpair');
        return { text: e.textContent.trim(), width: Math.round(r.width), height: Math.round(r.height),
          count: group ? group.querySelectorAll('button,a').length : 0,
          oldButtons: document.body.innerText.includes('נווט עם Waze') || document.body.innerText.includes('נווט עם Google Maps'),
          hit: !!top && (top === e || e.contains(top)) };
      }, c.w);
      ok(label + ': one large navigate button', info && info.text === '🧭 נווט' && info.count === 1 && !info.oldButtons &&
        info.height >= 64 && info.width >= 100, info);
      ok(label + ': button is reachable', info && info.hit, info);

      async function openPicker() {
        await p.$eval(c.w, e => e.click());
        return p.evaluate(() => {
          const dialogs = document.querySelectorAll('#ch-navpicker');
          const d = dialogs[0];
          if (!d) return null;
          const buttons = [...d.querySelectorAll('button')].map(e => {
            const r = e.getBoundingClientRect();
            const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { text: e.textContent.trim(), width: Math.round(r.width), height: Math.round(r.height),
              inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1,
              hit: !!top && (top === e || e.contains(top)) };
          });
          const disc = d.querySelector('.ch-np-disc');
          return { count: dialogs.length, role: d.querySelector('[role=dialog]') ? 'dialog' : null, buttons,
            disc: disc ? disc.textContent : null,
            expectedDisc: document.body.classList.contains('shelter') ? document.getElementById('disclaimer').textContent : null };
        });
      }
      const state = () => p.evaluate(() => ({ open: !!document.getElementById('ch-navpicker'), calls: window.__calls.slice() }));

      const picker = await openPicker();
      ok(label + ': opens Waze, Google Maps and cancel picker without launching', picker && picker.count === 1 && picker.role === 'dialog' &&
        JSON.stringify(picker.buttons.map(x => x.text)) === JSON.stringify(['Waze', 'Google Maps', 'ביטול']) &&
        (await state()).calls.length === 0, picker);
      ok(label + ': picker buttons are large and reachable', picker && picker.buttons.length === 3 &&
        picker.buttons.every(x => x.height >= 64 && x.width >= 100 && x.inside && x.hit), picker);
      if (c.shelter) ok(label + ': shelter disclaimer remains in picker', picker && picker.disc && picker.disc === picker.expectedDisc, picker);
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, size + '-' + c.name + '-picker.png') });

      await p.click('#ch-navpicker .ch-np-cancel');
      let st = await state();
      ok(label + ': cancel closes without launching', !st.open && st.calls.length === 0, st);

      await openPicker();
      await p.keyboard.press('Escape');
      st = await state();
      ok(label + ': Escape closes without launching', !st.open && st.calls.length === 0, st);

      await openPicker();
      await p.mouse.click(3, 3);
      st = await state();
      ok(label + ': tapping outside closes without launching', !st.open && st.calls.length === 0, st);

      for (const [i, app] of ['waze', 'google'].entries()) {
        const again = await openPicker();
        await p.click('#ch-navpicker [data-nav-app="' + app + '"]');
        st = await state();
        const call = st.calls[i];
        ok(label + ': choosing ' + app + ' closes and calls shared launcher once', again && !st.open && st.calls.length === i + 1 &&
          call[0] === app && Math.abs(call[1] - ll[0]) < 1e-5 && Math.abs(call[2] - ll[1]) < 1e-5, { st, ll });
      }
      if (c.name === 'shelter-list') {
        const second = await p.evaluate(() => {
          const rows = document.querySelectorAll('#lBody .lrow[data-k]');
          if (rows.length < 2) return null;
          rows[1].querySelector('[data-nav]').click();
          const n = window.__shelter.nearest(15)[1];
          document.querySelector('#ch-navpicker [data-nav-app="google"]').click();
          return { n: [n.lat, n.lon], call: window.__calls[window.__calls.length - 1], cardHidden: document.getElementById('card').classList.contains('hidden') };
        });
        ok(label + ': another list row navigates to its own shelter', second && second.call && second.cardHidden &&
          Math.abs(second.call[1] - second.n[0]) < 1e-5 && Math.abs(second.call[2] - second.n[1]) < 1e-5, second);
      }
      if (c.name === 'food') {
        const food = await p.evaluate(() => {
          const n = document.getElementById('cName').getBoundingClientRect();
          const c = document.getElementById('card').getBoundingClientRect();
          return { nameTop: n.top, cardTop: c.top, visible: n.height > 0 && n.top >= c.top - 1 && n.bottom <= c.bottom };
        });
        ok(label + ': restaurant details remain visible', food.visible, food);
      }
      ok(label + ': no page errors', errs.length === 0, errs);
      if (process.env.SHOTS) {
        await p.evaluate(s => { const e = document.querySelector(s); if (e) e.scrollIntoView({ block: 'center' }); }, c.w);
        await p.screenshot({ path: path.join(process.env.SHOTS, size + '-' + c.name + '.png') });
      }
      await ctx.close();
    }
  }
  await b.close(); srv.close();
  console.log(fail ? 'FAILED ' + fail : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
