// Headless-Chrome check: mirror page fullscreen toggle (top bar, localStorage, rect mapping, speed-lock overlay).
// usage: node tools/test-mirror-fs.js   (needs puppeteer-core + /usr/bin/google-chrome)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8801;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });

  async function open(u, opts) {
    const p = await b.newPage();
    await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.evaluateOnNewDocument(() => {
      const st = { st: 'idle' };
      window.AACar = {
        _st: st,
        smStart: function () { st.st = 'asking'; },
        smStop: function () { st.st = 'idle'; st.why = 'page'; },
        smPause: function () {},
        smRect: function () { window.__smRects = window.__smRects || []; window.__smRects.push({ x: arguments[0], y: arguments[1], w: arguments[2], h: arguments[3], ct: arguments[4], cb: arguments[5], vis: arguments[7] }); },
        smState: function () { return JSON.stringify(st); },
        smTap: function () { return 'ok'; },
        smSwipe: function () { return 'ok'; },
        smKey: function () { return 'ok'; },
        smControlSettings: function () {},
        smAudio: function () {}
      };
    });
    // Isolate this page's pref from earlier tests (same origin / same profile).
    const ls = Object.assign({ 'carhub.mirrorFs': null }, (opts && opts.ls) || {});
    await p.evaluateOnNewDocument(ls => {
      for (const k of Object.keys(ls)) {
        if (ls[k] == null) localStorage.removeItem(k);
        else localStorage.setItem(k, ls[k]);
      }
    }, ls);
    await p.goto(B + u, { waitUntil: 'load' });
    await sleep(400);
    return p;
  }
  const live = (p, extra) => p.evaluate(ex => {
    const j = Object.assign({ st: 'live', w: 1080, h: 1920, frames: 12, ctl: true, inCar: true, vol: 8, volMax: 15, muted: false, hidden: false }, ex || {});
    if (window.AACar && window.AACar._st) Object.assign(window.AACar._st, j);
    window.__mr.setState(j);
  }, extra);
  const box = p => p.evaluate(() => window.__mr.box());
  const st = p => p.evaluate(() => window.__mr.state());
  const visible = (p, sel) => p.evaluate(s => {
    const e = document.querySelector(s); if (!e) return false;
    const c = getComputedStyle(e);
    if (c.display === 'none' || c.visibility === 'hidden') return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }, sel);
  async function fakePhone(p) {
    await p.evaluate(() => {
      if (document.getElementById('fakePhone')) return;
      const d = document.createElement('div');
      d.id = 'fakePhone';
      d.style.cssText = 'position:absolute;inset:6% 22%;border-radius:2.2vh;background:linear-gradient(180deg,#2a3a55,#121826);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;gap:1.6vh;box-shadow:0 0 0 .8vh #1a1a1a,0 0 0 1.1vh #6a7380;pointer-events:none;z-index:1';
      d.innerHTML = '<div style="font-size:8vh;font-weight:800">12:42</div><div style="font-size:3vh;opacity:.75">תצוגת הדגמה</div>';
      document.getElementById('fbox').appendChild(d);
    });
  }

  console.log('# placement and preference');
  const p = await open('/mirror/?sim=stop');
  ok('no page errors on load', p.__e.length === 0, p.__e.join('|'));
  ok('fsBtn sits in the top bar', await p.evaluate(() => !!document.querySelector('.top #fsBtn')));
  ok('fsBtn is not in .ctl', await p.evaluate(() => !document.querySelector('.ctl #fsBtn')));
  ok('homeBtn still in the top bar', await p.evaluate(() => !!document.querySelector('.top #homeBtn')));
  ok('ctl still has stop', await p.evaluate(() => !!document.querySelector('.ctl #stopBtn')));
  ok('default: not fullscreen, pref off', await p.evaluate(() => { const s = window.__mr.state(); return s.fs === false && s.prefFs === false && !document.body.classList.contains('fs'); }));
  ok('button label is מסך מלא', /מסך מלא/.test(await p.$eval('#fsBtn', e => e.textContent)) && !/יציאה/.test(await p.$eval('#fsBtn', e => e.textContent)));

  await p.click('#fsBtn'); await sleep(80);
  const afterPref = await p.evaluate(() => ({ s: window.__mr.state(), ls: localStorage.getItem('carhub.mirrorFs'), act: document.getElementById('fsBtn').classList.contains('act'), t: document.getElementById('fsBtn').textContent, aria: document.getElementById('fsBtn').getAttribute('aria-pressed') }));
  ok('click while idle stores pref=1, button looks on, still not visual FS (not live)', afterPref.s.prefFs === true && afterPref.ls === '1' && afterPref.act && /יציאה/.test(afterPref.t) && afterPref.aria === 'true' && afterPref.s.fs === false && !afterPref.s.live);
  await p.click('#fsBtn'); await sleep(80);
  ok('second click stores pref=0', await p.evaluate(() => localStorage.getItem('carhub.mirrorFs') === '0' && window.__mr.state().prefFs === false && !document.getElementById('fsBtn').classList.contains('act')));

  console.log('# live session + mapping');
  await p.click('#fsBtn'); await sleep(50); // pref on again
  const before = await box(p);
  await live(p);
  await sleep(80);
  const onLive = await st(p);
  ok('going live with pref on enters FS', onLive.fs === true && onLive.live === true && await p.evaluate(() => document.body.classList.contains('fs')));
  ok('in FS: home and fsBtn stay visible', await visible(p, '#homeBtn') && await visible(p, '#fsBtn'));
  ok('in FS: title, stop, status, note, control row hidden',
    !(await visible(p, '.top h1')) && !(await visible(p, '#stopBtn')) && !(await visible(p, '#status')) && !(await visible(p, '#note')) && !(await visible(p, '#rc')));
  const after = await box(p);
  ok('fbox grows after entering FS (more height for the picture)', after.h > before.h + 40, 'before=' + Math.round(before.h) + ' after=' + Math.round(after.h));
  ok('fbox still under the top bar (exit/home not covered)', after.y >= 40 && after.y > before.y - 80, 'y=' + after.y + ' beforeY=' + before.y);

  const mid = await p.evaluate(() => {
    const r = window.__mr.box();
    const f = window.__mr.frac(r.x + r.w / 2, r.y + r.h / 2);
    const tl = window.__mr.frac(r.x, r.y);
    const br = window.__mr.frac(r.x + r.w, r.y + r.h);
    return { f, tl, br, r };
  });
  ok('center of fbox maps to ~ (0.5, 0.5) after resize', Math.abs(mid.f.x - 0.5) < 0.01 && Math.abs(mid.f.y - 0.5) < 0.01, JSON.stringify(mid.f));
  ok('top-left maps to (0,0) and bottom-right to (1,1)', Math.abs(mid.tl.x) < 0.001 && Math.abs(mid.tl.y) < 0.001 && Math.abs(mid.br.x - 1) < 0.001 && Math.abs(mid.br.y - 1) < 0.001, JSON.stringify({ tl: mid.tl, br: mid.br }));

  const lastRect = await p.evaluate(() => (window.__smRects || []).slice(-1)[0]);
  ok('smRect sent after FS uses the new (larger) fbox', lastRect && Math.abs(lastRect.w - after.w) < 2 && Math.abs(lastRect.h - after.h) < 2 && lastRect.y >= 1, JSON.stringify(lastRect));

  await fakePhone(p);
  await p.screenshot({ path: '/workspace/carhub-mirror-full.png' });

  console.log('# exit and persistence');
  await p.click('#fsBtn'); await sleep(80);
  const exited = await p.evaluate(() => ({ s: window.__mr.state(), ls: localStorage.getItem('carhub.mirrorFs'), body: document.body.classList.contains('fs'), stop: getComputedStyle(document.getElementById('stopBtn')).display !== 'none' }));
  ok('exit button leaves FS, clears pref, stop row returns', exited.s.fs === false && exited.ls === '0' && !exited.body && exited.stop);

  // enter again, then stop mirroring: visual FS off, pref kept
  await p.click('#fsBtn'); await sleep(50);
  ok('re-enter FS', (await st(p)).fs === true);
  await p.evaluate(() => document.getElementById('stopBtn').click()); await sleep(80);
  const stopped = await p.evaluate(() => ({ s: window.__mr.state(), ls: localStorage.getItem('carhub.mirrorFs'), body: document.body.classList.contains('fs') }));
  ok('stop keeps pref, leaves visual FS', stopped.s.fs === false && stopped.s.prefFs === true && stopped.ls === '1' && !stopped.body && !stopped.s.live);

  await p.close();

  console.log('# restore on reload');
  const p2 = await open('/mirror/?sim=stop', { ls: { 'carhub.mirrorFs': '1' } });
  ok('reload with stored 1: pref on, button pressed, not FS yet', await p2.evaluate(() => {
    const s = window.__mr.state();
    return s.prefFs === true && s.fs === false && document.getElementById('fsBtn').classList.contains('act');
  }));
  await live(p2); await sleep(80);
  ok('after live, auto-enters FS', (await st(p2)).fs === true && await p2.evaluate(() => document.body.classList.contains('fs')));
  await p2.close();

  console.log('# Escape and speed lock overlay in FS');
  const p3 = await open('/mirror/?sim=stop');
  await live(p3); await p3.click('#fsBtn'); await sleep(80);
  ok('entered FS from live (pref was off)', (await st(p3)).fs === true);
  await p3.keyboard.press('Escape'); await sleep(80);
  ok('Escape exits FS and clears pref', await p3.evaluate(() => !window.__mr.state().fs && localStorage.getItem('carhub.mirrorFs') === '0'));

  await live(p3); await p3.click('#fsBtn'); await sleep(50);
  await p3.evaluate(() => { window.__mr.feed(90); });
  await sleep(200);
  const lock = await p3.evaluate(() => {
    const s = window.__mr.state();
    const c = document.getElementById('cover');
    const r = c.getBoundingClientRect();
    return { locked: s.locked, fs: s.fs, coverShown: !c.classList.contains('hidden'), coverInView: r.width > 100 && r.height > 100, title: document.getElementById('mTitle') ? document.querySelector('.cover b').textContent : '' };
  });
  ok('speed lock overlay still shows in FS', lock.locked && lock.fs && lock.coverShown && lock.coverInView && /מוסתר/.test(lock.title), JSON.stringify(lock));
  ok('no page errors at end', p3.__e.length === 0, p3.__e.join('|'));

  // normal-mode screenshot (live, not FS)
  await p3.click('#fsBtn'); await sleep(80); // exit
  await p3.evaluate(() => { /* unlock for a clean shot? keep unlocked by setting speedlock off isn't needed; feed 0 */ window.__mr.feed(0); });
  await sleep(200);
  // If still locked due to smoothing, force via set LS? feed(0) should drop. May need a few feeds.
  await p3.evaluate(() => { window.__mr.feed(0); window.__mr.feed(0); });
  await sleep(200);
  // If cover still up because of hold, turn setting off
  await p3.evaluate(() => { try { CarHubSpeedLock.set(false); } catch (e) {} });
  await sleep(1100);
  await fakePhone(p3);
  await p3.screenshot({ path: '/workspace/carhub-mirror-normal.png' });
  ok('no page errors after screenshots', p3.__e.length === 0, p3.__e.join('|'));
  await p3.close();

  await b.close(); srv.close();
  console.log(fail ? 'FAILED' : 'ALL PASSED');
  process.exit(fail);
})().catch(e => { console.error(e); process.exit(1); });
