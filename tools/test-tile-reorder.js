// Browser test: reorder home tiles with pointer dragging and arrow buttons.
const pp = require(process.env.PP || (require('fs').existsSync('/workspace/media-tile-work/pp/node_modules/puppeteer-core')
  ? '/workspace/media-tile-work/pp/node_modules/puppeteer-core' : '/workspace/iptv-work/pp/node_modules/puppeteer-core'));
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
let future = false;
const srv = http.createServer((q, s) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u.endsWith('/')) u += 'index.html';
  const f = path.join(ROOT, u);
  if (!f.startsWith(ROOT + '/') || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
  let body = fs.readFileSync(f);
  if (future && u === '/common/hometiles.js') body = Buffer.from(body.toString().replace("    { id: 'poi'", "    { id: 'futuretile', ic: '🆕', name: 'חדש' },\n    { id: 'poi'"));
  if (future && u === '/index.html') body = Buffer.from(body.toString().replace('<main class="grid">', '<main class="grid"><a class="tile" data-tile="futuretile" href="#">new</a>'));
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
  s.end(body);
});
let fails = 0, count = 0;
function ok(name, cond, extra) {
  count++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (!cond && extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
  if (!cond) fails++;
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = process.env.BASE_URL || 'http://127.0.0.1:' + srv.address().port;
  const b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  try {
    for (const [name, width, height, mode] of [
      ['phone-320', 320, 640, 'touch'],
      ['phone-360', 360, 800, 'touch'],
      ['car-1280', 1280, 720, 'car'],
      ['car-800', 800, 480, 'car']
    ]) {
      const ctx = await b.createBrowserContext();
      const p = await ctx.newPage();
      future = false;
      await p.setViewport({ width, height, deviceScaleFactor: 1, isMobile: mode === 'touch', hasTouch: true });
      const errors = [];
      p.on('pageerror', e => errors.push(String(e)));
      await p.setRequestInterception(true);
      p.on('request', r => {
        const u = r.url();
        if (u.includes('/api/') || /mixpanel|abacus/.test(u) || !u.startsWith(base)) r.abort().catch(() => {});
        else r.continue().catch(() => {});
      });
      await p.evaluateOnNewDocument(car => {
        localStorage.setItem('carhub.analytics', '0');
        if (car) window.AACar = { anSurface: () => 'car' };
      }, mode === 'car');
      const T = (n, c, x) => ok(name + ': ' + n, c, x);
      const settings = () => p.evaluate(() => [...document.querySelectorAll('#htList .trow')].map(e => e.dataset.tile));
      const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('carhub.homeTiles') || 'null'));
      const sel = id => `#htList .trow[data-tile="${id}"]`;
      async function tap(s) {
        await p.bringToFront();
        await p.$eval(s, e => e.scrollIntoView({ block: 'center' }));
        await sleep(50);
        if (mode === 'touch') await p.tap(s); else await p.click(s);
        await sleep(60);
      }
      const cdp = await p.createCDPSession();
      async function drag(id, targetIndex, cancel) {
        await p.evaluate(() => {
          // Put the tile settings list near the top, below the sticky header.
          const l = document.getElementById('htList');
          const top = document.querySelector('body > .top').getBoundingClientRect().height;
          window.scrollBy(0, l.getBoundingClientRect().top - top - 4);
        });
        await sleep(80);
        const pts = await p.evaluate((id, targetIndex) => {
          const rr = [...document.querySelectorAll('#htList .trow')];
          const from = rr.findIndex(r => r.dataset.tile === id);
          const h = rr[from].querySelector('.ht-drag').getBoundingClientRect();
          const t = rr[targetIndex].getBoundingClientRect();
          return { x: h.left + h.width / 2, y: h.top + h.height / 2, end: targetIndex > from ? t.bottom - 5 : t.top + 5 };
        }, id, targetIndex);
        if (mode === 'touch' || width === 1280) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts.x, y: pts.y }] });
          for (let i = 1; i <= 8; i++) {
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pts.x, y: pts.y + (pts.end - pts.y) * i / 8 }] });
            await sleep(30);
          }
          await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
        } else {
          await p.mouse.move(pts.x, pts.y);
          await p.mouse.down();
          for (let i = 1; i <= 8; i++) {
            await p.mouse.move(pts.x, pts.y + (pts.end - pts.y) * i / 8);
            await sleep(30);
          }
          await p.mouse.up();
        }
        await sleep(450);
      }

      await p.goto(base + '/settings/', { waitUntil: 'load' });
      await p.evaluate(() => localStorage.setItem('carhub.homeTiles', JSON.stringify(['youtube'])));
      await p.reload({ waitUntil: 'load' });
      const initial = await settings();
      T('legacy hidden settings load', same((await p.evaluate(() => CarHubHomeTiles.hidden())), ['youtube']));
      T('reset disabled for default order', await p.$eval('#htReset', e => e.disabled && e.textContent.trim() === 'איפוס סדר'));
      T('every row has a drag handle and arrows', await p.evaluate(() => [...document.querySelectorAll('#htList .trow')].every(r =>
        r.querySelector('.ht-drag')?.textContent === '☰' && getComputedStyle(r.querySelector('.ht-drag')).touchAction === 'none' &&
        r.querySelectorAll('[data-move]').length === 2)));
      const layout = await p.evaluate(() => {
        const bad = [];
        for (const r of document.querySelectorAll('#htList .trow')) {
          const rr = r.getBoundingClientRect();
          const cs = [...r.querySelectorAll('.ht-drag,.tn,.ht-arrows,.ht-vis')].map(e => e.getBoundingClientRect());
          cs.forEach((c, i) => {
            if (c.left < rr.left - 1 || c.right > rr.right + 1 || c.top < rr.top - 1 || c.bottom > rr.bottom + 1) bad.push(r.dataset.tile + ':outside:' + i);
            cs.slice(i + 1).forEach((d, j) => {
              if (Math.min(c.right, d.right) - Math.max(c.left, d.left) > 1 && Math.min(c.bottom, d.bottom) - Math.max(c.top, d.top) > 1)
                bad.push(r.dataset.tile + ':overlap:' + i + ':' + (i + j + 1));
            });
          });
        }
        return { bad, overflow: document.documentElement.scrollWidth > innerWidth };
      });
      T('controls fit without overlap', !layout.bad.length && !layout.overflow, layout);

      await drag(initial[0], 2);
      let expected = [initial[1], initial[2], initial[0], ...initial.slice(3)];
      T('dragging down reorders the list', same(await settings(), expected), { got: (await settings()).slice(0, 5), expected: expected.slice(0, 5) });
      T('order saved with hidden tiles in the same key', same(await stored(), { h: ['youtube'], order: expected }), await stored());

      await drag(initial[0], 0);
      T('dragging up restores original position', same(await settings(), initial), (await settings()).slice(0, 5));

      await p.evaluate(() => window.scrollTo(0, 0));
      await tap(sel(initial[0]) + ' [data-move="-1"]');
      T('up arrow does nothing on first tile', same(await settings(), initial));
      await tap(sel(initial[0]) + ' [data-move="1"]');
      expected = initial.slice();
      [expected[0], expected[1]] = [expected[1], expected[0]];
      T('down arrow moves tile down', same(await settings(), expected));
      await tap(sel(initial[0]) + ' [data-move="-1"]');
      T('up arrow moves tile up', same(await settings(), initial));

      await tap(sel('settings') + ' [data-move="-1"]');
      T('settings tile can be reordered', (await settings()).indexOf('settings') === initial.length - 2);

      if (mode === 'touch' || width === 1280) {
        const before = await settings(), beforeStored = await stored();
        await drag(before[0], 2, true);
        T('cancelled drag keeps previous order', same(await settings(), before) && same(await stored(), beforeStored), { before: before.slice(0,4), after: (await settings()).slice(0,4) });
      }

      if (mode === 'car') {
        const before = await settings();
        await p.evaluate(() => {
          const l = document.getElementById('htList');
          const top = document.querySelector('body > .top').getBoundingClientRect().height;
          window.scrollBy(0, l.getBoundingClientRect().top - top - 4);
        });
        await p.click(sel(before[0]) + ' .ht-drag');
        T('car handle selects a tile for Android Auto swipes', await p.evaluate(() => !!(window.AAInput && AAInput.steer)));
        await p.evaluate(() => {
          const r = [...document.querySelectorAll('#htList .trow')].map(e => e.getBoundingClientRect());
          AAInput.steer(0, (r[1].top - r[0].top));
          AAInput.end();
        });
        const exp = before.slice(); [exp[0], exp[1]] = [exp[1], exp[0]];
        T('Android Auto swipe moves selected tile', same(await settings(), exp), { got: (await settings()).slice(0,4), exp: exp.slice(0,4) });
        T('normal car scrolling restored after dropping', await p.evaluate(() => !(window.AAInput && AAInput.steer)));
      }

      await tap(sel('spy') + ' .sw');
      const finalOrder = await settings();
      let st = await stored();
      T('toggling visibility preserves order', same(st.h.slice().sort(), ['spy', 'youtube']) && same(st.order, finalOrder), st);
      await p.reload({ waitUntil: 'load' });
      T('order persists after reload', same(await settings(), finalOrder));

      const home = await ctx.newPage();
      home.on('pageerror', e => errors.push(String(e)));
      await home.setViewport({ width, height });
      await home.setRequestInterception(true);
      home.on('request', r => {
        const u = r.url();
        if (u.includes('/api/') || /mixpanel|abacus/.test(u) || !u.startsWith(base)) r.abort().catch(() => {});
        else r.continue().catch(() => {});
      });
      await home.goto(base + '/', { waitUntil: 'load' });
      const homeOrder = () => home.evaluate(() => [...document.querySelectorAll('main.grid > [data-tile]')].map(e => e.dataset.tile));
      T('home renders saved order', same(await homeOrder(), finalOrder), await homeOrder());
      T('home keeps hidden tiles hidden', await home.evaluate(() => ['spy','youtube'].every(id => document.querySelector(`[data-tile="${id}"]`).classList.contains('hid'))));

      await p.bringToFront();
      await tap('#htAll');
      st = await stored();
      T('show all preserves order', st && same(st.h, []) && same(st.order, finalOrder), st);
      await tap(sel('spy') + ' .sw');
      await tap('#htReset');
      T('reset restores default settings order', same(await settings(), initial));
      T('reset preserves visibility settings', same(await stored(), ['spy']), await stored());
      await sleep(300);
      T('open home screen receives reset', same(await homeOrder(), initial), await homeOrder());

      if (!process.env.BASE_URL) {
        await p.evaluate(() => {
          const o = CarHubHomeTiles.catalog.map(c => c.id).reverse();
          localStorage.setItem('carhub.homeTiles', JSON.stringify({ h: ['youtube'], order: ['settings', 'removed-tile', 'settings', ...o.filter(x => x !== 'settings')] }));
        });
        const previous = await p.evaluate(() => CarHubHomeTiles.order());
        future = true;
        await p.reload({ waitUntil: 'load' });
        await home.reload({ waitUntil: 'load' });
        T('new tile appears at end of settings', same(await settings(), [...previous, 'futuretile']), await settings());
        T('new tile appears visible at end of home', same(await homeOrder(), [...previous, 'futuretile']) &&
          await home.$eval('[data-tile="futuretile"]', e => !e.classList.contains('hid')), await homeOrder());
        await tap('#htReset');
        T('reset returns to the new version default order', (await settings())[0] === 'futuretile');
        future = false;
      }
      T('no page errors', errors.length === 0, errors);
      await ctx.close();
    }
  } finally {
    await b.close(); srv.close();
  }
  console.log(fails ? `FAILED ${fails} of ${count}` : `ALL PASS (${count})`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
