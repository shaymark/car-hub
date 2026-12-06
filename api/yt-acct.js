// התחברות לחשבון יוטיוב (OAuth 2.0 Device Flow – "TVs and Limited Input devices") + נתוני החשבון (קריאה בלבד).
// גוגל חוסמת התחברות בתוך WebView, ולכן המסך מציג קוד קצר שמאשרים בטלפון בכתובת google.com/device.
//
// נקודת כניסה אחת (כדי לחסוך פונקציות): /api/yt-acct?a=<פעולה>
//   status   GET   -> { ok, enabled, signedIn, name }            (בלי קריאה לגוגל; קורא את העוגייה המוצפנת)
//   start    POST  -> { ok, user_code, verification_url, device_code, interval, expires_in }
//   poll     POST  {device_code} -> { ok, state: 'pending'|'slow'|'done'|'denied'|'expired', name? }
//   signout  POST  -> { ok }           (מבטל את הטוקן אצל גוגל ומוחק את העוגייה)
//   subs     GET   -> { ok, items }    (סרטונים אחרונים מהערוצים שנרשמת אליהם)
//   pls      GET   -> { ok, items }    (רשימות ההשמעה שלי)       [&pt=עמוד הבא]
//   pl       GET   &id=PL... -> { ok, items, next }              (סרטונים ברשימה)   [&pt=...]
//   liked    GET   -> { ok, items, next }                        (סרטונים שסימנתי בלייק)   [&pt=...]
//
// הגדרות (משתני סביבה ב-Vercel; הסוד לא נכנס ל-git ולא לדף):
//   GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET   – חובה. בלעדיהם: enabled=false והדף מציג «בקרוב».
//   YT_COOKIE_SECRET                                     – אופציונלי; מפתח הצפנת העוגייה (אחרת נגזר מסוד הלקוח).
//   YT_ALLOWED_EMAILS                                    – רשימת מורשים (מופרדת בפסיקים, לא תלוית רישיות). רשימה ריקה = אף אחד.
// ה-refresh token נשמר רק בעוגיית httpOnly מוצפנת (AES-256-GCM) בדפדפן/WebView של המשתמש. אין מסד נתונים.
// הרשאות: youtube.readonly (קריאת החשבון) ו-openid email (רק לבדיקת הזמנה). מכסה: ~10,000 יחידות ליום; כל list = יחידה אחת (מנויים ≈ 32 יחידות, עם מטמון 5 דק׳ בדפדפן).
// לבדיקות בלבד: YT_TEST_OAUTH_BASE / YT_TEST_API_BASE מפנים את הקריאות לשרת דמה.
const crypto = require('crypto');
const allow = require('./yt-allow');

const SCOPE = 'openid email https://www.googleapis.com/auth/youtube.readonly';
const OAUTH = process.env.YT_TEST_OAUTH_BASE || 'https://oauth2.googleapis.com';
const DEVICE_URL = (process.env.YT_TEST_OAUTH_BASE || 'https://oauth2.googleapis.com') + '/device/code';
const API = process.env.YT_TEST_API_BASE || 'https://www.googleapis.com/youtube/v3';
const COOKIE = 'bb_yt';
const MAX_AGE = 60 * 60 * 24 * 180;
const SUB_CHANNELS = 30, SUB_PER_CHANNEL = 3, SUB_ITEMS = 40;

const clientId = () => process.env.GOOGLE_OAUTH_CLIENT_ID || '';
const clientSecret = () => process.env.GOOGLE_OAUTH_CLIENT_SECRET || '';
const enabled = () => !!(clientId() && clientSecret());

// ---------- הצפנת העוגייה ----------
function key() { return crypto.createHash('sha256').update('bb-yt-cookie:v1:' + (process.env.YT_COOKIE_SECRET || clientSecret())).digest(); }
function seal(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url');
}
function unseal(s) {
  try {
    const b = Buffer.from(String(s), 'base64url'); if (b.length < 29) return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  } catch (e) { return null; }
}
function cookieOf(req) {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || '');
  return m ? unseal(m[1]) : null;
}
function secure(req) { return /https/i.test(String(req.headers['x-forwarded-proto'] || '')) || /vercel\.app$/i.test(String(req.headers.host || '').split(':')[0]); }
function setCookie(req, res, obj) {
  const v = obj ? seal(obj) : '';
  res.setHeader('Set-Cookie', COOKIE + '=' + v + '; Path=/api; HttpOnly; SameSite=Lax; Max-Age=' + (obj ? MAX_AGE : 0) + (secure(req) ? '; Secure' : ''));
}

function allowedNow(email) { return allow.isAllowed(email, process.env.YT_ALLOWED_EMAILS); }
async function revokeTok(token) {
  if (!token) return;
  try { await form(OAUTH + '/revoke', { token: token }); } catch (e) {}
}
// מוציא אימייל מ-id_token (מועדף), ואם חסר — מ-tokeninfo או מ-userinfo.
async function emailFromTokens(j) {
  let email = allow.emailFromIdToken(j && j.id_token);
  if (email) return email;
  const tok = (j && (j.id_token || j.access_token)) || '';
  if (tok) {
    try {
      const r = await fetch(OAUTH + '/tokeninfo?' + new URLSearchParams(j.id_token ? { id_token: j.id_token } : { access_token: j.access_token }).toString(), { signal: timeout(8000) });
      const info = await r.json();
      if (info && info.email && info.email_verified !== false && info.email_verified !== 'false') email = String(info.email).trim();
    } catch (e) {}
  }
  if (email) return email;
  if (j && j.access_token) {
    try {
      const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { signal: timeout(8000), headers: { authorization: 'Bearer ' + j.access_token } });
      const u = await r.json();
      if (u && u.email && u.email_verified !== false && u.email_verified !== 'false') email = String(u.email).trim();
    } catch (e) {}
  }
  return email || '';
}
async function denySession(req, res, st) {
  if (st && st.rt) await revokeTok(st.rt);
  setCookie(req, res, null);
}

// ---------- עזרים ----------
function send(res, code, body) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  if (req.body !== undefined && req.body !== null) { if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } } return req.body; }
  const chunks = []; let n = 0;
  for await (const ch of req) { n += ch.length; if (n > 20000) break; chunks.push(ch); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch (e) { return {}; }
}
function timeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }
async function form(url, params) {
  const r = await fetch(url, { method: 'POST', signal: timeout(10000), headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, j };
}
function dur(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); if (!m) return '';
  const h = (+m[1] || 0) * 24 + (+m[2] || 0), mi = +m[3] || 0, s = +m[4] || 0, p = n => String(n).padStart(2, '0');
  return (h ? h + ':' + p(mi) : mi) + ':' + p(s);
}
const clean = s => String(s || '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim();
const ID = /^[A-Za-z0-9_-]{2,64}$/;

// ---------- אסימון גישה ----------
// מחזיר access token תקף; מרענן אם פג (ומעדכן עוגייה). invalid_grant => מסיר את העוגייה.
async function access(req, res, st) {
  if (st.at && st.exp && st.exp - Date.now() > 60000) return st.at;
  const { status, j } = await form(OAUTH + '/token', { client_id: clientId(), client_secret: clientSecret(), refresh_token: st.rt, grant_type: 'refresh_token' });
  if (status === 200 && j.access_token) {
    st.at = j.access_token; st.exp = Date.now() + (+j.expires_in || 3600) * 1000;
    setCookie(req, res, st); return st.at;
  }
  const e = new Error(j.error || 'refresh failed'); e.code = j.error === 'invalid_grant' ? 'signed_out' : 'auth'; throw e;
}
async function yt(req, res, st, path, params) {
  const url = API + path + '?' + new URLSearchParams(params).toString();
  for (let attempt = 0; attempt < 2; attempt++) {
    const tok = await access(req, res, st);
    const r = await fetch(url, { signal: timeout(10000), headers: { authorization: 'Bearer ' + tok } });
    if (r.status === 401 && attempt === 0) { st.exp = 0; continue; }
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      const reason = (((j.error || {}).errors || [])[0] || {}).reason || '';
      const e = new Error(reason || ('http ' + r.status));
      e.code = /quota|rateLimit/i.test(reason) ? 'quota' : r.status === 401 ? 'signed_out' : r.status === 404 ? 'notfound' : r.status === 403 ? 'forbidden' : 'api';
      throw e;
    }
    return j;
  }
  const e = new Error('unauthorized'); e.code = 'signed_out'; throw e;
}

// מוסיף אורך, ומסנן סרטונים פרטיים/מחוקים או כאלה שאסור להטמיע (אחרת הנגן נותן שגיאה 150)
async function enrich(req, res, st, rows) {
  const ids = rows.map(r => r.id); const info = {};
  for (let i = 0; i < ids.length; i += 50) {
    const j = await yt(req, res, st, '/videos', { part: 'contentDetails,status', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const v of (j.items || [])) info[v.id] = { d: dur(v.contentDetails && v.contentDetails.duration) || '', emb: !(v.status && v.status.embeddable === false), live: (v.contentDetails && v.contentDetails.duration === 'P0D') };
  }
  return rows.filter(r => info[r.id] && info[r.id].emb).map(r => Object.assign(r, { d: info[r.id].live ? 'שידור חי' : info[r.id].d }));
}
function itemRow(it) {
  const sn = it.snippet || {}, cd = it.contentDetails || {};
  const id = cd.videoId || (sn.resourceId || {}).videoId; if (!id) return null;
  const t = clean(sn.title); if (!t || /^(private|deleted) video$/i.test(t)) return null;
  return { id, t, c: clean(sn.videoOwnerChannelTitle || sn.channelTitle), d: '', v: '', p: '', at: cd.videoPublishedAt || sn.publishedAt || '' };
}

async function listPlaylist(req, res, st, pid, pt) {
  const p = { part: 'snippet,contentDetails', playlistId: pid, maxResults: 50 }; if (pt && /^[A-Za-z0-9_-]{1,200}$/.test(pt)) p.pageToken = pt;
  const j = await yt(req, res, st, '/playlistItems', p);
  const rows = (j.items || []).map(itemRow).filter(Boolean);
  return { items: await enrich(req, res, st, rows), next: j.nextPageToken || '' };
}

async function subsFeed(req, res, st) {
  const subs = await yt(req, res, st, '/subscriptions', { part: 'snippet', mine: 'true', maxResults: 50, order: 'relevance' });
  const chs = (subs.items || []).map(s => (s.snippet.resourceId || {}).channelId).filter(c => /^UC[A-Za-z0-9_-]{22}$/.test(c || '')).slice(0, SUB_CHANNELS);
  const rows = [];
  for (let i = 0; i < chs.length; i += 10) {
    const part = await Promise.allSettled(chs.slice(i, i + 10).map(c => yt(req, res, st, '/playlistItems', { part: 'snippet,contentDetails', playlistId: 'UU' + c.slice(2), maxResults: SUB_PER_CHANNEL })));
    for (const p of part) if (p.status === 'fulfilled') for (const it of (p.value.items || [])) { const r = itemRow(it); if (r) rows.push(r); }
    if (part.some(p => p.status === 'rejected' && (p.reason.code === 'signed_out' || p.reason.code === 'quota'))) { const bad = part.find(p => p.status === 'rejected' && (p.reason.code === 'signed_out' || p.reason.code === 'quota')); throw bad.reason; }
  }
  const seen = new Set();
  rows.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
  const top = rows.filter(r => !seen.has(r.id) && seen.add(r.id)).slice(0, SUB_ITEMS + 10);
  return { items: (await enrich(req, res, st, top)).slice(0, SUB_ITEMS), channels: chs.length };
}

async function myPlaylists(req, res, st, pt) {
  const p = { part: 'snippet,contentDetails', mine: 'true', maxResults: 50 }; if (pt && /^[A-Za-z0-9_-]{1,200}$/.test(pt)) p.pageToken = pt;
  const j = await yt(req, res, st, '/playlists', p);
  return { items: (j.items || []).filter(x => x.id).map(x => ({ id: x.id, t: clean(x.snippet && x.snippet.title) || 'ללא שם', n: (x.contentDetails && x.contentDetails.itemCount) || 0 })), next: j.nextPageToken || '' };
}

// ---------- ראוטר ----------
const buckets = {};
function limited(req, name, max, ms) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket && req.socket.remoteAddress || '').split(',')[0].trim(), k = name + ip, now = Date.now();
  const b = (buckets[k] = (buckets[k] || []).filter(t => now - t < ms)); if (b.length >= max) return true; b.push(now); return false;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const u = new URL(req.url, 'http://x'), a = u.searchParams.get('a') || '', post = req.method === 'POST';
  try {
    if (a === 'status') {
      const st = cookieOf(req);
      if (st && st.rt && !allowedNow(st.email)) {
        await denySession(req, res, st);
        // denied: עוגייה ישנה בלי אימייל / אימייל שלא ברשימה — שהדף יסביר במקום לחזור בשקט לכפתור ההתחברות
        return send(res, 200, { ok: true, enabled: enabled(), signedIn: false, name: '', cid: '', email: '', denied: true });
      }
      return send(res, 200, { ok: true, enabled: enabled(), signedIn: !!(enabled() && st && st.rt), name: (st && st.name) || '', cid: (st && st.cid) || '', email: (st && st.rt && st.email) || '' });
    }
    if (!enabled()) return send(res, 503, { ok: false, error: 'disabled' });

    if (a === 'start' || a === 'poll' || a === 'signout') {
      if (!post || req.headers['x-bb'] !== '1') return send(res, 405, { ok: false, error: 'method' });
    }
    if (a === 'start') {
      if (limited(req, 'start', 12, 600000)) return send(res, 429, { ok: false, error: 'rate' });
      const { status, j } = await form(DEVICE_URL, { client_id: clientId(), scope: SCOPE });
      if (status !== 200 || !j.device_code) return send(res, 502, { ok: false, error: j.error || 'start failed' });
      return send(res, 200, { ok: true, user_code: j.user_code, verification_url: j.verification_url || j.verification_uri || 'https://www.google.com/device', device_code: j.device_code, interval: Math.max(3, +j.interval || 5), expires_in: +j.expires_in || 1800 });
    }
    if (a === 'poll') {
      const b = await readBody(req), dc = String(b.device_code || '');
      if (!/^[A-Za-z0-9_\-./~]{10,400}$/.test(dc)) return send(res, 400, { ok: false, error: 'bad code' });
      if (limited(req, 'poll', 400, 1800000)) return send(res, 429, { ok: false, error: 'rate' });
      const { status, j } = await form(OAUTH + '/token', { client_id: clientId(), client_secret: clientSecret(), device_code: dc, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' });
      if (status === 200 && j.access_token && j.refresh_token) {
        const email = await emailFromTokens(j);
        if (!allowedNow(email)) {
          await revokeTok(j.refresh_token);
          await revokeTok(j.access_token);
          return send(res, 200, { ok: true, state: 'not_allowed', error: 'not_allowed' });
        }
        const st = { rt: j.refresh_token, at: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000, name: '', cid: '', lk: 'LL', email: email.toLowerCase() };
        try {
          const me = await yt(req, res, st, '/channels', { part: 'snippet,contentDetails', mine: 'true' });
          const ch = (me.items || [])[0];
          if (ch) { st.name = clean(ch.snippet && ch.snippet.title).slice(0, 60); st.cid = ch.id; const lk = ch.contentDetails && ch.contentDetails.relatedPlaylists && ch.contentDetails.relatedPlaylists.likes; if (lk && ID.test(lk)) st.lk = lk; }
        } catch (e) { /* גם בלי שם – ההתחברות תקפה */ }
        setCookie(req, res, st);
        return send(res, 200, { ok: true, state: 'done', name: st.name });
      }
      const err = j.error || '';
      if (err === 'authorization_pending') return send(res, 200, { ok: true, state: 'pending' });
      if (err === 'slow_down') return send(res, 200, { ok: true, state: 'slow' });
      if (err === 'access_denied') return send(res, 200, { ok: true, state: 'denied' });
      if (err === 'expired_token' || err === 'invalid_grant') return send(res, 200, { ok: true, state: 'expired' });
      return send(res, 502, { ok: false, error: err || 'poll failed' });
    }
    if (a === 'signout') {
      const st = cookieOf(req);
      if (st && st.rt) { try { await form(OAUTH + '/revoke', { token: st.rt }); } catch (e) {} }
      setCookie(req, res, null);
      return send(res, 200, { ok: true });
    }

    // נתוני החשבון (GET)
    if (!['subs', 'pls', 'pl', 'liked'].includes(a)) return send(res, 400, { ok: false, error: 'unknown' });
    const st = cookieOf(req);
    if (!st || !st.rt) return send(res, 401, { ok: false, error: 'signed_out' });
    if (!allowedNow(st.email)) {
      await denySession(req, res, st);
      return send(res, 403, { ok: false, error: 'not_allowed' });
    }
    const pt = u.searchParams.get('pt') || '';
    let out;
    if (a === 'subs') out = await subsFeed(req, res, st);
    else if (a === 'pls') out = await myPlaylists(req, res, st, pt);
    else if (a === 'liked') out = await listPlaylist(req, res, st, st.lk || 'LL', pt);
    else { const id = u.searchParams.get('id') || ''; if (!ID.test(id)) return send(res, 400, { ok: false, error: 'bad id' }); out = await listPlaylist(req, res, st, id, pt); }
    res.setHeader('Cache-Control', 'private, max-age=300');
    return send(res, 200, Object.assign({ ok: true }, out));
  } catch (e) {
    if (e.code === 'signed_out') { setCookie(req, res, null); return send(res, 401, { ok: false, error: 'signed_out' }); }
    const code = e.code === 'quota' ? 429 : e.code === 'notfound' ? 404 : e.code === 'forbidden' ? 403 : 502;
    return send(res, code, { ok: false, error: e.code || 'api' });
  }
}
module.exports = handler;
module.exports.allow = allow;
