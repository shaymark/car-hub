// 2.26: YouTube captions toggle («CC כתוביות»). Last choice remembered in localStorage (carhub.ytCaptions),
// reachable in fullscreen (same auto-hide bar as «מסך מלא»). The YouTube iframe API is mocked.
// usage: node tools/test-yt-captions.js   (needs puppeteer-core + /usr/bin/google-chrome; SHOT=<dir> for screenshots)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8813, SHOT = process.env.SHOT;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const FAKE_YT = `
window.__ytCalls = []; window.__pv = null;
function FakePlayer(id, o) {
  window.__pv = o.playerVars; this.o = o; window.__pl = this;
  var self = this;
  setTimeout(function () { o.events.onReady({ target: self }); o.events.onStateChange({ data: 1, target: self }); if (o.events.onApiChange) o.events.onApiChange({ target: self }); }, 50);
}
FakePlayer.prototype.loadVideoById = function () { var s = this; setTimeout(function () { s.o.events.onStateChange({ data: 1, target: s }); }, 20); };
FakePlayer.prototype.playVideo = function () {}; FakePlayer.prototype.pauseVideo = function () {}; FakePlayer.prototype.stopVideo = function () {};
FakePlayer.prototype.getVideoData = function () { return { title: 'בדיקה' }; };
FakePlayer.prototype.getCurrentTime = function () { return 0; }; FakePlayer.prototype.getDuration = function () { return 100; };
FakePlayer.prototype.getOptions = function () { return ['captions']; };
FakePlayer.prototype.getOption = function (m, k) { window.__ytCalls.push('getOption:' + m + ':' + k); return k === 'tracklist' ? [{ languageCode: 'en' }, { languageCode: 'iw' }] : {}; };
FakePlayer.prototype.setOption = function (m, k, v) { window.__ytCalls.push('setOption:' + m + ':' + k + ':' + JSON.stringify(v)); };
FakePlayer.prototype.unloadModule = function (m) { window.__ytCalls.push('unload:' + m); };
FakePlayer.prototype.loadModule = function (m) { window.__ytCalls.push('load:' + m); };
window.YT = { Player: FakePlayer };
`;
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  async function open(w, h, ls) {
    const p = await b.newPage(); await p.setViewport({ width: w, height: h });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.setRequestInterception(true);
    p.on('request', r => { const u = r.url(); if (/^https?:\/\/localhost/.test(u)) return r.continue(); return r.abort(); });
    await p.evaluateOnNewDocument(FAKE_YT);
    await p.evaluateOnNewDocument(ls => { try { if (sessionStorage.getItem('__init')) return; sessionStorage.setItem('__init','1'); for (const k in ls) { if (ls[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]); } } catch (e) {} }, ls || {});
    await p.goto(`http://localhost:${PORT}/youtube/?sim=stop&v=dQw4w9WgXcQ&t=test`, { waitUntil: 'load' });
    await sleep(1200); return p;
  }
  const shot = async (p, n) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const label = p => p.$eval('#ccBtn', e => e.textContent.trim());
  const calls = p => p.evaluate(() => window.__ytCalls.slice());
  const ls = p => p.evaluate(() => localStorage.getItem('carhub.ytCaptions'));

  console.log('# no stored choice -> YouTube behaviour untouched');
  { const p = await open(1280, 720, { 'carhub.ytCaptions': null });
    ok('no page errors', p.__e.length === 0, p.__e.join('|'));
    ok('button next to «מסך מלא», neutral label «CC כתוביות»', (await label(p)) === 'CC כתוביות', await label(p));
    ok('no cc_load_policy in playerVars', (await p.evaluate(() => window.__pv && window.__pv.cc_load_policy)) === undefined);
    const c = await calls(p);
    ok('no captions API calls at all', !c.some(x => /^(load|unload|setOption):/.test(x)), c.join(' | '));
    await shot(p, 'captions-toggle-1280x720');

    console.log('# first press -> OFF, remembered');
    await p.click('#ccBtn'); await sleep(300);
    let c1 = await calls(p);
    ok('first press: label «כתוביות: כבוי», stored 0, module unloaded', /כתוביות: כבוי/.test(await label(p)) && (await ls(p)) === '0' && c1.some(x => x === 'unload:captions'), c1.join(' | '));

    console.log('# second press -> ON');
    await p.evaluate(() => { window.__ytCalls = []; });
    await p.click('#ccBtn'); await sleep(300);
    let c2 = await calls(p);
    ok('ON: label «כתוביות: פועל», aria-pressed', /כתוביות: פועל/.test(await label(p)) && (await p.$eval('#ccBtn', e => e.getAttribute('aria-pressed'))) === 'true', await label(p));
    ok('ON: stored 1, module loaded, Hebrew track (iw)', (await ls(p)) === '1' && c2.some(x => x === 'load:captions') && c2.some(x => /setOption:captions:track:\{"languageCode":"iw"\}/.test(x)), c2.join(' | '));

    console.log('# remembered after reload (next visit)');
    await p.reload({ waitUntil: 'load' }); await sleep(1200);
    ok('reload keeps ON', /כתוביות: פועל/.test(await label(p)) && (await calls(p)).some(x => x === 'load:captions'));
    await p.close(); }

  console.log('# stored OFF applied on start');
  { const p = await open(1280, 720, { 'carhub.ytCaptions': '0' });
    ok('stored OFF: label כבוי and module unloaded', /כבוי/.test(await label(p)) && (await calls(p)).some(x => x === 'unload:captions'));
    await p.close(); }

  console.log('# fullscreen: button reachable in the auto-hide bar');
  for (const [w, h] of [[1280, 720], [640, 720]]) {
    const p = await open(w, h, { 'carhub.ytCaptions': null });
    await p.click('#fsBtn'); await sleep(300);
    const vis = await p.evaluate(() => { const e = document.getElementById('ccBtn'), r = e.getBoundingClientRect(), c = getComputedStyle(e); return document.body.classList.contains('fs') && c.display !== 'none' && r.width > 2 && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
    ok(`${w}x${h} fullscreen: captions button visible with the controls`, vis);
    await p.click('#ccBtn'); await sleep(200);
    ok(`${w}x${h} fullscreen: toggle works, still fullscreen`, /כתוביות: כבוי/.test(await label(p)) && (await p.evaluate(() => document.body.classList.contains('fs'))));
    await p.close();
  }
  await b.close(); srv.close();
  console.log(fail ? '\nFAILED' : '\nALL PASSED'); process.exit(fail);
})();
