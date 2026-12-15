// זיהוי שיר: מקבל קליפ שמע קצר (WAV/MP3/M4A/WebM, גוף בינארי גולמי) ושולח ל-AudioTag (audiotag.info, חינם עד 3 שעות שמע בחודש).
// POST /api/recognize   (Content-Type: audio/*, כותרת X-BB: 1)   ->  { ok, found, song? } | { ok:false, error }
// שגיאות: not_configured (אין AUDIOTAG_API_KEY) · quota (המכסה נגמרה) · rate (יותר מדי בקשות) · too_big · too_small · bad_type · service (שגיאת שירות / רשת)
// המפתח נקרא רק מ-process.env.AUDIOTAG_API_KEY ולא נשמר ולא מוחזר ללקוח.
// גיבוי: אם מוגדר AUDD_API_TOKEN ו-AudioTag נכשל או לא מצא – מנסים AudD (שמחזיר גם timecode).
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
  const key = process.env.AUDIOTAG_API_KEY, auddToken = process.env.AUDD_API_TOKEN;
  if (!key && !auddToken) return send(res, 503, { ok: false, error: 'not_configured' });
  const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!/^(audio\/|video\/webm|video\/mp4|application\/octet-stream)/.test(ct)) return send(res, 415, { ok: false, error: 'bad_type' });
  const len = +req.headers['content-length'] || 0;
  if (len > MAX_BYTES) return send(res, 413, { ok: false, error: 'too_big' });
  if (limited(clientIp(req))) { res.setHeader('Retry-After', '60'); return send(res, 429, { ok: false, error: 'rate' }); }

  let buf;
  try { buf = await readBody(req); }
  catch (e) { return e.code === 'too_big' ? send(res, 413, { ok: false, error: 'too_big' }) : send(res, 400, { ok: false, error: 'read' }); }
  if (buf.length < MIN_BYTES) return send(res, 400, { ok: false, error: 'too_small' });

  const ext = /wav/.test(ct) ? 'wav' : /mpeg|mp3/.test(ct) ? 'mp3' : /mp4|m4a|aac/.test(ct) ? 'm4a' : /webm/.test(ct) ? 'webm' : 'wav';
  let out = null;
  if (key) out = await viaAudioTag(key, buf, ct, ext);
  // גיבוי AudD: כשהמפתח עדיין מוגדר – גם כשAudioTag נכשל וגם כשלא מצא (מאגר אחר, ותן גם timecode לקריוקי).
  // כשהניסיון של AudD יסתיים הוא יחזיר שגיאת מכסה ופשוט נתעלם ממנו.
  if ((!out || out.err || !out.song) && auddToken) {
    const a = await viaAudd(auddToken, buf, ct, ext);
    console.log('recognize audd fallback', a ? (a.err ? 'err:' + a.err : a.song ? 'found' : 'not found') : 'null');
    if (a && !a.err && a.song) out = a;
    else if (!out || out.err) out = a || out;
  }
  if (!out) return send(res, 503, { ok: false, error: 'not_configured' });
  if (out.err) return send(res, out.err === 'quota' || out.err === 'not_configured' ? 503 : 502, { ok: false, error: out.err });
  if (!out.song) return send(res, 200, { ok: true, found: false });
  send(res, 200, { ok: true, found: true, song: out.song });
};

// AudioTag דוחה קליפים קצרים מ-12 שניות ("audio is too short"), והאפליקציה מקליטה 10 שניות.
// לכן קליפ WAV (PCM) קצר מ-13 שניות מרופד בשקט עד 13 שניות לפני השליחה. פורמטים אחרים נשלחים כמו שהם.
function padWav(buf, minSec, info) {
  try {
    if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return buf;
    let off = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') fmt = { format: buf.readUInt16LE(off + 8), ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), align: buf.readUInt16LE(off + 20), bits: buf.readUInt16LE(off + 22) };
      if (id === 'data') { dataOff = off + 8; dataLen = Math.min(len, buf.length - dataOff); break; }
      off += 8 + len + (len & 1);
    }
    if (!fmt || dataOff < 0 || !fmt.align || !fmt.rate) return buf;
    const dur = dataLen / (fmt.align * fmt.rate);
    let data = buf.subarray(dataOff, dataOff + dataLen);
    if (info) { info.rate = fmt.rate; info.ch = fmt.ch; info.bits = fmt.bits; info.dur = +dur.toFixed(2); }
    // רמת הקלטה: הטלפון (מקור UNPROCESSED) מקליט לעיתים בשקט; מנרמלים כך שהשיא יגיע לכ-90% (הגברה עד x30)
    if (fmt.format === 1 && fmt.bits === 16) {
      const n = Math.floor(data.length / 2); let peak = 0, sum = 0;
      for (let i = 0; i < n; i++) { const v = data.readInt16LE(i * 2); const m = v < 0 ? -v : v; if (m > peak) peak = m; sum += v * v; }
      if (info) { info.peak = +(peak / 32768).toFixed(3); info.rms = +(Math.sqrt(sum / (n || 1)) / 32768).toFixed(4); }
      if (peak > 0 && peak < 24000) {
        const g = Math.min(30, 0.9 * 32768 / peak), o = Buffer.alloc(n * 2);
        for (let i = 0; i < n; i++) { let v = Math.round(data.readInt16LE(i * 2) * g); o.writeInt16LE(v > 32767 ? 32767 : v < -32768 ? -32768 : v, i * 2); }
        data = o; if (info) info.gain = +g.toFixed(1);
      }
    }
    let add = dur >= minSec ? 0 : Math.ceil((minSec - dur) * fmt.rate) * fmt.align;
    const out = Buffer.concat([buf.subarray(0, dataOff), data, Buffer.alloc(add)]);
    out.writeUInt32LE(data.length + add, dataOff - 4);
    out.writeUInt32LE(out.length - 8, 4);
    return out;
  } catch (e) { return buf; }
}

// ---------- AudioTag ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function atPost(fields, file, ms) {
  const fd = new FormData();
  for (const k in fields) fd.append(k, fields[k]);
  if (file) fd.append('file', new Blob([file.buf], { type: file.type || 'audio/wav' }), 'clip.' + file.ext);
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch('https://audiotag.info/api', { method: 'POST', body: fd, signal: ctl.signal });
    return await r.json().catch(() => null);
  } finally { clearTimeout(to); }
}
function norm(x) { return String(x || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
// עטיפת אלבום (אופציונלי) מ-iTunes Search – בלי מפתח. מתקבל רק אם השם והאמן תואמים.
async function itunesCover(title, artist) {
  try {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 2500);
    const u = 'https://itunes.apple.com/search?media=music&entity=song&limit=8&country=il&term=' + encodeURIComponent(title + ' ' + artist);
    const r = await fetch(u, { signal: ctl.signal }); clearTimeout(to);
    const j = await r.json().catch(() => null);
    const res = (j && j.results) || [];
    const nt = norm(title), na = norm(artist);
    const artOk = x => { const a = norm(x.artistName); return a && na && (a.includes(na) || na.includes(a)); };
    let m = res.find(x => x.artworkUrl100 && norm(x.trackName) === nt && artOk(x));
    if (m) return { cover: cov(m), apple: m.trackViewUrl || '' };
    // AudioTag מחזיר שירים עבריים בתעתיק לטיני ("Shnei Meshugaim"). אם שם השיר לטיני והאמן תואם –
    // לוקחים את התוצאה הראשונה של אותו אמן ומציגים את השם כפי שהוא ב-iTunes (בעברית בחנות הישראלית).
    if (/^[\x00-\x7f]*$/.test(title)) {
      m = res.find(x => x.artworkUrl100 && artOk(x));
      if (m) return { cover: cov(m), apple: m.trackViewUrl || '', title: /[\u0590-\u05ff]/.test(m.trackName) ? m.trackName : '' };
    }
    return null;
  } catch (e) { return null; }
}
const cov = m => String(m.artworkUrl100).replace(/\/\d+x\d+bb\./, '/600x600bb.');
async function viaAudioTag(key, buf, ct, ext) {
  try {
    const info = { bytes: buf.length, ct }; const tStart = Date.now();
    const j = await atPost({ apikey: key, action: 'identify' }, { buf: ext === 'wav' ? padWav(buf, 13, info) : buf, type: ct, ext }, 20000);
    console.log('recognize clip', JSON.stringify(info), 'identify:', j ? (j.success ? 'ok' : String(j.error)) : 'null');
    if (!j) return { err: 'service' };
    if (!j.success) {
      const e = String(j.error || '');
      if (/credit|balance/i.test(e)) return { err: 'quota' };
      if (/api key/i.test(e)) return { err: 'not_configured' };
      if (/too short/i.test(e)) return { err: 'too_small' };
      if (/no audio found/i.test(e)) return { err: 'too_small' };
      return { err: 'service' };
    }
    const token = j.token;
    if (!token) return { err: 'service' };
    const t0 = Date.now();
    let g = null;
    while (Date.now() - t0 < 25000) {
      await sleep(900);
      g = await atPost({ apikey: key, action: 'get_result', token }, null, 8000).catch(() => null);
      if (!g) continue;
      if (!g.success) { if (/no recognition result/i.test(String(g.error || ''))) return { song: null }; if (/not ready/i.test(String(g.error || ''))) continue; return { err: 'service' }; }
      if (g.result !== 'wait') break;
    }
    console.log('recognize result', g ? JSON.stringify({ ok: g.success, result: g.result, err: g.error || null, n: Array.isArray(g.data) ? g.data.length : 0, conf: Array.isArray(g.data) && g.data[0] ? g.data[0].confidence : null }) : 'null', 'ms', Date.now() - tStart);
    if (!g || g.result === 'wait') return { err: 'service' };
    if (g.result !== 'found' || !Array.isArray(g.data) || !g.data.length) return { song: null };
    const best = g.data.slice().sort((a, b) => (+b.confidence || 0) - (+a.confidence || 0))[0];
    const t = best.tracks && best.tracks[0];
    if (!t || !t[0]) return { song: null };
    console.log('recognize best', JSON.stringify({ title: t[0], artist: t[1], conf: best.confidence }));
    // ביטחון נמוך מאוד = כמעט תמיד התאמה שגויה; עדיף "לא נמצא" (ואז ננסה AudD) מאשר שיר לא נכון
    if ((+best.confidence || 0) < 20) return { song: null };
    const song = { title: String(t[0]), artist: String(t[1] || ''), album: String(t[2] || ''), year: String(t[3] || '').slice(0, 4),
      cover: '', timecode: null, link: '', spotify: '', apple: '' };
    const c = await itunesCover(song.title, song.artist);
    if (c) { song.cover = c.cover; song.apple = c.apple; if (c.title) song.title = c.title; }
    if (/^\[no album/i.test(song.album)) song.album = '';
    return { song };
  } catch (e) { return { err: 'service' }; }
}

// ---------- AudD (גיבוי) ----------
async function viaAudd(token, buf, ct, ext) {
  try {
    const fd = new FormData();
    fd.append('api_token', token);
    fd.append('return', 'apple_music,spotify');
    fd.append('market', 'il');
    fd.append('file', new Blob([buf], { type: ct || 'audio/wav' }), 'clip.' + ext);
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 20000);
    const r = await fetch('https://api.audd.io/', { method: 'POST', body: fd, signal: ctl.signal });
    clearTimeout(to);
    const j = await r.json().catch(() => null);
    if (!j) return { err: 'service' };
    if (j.status === 'error') {
      const code = j.error && j.error.error_code;
      if (code === 900 || code === 901) return { err: code === 901 ? 'quota' : 'not_configured' };
      if (code === 300 || code === 500) return { song: null };
      return { err: 'service' };
    }
    const x = j.result;
    if (!x || !x.title) return { song: null };
    const am = x.apple_music || {}, sp = x.spotify || {};
    return { song: {
      title: x.title, artist: x.artist || '', album: x.album || (sp.album && sp.album.name) || am.albumName || '',
      year: String(x.release_date || '').slice(0, 4), cover: art(x),
      timecode: sec(x.timecode),
      link: x.song_link || '', spotify: (sp.external_urls && sp.external_urls.spotify) || '', apple: am.url || '',
    } };
  } catch (e) { return { err: 'service' }; }
}
module.exports.config = { api: { bodyParser: false } };
