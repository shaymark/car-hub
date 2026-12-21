/* מצלמות מהירות בישראל — KML חי של מיצו בדרכים, עם נפילה לצילום המקומי.
   GET /api/speed-cameras
   מקור: https://www.google.com/maps/d/kml?mid=1bspXgBYQ2GWj_6rDdGrJhG81RQConHHm&forcekml=1
   הצלחה: Cache-Control ארוך (יום + שבוע stale). כשל או מעט מדי מצלמות: הצילום שב-speedcam/cameras.json, עם מטמון קצר כדי לנסות שוב. */
const KML = require('../speedcam/kml');
const KML_URL = 'https://www.google.com/maps/d/kml?mid=1bspXgBYQ2GWj_6rDdGrJhG81RQConHHm&forcekml=1';
const UA = 'Mozilla/5.0 (compatible; CarHub-speedcam/1.0)';

let SNAP = { updated: '2026-09-05', source: 'mitsu', count: 0, cameras: [] };
try { SNAP = require('../speedcam/cameras.json'); } catch (e) { /* הצילום חסר — נחזיר רשימה ריקה רק אם גם ה-KML נכשל */ }

function timeout(ms) {
  const c = new AbortController();
  setTimeout(function () { c.abort(); }, ms);
  return c.signal;
}

function today() {
  try { return new Date().toISOString().slice(0, 10); } catch (e) { return null; }
}

async function loadKml() {
  const r = await fetch(KML_URL, {
    signal: timeout(12000),
    headers: { 'user-agent': UA, 'accept': 'application/vnd.google-earth.kml+xml,application/xml,text/xml,*/*' }
  });
  if (!r.ok) throw new Error('kml ' + r.status);
  return r.text();
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  let parsed = null;
  try {
    const xml = await loadKml();
    parsed = KML.parseKml(xml);
  } catch (e) {
    parsed = null;
  }
  const chosen = KML.choose(parsed, SNAP, today());
  res.setHeader('Cache-Control', chosen.cache);
  res.status(chosen.status).json(chosen.body);
};

module.exports.KML_URL = KML_URL;
module.exports.loadKml = loadKml;
