// 2.31: serves the CarHub v2.31 APK (7,751,602 bytes) at /download/CarHub.apk and /download/CarHub-v2.31.apk (2.30 pattern).
// The Vercel connector can upload at most ~6 MB of binary per file (8 MB of base64), so the APK is stored as parts (2.31: five ~1.5 MB parts; the MCP upload path fails on larger payloads)
// under /download/_parts/ (not in git) and this function streams them back to back, byte for byte.
// ?part=1..5 serves one part directly (diagnostics). GET and HEAD only. The download counter is not touched here.
const crypto = require('crypto');
const PARTS = [1, 2, 3, 4, 5].map(i => '/download/_parts/v231.p' + i);
const TOTAL = 7751602;
const SHA256 = '9069a66c48cc348902f71d52442f84fac75ce037c710900df3e4fcfad66d4702';

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return; }
  const q = new URL(req.url, 'https://x').searchParams;
  const old = q.get('name') === 'CarHub-v2.30.apk';
  const name = q.get('name') === 'CarHub.apk' ? 'CarHub.apk' : old ? 'CarHub-v2.30.apk' : 'CarHub-v2.31.apk';
  const parts = old ? ['/download/_parts/v230.p1', '/download/_parts/v230.p2'] : PARTS;
  const total = old ? 7738296 : TOTAL;
  const sha = old ? '9155871fa6d2980bc94f2724b75063c67ee4de2afff6d46c40e7087a80c514b0' : SHA256;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const base = proto + '://' + host;
  const one = q.get('part');
  const k = parseInt(one, 10);
  const list = one ? (k >= 1 && k <= parts.length ? [parts[k - 1]] : []) : parts;
  if (one && !list.length) { res.statusCode = 404; res.end(); return; }
  try {
    const rs = [];
    for (const p of list) {
      const r = await fetch(base + p);
      if (!r.ok || !r.body) throw new Error('part ' + p + ' -> ' + r.status);
      rs.push(r);
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    if (!one) {
      res.setHeader('Content-Disposition', 'attachment; filename="' + name + '"');
      res.setHeader('Content-Length', String(total));
      res.setHeader('X-APK-SHA256', sha);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.method === 'HEAD') { res.end(); return; }
    for (const r of rs) {
      for await (const chunk of r.body) {
        if (!res.write(Buffer.from(chunk))) await new Promise(ok => res.once('drain', ok));
      }
    }
    res.end();
  } catch (e) {
    if (!res.headersSent) { res.statusCode = 502; res.setHeader('Content-Type', 'text/plain; charset=utf-8'); }
    res.end('apk unavailable');
  }
};
