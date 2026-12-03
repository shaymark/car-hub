// חיפוש ביוטיוב בלי מפתח API: קודם ה-Innertube הציבורי של אתר יוטיוב, ואם נכשל – מופעי Invidious/Piped ציבוריים.
// GET /api/yt-search?q=...  ->  { ok, src, items: [{id, t, c, d, v, p}] }   (כותרת, ערוץ, אורך, צפיות, זמן פרסום)
const UA = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
const INVIDIOUS = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de', 'https://invidious.f5.si'];
const PIPED = ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de'];

function timeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }
function fmtDur(s) { s = Math.max(0, Math.round(+s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; const p = n => String(n).padStart(2, '0'); return (h ? h + ':' + p(m) : m) + ':' + p(x); }
function fmtViews(n) { n = +n; if (!isFinite(n) || n < 0) return ''; if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.0', '') + ' מיליון צפיות'; if (n >= 1e3) return Math.round(n / 1e3) + ' אלף צפיות'; return n + ' צפיות'; }
const txt = o => (!o ? '' : (o.simpleText || (o.runs || []).map(r => r.text).join('') || '')).replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim();

async function viaInnertube(q) {
  const r = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST', signal: timeout(6000),
    headers: { 'content-type': 'application/json', 'user-agent': UA, 'accept-language': 'he-IL,he;q=0.9', 'x-origin': 'https://www.youtube.com' },
    body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'he', gl: 'IL' } }, query: q, params: 'EgIQAQ%3D%3D' }),
  });
  if (!r.ok) throw new Error('innertube ' + r.status);
  const j = await r.json();
  const out = [];
  const secs = ((((j.contents || {}).twoColumnSearchResultsRenderer || {}).primaryContents || {}).sectionListRenderer || {}).contents || [];
  for (const s of secs) for (const it of ((s.itemSectionRenderer || {}).contents || [])) {
    const v = it.videoRenderer; if (!v || !v.videoId) continue;
    const live = (v.badges || []).some(b => /LIVE/i.test(JSON.stringify(b))) || !v.lengthText;
    out.push({ id: v.videoId, t: txt(v.title), c: txt(v.ownerText || v.longBylineText), d: live ? 'שידור חי' : txt(v.lengthText), v: txt(v.shortViewCountText || v.viewCountText), p: txt(v.publishedTimeText) });
  }
  if (!out.length) throw new Error('innertube empty');
  return out;
}
async function viaInvidious(q) {
  let err;
  for (const base of INVIDIOUS) {
    try {
      const r = await fetch(base + '/api/v1/search?type=video&q=' + encodeURIComponent(q), { signal: timeout(5000), headers: { 'user-agent': UA } });
      if (!r.ok) throw new Error(base + ' ' + r.status);
      const a = await r.json();
      const out = a.filter(x => x.type === 'video' && x.videoId).map(x => ({ id: x.videoId, t: x.title, c: x.author, d: x.liveNow ? 'שידור חי' : fmtDur(x.lengthSeconds), v: fmtViews(x.viewCount), p: x.publishedText || '' }));
      if (out.length) return out;
    } catch (e) { err = e; }
  }
  throw err || new Error('invidious failed');
}
async function viaPiped(q) {
  let err;
  for (const base of PIPED) {
    try {
      const r = await fetch(base + '/search?filter=videos&q=' + encodeURIComponent(q), { signal: timeout(5000), headers: { 'user-agent': UA } });
      if (!r.ok) throw new Error(base + ' ' + r.status);
      const a = (await r.json()).items || [];
      const out = a.filter(x => x.url && /watch\?v=/.test(x.url)).map(x => ({ id: x.url.split('v=')[1], t: x.title, c: x.uploaderName, d: x.duration > 0 ? fmtDur(x.duration) : 'שידור חי', v: fmtViews(x.views), p: x.uploadedDate || '' }));
      if (out.length) return out;
    } catch (e) { err = e; }
  }
  throw err || new Error('piped failed');
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const q = String((req.query && req.query.q) || '').trim().slice(0, 120);
  if (!q) { res.status(400).json({ ok: false, error: 'חסר טקסט לחיפוש' }); return; }
  for (const [src, fn] of [['innertube', viaInnertube], ['invidious', viaInvidious], ['piped', viaPiped]]) {
    try {
      const items = (await fn(q)).slice(0, 24);
      res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
      res.status(200).json({ ok: true, src, items });
      return;
    } catch (e) { /* next source */ }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(502).json({ ok: false, error: 'החיפוש ביוטיוב לא זמין כרגע' });
};
