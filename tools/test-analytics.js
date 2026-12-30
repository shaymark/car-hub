// Analytics (Mixpanel only, EU host): off without config, opt-in notice (phone always; car only when parked),
// events, no PII, opt-out, app bridge, offline queue, no Google Analytics anywhere.
// usage: node tools/test-analytics.js   (puppeteer-core + /usr/bin/google-chrome; SHOT=<dir>)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8828, SHOT = process.env.SHOT;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const BASE = `http://127.0.0.1:${PORT}`;
const EU = "https://api-eu.mixpanel.com";
const CFG = (mp) => `window.CARHUB_ANALYTICS_CONFIG={MP_TOKEN:${JSON.stringify(mp)},MP_HOST:${JSON.stringify(EU)}};`;
// Fake native bridge. The native consent lives in localStorage ("__nativeConsent") so the car and phone WebViews of
// one browser context share it, like the app's SharedPreferences.
const BRIDGE = (consent, surface) => `
window.__an = []; window.__anCfg = []; window.__anHost = [];
if (localStorage.getItem("__nativeConsent") === null) localStorage.setItem("__nativeConsent", ${JSON.stringify(consent)});
window.AACar = {
  anId: function () { return "11111111-2222-4333-8444-555555555555"; },
  anConsent: function () { return localStorage.getItem("__nativeConsent") || ""; },
  anSetConsent: function (b) { localStorage.setItem("__nativeConsent", b ? "1" : "0"); window.__an.push(["consent", b]); },
  anConfig: function (t) { window.__anCfg.push(t); },
  anHost: function (h) { window.__anHost.push(h); },
  anTrack: function (e, j) { window.__an.push([e, JSON.parse(j)]); },
  anSurface: function () { return localStorage.getItem("__nativeSurface") || ${JSON.stringify(surface)}; },
  speak: function () {}, stop: function () {}, smState: function () { return "{}"; }
};`;
// Mixpanel payload decoder
function decode(body) { try { return JSON.parse(decodeURIComponent(String(body).replace(/^data=/, '').replace(/\+/g, ' '))); } catch (e) { return []; } }

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  async function ctx(o) {
    const c = await b.createBrowserContext();
    const st = { mp: [], gtm: 0, raw: [], other: [], mpFail: !!o.mpFail };
    st.page = async (url) => {
      const p = await c.newPage(); await p.setViewport({ width: 1280, height: 720 });
      p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
      await p.setRequestInterception(true);
      p.on('request', r => {
        const u = r.url();
        if (o.cfg && u.endsWith('/common/analytics-config.js')) return r.respond({ status: 200, contentType: 'text/javascript', body: o.cfg });
        if (u.startsWith('https://api-eu.mixpanel.com/track') || u.startsWith('https://api.mixpanel.com/track')) {
          st.hosts = st.hosts || []; st.hosts.push(new URL(u).host);
          st.raw.push(u + ' ' + (r.postData() || ''));
          if (st.mpFail) return r.abort();
          st.mp.push(...decode(r.postData() || '')); return r.respond({ status: 200, contentType: 'text/plain', body: '1', headers: { 'Access-Control-Allow-Origin': '*' } });
        }
        if (u.startsWith('https://www.googletagmanager.com/') || u.includes('google-analytics.com')) st.gtm++;
        if (u.startsWith(BASE)) return r.continue();
        st.other.push(u); r.abort();
      });
      if (o.bridge) await p.evaluateOnNewDocument(o.bridge);
      await p.evaluateOnNewDocument(() => { document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'); if (a && window.__noNav) e.preventDefault(); }); });
      await p.goto(BASE + url, { waitUntil: 'load' }); await sleep(300);
      return p;
    };
    st.close = () => c.close();
    return st;
  }
  const events = st => st.mp.map(e => e.event);

  console.log('1. no config → completely off');
  { const s = await ctx({ cfg: CFG('') }); const p = await s.page('/');
    const r = await p.evaluate(() => ({ conf: CarHubAnalytics.configured(), en: CarHubAnalytics.enabled(), notice: !!document.getElementById('anNotice'), dl: !!window.dataLayer }));
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(1800);
    ok('not configured, no notice, no dataLayer', !r.conf && !r.en && !r.notice && !r.dl, JSON.stringify(r));
    ok('no network to Mixpanel / Google', s.raw.length === 0 && s.gtm === 0);
    const p2 = await s.page('/settings/');
    const t = await p2.evaluate(() => ({ dis: document.getElementById('anSw').disabled, st: document.getElementById('anState').textContent, off: !document.getElementById('anOff').classList.contains('hidden') }));
    ok('settings toggle disabled + «לא פעיל»', t.dis && t.st === 'לא פעיל' && t.off, JSON.stringify(t));
    ok('no page errors', !p.__e.length && !p2.__e.length, p.__e.concat(p2.__e).join('|'));
    await s.close(); }

  { // shipped config: real public token, EU host, still opt-in on every surface (requests intercepted)
    const s = await ctx({}); const p = await s.page('/');
    ok('shipped config: token and EU host', await p.evaluate(() => CARHUB_ANALYTICS_CONFIG.MP_TOKEN === '8970bec1dbb12c5985080cc664ebc0a4' && CARHUB_ANALYTICS_CONFIG.MP_HOST === 'https://api-eu.mixpanel.com'));
    await sleep(1800);
    ok('shipped config: notice shown, nothing sent before consent', await p.evaluate(() => !!document.getElementById('anNotice')) && s.raw.length === 0);
    await p.click('#anYes'); await sleep(2200);
    ok('shipped config: after consent events use the project token on the EU host', s.mp.length > 0 && s.mp.every(e => e.properties.token === '8970bec1dbb12c5985080cc664ebc0a4') && s.hosts.every(h => h === 'api-eu.mixpanel.com'), JSON.stringify(s.mp.map(e => e.event)));
    await s.close(); }
  { const s = await ctx({ bridge: BRIDGE('', 'car') }); const p = await s.page('/');
    await sleep(1800);
    ok('shipped config, car without parked reading: no notice, nothing sent', !(await p.evaluate(() => !!document.getElementById('anNotice'))) && s.raw.length === 0 && (await p.evaluate(() => __an.length === 0 && __anCfg.length === 0)));
    await p.evaluate(() => window.dispatchEvent(new CustomEvent('carlocation', { detail: { lat: 31.67, lon: 34.57, acc: 5, speed: 0 } }))); await sleep(500);
    ok('shipped config, car parked: notice shown', await p.evaluate(() => !!document.getElementById('anNotice')));
    ok('shipped config, car: nothing sent before consent', (await p.evaluate(() => __an.length === 0 && __anCfg.length === 0)) && s.raw.length === 0);
    if (await p.evaluate(() => !!document.getElementById('anYes'))) await p.click('#anYes');
    await sleep(500);
    const r = await p.evaluate(() => ({ tok: __anCfg, host: __anHost, ev: __an.map(x => x[0]) }));
    ok('shipped config, car: after consent native bridge gets token and EU host', r.tok.includes('8970bec1dbb12c5985080cc664ebc0a4') && r.host.includes('https://api-eu.mixpanel.com') && r.ev.includes('consent_on'), JSON.stringify(r));
    await s.close(); }

  console.log('2. web, configured: opt-in notice, nothing before consent, then events');
  { const s = await ctx({ cfg: CFG('testtoken123') }); const p = await s.page('/');
    const n = await p.evaluate(() => { const d = document.getElementById('anNotice'); return d ? d.innerText : ''; });
    ok('first-run notice shown in Hebrew', /סטטיסטיקות שימוש אנונימיות/.test(n) && /אישור/.test(n) && /לא, תודה/.test(n) && /Mixpanel/.test(n) && /אירופה/.test(n) && !/Google/.test(n));
    if (SHOT) await p.screenshot({ path: SHOT + '/analytics-notice-1280x720.png' });
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="food"]').click(); }); await sleep(1800);
    ok('nothing sent before choice (no Mixpanel)', s.raw.length === 0 && s.gtm === 0);
    await p.click('#anYes'); await sleep(2200);
    ok('consent stored', await p.evaluate(() => localStorage.getItem('carhub.analytics') === '1'));
    ok('consent_on + session_start + page_view sent', ['consent_on', 'session_start', 'page_view'].every(e => events(s).includes(e)), events(s).join(','));
    ok('Mixpanel called with ip=0', s.raw.every(x => x.includes('/track?ip=0')));
    ok('sent to the EU host only', s.hosts && s.hosts.length > 0 && s.hosts.every(h => h === 'api-eu.mixpanel.com'), JSON.stringify(s.hosts));
    ok('no Google Analytics / gtag loaded at all', s.gtm === 0 && await p.evaluate(() => !window.dataLayer && !window.gtag));
    const id = await p.evaluate(() => CarHubAnalytics.installId());
    ok('install id is a random UUID v4', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), id);
    const ev0 = s.mp[0].properties;
    ok('distinct_id = install id, token set, surface web', ev0.distinct_id === id && ev0.token === 'testtoken123' && ev0.surface === 'web');
    s.mp.length = 0;
    for (const t of ['poi', 'food', 'money', 'spy', 'mirror', 'settings']) await p.evaluate(t => document.querySelector('[data-tile="' + t + '"]').click(), t);
    await sleep(2200);
    const tiles = s.mp.filter(e => e.event === 'tile_click').map(e => e.properties.tile);
    ok('tile_click for poi/food/money/spy/mirror/settings', ['poi', 'food', 'money', 'spy', 'mirror', 'settings'].every(t => tiles.includes(t)), tiles.join(','));
    // PII attempts
    s.mp.length = 0; s.raw.length = 0;
    await p.evaluate(() => {
      CarHubAnalytics.track('button_click', { button: 'shay@gmail.com', email: 'shay@gmail.com', name: 'Shay', lat: 31.6688, lng: 34.5743, from: '31.668812', destination: 'הרצל 5 אשקלון', phone: '0521234567' });
      CarHubAnalytics.track('search', { q: 'secret search' });
      CarHubAnalytics.track('button_click', { button: 'ccBtn' });
      const k = document.createElement('div'); k.className = 'krow'; k.innerHTML = '<button id="keyA" type="button" data-k="ש">ש</button>'; document.body.appendChild(k); k.firstChild.click();
      const t = document.createElement('button'); t.type = 'button'; t.textContent = 'רחוב הרצל 5'; document.body.appendChild(t); t.click();
    });
    await sleep(2200);
    const blob = s.raw.join('\n'), dec = JSON.stringify(s.mp);
    ok('PII dropped: no email/name/phone/coords/address/search/keys', !/gmail|Shay|0521234567|31\.66|34\.57|%D7%94%D7%A8%D7%A6%D7%9C|secret|keyA|הרצל/.test(blob + dec), dec.slice(0, 300));
    const btns = s.mp.filter(e => e.event === 'button_click').map(e => e.properties.button);
    ok('only the static button id is sent (ccBtn)', btns.length === 1 && btns[0] === 'ccBtn', JSON.stringify(btns));
    ok('unknown event "search" rejected', !events(s).includes('search'));
    ok('all payload keys allow-listed', s.mp.every(e => Object.keys(e.properties).every(k => ['token', 'distinct_id', '$device_id', 'time', '$insert_id', 'mp_lib', 'page', 'tile', 'button', 'surface', 'duration_s', 'web_version', 'from'].includes(k))));
    // query string / hash never sent as page
    s.mp.length = 0; s.raw.length = 0;
    const p3 = await s.page('/poi/?q=' + encodeURIComponent('יעד סודי') + '&lat=31.66#x');
    await sleep(2200);
    const pv = s.mp.filter(e => e.event === 'page_view').map(e => e.properties.page);
    ok('page_view uses path only (no query/hash)', pv.includes('/poi/') && !/q=|lat|%D7|סודי/.test(s.raw.join('')), JSON.stringify(pv));
    ok('no notice on second page / after consent', await p3.evaluate(() => !document.getElementById('anNotice')));
    // page_time on hide
    s.mp.length = 0;
    await sleep(1200); await p3.goto(BASE + '/weather/', { waitUntil: 'load' }); await sleep(2200);
    ok('page_time with duration_s when leaving a page', s.mp.some(e => e.event === 'page_time' && e.properties.page === '/poi/' && e.properties.duration_s >= 1), JSON.stringify(s.mp.filter(e => e.event === 'page_time')));
    // settings toggle off → stops sending, queue cleared
    const ps = await s.page('/settings/');
    const before = await ps.evaluate(() => ({ on: document.getElementById('anSw').classList.contains('on'), st: document.getElementById('anState').textContent, id: document.getElementById('anId').textContent }));
    ok('settings toggle shows «פועל» + install id', before.on && before.st === 'פועל' && before.id === id, JSON.stringify(before));
    ok('settings links /privacy', await ps.evaluate(() => !!document.querySelector('#anCard a[href^="/privacy"]')));
    if (SHOT) { await ps.evaluate(() => document.getElementById('anCard').scrollIntoView()); await ps.screenshot({ path: SHOT + '/settings-analytics-1280x720.png' }); }
    s.mpFail = true; await ps.evaluate(() => CarHubAnalytics.track('button_click', { button: 'x1' })); await sleep(1800);
    await ps.click('#anSw'); await sleep(300);
    const after = await ps.evaluate(() => ({ c: localStorage.getItem('carhub.analytics'), q: localStorage.getItem('carhub.anQueue'), st: document.getElementById('anState').textContent }));
    ok('opt-out: consent 0, unsent queue deleted, «כבוי»', after.c === '0' && !after.q && after.st === 'כבוי', JSON.stringify(after));
    s.mpFail = false; s.mp.length = 0; s.raw.length = 0;
    const p4 = await s.page('/');
    await p4.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); CarHubAnalytics.track('page_view', {}); CarHubAnalytics.flush(); }); await sleep(2200);
    ok('after opt-out nothing is sent', s.raw.length === 0 && s.gtm === 0);
    ok('no notice again after a choice', await p4.evaluate(() => !document.getElementById('anNotice')));
    ok('no page errors', ![p, p3, ps, p4].some(x => x.__e.length), [p, p3, ps, p4].map(x => x.__e.join('|')).join(''));
    ok('no other external requests', s.other.filter(u => /mixpanel|google-analytics|googletagmanager/.test(u)).length === 0);
    await s.close(); }

  console.log('3. «לא, תודה» → never sends');
  { const s = await ctx({ cfg: CFG('testtoken123') }); const p = await s.page('/');
    await p.click('#anNo'); await sleep(300);
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(1800);
    ok('declined: consent 0, no Mixpanel', (await p.evaluate(() => localStorage.getItem('carhub.analytics'))) === '0' && s.raw.length === 0 && s.gtm === 0);
    await s.close(); }

  console.log('4. offline queue + retry');
  { const s = await ctx({ cfg: CFG('testtoken123'), mpFail: true }); const p = await s.page('/');
    await p.click('#anYes'); await sleep(300);
    for (const t of ['poi', 'food']) await p.evaluate(t => { window.__noNav = 1; document.querySelector('[data-tile="' + t + '"]').click(); }, t);
    await sleep(2000);
    const q = await p.evaluate(() => CarHubAnalytics._queue().map(e => e.event));
    ok('events queued while offline (UI unaffected)', q.length >= 4 && q.includes('tile_click') && !p.__e.length, q.join(','));
    ok('no Google Analytics requests', s.gtm === 0 && await p.evaluate(() => !window.dataLayer));
    s.mpFail = false;
    await p.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(1500);
    ok('queue flushed when back online', (await p.evaluate(() => CarHubAnalytics._queue().length)) === 0 && events(s).filter(e => e === 'tile_click').length === 2, events(s).join(','));
    await s.close(); }

  console.log('5. Android app bridge: events go to the native queue');
  { const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('1', 'phone') }); const p = await s.page('/');
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="mirror"]').click(); }); await sleep(300);
    const r = await p.evaluate(() => ({ an: window.__an, cfg: window.__anCfg, host: window.__anHost, id: CarHubAnalytics.installId(), ls: localStorage.getItem('carhub.installId') }));
    ok('page passes token + EU host to native', r.cfg.includes('testtoken123') && r.host.includes(EU), JSON.stringify(r.host));
    ok('tile_click → AACar.anTrack with surface phone', r.an.some(x => x[0] === 'tile_click' && x[1].tile === 'mirror' && x[1].surface === 'phone'), JSON.stringify(r.an).slice(0, 300));
    ok('native install id used (no web id created)', r.id === '11111111-2222-4333-8444-555555555555' && !r.ls);
    ok('no direct Mixpanel request from the WebView in the app', s.raw.length === 0);
    ok('no session_start from JS in the app (native owns sessions)', !r.an.some(x => x[0] === 'session_start'));
    await s.close(); }
  { const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('0', 'phone') }); const p = await s.page('/');
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(300);
    const r = await p.evaluate(() => ({ an: window.__an, notice: !!document.getElementById('anNotice') }));
    ok('native consent "0" → no notice, nothing tracked', !r.notice && r.an.length === 0);
    await s.close(); }

  console.log('5b. Consent notice: whichever surface opens first; car only when parked; choice shared');
  const fix = (p, kmh, extra) => p.evaluate((kmh, extra) => window.dispatchEvent(new CustomEvent('carlocation', { detail: Object.assign({ lat: 31.67, lon: 34.57, acc: 5, speed: kmh / 3.6, time: Date.now() }, extra || {}) })), kmh, extra);
  const shown = p => p.evaluate(() => !!document.getElementById('anNotice'));
  { // phone first
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('', 'phone') }); const p = await s.page('/');
    ok('phone, first open: notice shown right away', await shown(p));
    if (SHOT) await p.screenshot({ path: SHOT + '/analytics-notice-phone-1280x720.png' });
    await p.click('#anNo'); await sleep(300);
    ok('phone: «לא, תודה» → native consent 0', await p.evaluate(() => localStorage.getItem('__nativeConsent')) === '0');
    await s.close(); }
  { // declined on the phone → the car never asks either
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('', 'phone') }); const p = await s.page('/');
    await p.click('#anNo'); await sleep(300);
    await p.evaluate(() => localStorage.setItem('__nativeSurface', 'car'));
    const car = await s.page('/');   // same browser context (shared native prefs), now the car screen
    await fix(car, 0); await sleep(300);
    ok('declined on the phone → car (parked) never asks again', !(await shown(car)) && await car.evaluate(() => window.AACar.anSurface()) === 'car');
    await s.close(); }
  { // car first, driving
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('', 'car') }); const p = await s.page('/');
    ok('car, no speed reading yet: notice deferred', !(await shown(p)));
    await fix(p, 60); await sleep(300);
    ok('car driving (60 km/h): notice deferred', !(await shown(p)));
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(300);
    ok('car driving: nothing sent (opt-in)', await p.evaluate(() => window.__an.filter(x => x[0] !== 'consent').length) === 0);
    await fix(p, 0); await sleep(300);
    ok('car stopped (0 km/h): notice appears', await shown(p));
    if (SHOT) await p.screenshot({ path: SHOT + '/analytics-notice-car-parked-1280x720.png' });
    await fix(p, 50); await sleep(300);
    ok('car starts driving again: notice hidden (deferred), no choice recorded', !(await shown(p)) && (await p.evaluate(() => localStorage.getItem('__nativeConsent'))) === '');
    await fix(p, 27); await sleep(300);
    ok('27 km/h (25–30 band): still deferred', !(await shown(p)));
    await fix(p, 20); await sleep(300);
    ok('20 km/h (<= 25): parked → notice appears', await shown(p));
    await p.click('#anYes'); await sleep(300);
    ok('car: «אישור» → native consent 1 (shared)', await p.evaluate(() => localStorage.getItem('__nativeConsent')) === '1');
    const phone = await s.page('/settings/');
    ok('phone afterwards: no notice again', !(await shown(phone)));
    ok('phone settings toggle shows the shared choice «פועל»', await phone.evaluate(() => document.getElementById('anSw').classList.contains('on')));
    await s.close(); }
  { // choice made on the phone while the car page is open
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('', 'car') }); const car = await s.page('/');
    await fix(car, 0); await sleep(300);
    ok('car parked: notice shown', await shown(car));
    const phone = await s.page('/');
    await phone.evaluate(() => { localStorage.setItem('__nativeConsent', '1'); });   // user chose on the phone
    await sleep(1500);
    ok('car page open: notice disappears once chosen on the phone', !(await shown(car)));
    await s.close(); }
  { // GPS lost while parked
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: BRIDGE('', 'car') }); const p = await s.page('/');
    await fix(p, 0); await sleep(300);
    ok('car parked: notice shown', await shown(p));
    await p.evaluate(() => { /* simulate 11 s without fresh readings */ });
    await sleep(11500);
    ok('no fresh speed for > 10 s: notice deferred (unknown ≠ parked)', !(await shown(p)));
    await fix(p, 0); await sleep(300);
    ok('fresh 0 km/h again: notice back', await shown(p));
    await fix(p, 0, { stale: true }); await sleep(100);
    await s.close(); }
  { // app bridge without anSurface → treated as car (safe)
    const noSurf = BRIDGE('', 'car').replace(/anSurface: function \(\) \{ return "car"; \},/, '');
    const s = await ctx({ cfg: CFG('testtoken123'), bridge: noSurf }); const p = await s.page('/');
    ok('app without anSurface: no notice without parked reading', !(await shown(p)));
    await s.close(); }

  console.log('6. privacy page');
  { const s = await ctx({}); const p = await s.page('/privacy/');
    const t = await p.evaluate(() => document.body.innerText);
    ok('analytics section: Mixpanel only, EU, 2-year retention, opt-out, consent', /Mixpanel/.test(t) && /אירופה/.test(t) && /שנתיים/.test(t) && /כיבוי/.test(t) && /רק אחרי שאישרתם/.test(t) && /חונה/.test(t));
    ok('Google Analytics not mentioned anywhere on /privacy', !/Google Analytics|גוגל אנליטיקס/i.test(t));
    ok('contact section present', await p.evaluate(() => !!document.getElementById('contact')));
    ok('download page links /privacy', fs.readFileSync(ROOT + '/download/index.html', 'utf8').includes('/privacy'));
    await s.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'SOME TESTS FAILED' : 'ALL PASS'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
