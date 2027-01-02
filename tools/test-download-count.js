// Anonymous APK download count on /download: one Mixpanel "apk_download" per APK-link click (EU host, ip=0),
// fresh random id per event, no stored id / cookies, coarse props, inert without token, download not blocked.
// usage: node tools/test-download-count.js
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8831;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (/\.apk$/.test(p)) { s.writeHead(200, { 'Content-Type': 'application/vnd.android.package-archive', 'Content-Disposition': 'attachment' }); return s.end('apk'); }
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const BASE = `http://127.0.0.1:${PORT}`;
const CFG = mp => `window.CARHUB_ANALYTICS_CONFIG={MP_TOKEN:${JSON.stringify(mp)},MP_HOST:"https://api-eu.mixpanel.com"};`;
function decode(body) { try { return JSON.parse(decodeURIComponent(String(body).replace(/^data=/, '').replace(/\+/g, ' '))); } catch (e) { return []; } }

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  async function open(cfg, ab) {
    ab = ab || {};
    const c = await b.createBrowserContext(); const p = await c.newPage(); await p.setViewport({ width: 1280, height: 720 });
    const st = { mp: [], urls: [], apk: 0, other: [], abacus: [], count: ab.count == null ? 1234 : ab.count };
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.setRequestInterception(true);
    p.on('request', async r => {
      const u = r.url();
      if (cfg !== undefined && u.endsWith('/common/analytics-config.js')) return r.respond({ status: 200, contentType: 'text/javascript', body: cfg });
      if (/^https:\/\/api(-eu)?\.mixpanel\.com\/track/.test(u)) {
        st.urls.push(u); let pd = r.postData();
        if (pd === undefined && r.fetchPostData) { try { pd = await r.fetchPostData(); } catch (e) {} }
        if (r.hasPostData && r.hasPostData() && pd === undefined) { try { pd = await r.fetchPostData(); } catch (e) {} }
        st.mp.push(...decode(pd || ''));
        return r.respond({ status: 200, contentType: 'text/plain', body: '1', headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      if (u.startsWith('https://abacus.jasoncameron.dev/')) {
        const kind = u.includes('/hit/') ? 'hit' : 'get'; st.abacus.push(kind + ' ' + r.method());
        if (ab.fail) return r.abort();
        if (ab.hang) return;   // never responds → client timeout
        if (ab.junk) return r.respond({ status: 200, contentType: 'text/html', body: '<html>oops</html>', headers: { 'Access-Control-Allow-Origin': '*' } });
        if (kind === 'hit') st.count++;
        return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ value: st.count }), headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      if (u.startsWith(BASE)) { if (/\.apk(\?|$)/.test(u)) st.apk++; return r.continue(); }
      st.other.push(u); r.abort();
    });
    await p.goto(BASE + '/download/', { waitUntil: 'load', referer: 'https://www.google.com/search?q=car+hub' }); await sleep(300);
    st.p = p; st.close = () => c.close(); return st;
  }
  // Synthetic click (capture listener sees it); default prevented so the test page never navigates to the APK.
  const clickDl = async (p, sel) => { await p.$eval(sel, a => { a.addEventListener('click', e => e.preventDefault()); a.click(); }); await sleep(1000); };

  console.log('1. empty token / no consent → inert');
  { const s = await open(CFG(''));
    await s.p.evaluate(() => localStorage.setItem('carhub.analytics', '1'));
    await clickDl(s.p, 'a.btn[href="/download/CarHub.apk"]');
    ok('no Mixpanel request while MP_TOKEN is empty', s.urls.length === 0);
    ok('no page errors', !s.p.__e.length, s.p.__e.join('|'));
    await s.close(); }
  { const s = await open();
    await clickDl(s.p, 'a.btn[href="/download/CarHub.apk"]');
    ok('shipped config: no Mixpanel request before consent', s.urls.length === 0);
    await s.p.evaluate(() => localStorage.setItem('carhub.analytics', '0'));
    await clickDl(s.p, 'a.btn[href="/download/CarHub.apk"]');
    ok('shipped config: no Mixpanel request after declining', s.urls.length === 0);
    await s.p.evaluate(() => localStorage.setItem('carhub.analytics', '1'));
    await clickDl(s.p, 'a.btn[href="/download/CarHub.apk"]');
    ok('shipped config: after consent download event uses project token on EU host', s.urls.length === 1 && s.urls[0] === 'https://api-eu.mixpanel.com/track?ip=0' && s.mp.length === 1 && s.mp[0].properties.token === '8970bec1dbb12c5985080cc664ebc0a4', JSON.stringify(s.mp));
    await s.close(); }

  console.log('2. token set → one anonymous apk_download per click');
  { const s = await open(CFG('testtoken123'));
    await s.p.evaluate(() => localStorage.setItem('carhub.analytics', '1'));
    await clickDl(s.p, 'a.top-dl');
    await clickDl(s.p, 'a.chip');
    await clickDl(s.p, 'a[href="/download/CarHub-v2.53.apk"]');
    const ev = s.mp.filter(e => e.event === 'apk_download');
    ok('3 APK-link clicks → 3 apk_download events', ev.length === 3, JSON.stringify(s.mp.map(e => e.event)));
    ok('EU host with ip=0', s.urls.every(u => u.startsWith('https://api-eu.mixpanel.com/track?ip=0')), s.urls.join(' '));
    const ids = ev.map(e => e.properties.distinct_id);
    ok('fresh random distinct_id per event', ids.length === 3 && new Set(ids).size === 3 && ids.every(i => /^dl-[0-9a-f]{32}$/.test(i)), ids.join(','));
    ok('no $device_id', ev.every(e => !('$device_id' in e.properties)));
    const keys = new Set(ev.flatMap(e => Object.keys(e.properties)));
    const allowed = ['token', 'distinct_id', 'time', '$insert_id', 'mp_lib', 'page', 'app_version', 'referrer_domain'];
    ok('only coarse properties', [...keys].every(k => allowed.includes(k)), [...keys].join(','));
    ok('app_version 2.53, page /download/; referrer domain only if a referrer exists', ev.every(e => e.properties.app_version === '2.53' && e.properties.page === '/download/' && (!e.properties.referrer_domain || /^[a-z0-9.-]+$/i.test(e.properties.referrer_domain))), JSON.stringify(ev[0] && ev[0].properties));
    const ls = await s.p.evaluate(() => Object.keys(localStorage).filter(k => !k.startsWith('__') && k !== 'carhub.analytics' && k !== 'carhub.speedCam.data' /* consent choice + unrelated speed-camera cache */));
    const ck = await s.p.evaluate(() => document.cookie);
    ok('nothing stored: no localStorage keys, no cookies', ls.length === 0 && ck === '', JSON.stringify(ls) + ' ' + ck);
    // non-APK link
    const n0 = s.mp.length;
    await s.p.evaluate(() => { const a = document.querySelector('a[href="/privacy"]'); if (a) { a.addEventListener('click', e => e.preventDefault()); a.click(); } });
    await sleep(800);
    ok('clicking a non-APK link sends nothing', s.mp.length === n0);
    ok('no page errors', !s.p.__e.length, s.p.__e.join('|'));
    await s.close(); }

  console.log('3. privacy page');
  { const s = await open();
    await s.p.goto(BASE + '/privacy/', { waitUntil: 'load' });
    const txt = await s.p.evaluate(() => document.body.innerText);
    ok('Hebrew + English download-count sentence', /ספירת הורדות/.test(txt) && /apk_download/.test(txt) && /Download count/.test(txt));
    await s.close(); }

  console.log('4. public counter (Abacus, mocked)');
  const vis = p => p.evaluate(() => { const e = document.getElementById('dlCount'); return { hidden: !e || e.hidden, text: e ? e.textContent : null }; });
  { const s = await open();   // repo config: MP token empty
    const v = await vis(s.p);
    ok('load: counter shown with he-IL number, even with empty MP token', !v.hidden && v.text === '⬇ 1,234 הורדות', JSON.stringify(v));
    ok('one GET /get on load', s.abacus.filter(x => x.startsWith('get')).length === 1 && s.abacus.every(x => x.endsWith('GET')), s.abacus.join(','));
    if (process.env.SHOT) { await s.p.screenshot({ path: process.env.SHOT + '/download-counter-1280x720.png' }); await s.p.setViewport({ width: 390, height: 844 }); await sleep(300); await s.p.screenshot({ path: process.env.SHOT + '/download-counter-390x844.png' }); await s.p.setViewport({ width: 1280, height: 720 }); }
    await clickDl(s.p, 'a.btn[href="/download/CarHub.apk"]');
    const v2 = await vis(s.p);
    ok('APK click: one /hit, counter updates to 1,235', s.abacus.filter(x => x.startsWith('hit')).length === 1 && v2.text === '⬇ 1,235 הורדות', s.abacus.join(',') + ' ' + v2.text);
    ok('empty MP token: no Mixpanel request on the same click', s.urls.length === 0);
    await s.p.evaluate(() => { const a = document.querySelector('a[href="/privacy"]'); if (a) { a.addEventListener('click', e => e.preventDefault()); a.click(); } }); await sleep(500);
    ok('non-APK link: no /hit', s.abacus.filter(x => x.startsWith('hit')).length === 1);
    await s.p.evaluate(() => { const a = document.querySelector('a.top-dl'); a.addEventListener('click', e => e.preventDefault()); const ev = new MouseEvent('click', { bubbles: true, cancelable: true }); a.dispatchEvent(ev); a.dispatchEvent(ev); });
    await sleep(800);
    ok('same click event dispatched twice → one increment', s.abacus.filter(x => x.startsWith('hit')).length === 2, s.abacus.join(','));
    ok('no page errors', !s.p.__e.length, s.p.__e.join('|'));
    await s.close(); }
  { const s = await open(undefined, { count: 1 });
    ok('singular: «⬇ 1 הורדה»', (await vis(s.p)).text === '⬇ 1 הורדה', (await vis(s.p)).text);
    await s.close(); }
  for (const [name, ab] of [['network failure', { fail: true }], ['junk response', { junk: true }], ['timeout (~3 s)', { hang: true }]]) {
    const s = await open(undefined, ab);
    await sleep(ab.hang ? 3500 : 800);
    const v = await vis(s.p);
    ok(name + ': counter hidden', v.hidden && !v.text, JSON.stringify(v));
    ok(name + ': no page errors', !s.p.__e.length, s.p.__e.join('|'));
    await s.close(); }

  console.log('5. privacy mentions Abacus');
  { const s = await open();
    await s.p.goto(BASE + '/privacy/', { waitUntil: 'load' });
    const t = await s.p.evaluate(() => document.body.innerText);
    ok('Hebrew + English Abacus clause', /Abacus/.test(t) && /שומר רק מספר כולל אחד/.test(t) && /stores only one total number/.test(t));
    await s.close(); }

  await b.close(); srv.close();
  console.log(fail ? 'SOME TESTS FAILED' : 'ALL PASS'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
