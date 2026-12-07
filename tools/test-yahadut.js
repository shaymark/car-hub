// Headless-Chrome checks for v2.25: the «יהדות» folder (home tile + 8 sub-tiles), the settings migration, and the six new sub-tiles
// (תהילים, הלכה יומית, זמנים, תזכורת שבת, לימוד יומי, ברכות לדרך). Hebcal and Sefaria are mocked through request interception (no real network).
// usage: node tools/test-yahadut.js   (SHOT=<dir> saves screenshots; PART=data|home|tehilim|... runs one section)
const pp = require(process.env.PP || '/workspace/media-tile-work/pp/node_modules/puppeteer-core');
const http = require('http'), fs = require('fs'), path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const ROOT = path.resolve(__dirname, '..'), PORT = 8807, SHOT = process.env.SHOT || '', PART = process.env.PART || '';
const want = n => !PART || PART.split(',').includes(n);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  let f = path.join(ROOT, p); if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end('nf'); }
  s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
const B = 'http://localhost:' + PORT;
const HEB = /[\u0591-\u05C7]/;
const H = require('../parsha/hcal.js'), PLAN = require('../tehilim/plan.js'), Z = require('../common/zcalc.js'), DY = require('../limud/dafyomi.js');

// ---------- mocks ----------
const MOCK_ZM = d => ({ times: { alotHaShachar: d + 'T05:11:00+02:00', misheyakir: d + 'T05:34:00+02:00', sunrise: d + 'T06:28:00+02:00', sofZmanShmaMGA: d + 'T08:25:00+02:00', sofZmanShma: d + 'T09:01:00+02:00', sofZmanTfilla: d + 'T09:51:00+02:00', chatzot: d + 'T11:33:00+02:00', minchaGedola: d + 'T11:58:00+02:00', minchaKetana: d + 'T14:31:00+02:00', plagHaMincha: d + 'T15:34:00+02:00', sunset: d + 'T16:38:00+02:00', tzeit85deg: d + 'T17:17:00+02:00' } });
const MOCK_CAL = { calendar_items: [
  { title: { en: 'Daf Yomi' }, displayValue: { he: 'ערכין כ׳' }, url: 'Arakhin.20', ref: 'Arakhin 20' },
  { title: { en: 'Daily Mishnah' }, displayValue: { he: 'משנה נגעים ו׳:ה׳-ו׳' }, url: 'Mishnah_Negaim.6.5-6', ref: 'Mishnah Negaim 6:5-6' },
  { title: { en: 'Daily Rambam' }, displayValue: { he: 'הלכות שחיטה י׳' }, url: 'Mishneh_Torah,_Ritual_Slaughter.10', ref: 'Mishneh Torah, Ritual Slaughter 10' },
  { title: { en: 'Daily Rambam (3 Chapters)' }, displayValue: { he: 'הלכות טוען ונטען י״ג-ט״ו' }, url: 'x', ref: 'x' }] };
const MOCK_TXT = {
  'Arakhin.20': ['בְּחַד זִימְנָא אָמְדִינַן לֵיהּ, אוֹ דִלְמָא כֵּיוָן דִּבְזֶה אַחַר זֶה נָדַר?', 'וְאִם תִּמְצָא לוֹמַר: תְּרֵי זִימְנֵי אָמְדִינַן לֵיהּ.', 'מִי אָמְרִינַן הָא אֲמִיד מֵאֵלָיו.'],
  'Mishnah_Negaim.6.5-6': [['בהרת כגריס ומחיה כעדשה מקפתה, וחוץ למחיה בהרת.', 'אמר רבי שמעון אימתי.']],
  'Mishneh_Torah,_Ritual_Slaughter.10': ['השוחט צריך שיהיה בקי בהלכות שחיטה, והוא <b>מומחה</b> לרבים.', 'הלכה ב']
};
let netMode = 'on';   // 'on' | 'off'
const reqLog = [];
function mock(url) {
  reqLog.push(url);
  if (netMode === 'off') return null;
  let m;
  if (/hebcal\.com\/zmanim/.test(url)) { m = /date=([\d-]+)/.exec(url); return { body: MOCK_ZM(m[1]) }; }
  if (/hebcal\.com\/shabbat/.test(url)) {
    m = /dt=([\d-]+)/.exec(url); const dt = m && m[1];
    if (dt === '2026-12-11') return { body: { items: [{ category: 'candles', date: '2026-12-11T16:18:00+02:00' }, { category: 'havdalah', date: '2026-12-12T17:18:00+02:00' }] } };
    return { body: { items: [] } };
  }
  if (/sefaria\.org\/api\/calendars/.test(url)) return { body: MOCK_CAL };
  if (/sefaria\.org\/api\/v3\/texts\//.test(url)) {
    const ref = decodeURIComponent(url.split('/texts/')[1].split('?')[0]), t = MOCK_TXT[ref];
    if (!t) return { status: 404, body: {} };
    return { body: { versions: [{ versionTitle: 'mock', license: 'x', text: t }] } };
  }
  return null;
}

(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const b = await pp.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--window-size=1280,720'] });
  async function open(u, o) {
    o = o || {};
    const p = await b.newPage();
    await p.setViewport({ width: o.w || 1280, height: o.h || 720, deviceScaleFactor: 1 });
    p.__e = []; p.on('pageerror', e => p.__e.push(String(e)));
    await p.setRequestInterception(true);
    p.on('request', r => {
      if (/hebcal\.com|sefaria\.org/.test(r.url())) {
        const res = mock(r.url());
        if (!res) return r.abort('failed');
        return r.respond({ status: res.status || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res.body) });
      }
      r.continue();
    });
    await p.evaluateOnNewDocument((ls, native) => {
      if (!sessionStorage.getItem('__cleared')) { sessionStorage.setItem('__cleared', '1'); for (const k of Object.keys(ls || {})) { if (ls[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, ls[k]); } }
      window.__spoken = []; window.__stopped = 0;
      if (native) window.AACar = { speak: (t, id) => { window.__spoken.push({ t, id }); }, stop: () => { window.__stopped++; } };
    }, o.ls || {}, o.native !== false);
    await p.goto(B + u, { waitUntil: 'load', timeout: 20000 });
    await sleep(o.wait || 500);
    return p;
  }
  const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, name + '.png') }); };
  const txt = (p, sel) => p.$eval(sel, e => e.textContent);
  const NOW = '?now=2026-12-07T10:00:00%2B02:00';   // Monday, 27 Kislev 5787
  const navTo = async (p, sel) => { await Promise.all([p.waitForNavigation({ waitUntil: 'load', timeout: 8000 }).catch(() => {}), p.click(sel)]); };

  // ======================= pure data / calc =======================
  if (want('data')) {
    console.log('# data + calc (node)');
    const D = {}; global.window = D; require('../tehilim/data.js');
    const ch = D.CarHubTehilimData.ch;
    ok('Tehilim: 150 chapters, 2527 verses', ch.length === 150 && ch.reduce((a, c) => a + c.length, 0) === 2527);
    ok('Tehilim: ch 119 has 176 verses, 117 has 2, 134 has 3', ch[118].length === 176 && ch[116].length === 2 && ch[133].length === 3);
    ok('Tehilim 121 first verse is «שיר למעלות אשא עיני אל ההרים»', ch[120][0].replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').startsWith('שיר למעלות אשא עיני אל־ההרים') && /אֶל־הֶהָרִים/.test(ch[120][0]));
    ok('Tehilim data has nikud and no HTML', ch.every(c => c.every(v => HEB.test(v) && !/[<>]/.test(v))));
    const flat = []; for (let d = 0; d < 30; d++) { const s = PLAN.MONTHLY[d]; for (let c = s[0]; c <= s[1]; c++) flat.push(c); }
    ok('monthly plan: 30 days, chapters 1..150 all covered, 119 appears twice (1-96, 97-176)', PLAN.MONTHLY.length === 30 && new Set(flat).size === 150 && flat.filter(c => c === 119).length === 2 && PLAN.MONTHLY[24][3] === 96 && PLAN.MONTHLY[25][2] === 97 && PLAN.MONTHLY[25][3] === 176);
    ok('weekly plan: Sun 1-29 … Shabbat 120-150, all 150 once', PLAN.WEEKLY.length === 7 && PLAN.WEEKLY[0].join() === '1,29' && PLAN.WEEKLY[6].join() === '120,150' && PLAN.WEEKLY.reduce((a, s) => a + s[1] - s[0] + 1, 0) === 150);
    const rd = H.rdFromDate(2026, 12, 7), hd = H.fromRD(rd);
    ok('2026-12-07 = 27 Kislev 5787 (Hebcal agrees)', hd.d === 27 && hd.m === 9 && hd.y === 5787);
    ok('monthly for 27 Kislev = chapters 120-134; weekly for Monday = 30-50', PLAN.forRD(rd, 'monthly').label === 'פרקים קכ–קלד' && PLAN.forRD(rd, 'weekly').label === 'פרקים ל–נ', PLAN.forRD(rd, 'monthly').label + ' / ' + PLAN.forRD(rd, 'weekly').label);
    let d29 = null; for (let r = rd; r < rd + 400 && !d29; r++) { const h = H.fromRD(r); if (h.d === 29 && H.monthLength(h.y, h.m) === 29) d29 = r; }
    const p29 = PLAN.forRD(d29, 'monthly'); ok('29-day month: day 29 reads chapters 140-144 + 145-150', p29.chapters.length === 11 && p29.chapters[0].c === 140 && p29.chapters[10].c === 150);
    let d30 = null; for (let r = rd; r < rd + 400 && !d30; r++) { const h = H.fromRD(r); if (h.d === 29 && H.monthLength(h.y, h.m) === 30) d30 = r; }
    ok('30-day month: day 29 reads 140-144 only', PLAN.forRD(d30, 'monthly').chapters.length === 5);
    ok('25 Kislev = Psalm 119 verses 1-96, 26 Kislev = 97-176', PLAN.forRD(rd - 2, 'monthly').label === 'פרק קיט (פסוקים א–צו)' && PLAN.forRD(rd - 1, 'monthly').label === 'פרק קיט (פסוקים צז–קעו)');
    ok('Daf Yomi local table: total 2711; 2020-01-05 = ברכות ב׳; 2026-12-07 = ערכין כ׳ (matches Sefaria); cycle wraps', DY.TOTAL === 2711 && DY.forDate(2020, 1, 5).label === 'ברכות ב׳' && DY.forDate(2026, 12, 7).label === 'ערכין כ׳' && DY.forDate(2027, 6, 7).label === 'נדה ע״ג' && DY.forDate(2027, 6, 8).label === 'ברכות ב׳');
    const HD = {}; global.window = HD; require('../halacha/data.js'); const hl = HD.CarHubHalachaData;
    ok('Halacha: ≥ 24 items, unique ids, each has source label + Sefaria URL + text', hl.items.length >= 24 && new Set(hl.items.map(i => i.id)).size === hl.items.length && hl.items.every(i => i.text.length > 60 && /סימן/.test(i.src) && /^https:\/\/www\.sefaria\.org\/Kitzur_Shulchan_Arukh\.\d+\.\d+$/.test(i.url)));
    ok('Halacha: 11 «הלכות דרך» items incl. Kitzur 68 (תפילת הדרך)', hl.items.filter(i => i.cat === 'derech').length === 11 && hl.items.some(i => i.id === 'ksa-68-1' && /היוצא לדרך/.test(i.text)));
    const BD = {}; global.window = BD; require('../brachot/data.js'); const br = BD.CarHubBrachotData;
    const skel = t => t.replace(/[\u0591-\u05C7]/g, '').replace(/[^\u05D0-\u05EA ]/g, ' ').replace(/[יוא]/g, '').replace(/\s+/g, ' ').trim();
    ok('Brachot: ≥ 10 items; each text = head «ברוך אתה ה׳ אלהינו מלך העולם» + the verified clause', br.items.length >= 10 && br.items.every(i => i.text.startsWith(br.head) && skel(i.text).includes(skel(i.verify)) && HEB.test(i.text) && i.ref && i.url));
    ok('Brachot: gomel, hatov, shehecheyanu, dayan, lightning, thunder, rainbow, sea are there', ['gomel', 'hatov', 'shehecheyanu', 'dayan', 'barak', 'raam', 'keshet', 'yam'].every(id => br.items.some(i => i.id === id)));
    ok('Brachot: thunder «שֶׁכֹּחוֹ וּגְבוּרָתוֹ מָלֵא עוֹלָם», lightning «עוֹשֶׂה מַעֲשֵׂה בְרֵאשִׁית»', br.items.find(i => i.id === 'raam').text.endsWith('שֶׁכֹּחוֹ וּגְבוּרָתוֹ מָלֵא עוֹלָם.') && br.items.find(i => i.id === 'barak').text.endsWith('עוֹשֶׂה מַעֲשֵׂה בְרֵאשִׁית.'));
    ok('Brachot: gomel has the congregation answer', /מִי שֶׁגְּמָלְךָ כָּל טוֹב/.test(br.items.find(i => i.id === 'gomel').answer));
    const z = Z.zmanim(2026, 12, 7, 31.66926, 34.57149), mins = d => { const t = new Date(+d + 30000).toLocaleTimeString('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false }).split(':'); return +t[0] * 60 + +t[1]; };
    const REF = { sunrise: '06:28', sunset: '16:38', tzeit: '17:17', alot: '05:11', sofShmaGra: '09:01', sofTfilla: '09:51', chatzot: '11:33', minchaGedola: '11:58', minchaKetana: '14:31', plag: '15:34', sofShmaMga: '08:25' };
    const diffs = Object.keys(REF).map(k => Math.abs(mins(z[k]) - (+REF[k].slice(0, 2) * 60 + +REF[k].slice(3))));
    ok('local zmanim calc is within 2 minutes of Hebcal for 11 zmanim (Ashkelon, 7 Dec)', Math.max(...diffs) <= 2, 'max diff ' + Math.max(...diffs) + ' [' + diffs.join() + ']');
    const fr = H.rdFromDate(2026, 12, 11), ct = Z.candleTime(fr, 31.66926, 34.57149);
    ok('local candle time Fri 11 Dec Ashkelon within 2 min of Hebcal 16:18; offsets 20 / 40 Jerusalem / 30 Haifa', Math.abs(mins(ct) - (16 * 60 + 18)) <= 2 && Z.candleOffset(31.66926, 34.57149) === 20 && Z.candleOffset(31.78, 35.22) === 40 && Z.candleOffset(32.79, 34.99) === 30, String(mins(ct)));
    const t = (y, m, d) => Z.isCandleDay(H.toRD(y, m, d));
    ok('candle days: Friday yes, Thursday no; erev Rosh Hashana, Yom Kippur, Sukkot, Shmini Atzeret, Pesach (2), Shavuot detected', Z.isCandleDay(fr) && !Z.isCandleDay(fr - 1) && t(5787, 6, 29) && t(5787, 7, 9) && t(5787, 7, 14) && t(5787, 7, 21) && t(5787, 1, 14) && t(5787, 1, 20) && t(5787, 3, 5) && !t(5787, 7, 11));
    ok('erev chag label names the chag', Z.erevLabel(H.toRD(5787, 1, 14)) === 'ערב פסח' && Z.erevLabel(H.toRD(5788, 6, 29)) === 'ערב ראש השנה' && Z.erevLabel(H.toRD(5787, 6, 29)) === 'ערב שבת וראש השנה' && Z.erevLabel(fr) === 'ערב שבת', Z.erevLabel(H.toRD(5787, 1, 14)));
    global.window = undefined;
  }

  // ======================= home + folder + migration =======================
  if (want('home')) {
    console.log('# home: one «יהדות» folder tile');
    { const p = await open('/', { ls: { 'carhub.homeTiles': null } });
      ok('no page errors on home', p.__e.length === 0, p.__e.join('|'));
      ok('17 tiles on home (tefila + parsha replaced by one folder)', await p.evaluate(() => document.querySelectorAll('a.tile').length) === 17);
      ok('folder tile: data-tile=judaism, links /yahadut/, folder style, label «יהדות»', await p.evaluate(() => { const a = document.querySelector('[data-tile="judaism"]'); return a && a.classList.contains('folder') && a.getAttribute('href') === '/yahadut/' && a.querySelector('b').textContent === 'יהדות' && !!a.querySelector('.ic').textContent; }));
      ok('tefila and parsha tiles are gone from home', await p.evaluate(() => !document.querySelector('[data-tile="tefila"]') && !document.querySelector('[data-tile="parsha"]')));
      ok('folder tile is square like the others', await p.evaluate(() => ['judaism', 'poi', 'settings'].map(id => { const r = document.querySelector('[data-tile="' + id + '"]').getBoundingClientRect(); return Math.abs(r.width - r.height) < 2; }).every(Boolean)));
      ok('driveprayer + shabbat reminder modules loaded on home', await p.evaluate(() => !!window.CarHubDrivePrayer && !!window.CarHubShabbatRem));
      await shot(p, 'home-v2.25'); await p.close(); }

    console.log('# folder page «יהדות»');
    { const p = await open('/yahadut/' + NOW, { ls: {} });
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      const subs = await p.evaluate(() => [...document.querySelectorAll('a.tile')].map(a => ({ id: a.dataset.sub, href: a.getAttribute('href'), w: Math.round(a.getBoundingClientRect().width), h: Math.round(a.getBoundingClientRect().height), label: a.querySelector('b').textContent })));
      ok('8 sub-tiles with the expected links', subs.map(s => s.href).join() === '/tefila/,/parsha/,/tehilim/,/halacha/,/zmanim/,/shabbat/,/limud/,/brachot/', JSON.stringify(subs.map(s => s.href)));
      ok('sub-tiles are squares', subs.every(s => s.w === s.h && s.w > 100));
      ok('labels: תפילת הדרך, פרשת השבוע, תהילים, הלכה יומית, זמנים, תזכורת שבת, לימוד יומי, ברכות לדרך', subs.map(s => s.label).join() === 'תפילת הדרך,פרשת השבוע,תהילים,הלכה יומית,זמנים,תזכורת שבת,לימוד יומי,ברכות לדרך');
      const subt = await p.evaluate(() => ({ ps: psSub.textContent, th: thSub.textContent, zm: zmSub.textContent, sh: shSub.textContent, ld: ldSub.textContent }));
      ok('live subtitles: parsha name, today\'s psalms, sunset, candle-lighting, daf', /ויגש|מקץ|וישב/.test(subt.ps.replace(/[\u0591-\u05C7]/g, '')) && /קכ/.test(subt.th) && /^שקיעה \d\d:\d\d$/.test(subt.zm) && /\d\d:\d\d/.test(subt.sh) && /ערכין/.test(subt.ld), JSON.stringify(subt));
      ok('drive-start prayer module is loaded on the folder page (trigger keeps working)', await p.evaluate(() => !!window.CarHubDrivePrayer));
      await shot(p, 'folder-yahadut');
      await navTo(p, '#homeBtn');
      ok('back button of the folder goes to home', new URL(p.url()).pathname === '/', p.url());
      await p.close(); }

    console.log('# home-tiles settings migration');
    { async function migrated(initial) {
        const p = await open('/', { ls: { 'carhub.homeTiles': initial } });
        const r = await p.evaluate(() => ({ stored: localStorage.getItem('carhub.homeTiles'), hidden: CarHubHomeTiles.hidden(), judaism: getComputedStyle(document.querySelector('[data-tile="judaism"]')).display !== 'none', poi: getComputedStyle(document.querySelector('[data-tile="poi"]')).display !== 'none', spy: getComputedStyle(document.querySelector('[data-tile="spy"]')).display !== 'none' }));
        await p.close(); return r; }
      let r = await migrated(JSON.stringify(['tefila', 'parsha', 'spy']));
      ok('both old tiles hidden -> the folder is hidden, spy stays hidden, old ids pruned', r.hidden.join() === 'spy,judaism' && r.stored === JSON.stringify(['spy', 'judaism']) && !r.judaism && !r.spy && r.poi, JSON.stringify(r));
      r = await migrated(JSON.stringify(['tefila']));
      ok('only tefila hidden -> folder visible, old id dropped', r.hidden.length === 0 && r.stored === '[]' && r.judaism, JSON.stringify(r));
      r = await migrated(JSON.stringify(['parsha', 'poi', 'nonsense']));
      ok('only parsha + poi + unknown id -> poi stays hidden, rest dropped', r.hidden.join() === 'poi' && r.stored === '["poi"]' && r.judaism && !r.poi, JSON.stringify(r));
      r = await migrated(JSON.stringify({ h: ['tefila', 'parsha'] }));
      ok('old object format {h:[...]} also migrates', r.hidden.join() === 'judaism' && !r.judaism, JSON.stringify(r));
      r = await migrated('not json{{');
      ok('corrupt storage does not break home (everything shown)', r.hidden.length === 0 && r.judaism && r.poi, JSON.stringify(r));
      r = await migrated(JSON.stringify(['judaism']));
      ok('hiding «יהדות» hides the folder tile', !r.judaism && r.hidden.join() === 'judaism');
      const s = await open('/settings/', { ls: { 'carhub.homeTiles': null } });
      ok('settings: a row for «יהדות», no rows for tefila / parsha, 17 rows', await s.evaluate(() => !!document.querySelector('.trow[data-tile="judaism"] .sw') && !document.querySelector('.trow[data-tile="tefila"]') && !document.querySelector('.trow[data-tile="parsha"]') && document.querySelectorAll('#htList .trow').length === 17));
      await s.evaluate(() => CarHubHomeTiles.setHidden('judaism', true)); await sleep(100);
      ok('settings: hiding the folder row is stored and the label says «15 מתוך 16»', await s.evaluate(() => CarHubHomeTiles.hidden().join() === 'judaism') && /15 מתוך 16/.test(await txt(s, '#htState')), await txt(s, '#htState'));
      const hm = await open('/', {});
      ok('home: folder gone, other tiles stay', await hm.evaluate(() => getComputedStyle(document.querySelector('[data-tile="judaism"]')).display === 'none' && getComputedStyle(document.querySelector('[data-tile="poi"]')).display !== 'none'));
      await hm.evaluate(() => CarHubHomeTiles.showAll()); await hm.close(); await s.close(); }
  }

  // ======================= תהילים =======================
  if (want('tehilim')) {
    console.log('# תהילים');
    { const p = await open('/tehilim/' + NOW, { ls: { 'carhub.tehilim.mode': null } });
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      ok('today = monthly 27 Kislev -> «פרקים קכ–קלד», 15 chapter chips', (await txt(p, '#lbl')) === 'פרקים קכ–קלד' && await p.evaluate(() => document.querySelectorAll('#todayChips .chip').length) === 15, await txt(p, '#lbl'));
      ok('sub line says monthly cycle + Hebrew date', /מחזור חודשי/.test(await txt(p, '#sub')) && /כסלו/.test(await txt(p, '#sub')), await txt(p, '#sub'));
      ok('reader shows the first chapter of today (120): 7 verses with nikud', /תהילים פרק קכ/.test(await txt(p, '#chTitle')) && HEB.test(await txt(p, '#verses')) && await p.evaluate(() => document.querySelectorAll('#verses .ver').length) === 7);
      await p.click('#derechBtn'); await sleep(150);
      ok('«פרק לדרך» opens Psalm 121 and reads it aloud', /פרק קכא/.test(await txt(p, '#chTitle')) && await p.evaluate(() => __spoken.length === 1 && __spoken[0].id === 'tehilim'));
      const sp = await p.evaluate(() => __spoken[0].t);
      ok('spoken text: no nikud, ה׳ -> השם, «שיר למעלות אשא עיני אל ההרים»', !HEB.test(sp) && /שיר למעלות אשא עיני אל ההרים/.test(sp) && /עזרי מעם השם/.test(sp) && !/ה׳|יהוה/.test(sp), sp.slice(0, 120));
      const shown = await txt(p, '#verses');
      ok('on screen the divine name is «ה׳» (not spelled out)', /עֶזְרִי מֵעִם ה׳/.test(shown) && !/יְהוָה/.test(shown), shown.slice(0, 120));
      await p.click('#nextBtn'); await sleep(100);
      ok('next chapter -> 122, reading stops', /פרק קכב/.test(await txt(p, '#chTitle')) && (await p.evaluate(() => __stopped)) >= 1);
      await p.click('#prevBtn'); await p.click('#prevBtn'); await sleep(100);
      ok('prev twice -> 120', /פרק קכ$/.test((await txt(p, '#chTitle')).trim()), await txt(p, '#chTitle'));
      await p.click('#pickBtn'); ok('chapter picker has 150 buttons', await p.evaluate(() => document.querySelectorAll('#pickGrid .chip').length) === 150);
      await p.evaluate(() => document.querySelector('#pickGrid .chip[data-c="23"]').click()); await sleep(80);
      ok('picking chapter 23 shows it and closes the picker', /פרק כג/.test(await txt(p, '#chTitle')) && await p.evaluate(() => document.getElementById('picker').classList.contains('hidden')));
      await p.click('#modeW'); await sleep(100);
      ok('weekly toggle: Monday -> «פרקים ל–נ», stored in carhub.tehilim.mode', (await txt(p, '#lbl')) === 'פרקים ל–נ' && await p.evaluate(() => localStorage.getItem('carhub.tehilim.mode')) === 'weekly', await txt(p, '#lbl'));
      await p.click('#modeM'); await sleep(50);
      await p.click('#allBtn'); await sleep(150);
      ok('«כל פרקי היום» starts the chain with chapter 120', await p.evaluate(() => __spoken[__spoken.length - 1].id === 'tehilim-all' && /פרק קכ\./.test(__spoken[__spoken.length - 1].t)));
      await p.evaluate(() => window.__aaTtsEvent('tehilim-all', 'done')); await sleep(100);
      ok('when a chapter ends the next one is read (121)', await p.evaluate(() => /פרק קכא\./.test(__spoken[__spoken.length - 1].t)));
      await p.evaluate(() => window.__aaTtsEvent('tehilim-all', 'nolang')); await sleep(80);
      ok('«nolang» from the TTS engine shows a Hebrew toast', /עברי/.test(await txt(p, '#toast')));
      await shot(p, 'tehilim-landscape'); await p.close(); }
    { const p = await open('/tehilim/?now=2026-12-05T10:00:00%2B02:00', { ls: { 'carhub.tehilim.mode': null } });
      ok('25 Kislev: Psalm 119, verses 1-96 only (96 verses shown)', (await txt(p, '#lbl')) === 'פרק קיט (פסוקים א–צו)' && await p.evaluate(() => document.querySelectorAll('#verses .ver').length) === 96, await txt(p, '#lbl'));
      await p.click('#nextBtn'); ok('next -> 97-176 (80 verses)', await p.evaluate(() => document.querySelectorAll('#verses .ver').length) === 80);
      await p.close(); }
    { netMode = 'off'; const p = await open('/tehilim/' + NOW + '&offline=1', {});
      ok('works fully offline (text embedded): chapter shown', HEB.test(await txt(p, '#verses')) && p.__e.length === 0); await p.close(); netMode = 'on'; }
  }

  // ======================= הלכה יומית =======================
  if (want('halacha')) {
    console.log('# הלכה יומית');
    { const p = await open('/halacha/' + NOW, {});
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      const first = await p.evaluate(() => ({ t: ttl.textContent, x: txt.textContent, s: srcLine.textContent, k: kick.textContent }));
      ok('today\'s halacha shows text and a source (Kitzur Shulchan Arukh siman/seif + URL)', first.x.length > 60 && /קיצור שולחן ערוך, סימן .+ סעיף/.test(first.s) && /sefaria\.org\/Kitzur_Shulchan_Arukh\.\d+\.\d+/.test(first.s) && /ההלכה של היום/.test(first.k), JSON.stringify(first).slice(0, 200));
      const p2 = await open('/halacha/' + NOW, {});
      ok('same day => same halacha (deterministic)', (await txt(p2, '#ttl')) === first.t); await p2.close();
      await p.click('#nextBtn'); await sleep(50);
      const second = await txt(p, '#ttl'); await p.click('#todayBtn'); await sleep(50);
      ok('next shows a different halacha; «היום» returns to today', second !== first.t && (await txt(p, '#ttl')) === first.t);
      await p.evaluate(() => document.querySelector('[data-cat="derech"]').click()); await sleep(80);
      ok('«הלכות דרך» filter: cycling shows the 11 derech items, sources Kitzur 68/189/190', await p.evaluate(() => { const seen = new Set(); for (let i = 0; i < 11; i++) { seen.add(srcLine.textContent); nextBtn.click(); } return seen.size === 11 && [...seen].every(s => /סימן (סח|קפט|קצ) /.test(s)); }));
      await p.click('#readBtn'); await sleep(100);
      const sp = await p.evaluate(() => __spoken);
      ok('read aloud: native speak id halacha, includes «מקור: קיצור שולחן ערוך», no nikud', sp.length === 1 && sp[0].id === 'halacha' && /מקור: קיצור שולחן ערוך/.test(sp[0].t) && !HEB.test(sp[0].t), sp[0] && sp[0].t.slice(0, 80));
      ok('disclaimer note present (ask a rabbi for a specific question)', /לפנות לרב/.test(await txt(p, '#note')));
      await shot(p, 'halacha-landscape'); await p.close(); }
    { netMode = 'off'; const p = await open('/halacha/' + NOW + '&offline=1', {});
      ok('works offline (data embedded)', (await txt(p, '#txt')).length > 60 && p.__e.length === 0); await p.close(); netMode = 'on'; }
  }

  // ======================= זמנים =======================
  if (want('zmanim')) {
    console.log('# זמנים');
    { reqLog.length = 0; const p = await open('/zmanim/' + NOW, { ls: { 'carhub.lastLoc': null, 'carhub.yh.cache': null } });
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      ok('default location = Ashkelon geonameid 295620 (Hebcal request)', reqLog.some(u => /hebcal\.com\/zmanim.*geonameid=295620.*date=2026-12-07/.test(u)), reqLog.filter(u => /zmanim/.test(u)).join(' '));
      const rows = await p.evaluate(() => [...document.querySelectorAll('#rows .zrow')].map(r => r.textContent));
      ok('12 zmanim rows from Hebcal incl. sunrise 06:28 and sunset 16:38', rows.length === 12 && rows.some(r => /הנץ החמה.*06:28/.test(r)) && rows.some(r => /שקיעה.*16:38/.test(r)) && rows.some(r => /צאת הכוכבים.*17:17/.test(r)), rows.join(' | '));
      ok('source label says Hebcal; location label Ashkelon', /Hebcal/.test(await txt(p, '#src')) && /אשקלון/.test(await txt(p, '#src')));
      ok('title shows Hebrew date «כ״ז בכסלו»', /כ״ז בכסלו/.test(await txt(p, '#ttl')), await txt(p, '#ttl'));
      await sleep(300);
      ok('candle-lighting + havdalah card (upcoming Friday 11 Dec: 16:18 / 17:18 from Hebcal)', /16:18/.test(await txt(p, '#shRows')) && /17:18/.test(await txt(p, '#shRows')), await txt(p, '#shRows'));
      await p.click('#readBtn'); await sleep(150);
      const sp = await p.evaluate(() => __spoken);
      ok('read aloud: zmanim incl. «שקיעה 16:38» and «הדלקת נרות 16:18», no nikud', sp.length === 1 && sp[0].id === 'zmanim' && /שקיעה 16:38/.test(sp[0].t) && /הדלקת נרות 16:18/.test(sp[0].t) && /אשקלון/.test(sp[0].t), sp[0] && sp[0].t.slice(0, 200));
      await p.click('#nextBtn'); await sleep(300);
      ok('«יום הבא» fetches 2026-12-08', reqLog.some(u => /zmanim.*date=2026-12-08/.test(u)));
      await shot(p, 'zmanim-landscape'); await p.close(); }
    { reqLog.length = 0; const p = await open('/zmanim/' + NOW, { ls: { 'carhub.lastLoc': JSON.stringify({ lat: 32.08, lon: 34.78, t: Date.now() }) } });
      ok('car location (Tel Aviv, saved fix) -> Hebcal lat/lon request with tzid Asia/Jerusalem', reqLog.some(u => /zmanim.*latitude=32\.080.*longitude=34\.780.*tzid=Asia%2FJerusalem/.test(u)), reqLog.filter(u => /zmanim/.test(u)).join(' '));
      ok('location label mentions the car', /הרכב/.test(await txt(p, '#sub')), await txt(p, '#sub'));
      await p.close(); }
    { const p = await open('/zmanim/' + NOW + '&lat=48.85&lon=2.35', {});
      ok('outside Israel: still shows times (no crash)', p.__e.length === 0 && await p.evaluate(() => document.querySelectorAll('#rows .zrow').length) >= 10); await p.close(); }
    { const ls = { 'carhub.lastLoc': null, 'carhub.yh.cache': null, 'carhub.shabbat.v1': null };
      netMode = 'on'; let p = await open('/zmanim/' + NOW, { ls }); await sleep(300);
      const keep = await p.evaluate(() => ({ c: localStorage.getItem('carhub.yh.cache'), s: localStorage.getItem('carhub.shabbat.v1') })); await p.close();
      netMode = 'off'; p = await open('/zmanim/' + NOW, { ls: { 'carhub.yh.cache': keep.c, 'carhub.shabbat.v1': keep.s, 'carhub.lastLoc': null } }); await sleep(300);
      ok('offline + cache: same times from the device cache, labelled as saved', /נשמר במכשיר/.test(await txt(p, '#src')) && /שקיעה.*16:38/.test(await txt(p, '#rows')), await txt(p, '#src'));
      ok('offline + cache: candle-lighting from cache too', /16:18/.test(await txt(p, '#shRows')), await txt(p, '#shRows')); await p.close();
      p = await open('/zmanim/' + NOW, { ls: { 'carhub.yh.cache': null, 'carhub.shabbat.v1': null, 'carhub.lastLoc': null } }); await sleep(300);
      const rows = await txt(p, '#rows'), m = /שקיעה(\d\d):(\d\d)/.exec(rows);
      ok('offline, no cache: local calculation, labelled «חישוב מקומי (משוער)», sunset within 2 min of 16:38', /חישוב מקומי/.test(await txt(p, '#src')) && m && Math.abs((+m[1] * 60 + +m[2]) - (16 * 60 + 38)) <= 2, await txt(p, '#src') + ' ' + (m && m[0]));
      ok('offline, no cache: candle 16:16-16:21 and havdalah 17:1x from the local calc', /16:(1[6-9]|2[0-1])/.test(await txt(p, '#shRows')) && /17:1\d/.test(await txt(p, '#shRows')), await txt(p, '#shRows'));
      await shot(p, 'zmanim-offline'); await p.close(); netMode = 'on'; }
  }

  // ======================= תזכורת שבת =======================
  if (want('shabbat')) {
    console.log('# תזכורת שבת (page + timing)');
    { const p = await open('/shabbat/' + NOW, { ls: { 'carhub.shabbatRem': null, 'carhub.shabbatRem.state': null, 'carhub.shabbat.v1': null } });
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      await sleep(300);
      ok('shows upcoming candle-lighting Friday 16:18 (Hebcal), havdalah 17:18, parsha', /16:18/.test(await txt(p, '#ttl')) && /17:18/.test(await txt(p, '#rows')) && /פרשת השבוע/.test(await txt(p, '#rows')), await txt(p, '#ttl'));
      ok('default reminder = 60 minutes (selected)', await p.evaluate(() => CarHubShabbatRem.mode() === '60' && document.querySelector('#seg .opt.on').dataset.m === '60'));
      await p.click('#seg [data-m="30"]'); await sleep(80);
      ok('choosing 30 stores carhub.shabbatRem=30 and shows the reminder time 15:48', await p.evaluate(() => localStorage.getItem('carhub.shabbatRem')) === '30' && /15:48/.test(await txt(p, '#rows')), await txt(p, '#rows'));
      await p.click('#seg [data-m="off"]'); await sleep(50);
      ok('off -> minutes() = 0', await p.evaluate(() => CarHubShabbatRem.minutes()) === 0);
      await p.click('#seg [data-m="90"]'); await sleep(50);
      await p.click('#demoBtn'); await sleep(150);
      ok('demo button speaks a sample reminder and shows a banner', await p.evaluate(() => __spoken.length === 1 && /הדלקת נרות בעוד 90 דקות/.test(__spoken[0].t) && !!document.getElementById('srBanner')), await p.evaluate(() => JSON.stringify(__spoken)));
      await p.click('#readBtn'); await sleep(100);
      ok('read button speaks the status', await p.evaluate(() => /הדלקת נרות בשעה 16:18/.test(__spoken[__spoken.length - 1].t)), await p.evaluate(() => __spoken[__spoken.length - 1].t));
      await shot(p, 'shabbat-landscape'); await p.close(); }
    { async function fresh(mode, extraLs) {
        const p = await open('/shabbat/?norem=1&now=2026-12-11T12:00:00%2B02:00', { ls: Object.assign({ 'carhub.shabbatRem': mode, 'carhub.shabbatRem.state': null, 'carhub.shabbat.v1': null, 'carhub.lastLoc': null }, extraLs || {}) });
        await sleep(200); return p;
      }
      const chk = (p, t) => p.evaluate(async t => { const r = await CarHubShabbatRem.check(new Date(t)); return { fired: r, spoken: __spoken.length, banner: !!document.getElementById('srBanner'), text: (__spoken[__spoken.length - 1] || {}).t }; }, t);
      let p = await fresh('60');
      let r = await chk(p, '2026-12-11T15:17:00+02:00'); ok('60 min: at 15:17 (61 min before 16:18) -> no reminder', r.fired === false && r.spoken === 0);
      r = await chk(p, '2026-12-11T15:19:00+02:00'); ok('60 min: at 15:19 (59 min before) -> shown + spoken «שבת שלום … בעוד 59 דקות … 16:18»', r.fired === true && r.banner && /שבת שלום/.test(r.text) && /בעוד 59 דקות/.test(r.text) && /16:18/.test(r.text) && !HEB.test(r.text), JSON.stringify(r));
      r = await chk(p, '2026-12-11T15:25:00+02:00'); ok('only once per day: a second check the same day does nothing', r.fired === false && r.spoken === 1);
      ok('state remembers the day (key = 2026-12-11)', await p.evaluate(() => CarHubShabbatRem.state().key) === '2026-12-11');
      ok('banner has stop + close buttons', await p.evaluate(() => document.querySelectorAll('#srBanner button').length) === 2);
      await p.close();
      p = await fresh('60'); r = await chk(p, '2026-12-11T16:19:00+02:00'); ok('after candle-lighting time -> no reminder', r.fired === false && r.spoken === 0); await p.close();
      p = await fresh('30'); r = await chk(p, '2026-12-11T15:40:00+02:00'); ok('30 min: at 15:40 (38 min before) -> no', r.fired === false);
      r = await chk(p, '2026-12-11T15:49:00+02:00'); ok('30 min: at 15:49 (29 min before) -> yes, «בעוד 29 דקות»', r.fired === true && /בעוד 29 דקות/.test(r.text), JSON.stringify(r)); await p.close();
      p = await fresh('90'); r = await chk(p, '2026-12-11T14:49:00+02:00'); ok('90 min: at 14:49 (89 min before) -> yes', r.fired === true && /בעוד 89 דקות/.test(r.text), JSON.stringify(r)); await p.close();
      p = await fresh('off'); r = await chk(p, '2026-12-11T15:30:00+02:00'); ok('off: never', r.fired === false && r.spoken === 0); await p.close();
      p = await fresh('60'); r = await chk(p, '2026-12-10T15:30:00+02:00'); ok('Thursday: never (not a candle day)', r.fired === false && r.spoken === 0); await p.close();
      p = await fresh('60'); r = await chk(p, '2026-12-12T15:30:00+02:00'); ok('Shabbat itself: never', r.fired === false); await p.close();
      p = await fresh('60');
      await p.evaluate(() => { window.CarHubSpeech.speak('אחר', 'other'); });
      r = await chk(p, '2026-12-11T15:30:00+02:00'); ok('another speech is playing -> banner shown but it does not talk over it', r.fired === true && r.spoken === 1 && r.banner, JSON.stringify(r)); await p.close();
      netMode = 'off'; p = await fresh('60');
      r = await chk(p, '2026-12-11T15:10:00+02:00'); ok('offline (local calc): 15:10 -> no (more than 60 min before ~16:19)', r.fired === false);
      r = await chk(p, '2026-12-11T15:25:00+02:00'); ok('offline (local calc): 15:25 -> fires, text has local candle time 16:1x-16:2x', r.fired === true && /בשעה 16:(1[6-9]|2[0-1])/.test(r.text), JSON.stringify(r)); await p.close(); netMode = 'on';
      const erev = H.dateFromRD(H.toRD(5787, 1, 14)), es = `${erev.y}-${String(erev.m).padStart(2, '0')}-${String(erev.d).padStart(2, '0')}`;
      netMode = 'off'; p = await open('/shabbat/?norem=1&now=' + es + 'T12:00:00%2B03:00', { ls: { 'carhub.shabbatRem': '60', 'carhub.shabbatRem.state': null, 'carhub.shabbat.v1': null, 'carhub.lastLoc': null } }); await sleep(200);
      r = await p.evaluate(async es => { const rr = await CarHubShabbatRem.check(new Date(es + 'T18:20:00+03:00')); return { rr, t: (__spoken[0] || {}).t }; }, es);
      ok('erev chag (' + es + ' = erev Pesach): the reminder fires and names the chag', r.rr === true && /ערב פסח/.test(r.t), JSON.stringify(r)); await p.close(); netMode = 'on';
      p = await fresh('60'); await p.evaluate(() => localStorage.setItem('carhub.shabbatRem.state', JSON.stringify({ key: '2026-12-04' })));
      r = await chk(p, '2026-12-11T15:30:00+02:00'); ok('a previous Friday\'s state does not block this Friday', r.fired === true); await p.close();
    }
    console.log('# the reminder is not on video / music pages');
    for (const f of ['youtube', 'media', 'karaoke', 'recognize']) ok(`/${f}/ does not load shabbatreminder.js`, !/shabbatreminder\.js/.test(fs.readFileSync(path.join(ROOT, f, 'index.html'), 'utf8')));
    for (const f of ['.', 'poi', 'weather', 'foodmap', 'money', 'mirror', 'tenkm', 'spy', 'settings', 'yahadut', 'tehilim', 'zmanim', 'shabbat']) ok(`/${f}/ loads shabbatreminder.js`, /shabbatreminder\.js/.test(fs.readFileSync(path.join(ROOT, f, 'index.html'), 'utf8')));
    { const p = await open('/settings/', { ls: { 'carhub.shabbatRem': null } });
      ok('settings: reminder card, default 60 selected', await p.evaluate(() => document.querySelector('#srSeg .opt[aria-checked="true"]').dataset.m) === '60');
      await p.click('#srSeg [data-m="90"]'); await sleep(50);
      ok('settings: choosing 90 stores it and the state label says 90', await p.evaluate(() => localStorage.getItem('carhub.shabbatRem')) === '90' && /90/.test(await txt(p, '#srState')));
      await shot(p, 'settings-reminder'); await p.close(); }
  }

  // ======================= לימוד יומי =======================
  if (want('limud')) {
    console.log('# לימוד יומי');
    { reqLog.length = 0; const p = await open('/limud/' + NOW, { ls: { 'carhub.yh.cache': null } }); await sleep(500);
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      ok('calendar request: Sefaria calendars with date 2026-12-07', reqLog.some(u => /api\/calendars.*year=2026&month=12&day=7/.test(u)));
      ok('names: ערכין כ׳ / הלכות שחיטה י׳ / משנה נגעים', (await txt(p, '#nDaf')) === 'ערכין כ׳' && (await txt(p, '#nRam')) === 'הלכות שחיטה י׳' && /משנה נגעים/.test(await txt(p, '#nMis')));
      ok('3-chapter Rambam track shown as a secondary line', /הלכות טוען ונטען/.test(await txt(p, '#n3Ram')));
      ok('opening texts fetched: daf (nikud), rambam (tags stripped), mishnah', /בְּחַד זִימְנָא/.test(await txt(p, '#tDaf')) && /השוחט צריך שיהיה בקי/.test(await txt(p, '#tRam')) && !/<b>/.test(await txt(p, '#tRam')) && /בהרת כגריס/.test(await txt(p, '#tMis')));
      ok('each card names its source + license', /דיוויידסון/.test(await txt(p, '#sDaf')) && /CC-BY-SA/.test(await txt(p, '#sRam')) && /נחלת הכלל/.test(await txt(p, '#sMis')));
      ok('requests used the explicit Hebrew versions', reqLog.some(u => /Arakhin\.20\?version=hebrew%7CWilliam/.test(u)) && reqLog.some(u => /version=hebrew%7CWikisource/.test(u)) && reqLog.some(u => /version=hebrew%7CMishnah%2C%20ed\.%20Romm/.test(u)), reqLog.filter(u => /v3\/texts/.test(u)).join(' '));
      await p.click('#readBtn'); await sleep(100);
      const sp = await p.evaluate(() => __spoken);
      ok('«הקרא הכול» speaks name + short opening for daf, rambam, mishnah (no nikud)', sp.length === 1 && /דף יומי: ערכין כ׳/.test(sp[0].t) && /רמב״ם יומי: הלכות שחיטה/.test(sp[0].t) && /משנה יומית/.test(sp[0].t) && /בחד זימנא אמדינן/.test(sp[0].t) && !HEB.test(sp[0].t), sp[0] && sp[0].t.slice(0, 160));
      await p.click('[data-say="daf"]'); await sleep(100);
      ok('per-card read button speaks just the daf', await p.evaluate(() => __spoken[__spoken.length - 1].id === 'limud-daf' && !/רמב״ם/.test(__spoken[__spoken.length - 1].t)));
      const cache = await p.evaluate(() => localStorage.getItem('carhub.yh.cache'));
      await shot(p, 'limud-landscape'); await p.close();
      netMode = 'off'; const q = await open('/limud/' + NOW, { ls: { 'carhub.yh.cache': cache } }); await sleep(400);
      ok('offline + cache: same names and opening texts from the device', (await txt(q, '#nDaf')) === 'ערכין כ׳' && /בְּחַד זִימְנָא/.test(await txt(q, '#tDaf')) && /השוחט/.test(await txt(q, '#tRam')) && /נשמר במכשיר/.test(await txt(q, '#src')), await txt(q, '#src')); await q.close();
      const r = await open('/limud/' + NOW, { ls: { 'carhub.yh.cache': null } }); await sleep(400);
      ok('offline, no cache: Daf Yomi computed locally (ערכין כ׳); rambam/mishnah say they need a connection', (await txt(r, '#nDaf')) === 'ערכין כ׳' && /חיבור/.test(await txt(r, '#tRam')) && /חיבור/.test(await txt(r, '#tMis')) && r.__e.length === 0, await txt(r, '#tRam'));
      await shot(r, 'limud-offline'); await r.close(); netMode = 'on'; }
  }

  // ======================= ברכות לדרך =======================
  if (want('brachot')) {
    console.log('# ברכות לדרך');
    { const p = await open('/brachot/', {});
      ok('no page errors', p.__e.length === 0, p.__e.join('|'));
      ok('10+ brachot cards with nikud text, «מתי» line and a source', await p.evaluate(() => { const c = [...document.querySelectorAll('.bcard')]; return c.length >= 10 && c.every(x => /[\u05b0-\u05c7]/.test(x.querySelector('.bl').textContent) && x.querySelector('.when').textContent.length > 8 && /מקור: /.test(x.querySelector('.ref').textContent)); }));
      ok('divine name shown as ה׳ on every card', await p.evaluate(() => [...document.querySelectorAll('.bl')].every(x => /ה׳/.test(x.textContent) && !/יהוה/.test(x.textContent))));
      await p.evaluate(() => document.querySelector('#chips [data-id="raam"]').click()); await sleep(60);
      ok('chip filter shows only the thunder bracha', await p.evaluate(() => document.querySelectorAll('.bcard').length) === 1 && /שֶׁכֹּחוֹ וּגְבוּרָתוֹ מָלֵא עוֹלָם/.test(await txt(p, '.bl')));
      await p.click('[data-say="raam"]'); await sleep(100);
      const sp = await p.evaluate(() => __spoken);
      ok('read aloud: ה׳ -> השם, no nikud, includes the bracha', sp.length === 1 && sp[0].id === 'brachot-raam' && /ברוך אתה השם אלהינו מלך העולם, שכחו וגבורתו מלא עולם/.test(sp[0].t) && !HEB.test(sp[0].t), sp[0] && sp[0].t);
      await p.evaluate(() => document.querySelector('#chips [data-id="gomel"]').click()); await sleep(60);
      ok('gomel card shows the answer line', /מִי שֶׁגְּמָלְךָ/.test(await txt(p, '.ans')));
      await p.evaluate(() => document.querySelector('#chips [data-id="all"]').click());
      await p.click('#readBtn'); await sleep(100);
      ok('top read button reads all visible', await p.evaluate(() => __spoken[__spoken.length - 1].id === 'brachot-all' && __spoken[__spoken.length - 1].t.length > 800));
      await shot(p, 'brachot-landscape');
      await navTo(p, '#tefBtn');
      ok('«פתח את תפילת הדרך» goes to /tefila/', new URL(p.url()).pathname === '/tefila/', p.url()); await p.close(); }
  }

  // ======================= back buttons =======================
  if (want('back')) {
    console.log('# back buttons -> /yahadut/');
    for (const u of ['/tefila/', '/parsha/', '/tehilim/', '/halacha/', '/zmanim/', '/shabbat/', '/limud/', '/brachot/']) {
      const p = await open(u, {});
      await navTo(p, '#homeBtn');
      ok(u + ' back button -> /yahadut/', new URL(p.url()).pathname === '/yahadut/', p.url());
      await p.close();
    }
  }

  // ======================= viewports (landscape, portrait, split) =======================
  if (want('viewports')) {
    console.log('# viewports');
    for (const [w, h] of [[1280, 720], [800, 480], [640, 720], [412, 800]]) for (const u of ['/yahadut/', '/tehilim/', '/halacha/', '/zmanim/', '/shabbat/', '/limud/', '/brachot/']) {
      const p = await open(u + (u === '/yahadut/' ? '' : NOW), { w, h });
      const o = await p.evaluate(() => { const bad = []; for (const e of document.querySelectorAll('button,.btn,.tile,.chip')) { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && !e.closest('.hidden') && (r.left < -1 || r.right > innerWidth + 1)) bad.push((e.id || e.className) + '@' + Math.round(r.left) + ',' + Math.round(r.right)); } return { bad: bad.slice(0, 5), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
      ok(`${w}x${h} ${u} no x-overflow, controls inside`, o.sw <= o.cw + 1 && o.bad.length === 0, JSON.stringify(o));
      if (SHOT && w === 640) await shot(p, 'split-640x720-' + u.replace(/\//g, ''));
      if (SHOT && w === 412) await shot(p, 'portrait-412x800-' + u.replace(/\//g, ''));
      await p.close();
    }
  }

  await b.close(); srv.close();
  console.log(fail ? '\nFAILED' : '\nALL PASSED'); process.exit(fail);
})().catch(e => { console.error(e); process.exit(2); });
