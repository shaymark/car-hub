// Node-only checks of the Hebrew calendar + Israel weekly-parsha engine (no browser, no network).
// usage: node tools/test-parsha-calc.js
const path = require('path');
const H = require(path.join(__dirname, '../parsha/hcal.js'));
const D = require(path.join(__dirname, '../parsha/parsha-data.js'));
const C = require(path.join(__dirname, '../parsha/calc.js'));
let fail = 0; const ok = (n, c, x) => { console.log((c ? '  PASS ' : '  FAIL ') + n + (x ? '  ' + x : '')); if (!c) fail = 1; };
const nk = s => s.replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '');
const on = (y, m, d) => C.forDate(y, m, d);

console.log('# Hebrew calendar');
ok('RH 5787 = Sat 12 Sep 2026', JSON.stringify(H.dateFromRD(H.rhRD(5787))) === '{"y":2026,"m":9,"d":12}');
ok('5787 is a 385-day leap year', H.yearLength(5787) === 385 && H.isLeap(5787));
ok('12 Dec 2026 = 2 Tevet 5787 (ב׳ בטבת התשפ״ז)', H.hebrewDateOfRD(H.rdFromDate(2026, 12, 12)) === 'ב׳ בטבת התשפ״ז');
ok('toRD/fromRD round trip over 5780-5840', (() => { for (let y = 5780; y <= 5840; y++) for (const m of H.monthsOf(y)) for (const d of [1, H.monthLength(y, m)]) { const h = H.fromRD(H.toRD(y, m, d)); if (h.y !== y || h.m !== m || h.d !== d) return false; } return true; })());
ok('gematria 15/16 = טו/טז, 5787 → תשפ״ז', H.gematria(15) === 'ט״ו' && H.gematria(16) === 'ט״ז' && H.gematria(787) === 'תשפ״ז');

console.log('# parsha selection for known dates (Israel schedule, verified against Hebcal)');
const t = (y, m, d) => nk(on(y, m, d).title || '');
ok('Mon 7 Dec 2026 -> next Shabbat 12 Dec = מקץ', t(2026, 12, 7) === 'מקץ' && on(2026, 12, 7).iso === '2026-12-12');
ok('Sat 12 Dec 2026 (today is Shabbat) = מקץ', t(2026, 12, 12) === 'מקץ' && on(2026, 12, 12).iso === '2026-12-12');
ok('Sun 13 Dec 2026 -> ויגש (19 Dec)', t(2026, 12, 13) === 'ויגש');
ok('26 Dec 2026 = ויחי', t(2026, 12, 26) === 'ויחי');
ok('3 Jan 2026 = ויחי; 10 Jan = שמות', t(2026, 1, 3) === 'ויחי' && t(2026, 1, 10) === 'שמות');
ok('5 Sep 2026 = נצבים־וילך (combined)', t(2026, 9, 5) === 'נצבים־וילך' && on(2026, 9, 5).code === '51-52');
ok('19 Sep 2026 = האזינו, 10 Oct 2026 = בראשית', t(2026, 9, 19) === 'האזינו' && t(2026, 10, 10) === 'בראשית');
ok('14 Mar 2026 = ויקהל־פקודי; 18 Apr = תזריע־מצורע; 25 Apr = אחרי מות־קדושים; 9 May = בהר־בחקתי',
  t(2026, 3, 14) === 'ויקהל־פקודי' && t(2026, 4, 18) === 'תזריע־מצרע' && t(2026, 4, 25) === 'אחרי מות־קדשים' && t(2026, 5, 9) === 'בהר־בחקתי');
console.log('# Israel vs diaspora differences (Israel reads the regular parsha a week earlier)');
ok('Sat 11 Apr 2026 (8th day of Pesach abroad) = שמיני in Israel', t(2026, 4, 11) === 'שמיני');
ok('Sat 23 May 2026 (2nd day Shavuot abroad) = נשא in Israel', t(2026, 5, 23) === 'נשא');
ok('Sat 20 Jun 2026 = חקת in Israel (diaspora still on קרח)', t(2026, 6, 20) === 'חקת');
ok('Sat 27 Jun 2026 = בלק in Israel (diaspora: חקת־בלק)', t(2026, 6, 27) === 'בלק');
ok('no Chukat-Balak combination in the Israel table', !('39-40' in D.COMBINED));
console.log('# holiday Shabbatot have no regular parsha');
{ const r = on(2026, 4, 1); ok('Sat 4 Apr 2026 = Pesach chol hamoed, no parsha', r.iso === '2026-04-04' && r.holiday === 'שבת חול המועד פסח' && r.code === 0 && nk(r.nextTitle) === 'שמיני', r.holiday + ' next=' + r.nextTitle); }
{ const r = on(2026, 9, 9); ok('Sat 12 Sep 2026 = Rosh Hashana on Shabbat, next = האזינו', r.holiday === 'שבת ראש השנה' && nk(r.nextTitle) === 'האזינו'); }
ok('Sat 3 Oct 2026 = Simchat Torah', on(2026, 9, 28).holiday === 'שבת שמיני עצרת ושמחת תורה');
console.log('# tables and data');
ok('14 year types in the table', Object.keys(D.TABLES).length === 14);
ok('54 parshiot, all with name, range and a summary of 40+ chars', D.PARSHIOT.length === 54 && D.PARSHIOT.every((p, i) => p.n === i + 1 && p.nk && p.r && p.s && p.s.length > 40));
ok('5787-5900 flattened: reading order is one unbroken cycle 1..53 (Vayelech may be read in the next Hebrew year)', (() => {
  let prev = null, n = 0;
  for (let y = 5787; y <= 5900; y++) {
    const rh = H.rhRD(y), end = H.rhRD(y + 1); let first = rh; while (H.weekday(first) !== 6) first++;
    for (let r = first; r < end; r += 7) { const c = C.codeFor(r); if (!c) continue;
      for (const k of String(c).split('-').map(Number)) { n++; if (prev !== null && k !== (prev % 53) + 1) { console.log('   break at year', y, 'prev', prev, 'got', k); return false; } prev = k; } }
  }
  return n > 5000;
})());
ok('upcomingShabbat: Sat stays, Sun..Fri go forward', (() => { const s = H.rdFromDate(2026, 12, 12); return C.upcomingShabbat(s) === s && C.upcomingShabbat(s + 1) === s + 7 && C.upcomingShabbat(s - 1) === s; })());
process.exit(fail);
