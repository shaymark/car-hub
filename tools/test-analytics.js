// Analytics (Mixpanel + GA4): off without config, opt-in notice, events, no PII, opt-out, app bridge, offline queue.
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
const CFG = (mp, ga) => `window.CARHUB_ANALYTICS_CONFIG={MP_TOKEN:${JSON.stringify(mp)},MP_HOST:"https://api.mixpanel.com",GA_ID:${JSON.stringify(ga)}};`;
const BRIDGE = (consent, surface) => `
window.__an = []; window.__anCfg = []; window.__anConsent = ${JSON.stringify(consent)};
window.AACar = {
  anId: function () { return "11111111-2222-4333-8444-555555555555"; },
  anConsent: function () { return window.__anConsent; },
  anSetConsent: function (b) { window.__anConsent = b ? "1" : "0"; window.__an.push(["consent", b]); },
  anConfig: function (t) { window.__anCfg.push(t); },
  anTrack: function (e, j) { window.__an.push([e, JSON.parse(j)]); },
  anSurface: function () { return ${JSON.stringify(surface)}; },
  speak: function () {}, stop: function () {}, smState: function () { return "{}"; }
};`;
// Mixpanel payload decoder
function decode(body) { try { return JSON.parse(decodeURIComponent(String(body).replace(/^data=/, '').replace(/\+/g, ' '))); } catch (e) { return []; } }

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  async function ctx(o) {
    const c = await b.createBrowserContext();
    const st = { mp: [], ga: 0, raw: [], other: [], mpFail: !!o.mpFail };
    st.page = async (url) => {
      const p = await c.newPage(); await p.setViewport({ width: 1280, height: 720 });
      p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
      await p.setRequestInterception(true);
      p.on('request', r => {
        const u = r.url();
        if (o.cfg && u.endsWith('/common/analytics-config.js')) return r.respond({ status: 200, contentType: 'text/javascript', body: o.cfg });
        if (u.startsWith('https://api.mixpanel.com/track')) {
          st.raw.push(u + ' ' + (r.postData() || ''));
          if (st.mpFail) return r.abort();
          st.mp.push(...decode(r.postData() || '')); return r.respond({ status: 200, contentType: 'text/plain', body: '1', headers: { 'Access-Control-Allow-Origin': '*' } });
        }
        if (u.startsWith('https://www.googletagmanager.com/')) { st.ga++; return r.respond({ status: 200, contentType: 'text/javascript', body: '' }); }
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
  { const s = await ctx({}); const p = await s.page('/');
    const r = await p.evaluate(() => ({ conf: CarHubAnalytics.configured(), en: CarHubAnalytics.enabled(), notice: !!document.getElementById('anNotice'), dl: !!window.dataLayer }));
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(1800);
    ok('not configured, no notice, no gtag', !r.conf && !r.en && !r.notice && !r.dl, JSON.stringify(r));
    ok('no network to Mixpanel / Google', s.raw.length === 0 && s.ga === 0);
    const p2 = await s.page('/settings/');
    const t = await p2.evaluate(() => ({ dis: document.getElementById('anSw').disabled, st: document.getElementById('anState').textContent, off: !document.getElementById('anOff').classList.contains('hidden') }));
    ok('settings toggle disabled + «לא פעיל»', t.dis && t.st === 'לא פעיל' && t.off, JSON.stringify(t));
    ok('no page errors', !p.__e.length && !p2.__e.length, p.__e.concat(p2.__e).join('|'));
    await s.close(); }

  console.log('2. web, configured: opt-in notice, nothing before consent, then events');
  { const s = await ctx({ cfg: CFG('testtoken123', 'G-TEST1234') }); const p = await s.page('/');
    const n = await p.evaluate(() => { const d = document.getElementById('anNotice'); return d ? d.innerText : ''; });
    ok('first-run notice shown in Hebrew', /סטטיסטיקות שימוש אנונימיות/.test(n) && /אישור/.test(n) && /לא, תודה/.test(n) && /Google Analytics/.test(n));
    if (SHOT) await p.screenshot({ path: SHOT + '/analytics-notice-1280x720.png' });
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="food"]').click(); }); await sleep(1800);
    ok('nothing sent before choice (no Mixpanel, no gtag)', s.raw.length === 0 && s.ga === 0);
    await p.click('#anYes'); await sleep(2200);
    ok('consent stored', await p.evaluate(() => localStorage.getItem('carhub.analytics') === '1'));
    ok('consent_on + session_start + page_view sent', ['consent_on', 'session_start', 'page_view'].every(e => events(s).includes(e)), events(s).join(','));
    ok('Mixpanel called with ip=0', s.raw.every(x => x.includes('/track?ip=0')));
    ok('gtag loaded after consent', s.ga === 1);
    const ga = await p.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'config')[0]);
    const id = await p.evaluate(() => CarHubAnalytics.installId());
    ok('GA config: client_id = install UUID, signals/ad personalisation off', ga && ga[1] === 'G-TEST1234' && ga[2].client_id === id && ga[2].allow_google_signals === false && ga[2].allow_ad_personalization_signals === false);
    ok('install id is a random UUID v4', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id), id);
    const ev0 = s.mp[0].properties;
    ok('distinct_id = install id, token set, surface web', ev0.distinct_id === id && ev0.token === 'testtoken123' && ev0.surface === 'web');
    s.mp.length = 0;
    for (const t of ['poi', 'food', 'money', 'spy', 'mirror', 'settings']) await p.evaluate(t => document.querySelector('[data-tile="' + t + '"]').click(), t);
    await sleep(2200);
    const tiles = s.mp.filter(e => e.event === 'tile_click').map(e => e.properties.tile);
    ok('tile_click for poi/food/money/spy/mirror/settings', ['poi', 'food', 'money', 'spy', 'mirror', 'settings'].every(t => tiles.includes(t)), tiles.join(','));
    const gaEv = await p.evaluate(() => (window.dataLayer || []).map(a => Array.from(a)).filter(a => a[0] === 'event' && a[1] === 'tile_click').length);
    ok('same events mirrored to GA4 (gtag)', gaEv >= 6, String(gaEv));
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
    s.mpFail = false; s.mp.length = 0; s.raw.length = 0; const gaBefore = s.ga;
    const p4 = await s.page('/');
    await p4.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); CarHubAnalytics.track('page_view', {}); CarHubAnalytics.flush(); }); await sleep(2200);
    ok('after opt-out nothing is sent (Mixpanel or gtag)', s.raw.length === 0 && s.ga === gaBefore && await p4.evaluate(() => !(window.dataLayer || []).length));
    ok('no notice again after a choice', await p4.evaluate(() => !document.getElementById('anNotice')));
    ok('no page errors', ![p, p3, ps, p4].some(x => x.__e.length), [p, p3, ps, p4].map(x => x.__e.join('|')).join(''));
    ok('no other external requests', s.other.filter(u => /mixpanel|google-analytics|googletagmanager/.test(u)).length === 0);
    await s.close(); }

  console.log('3. «לא, תודה» → never sends');
  { const s = await ctx({ cfg: CFG('testtoken123', 'G-TEST1234') }); const p = await s.page('/');
    await p.click('#anNo'); await sleep(300);
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(1800);
    ok('declined: consent 0, no Mixpanel, no gtag', (await p.evaluate(() => localStorage.getItem('carhub.analytics'))) === '0' && s.raw.length === 0 && s.ga === 0);
    await s.close(); }

  console.log('4. offline queue + retry');
  { const s = await ctx({ cfg: CFG('testtoken123', ''), mpFail: true }); const p = await s.page('/');
    await p.click('#anYes'); await sleep(300);
    for (const t of ['poi', 'food']) await p.evaluate(t => { window.__noNav = 1; document.querySelector('[data-tile="' + t + '"]').click(); }, t);
    await sleep(2000);
    const q = await p.evaluate(() => CarHubAnalytics._queue().map(e => e.event));
    ok('events queued while offline (UI unaffected)', q.length >= 4 && q.includes('tile_click') && !p.__e.length, q.join(','));
    ok('GA not loaded without GA_ID', s.ga === 0 && await p.evaluate(() => !window.dataLayer));
    s.mpFail = false;
    await p.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(1500);
    ok('queue flushed when back online', (await p.evaluate(() => CarHubAnalytics._queue().length)) === 0 && events(s).filter(e => e === 'tile_click').length === 2, events(s).join(','));
    await s.close(); }

  console.log('5. Android app bridge: events go to the native queue');
  { const s = await ctx({ cfg: CFG('testtoken123', ''), bridge: BRIDGE('', 'car') }); const p = await s.page('/');
    ok('notice shown when native consent is unset', await p.evaluate(() => !!document.getElementById('anNotice')));
    await p.click('#anYes'); await sleep(300);
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="mirror"]').click(); }); await sleep(300);
    const r = await p.evaluate(() => ({ an: window.__an, cfg: window.__anCfg, id: CarHubAnalytics.installId(), ls: localStorage.getItem('carhub.installId') }));
    ok('anSetConsent(true) + anConfig(token)', r.an.some(x => x[0] === 'consent' && x[1] === true) && r.cfg.includes('testtoken123'));
    ok('tile_click → AACar.anTrack with surface car', r.an.some(x => x[0] === 'tile_click' && x[1].tile === 'mirror' && x[1].surface === 'car'), JSON.stringify(r.an).slice(0, 300));
    ok('native install id used (no web id created)', r.id === '11111111-2222-4333-8444-555555555555' && !r.ls);
    ok('no direct Mixpanel request from the WebView in the app', s.raw.length === 0);
    ok('no session_start from JS in the app (native owns sessions)', !r.an.some(x => x[0] === 'session_start'));
    await s.close(); }
  { const s = await ctx({ cfg: CFG('testtoken123', ''), bridge: BRIDGE('0', 'phone') }); const p = await s.page('/');
    await p.evaluate(() => { window.__noNav = 1; document.querySelector('[data-tile="poi"]').click(); }); await sleep(300);
    const r = await p.evaluate(() => ({ an: window.__an, notice: !!document.getElementById('anNotice') }));
    ok('native consent "0" → no notice, nothing tracked', !r.notice && r.an.length === 0);
    await s.close(); }

  console.log('6. privacy page');
  { const s = await ctx({}); const p = await s.page('/privacy/');
    const t = await p.evaluate(() => { const h = document.getElementById('analytics'); let x = ''; for (let n = h; n && !(n !== h && n.tagName === 'H2'); n = n.nextElementSibling) x += n.innerText + '\n'; return x; });
    ok('analytics section: Mixpanel, Google Analytics, retention, opt-out, consent', /Mixpanel/.test(t) && /Google Analytics/.test(t) && /שנתיים/.test(t) && /חודשיים/.test(t) && /כיבוי/.test(t) && /רק אחרי שאישרתם/.test(t));
    ok('contact section present', await p.evaluate(() => !!document.getElementById('contact')));
    ok('download page links /privacy', fs.readFileSync(ROOT + '/download/index.html', 'utf8').includes('/privacy'));
    await s.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'SOME TESTS FAILED' : 'ALL PASS'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
