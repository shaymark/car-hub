// Unit tests: KML parser, snapshot, and proximity / heading alert logic.
// usage: node tools/test-speedcam.js
'use strict';
const assert = require('assert');
const K = require('../speedcam/kml');
const L = require('../speedcam/logic');
const snap = require('../speedcam/cameras.json');

let fail = 0;
function ok(name, cond, extra) {
  console.log((cond ? '  PASS ' : '  FAIL ') + name + (extra ? '  ' + extra : ''));
  if (!cond) fail = 1;
}

const PLACEMARK = `
<Placemark>
  <name>עמדת מצלמת מהירות בינעירונית - כיוון צילום אחור</name>
  <description><![CDATA[id: 5<br>latitude: 32.54429<br>longitude: 34.91654<br>heading: 10<br>secondary_heading: -<br>speed_limit_kmph: 110<br>camera_type: מצלמת מהירות<br>camera_status: עמדת אמת, עשוייה להיות פעילה<br>km_on_road: 70.4<br>description: כביש 2 צפון - ג'אסר א-זרקא ליד הגשר]]></description>
  <ExtendedData>
    <Data name="id"><value>5.0</value></Data>
    <Data name="latitude"><value>32.54429</value></Data>
    <Data name="longitude"><value>34.91654</value></Data>
    <Data name="heading"><value>10.0</value></Data>
    <Data name="secondary_heading"><value>-</value></Data>
    <Data name="speed_limit_kmph"><value>110.0</value></Data>
    <Data name="camera_type"><value>מצלמת מהירות</value></Data>
    <Data name="camera_status"><value>עמדת אמת, עשוייה להיות פעילה</value></Data>
    <Data name="km_on_road"><value>70.4</value></Data>
    <Data name="description"><value><![CDATA[כביש 2 צפון - ג'אסר א-זרקא ליד הגשר]]></value></Data>
  </ExtendedData>
  <Point><coordinates>34.91654,32.54429,0</coordinates></Point>
</Placemark>
<Placemark>
  <name>דו כיווני</name>
  <description><![CDATA[id: 36<br>description: כביש 38 צפון]]></description>
  <ExtendedData>
    <Data name="id"><value>36.0</value></Data>
    <Data name="heading"><value>38.0</value></Data>
    <Data name="secondary_heading"><value>218</value></Data>
    <Data name="speed_limit_kmph"><value>80.0</value></Data>
    <Data name="camera_type"><value>מצלמת מהירות</value></Data>
    <Data name="camera_status"><value>עמדת אמת, עשוייה להיות פעילה</value></Data>
    <Data name="km_on_road"><value>-</value></Data>
  </ExtendedData>
  <Point><coordinates>34.93211,31.66777,0</coordinates></Point>
</Placemark>`;

console.log('# parser');
const parsed = K.parseKml(PLACEMARK);
ok('two placemarks', parsed.length === 2, String(parsed.length));
ok('id 5.0 becomes 5', parsed[0].id === '5');
ok('lat/lon from extended data', parsed[0].lat === 32.54429 && parsed[0].lon === 34.91654);
ok('heading 10, no secondary', parsed[0].heading === 10 && parsed[0].secondary_heading === null);
ok('road description kept', parsed[0].description.indexOf('כביש 2 צפון') === 0);
ok('name from placemark', /מצלמת מהירות/.test(parsed[0].name));
ok('point used when lat/lon data missing', parsed[1].lat === 31.66777 && parsed[1].lon === 34.93211);
ok('secondary 218 kept, dash km is null', parsed[1].secondary_heading === 218 && parsed[1].km_on_road === null);
ok('description fallback from CDATA', parsed[1].description.indexOf('כביש 38') === 0);
ok('empty kml', K.parseKml('').length === 0 && K.parseKml('<kml></kml>').length === 0);

const few = K.choose(parsed, snap, '2026-12-21');
ok('too few cameras fall back to snapshot', few.body.fallback === true && few.body.count === 189 && few.cache === K.CACHE_FALLBACK);
const many = K.choose(snap.cameras, snap, '2026-12-21');
ok('enough cameras use live cache header', many.body.fallback === false && many.body.count === 189 && many.cache === K.CACHE_OK && many.cache.indexOf('s-maxage=86400') >= 0);

console.log('# snapshot');
ok('189 cameras', snap.count === 189 && snap.cameras.length === 189 && snap.updated === '2026-09-05');
const byId = {};
snap.cameras.forEach(c => { byId[c.id] = c; });
ok('road 2 north heading ~10', byId['5'] && /כביש 2 צפון/.test(byId['5'].description) && Math.abs(byId['5'].heading - 10) < 1);
ok('road 2 south heading ~193', byId['6'] && /כביש 2 דרום/.test(byId['6'].description) && Math.abs(byId['6'].heading - 193) < 1);
ok('ids are unique', new Set(snap.cameras.map(c => c.id)).size === 189);

console.log('# categories');
ok('speed alertable', L.isAlertable(byId['5']) && L.category(byId['5']) === 'speed');
ok('red light alertable', L.category(snap.cameras.find(c => c.camera_type === 'מצלמת אור אדום ומהירות')) === 'red');
ok('average experimental alertable', L.isAlertable(byId['1001']) && L.category(byId['1001']) === 'average');
ok('dummy not alertable', !L.isAlertable(byId['35']) && L.category(byId['35']) === 'inactive');
ok('security not alertable', !L.isAlertable(byId['186']) && L.category(byId['186']) === 'inactive');
ok('rail not alertable', !L.isAlertable(byId['184']) && L.category(byId['184']) === 'lane');
ok('bus lane not alertable', !L.isAlertable(byId['601']) && L.category(byId['601']) === 'lane');

console.log('# distance and heading');
ok('urban warn is 350', L.warnMeters(0) === 350 && L.warnMeters(50) === 350);
ok('highway warn is 650', L.warnMeters(110) === 650 && L.warnMeters(130) === 650);
const mid = L.warnMeters(80);
ok('mid speed between 350 and 650', mid > 350 && mid < 650, String(mid));
ok('angle delta wraps', L.angleDelta(10, 350) === 20 && L.angleDelta(10, 193) === 177);

function approach(cam, heading, meters, speedKmh) {
  // stand `meters` back along the travel heading, so the camera is straight ahead
  const back = (heading + 180) % 360;
  const R = 6371000;
  const br = back * Math.PI / 180;
  const φ1 = cam.lat * Math.PI / 180, λ1 = cam.lon * Math.PI / 180, δ = meters / R;
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(br));
  const λ2 = λ1 + Math.atan2(Math.sin(br) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: φ2 * 180 / Math.PI, lon: λ2 * 180 / Math.PI, heading: heading, speedKmh: speedKmh };
}

const north = byId['5'];
const south = byId['6'];
let d = L.shouldAlert(north, approach(north, 10, 400, 100));
ok('road 2 north: approaching at highway speed alerts', d.alert === true && d.reason === 'approach', JSON.stringify(d));
d = L.shouldAlert(north, approach(north, 193, 400, 100));
ok('road 2 north: opposite heading does not alert', d.alert === false, d.reason);
d = L.shouldAlert(north, approach(north, 10, 400, 100));
// place the car past the camera, still heading north: camera is behind
const past = approach(north, 10, 400, 100);
// flip to the far side by mirroring around the camera: use heading 10 offset forward
const aheadPos = approach(north, (10 + 180) % 360, 400, 100);
aheadPos.heading = 10;
d = L.shouldAlert(north, aheadPos);
ok('camera behind the car does not alert', d.alert === false && (d.reason === 'behind' || d.reason === 'align'), d.reason);
d = L.shouldAlert(south, approach(south, 193, 400, 100));
ok('road 2 south: heading ~193 alerts', d.alert === true, d.reason);
d = L.shouldAlert(north, approach(north, 10, 500, 40));
ok('urban 40 km/h at 500 m is beyond 350 m', d.alert === false && d.reason === 'distance', d.reason);
d = L.shouldAlert(north, approach(north, 10, 200, 40));
ok('urban 40 km/h at 200 m alerts', d.alert === true, d.reason);
d = L.shouldAlert(north, approach(north, 10, 600, 120));
ok('highway 120 km/h at 600 m alerts', d.alert === true, d.reason);
d = L.shouldAlert(north, approach(north, 10, 800, 120));
ok('highway 120 km/h at 800 m does not', d.alert === false && d.reason === 'distance');
d = L.shouldAlert(north, approach(north, 10, 100, 10));
ok('below minimum speed does not alert', d.alert === false && d.reason === 'speed');
d = L.shouldAlert(byId['35'], approach(byId['35'], 45, 100, 80));
ok('dummy skipped', d.alert === false && d.reason === 'type');
d = L.shouldAlert(byId['186'], approach(byId['186'], 38, 100, 80));
ok('security skipped', d.alert === false && d.reason === 'type');
d = L.shouldAlert(byId['601'], approach(byId['601'], 350, 100, 70));
ok('inactive bus lane skipped', d.alert === false && d.reason === 'type');
const dead = Object.assign({}, north, { camera_status: 'עמדה לא פעילה' });
d = L.shouldAlert(dead, approach(dead, 10, 100, 100));
ok('inactive speed camera skipped', d.alert === false && d.reason === 'type' && L.category(dead) === 'inactive');
d = L.shouldAlert(byId['1001'], approach(byId['1001'], 186, 300, 90));
ok('experimental average-speed alerts', d.alert === true, d.reason);
const bi = byId['36'];
d = L.shouldAlert(bi, approach(bi, 38, 250, 80));
ok('bidirectional primary heading alerts', d.alert === true, d.reason);
d = L.shouldAlert(bi, approach(bi, 218, 250, 80));
ok('bidirectional secondary heading alerts', d.alert === true, d.reason);
d = L.shouldAlert(bi, approach(bi, 100, 250, 80));
ok('bidirectional wrong heading does not', d.alert === false);
ok('cooldown blocks the same id', L.cooledDown({ '5': Date.now() + 10000 }, '5', Date.now()) === false);
ok('cooldown allows after expiry', L.cooledDown({ '5': Date.now() - 1000 }, '5', Date.now()) === true);
ok('stale-style missing heading does not alert', L.shouldAlert(north, { lat: north.lat - 0.002, lon: north.lon, speedKmh: 90 }).reason === 'heading');

if (fail) { console.log('FAILED'); process.exit(1); }
console.log('ALL PASSED');
