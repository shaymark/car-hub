// Serves the CarHub APKs at /download/CarHub.apk (latest = 2.35) and /download/CarHub-vX.YZ.apk (2.35, 2.34, 2.33, 2.32, 2.31, 2.30).
// Versions with a `release` URL redirect (302) to GitHub Releases so Git-to-Vercel deploys work without binary parts.
// Older versions (or ?part=N / ?source=parts diagnostics) fall back to streaming parts from /download/_parts/ (not in git).
// GET and HEAD only. The download counter is not touched here.
const GH_RELEASE = (tag, file) =>
  'https://github.com/shaymark/biobeat-pulse-android-auto/releases/download/' + tag + '/' + file;
const five = v => [1, 2, 3, 4, 5].map(i => '/download/_parts/' + v + '.p' + i);
const VERSIONS = {
  'CarHub-v2.35.apk': {
    release: GH_RELEASE('v2.35', 'CarHub-v2.35.apk'),
    parts: five('v235'),
    total: 7807269,
    sha: 'f5d0fa0fe9422be20d6309f3c7b4832f2114020d5ab8cf24b0bbf33aae8765ed',
  },
  'CarHub-v2.34.apk': { parts: five('v234'), total: 7790587, sha: '16ce312e7195ed745cb6595418207b0ad65493539a00a9831cd7554578cb528c' },
  'CarHub-v2.33.apk': { parts: five('v233'), total: 7783726, sha: '044e7e278ee49a0022ee7bfecda336bbfa0da225d5914f1c4b6cc3e82fd1bf01' },
  'CarHub-v2.32.apk': { parts: five('v232'), total: 7754674, sha: 'a40c47708dbb53d1e139db1f9f07c00ce2505dd5a7678ed88aa5919768a48aed' },
  'CarHub-v2.31.apk': { parts: five('v231'), total: 7751602, sha: '9069a66c48cc348902f71d52442f84fac75ce037c710900df3e4fcfad66d4702' },
  'CarHub-v2.30.apk': { parts: ['/download/_parts/v230.p1', '/download/_parts/v230.p2'], total: 7738296, sha: '9155871fa6d2980bc94f2724b75063c67ee4de2afff6d46c40e7087a80c514b0' },
};
const LATEST = 'CarHub-v2.35.apk';

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.setHeader('Allow', 'GET, HEAD'); res.end(); return; }
  const q = new URL(req.url, 'https://x').searchParams;
  const asked = q.get('name');
  const key = VERSIONS[asked] ? asked : LATEST;
  const name = asked === 'CarHub.apk' ? 'CarHub.apk' : key;
  const { release, parts, total, sha } = VERSIONS[key];
  const one = q.get('part');
  if (release && !one && q.get('source') !== 'parts') {
    res.statusCode = 302;
    res.setHeader('Location', release);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('X-APK-SHA256', sha);
    res.setHeader('X-APK-Size', String(total));
    res.setHeader('X-APK-Source', 'github-release');
    res.end();
    return;
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const base = proto + '://' + host;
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
