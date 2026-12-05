// זיהוי שיר: מקבל קליפ שמע קצר (WAV/MP3/M4A/WebM, גוף בינארי גולמי) ושולח ל-AudD.
// POST /api/recognize   (Content-Type: audio/*, כותרת X-BB: 1)   ->  { ok, found, song? } | { ok:false, error }
// שגיאות: not_configured (אין AUDD_API_TOKEN) · rate (יותר מדי בקשות) · too_big · too_small · bad_type · service (שגיאת AudD / רשת)
// הטוקן נקרא רק מ-process.env.AUDD_API_TOKEN ולא נשמר ולא מוחזר ללקוח.
const MAX_BYTES = 2 * 1024 * 1024;     // 2MB (קליפ של 10 שניות 16kHz = ~320KB)
const MIN_BYTES = 8 * 1024;
const PER_IP_MIN = 6;                  // בקשות לדקה לכל IP
const PER_IP_HOUR = 40;
const GLOBAL_HOUR = 150;               // מגן על המכסה החינמית (לפי מופע שרת, "best effort")
const hits = new Map();                // ip -> [timestamps]
let globalHits = [];

function clientIp(req) {
  const x = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return x || req.headers['x-real-ip'] || (req.socket && req.socket.remoteAddress) || 'unknown';
}
function limited(ip) {
  const now = Date.now();
  globalHits = globalHits.filter(t => now - t < 3600e3);
  if (globalHits.length >= GLOBAL_HOUR) return true;
  const a = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  const lastMin = a.filter(t => now - t < 60e3).length;
  if (lastMin >= PER_IP_MIN || a.length >= PER_IP_HOUR) { hits.set(ip, a); return true; }
  a.push(now); hits.set(ip, a); globalHits.push(now);
  if (hits.size > 500) for (const [k, v] of hits) if (!v.some(t => now - t < 3600e3)) hits.delete(k);
  return false;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0, dead = false;
    req.on('data', c => {
      if (dead) return;
      n += c.length;
      if (n > MAX_BYTES) { dead = true; reject(Object.assign(new Error('too_big'), { code: 'too_big' })); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!dead) resolve(Buffer.concat(chunks)); });
    req.on('error', e => { if (!dead) reject(e); });
  });
}
function sec(tc) {          // "01:45" / "1:02:03" -> seconds
  if (!tc) return null;
  const p = String(tc).split(':').map(Number);
  if (p.some(x => !isFinite(x))) return null;
  return p.reduce((a, x) => a * 60 + x, 0);
}
function art(r) {
  const am = r.apple_music, sp = r.spotify;
  let u = am && am.artwork && am.artwork.url;
  if (u) return String(u).replace('{w}', '600').replace('{h}', '600');
  const im = sp && sp.album && sp.album.images;
  if (im && im.length) return (im.find(i => i.width >= 300 && i.width <= 700) || im[0]).url;
  return '';
}
const send = (res, code, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(code).json(body); };

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'POST'); res.status(204).end(); return; }
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return send(res, 405, { ok: false, error: 'method' }); }
  if (req.headers['x-bb'] !== '1') return send(res, 403, { ok: false, error: 'forbidden' });
  const origin = req.headers.origin;
  // Production aliases plus their Vercel preview hosts, and localhost for dev.
  const allowed = /^https:\/\/((biobeat-car-hub|car-hub-il)(\.vercel\.app|-[a-z0-9-]+\.vercel\.app)|localhost(?::\d+)?)$/i;
  if (origin && !allowed.test(origin) && !/^http:\/\/localhost(?::\d+)?$/i.test(origin))
    return send(res, 403, { ok: false, error: 'forbidden' });
  const token = process.env.AUDD_API_TOKEN;
  if (!token) return send(res, 503, { ok: false, error: 'not_configured' });
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!/^(audio\/|video\/webm|video\/mp4|application\/octet-stream)/.test(ct)) return send(res, 415, { ok: false, error: 'bad_type' });
  const len = +req.headers['content-length'] || 0;
  if (len > MAX_BYTES) return send(res, 413, { ok: false, error: 'too_big' });
  if (limited(clientIp(req))) { res.setHeader('Retry-After', '60'); return send(res, 429, { ok: false, error: 'rate' }); }

  let buf;
  try { buf = await readBody(req); }
  catch (e) { return e.code === 'too_big' ? send(res, 413, { ok: false, error: 'too_big' }) : send(res, 400, { ok: false, error: 'read' }); }
  if (buf.length < MIN_BYTES) return send(res, 400, { ok: false, error: 'too_small' });

  try {
    const fd = new FormData();
    fd.append('api_token', token);
    fd.append('return', 'apple_music,spotify');
    fd.append('market', 'il');
    const ext = /wav/.test(ct) ? 'wav' : /mpeg|mp3/.test(ct) ? 'mp3' : /mp4|m4a|aac/.test(ct) ? 'm4a' : /webm/.test(ct) ? 'webm' : 'wav';
    fd.append('file', new Blob([buf], { type: ct || 'audio/wav' }), 'clip.' + ext);
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch('https://api.audd.io/', { method: 'POST', body: fd, signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json().catch(() => null);
    if (!j) return send(res, 502, { ok: false, error: 'service' });
    if (j.status === 'error') {
      const code = j.error && j.error.error_code;
      // 901 = המכסה נגמרה / אין טוקן, 900 = טוקן לא תקין -> השירות לא מוגדר כראוי
      if (code === 900 || code === 901) return send(res, 503, { ok: false, error: code === 901 ? 'quota' : 'not_configured' });
      if (code === 300 || code === 500) return send(res, 200, { ok: true, found: false });
      return send(res, 502, { ok: false, error: 'service' });
    }
    const x = j.result;
    if (!x || !x.title) return send(res, 200, { ok: true, found: false });
    const am = x.apple_music || {}, sp = x.spotify || {};
    send(res, 200, {
      ok: true, found: true,
      song: {
        title: x.title, artist: x.artist || '', album: x.album || (sp.album && sp.album.name) || am.albumName || '',
        year: String(x.release_date || '').slice(0, 4), cover: art(x),
        timecode: sec(x.timecode),            // שנייה בשיר שבה התחיל הקליפ
        link: x.song_link || '', spotify: (sp.external_urls && sp.external_urls.spotify) || '', apple: am.url || '',
      },
    });
  } catch (e) {
    send(res, 502, { ok: false, error: 'service' });
  }
};
module.exports.config = { api: { bodyParser: false } };
