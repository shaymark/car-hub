// Shelter list scrolling and compact, dismissible Home Front Command alerts.
const pp = require(process.env.PP || '/workspace/iptv-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + ' ' + JSON.stringify(x)); } };

const areas = Array.from({ length: 120 }, (_, i) => 'יישוב לדוגמה מספר ' + (i + 1));
areas.splice(60, 0, 'אשקלון - מערב');
const alert = id => ({ id, cat: '1', active: true, title: 'ירי רקטות וטילים', areas,
  desc: 'יש להיכנס למרחב מוגן ולהישאר בו עד להנחיה נוספת. '.repeat(20) });

(async () => {
  let srv = null, base = process.env.BASE;
  if (!base) {
    srv = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
      fs.readFile(path.join(ROOT, p), (e, d) => {
        if (e) { res.writeHead(404); res.end(); return; }
        res.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); res.end(d);
      });
    });
    await new Promise(r => srv.listen(0, r));
    base = 'http://127.0.0.1:' + srv.address().port;
  }
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });

  async function open(url, w, h, withAlert) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: w, height: h, hasTouch: true, isMobile: w < 500 });
    await p.setRequestInterception(true);
    p.on('request', r => {
      const u = r.url();
      if (u.startsWith(base) && !u.includes('/api/')) r.continue(); else r.abort();
    });
    p.errs = []; p.on('pageerror', e => p.errs.push(e && e.stack ? e.stack : String(e)));
    await p.evaluateOnNewDocument((a) => {
      try { localStorage.setItem('carhub.analytics', '0'); } catch (e) {}
      window.__st = { enabled: true, ok: true, locality: 'אשקלון', checkedAt: Date.now(), alert: a };
      window.AACar = { orefState: () => JSON.stringify(window.__st), orefSetEnabled: () => {},
        navigateWith: () => {}, navigate: () => {}, dtState: () => '{}' };
    }, withAlert ? alert('alert-1') : null);
    await p.goto(base + url, { waitUntil: 'load' });
    await sleep(700);
    if (url.startsWith('/shelter')) {
      for (let i = 0; i < 20; i++) {
        if (await p.evaluate(() => window.__shelter && window.__shelter.pts().length > 0)) break;
        await sleep(200);
      }
      await p.evaluate(() => window.__shelter.setFix({ lat: 31.6688, lon: 34.5743 }));
      await sleep(250);
    }
    p.done = () => ctx.close();
    return p;
  }

  async function swipe(p, selector, dy = 180) {
    const pt = await p.evaluate(sel => {
      const e = document.querySelector(sel);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      const top = Math.max(r.top, 0), bottom = Math.min(r.bottom, innerHeight);
      return { x: r.left + r.width / 2, y: top + (bottom - top) * 0.8, h: bottom - top };
    }, selector);
    if (!pt) return;
    const dist = Math.max(10, Math.min(dy, pt.h - 8));
    const cdp = await p.createCDPSession();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pt.x, y: pt.y }] });
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pt.x, y: pt.y - dist * i / 8 }] });
      await sleep(20);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    await sleep(200);
  }

  const mapState = p => p.evaluate(() => {
    const m = window.__shelter.map, c = m.getCenter();
    return { lat: c.lat, lng: c.lng, zoom: m.getZoom() };
  });
  const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lng - b.lng) < 1e-7 && a.zoom === b.zoom;

  try {
    const sizes = [['car', 1280, 720], ['small-car', 800, 480], ['phone-360', 360, 740], ['phone-320', 320, 568]];
    for (const [size, w, h] of sizes) {
      // Long list without an alert.
      {
        const p = await open('/shelter/', w, h, false);
        await p.evaluate(() => { if (document.getElementById('list').classList.contains('hidden')) document.getElementById('listBtn').click(); });
        await sleep(300);
        const before = await mapState(p);
        const initial = await p.evaluate(() => {
          const l = document.getElementById('list'), body = document.getElementById('lBody');
          const cs = getComputedStyle(l);
          return { rows: body.querySelectorAll('.lrow[data-k]').length, sh: body.scrollHeight, ch: body.clientHeight,
            overflow: cs.overflowY, touch: cs.touchAction, overscroll: cs.overscrollBehaviorY || cs.overscrollBehavior,
            noClick: !!l._leaflet_disable_click };
        });
        ok(size + ': long list is scrollable panel', initial.rows === 15 && initial.sh > initial.ch + 20 &&
          initial.overflow === 'auto' && initial.touch === 'pan-y' && initial.overscroll === 'contain', initial);
        ok(size + ': Leaflet click propagation disabled on list', initial.noClick, initial);

        await swipe(p, '#lBody');
        const t1 = await p.evaluate(() => document.getElementById('lBody').scrollTop);
        ok(size + ': touch swipe scrolls the list', t1 > 10, t1);
        await swipe(p, '#lBody');
        const pt = await p.$eval('#lBody', e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
        const beforeWheel = await p.evaluate(() => document.getElementById('lBody').scrollTop);
        await p.mouse.move(pt[0], pt[1]);
        await p.mouse.wheel({ deltaY: 160 });
        await sleep(400);
        const afterWheel = await p.evaluate(() => document.getElementById('lBody').scrollTop);
        ok(size + ': wheel scrolls the list', afterWheel > beforeWheel, { beforeWheel, afterWheel });

        await p.evaluate(() => {
          const l = document.getElementById('list');
          window.__escaped = [];
          const h = e => { if (l.contains(e.target)) window.__escaped.push(e.type); };
          ['touchstart', 'touchmove', 'mousedown', 'wheel', 'pointerdown'].forEach(t => document.addEventListener(t, h));
          for (const t of ['touchstart', 'touchmove', 'mousedown', 'wheel', 'pointerdown']) {
            document.querySelector('#lBody .lrow').dispatchEvent(new Event(t, { bubbles: true }));
          }
        });
        const escaped = await p.evaluate(() => window.__escaped);
        ok(size + ': list events do not escape the panel', escaped.length === 0, escaped);
        const after = await mapState(p);
        ok(size + ': map stays still while scrolling list', same(before, after), { before, after });

        const keep = await p.evaluate(() => {
          const e = document.getElementById('lBody'), y = e.scrollTop;
          window.__shelter.setFix({ lat: 31.6689, lon: 34.5744 });
          return { y, after: e.scrollTop };
        });
        ok(size + ': location update keeps list scroll', Math.abs(keep.y - keep.after) < 2, keep);

        // Let any zoom or pan animation from the location update finish.
        await p.evaluate(() => window.__shelter.map.stop());
        await sleep(400);
        // Car gestures are forwarded by the existing Android Auto input bridge.
        const car0 = await mapState(p);
        const s0 = await p.evaluate(() => document.getElementById('lBody').scrollTop);
        await p.evaluate(() => window.AAInput.steer(15, -120));
        await sleep(100);
        const s1 = await p.evaluate(() => document.getElementById('lBody').scrollTop);
        ok(size + ': car drag scrolls open list, not map', s1 > s0 && same(car0, await mapState(p)), { s0, s1 });

        await p.evaluate(() => document.getElementById('lClose').click());
        const m0 = await mapState(p);
        await p.evaluate(() => window.AAInput.steer(80, 60));
        await sleep(150);
        ok(size + ': car drag moves map when list is closed', !same(m0, await mapState(p)));
        ok(size + ': list page has no errors', p.errs.length === 0, p.errs);
        await p.done();
      }

      for (const page of ['shelter', 'home']) {
        const label = size + ' ' + page;
        const p = await open(page === 'home' ? '/' : '/shelter/?alert=1', w, h, true);
        const root = page === 'home' ? '#shelterAlert' : '#alertBanner';

        const inspect = () => p.evaluate((root, page) => {
          const e = document.querySelector(root);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          const shown = !e.hidden && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none';
          const hit = el => {
            if (!el) return false;
            const q = el.getBoundingClientRect();
            if (q.width <= 0 || q.height <= 0) return false;
            const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
            return !!t && (t === el || el.contains(t));
          };
          const rect = el => { const q = el.getBoundingClientRect(); return { top: q.top, bottom: q.bottom, left: q.left, right: q.right, height: q.height }; };
          const d = e.querySelector('.cha-details');
          const out = {
            shown, id: e.getAttribute('data-alert-id'), banner: rect(e),
            title: e.querySelector('.cha-title').textContent,
            text: e.querySelector('.cha-text').textContent,
            closeHit: hit(e.querySelector('.cha-close')),
            toggleHit: hit(e.querySelector('.cha-toggle')),
            toggle: e.querySelector('.cha-toggle').textContent.trim(),
            details: { hidden: d.hidden, height: d.getBoundingClientRect().height, max: getComputedStyle(d).maxHeight,
              scroll: d.scrollHeight, client: d.clientHeight, top: d.scrollTop, text: d.textContent },
            position: getComputedStyle(e).position
          };
          if (page === 'shelter') {
            const disc = document.getElementById('disclaimer'), map = document.getElementById('map'), list = document.getElementById('list');
            out.disc = rect(disc); out.discText = disc.textContent;
            out.map = rect(map); out.list = rect(list); out.listShown = !list.classList.contains('hidden');
            const mr = map.getBoundingClientRect();
            let mapVisible = false;
            for (let fx = 0.05; fx < 1 && !mapVisible; fx += 0.1) {
              for (let fy = 0.1; fy < 1 && !mapVisible; fy += 0.2) {
                const t = document.elementFromPoint(mr.left + mr.width * fx, mr.top + mr.height * fy);
                mapVisible = !!t && map.contains(t);
              }
            }
            out.mapVisible = mapVisible;
          } else {
            const d = e.querySelector('.cha-disc');
            out.disc = rect(d); out.discText = d.textContent;
            out.next = rect(e.nextElementSibling);
            const tile = document.querySelector('.tile');
            const tr = tile.getBoundingClientRect();
            out.tileBelow = tr.top >= r.bottom - 1;
            out.tileHit = hit(tile);
          }
          return out;
        }, root, page);

        let m = await inspect();
        ok(label + ': compact banner shows title, type and matched locality', m && m.shown &&
          m.title.includes('התרעת פיקוד העורף') && m.text.includes('ירי רקטות וטילים') && m.text.includes('אשקלון - מערב') &&
          !m.text.includes('יישוב לדוגמה מספר 1') && m.details.hidden && m.banner.height < h * 0.32, m);
        ok(label + ': close and show-all are reachable', m && m.closeHit && m.toggleHit && m.toggle === 'הצג הכל', m);
        ok(label + ': disclaimer is visible and compact', m && m.discText.includes('יש לפעול לפי הנחיות פיקוד העורף') &&
          m.disc.top >= 0 && m.disc.bottom <= h + 1 && m.disc.height > 0 && m.disc.height < h * 0.18, m);
        if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, size + '-' + page + '-collapsed.png') });

        await p.click(root + ' .cha-toggle');
        await sleep(150);
        m = await inspect();
        ok(label + ': show all displays every locality in a capped scrolling area', m && !m.details.hidden &&
          m.details.text.includes('יישוב לדוגמה מספר 1') && m.details.text.includes('יישוב לדוגמה מספר 120') &&
          m.details.height <= 111 && m.details.height <= h * 0.15 && m.details.scroll > m.details.client && m.banner.height < h * 0.48, m);

        if (page === 'shelter') {
          ok(label + ': expanded banner leaves map and list below it', m && m.banner.bottom <= m.map.top + 1 &&
            m.banner.bottom <= m.list.top + 1 && m.mapVisible && m.listShown && m.list.height > 40, m);
        } else {
          ok(label + ': home banner is in normal flow and leaves content reachable', m && m.position !== 'fixed' && m.position !== 'absolute' &&
            m.next.top >= m.banner.bottom - 1 && m.tileBelow, m);
        }

        const map0 = page === 'shelter' ? await mapState(p) : null;
        await swipe(p, root + ' .cha-details', 80);
        let after = await inspect();
        ok(label + ': expanded localities scroll', after && after.details.top > 0 &&
          (page !== 'shelter' || same(map0, await mapState(p))), after && after.details);
        if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, size + '-' + page + '-expanded.png') });

        const refreshed = await p.evaluate((root, a) => {
          window.__st.alert = a; window.__aaOref();
          const d = document.querySelector(root + ' .cha-details');
          return { hidden: d.hidden, top: d.scrollTop };
        }, root, alert('alert-1'));
        ok(label + ': refresh keeps expanded details', !refreshed.hidden && refreshed.top > 0, refreshed);

        if (page === 'shelter') {
          // Close the list and open a shelter card to check the Navigate button.
          await p.evaluate(() => {
            document.getElementById('lClose').click();
          });
          await p.evaluate(() => {
            document.getElementById('listBtn').click();
            document.querySelector('#lBody .lrow .lt').click();
          });
          await sleep(200);
          const nav = await p.evaluate(root => {
            const b = document.querySelector('#cNav'), a = document.querySelector(root);
            const r = b.getBoundingClientRect();
            const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { card: !document.getElementById('card').classList.contains('hidden'), hit: !!t && (t === b || b.contains(t)),
              nav: { top: r.top, bottom: r.bottom }, bannerBottom: a.getBoundingClientRect().bottom };
          }, root);
          // The card itself can scroll if the remaining space is small.
          let nav2 = nav;
          if (!nav.hit) {
            nav2 = await p.evaluate(root => {
              const b = document.querySelector('#cNav'); b.scrollIntoView({ block: 'nearest' });
              const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return { card: !document.getElementById('card').classList.contains('hidden'), hit: !!t && (t === b || b.contains(t)),
                nav: { top: r.top, bottom: r.bottom }, bannerBottom: document.querySelector(root).getBoundingClientRect().bottom, scrolled: true };
            }, root);
          }
          ok(label + ': navigate button remains reachable under expanded alert', nav2.card && nav2.hit && nav2.nav.top >= nav2.bannerBottom - 1, { nav, nav2 });
        }

        await p.click(root + ' .cha-close');
        await sleep(150);
        m = await inspect();
        const url = p.url();
        ok(label + ': close hides the banner without navigating', m && !m.shown &&
          (page === 'home' ? new URL(url).pathname === '/' : new URL(url).pathname.startsWith('/shelter')), { m, url });

        await p.evaluate(a => { window.__st.alert = a; window.__aaOref(); }, alert('alert-1'));
        await sleep(100);
        m = await inspect();
        ok(label + ': dismissed alert stays closed after refresh', m && !m.shown, m);

        await p.evaluate(a => { window.__st.alert = a; window.__aaOref(); }, alert('alert-2'));
        await sleep(150);
        m = await inspect();
        ok(label + ': new alert shows again, collapsed', m && m.shown && m.id === 'alert-2' && m.details.hidden, m);

        await p.click(root + ' .cha-close');
        await p.goto(base + (page === 'home' ? '/shelter/' : '/'), { waitUntil: 'load' });
        await sleep(400);
        const other = await p.evaluate(page => {
          // The destination page receives a fresh mock without an alert; restore the previous one.
          return document.querySelector(page === 'home' ? '#alertBanner' : '#shelterAlert') !== null;
        }, page);
        await p.evaluate(a => { window.__st.alert = a; window.__aaOref(); }, alert('alert-2'));
        await sleep(100);
        const persisted = await p.evaluate(page => {
          const e = document.querySelector(page === 'home' ? '#alertBanner' : '#shelterAlert');
          return !!e && (e.hidden || e.classList.contains('hidden') || getComputedStyle(e).display === 'none');
        }, page);
        ok(label + ': dismissal persists on the other screen', other && persisted, { other, persisted });
        ok(label + ': no page errors', p.errs.length === 0, p.errs);
        await p.done();
      }
    }
  } finally {
    await b.close();
    if (srv) srv.close();
  }
  console.log(fail ? 'FAILED ' + fail + ' of ' + (pass + fail) : 'ALL PASS (' + pass + ')');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
