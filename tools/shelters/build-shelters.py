#!/usr/bin/env python3
"""Build the static shelter dataset served by the hub at /shelter/data/shelters.json (not bundled in the APK).

Sources (build time only; the app never calls them at runtime):
  * GovMap "מקלטים" layer snapshot mirrored by odata.org.il (Versions for the People), nationwide
  * OpenStreetMap (Geofabrik israel-and-palestine extract): bomb shelters / bunkers / miguniot
  * Municipal open data: data.gov.il mirrors on odata.org.il, municipal ArcGIS services, Tel Aviv municipality site
Usage:  python3 tools/shelters/build-shelters.py [--work /workspace/shelter252]
Needs: pip packages osmium, pyproj (e.g. in a venv). Raw downloads are cached in <work>/raw.
"""
import csv, io, json, math, os, subprocess, sys, time, urllib.parse, urllib.request, zipfile, gzip
from collections import Counter, defaultdict

WORK = sys.argv[sys.argv.index('--work') + 1] if '--work' in sys.argv else '/workspace/shelter252'
RAW = os.path.join(WORK, 'raw')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'shelter', 'data')
os.makedirs(RAW, exist_ok=True); os.makedirs(os.path.join(RAW, 'arc'), exist_ok=True); os.makedirs(OUT, exist_ok=True)
UA = {'User-Agent': 'Mozilla/5.0 (CarHub shelter build)'}

def fetch(url, dest, refresh=False):
    if os.path.exists(dest) and os.path.getsize(dest) > 0 and not refresh:
        return dest
    req = urllib.request.Request(urllib.parse.quote(url, safe=':/?&=%,+'), headers=UA)
    with urllib.request.urlopen(req, timeout=180) as r, open(dest, 'wb') as f:
        f.write(r.read())
    return dest

from pyproj import Transformer
ITM = Transformer.from_crs(2039, 4326, always_xy=True)
def itm(x, y):
    lon, lat = ITM.transform(float(x), float(y))
    return lat, lon

def in_israel(lat, lon):
    return lat is not None and lon is not None and 29.4 <= lat <= 33.4 and 34.2 <= lon <= 35.95

SOURCES = []   # metadata
PTS = []       # dict(lat, lon, name, addr, kind, src, pri)

def add_source(sid, name, url, license_, publisher, note=''):
    SOURCES.append({'id': sid, 'name': name, 'url': url, 'license': license_, 'publisher': publisher, 'note': note, 'records': 0, 'used': 0})

def add(sid, lat, lon, name='', addr='', kind='', pri=1):
    try:
        lat = float(lat); lon = float(lon)
    except Exception:
        return
    if not in_israel(lat, lon):
        return
    PTS.append({'lat': lat, 'lon': lon, 'name': (name or '').strip(), 'addr': (addr or '').strip(), 'kind': (kind or '').strip(), 'src': sid, 'pri': pri})
    for s in SOURCES:
        if s['id'] == sid: s['records'] += 1

def arcgis(url):
    feats, off = [], 0
    while True:
        q = urllib.parse.urlencode({'where': '1=1', 'outFields': '*', 'outSR': '4326', 'f': 'geojson', 'resultOffset': off, 'resultRecordCount': 2000})
        d = json.load(urllib.request.urlopen(urllib.request.Request(urllib.parse.quote(url + '/query?' + q, safe=':/?&=%,+'), headers=UA), timeout=90))
        fs = d.get('features', [])
        feats += fs
        if len(fs) < 2000 or not d.get('exceededTransferLimit'):
            break
        off += len(fs)
    return feats

def geom_point(g):
    if not g: return None
    t = g['type']; c = g['coordinates']
    if t == 'Point': return c[1], c[0]
    if t == 'MultiPoint': return (c[0][1], c[0][0]) if c else None
    if t == 'Polygon': ring = c[0]
    elif t == 'MultiPolygon': ring = c[0][0]
    else: return None
    return sum(p[1] for p in ring) / len(ring), sum(p[0] for p in ring) / len(ring)

def s(v):
    return '' if v is None else str(v).strip()

# ---------------- GovMap nationwide ----------------
GM_URL = 'https://www.odata.org.il/dataset/d0eb805f-15d1-4624-bc5b-066fcc1c592f/resource/141a2de9-d680-4441-852e-6012a87041c4/download/.geojson.gz'
add_source('govmap', 'GovMap – שכבת «מקלטים» (ארצי)', 'https://data.gov.il/dataset/govmap-226453-b707be81',
           'לא צוין במקור; עותק היסטורי של «גרסאות לעם» (over.org.il) מ-21.6.2026', 'ממשל זמין / GovMap (עותק: odata.org.il)',
           'המקור ב-data.gov.il כבר לא זמין להורדה ישירה מהשרת שלנו; נעשה שימוש בעותק האחרון שנשמר')
gm = fetch(GM_URL, os.path.join(RAW, 'govmap_miklatim.geojson.gz'))
gmj = json.loads(gzip.decompress(open(gm, 'rb').read()))
gm_private = 0
for f in gmj['features']:
    t = s(f['properties'].get('type_of_shelter_text'))
    if 'פרט' in t or 'פטי' in t or 'בניין משותף' in t or 'קומתי' in t:
        gm_private += 1
        continue
    p = geom_point(f['geometry'])
    if p: add('govmap', p[0], p[1], '', '', t or 'מקלט', pri=2)
SOURCES[-1]['note'] += f'; הושמטו {gm_private} רשומות של מקלטים פרטיים/משותפים בבנייני מגורים'

# ---------------- OpenStreetMap ----------------
OSM_URL = 'https://download.geofabrik.de/asia/israel-and-palestine-latest.osm.pbf'
add_source('osm', 'OpenStreetMap – מקלטים, מיגוניות ובונקרים', 'https://www.openstreetmap.org/copyright', 'ODbL 1.0 © OpenStreetMap contributors', 'OpenStreetMap',
           'amenity=shelter עם shelter_type=bomb_shelter או שם/תיאור «מקלט/מיגונית», building=bunker; בונקרים צבאיים (military=bunker) רק אם מסומנים כמקלט')
pbf = fetch(OSM_URL, os.path.join(RAW, 'il.osm.pbf'))
import osmium
class H(osmium.SimpleHandler):
    def __init__(s):
        super().__init__(); s.out = []
    def keep(s, t):
        st = (t.get('shelter_type') or '') + ' ' + (t.get('shelter:type') or '')
        txt = ' '.join(t.get(k, '') or '' for k in ('name', 'name:he', 'description', 'description:he'))
        bomb = 'bomb' in st or any(k in txt for k in ('מקלט', 'מיגונית', 'מרחב מוגן'))
        if t.get('military') == 'bunker' and not bomb:
            return False
        if t.get('building') == 'bunker':
            return True
        if t.get('amenity') == 'shelter' and bomb:
            return True
        if t.get('emergency') in ('bomb_shelter',) or 'bomb_shelter' in st:
            return True
        return False
    def node(s, n):
        if s.keep(n.tags): s.out.append((n.location.lat, n.location.lon, dict(n.tags)))
    def way(s, w):
        if s.keep(w.tags):
            pts = [(n.lat, n.lon) for n in w.nodes if n.location.valid()]
            if pts: s.out.append((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), dict(w.tags)))
h = H(); h.apply_file(pbf, locations=True)
for lat, lon, t in h.out:
    nm = t.get('name:he') or t.get('name') or ''
    kind = 'מיגונית' if 'מיגונית' in nm else 'מקלט'
    addr = ' '.join(x for x in [t.get('addr:street', ''), t.get('addr:housenumber', '')] if x)
    add('osm', lat, lon, nm, addr, kind, pri=3)

# ---------------- Municipal ----------------
def arc(sid, name, url, publisher, license_='לא צוין (שירות ArcGIS ציבורי)', note='', mapper=None, pri=1):
    add_source(sid, name, url, license_, publisher, note)
    try:
        fs = arcgis(url)
    except Exception as e:
        SOURCES[-1]['note'] = (note + f' שגיאת הורדה: {e}').strip(); print('ERR', sid, e); return
    json.dump({'features': fs}, open(os.path.join(RAW, 'arc', sid + '.geojson'), 'w'), ensure_ascii=False)
    for f in fs:
        p = f.get('properties') or {}
        pt = geom_point(f.get('geometry'))
        if not pt: continue
        nm, ad, kd = mapper(p) if mapper else ('', '', '')
        add(sid, pt[0], pt[1], nm, ad, kd, pri)

def m_ashkelon(p):
    num = s(p.get('מס_חד')) or s(p.get('מס__'))
    return (('מקלט ' + num) if num else '', s(p.get('כתובת')) if s(p.get('כתובת')) != 'קק ל' else '', 'מקלט ציבורי')
arc('ashkelon', 'מקלטים ציבוריים אשקלון – כרטסת', 'https://services1.arcgis.com/yAQXemoDSgzdfV2A/arcgis/rest/services/public_shelter/FeatureServer/0',
    'פורסם ב-ArcGIS Online ע״י חשבון «hamal» של הטכניון (תיאום דיגיטלי אשקלון); עודכן לאחרונה 01/2022', mapper=m_ashkelon)

# Tel Aviv: municipal GIS layer 592 returns 0 features publicly; use the municipality site table + TLV ArcGIS layers with the same schema
add_source('tlv_site', 'עיריית תל אביב-יפו – «מקלטים בעיר» (אתר העירייה)', 'https://www.tel-aviv.gov.il/About/Pages/AccessibleShelters.aspx', 'תנאי השימוש של אתר עיריית תל אביב-יפו', 'עיריית תל אביב-יפו')
try:
    body = json.dumps({"dataSource": {"Fields": None, "ItemdIds": [], "ListContentTypes": ["פריט", "תיקיה"], "ListId": "965d938b-08b4-4765-8bd4-c0753b78b0d1", "SiteId": "24aa409e-01ed-482e-b0ed-1956972addb1", "ViewId": "b77b1bbb-416f-4cbc-928c-e0583340eb74", "WebId": "259de9f4-37f3-4d7d-9423-74cab057ea28"}, "title": "מקלטים"}).encode()
    req = urllib.request.Request('https://www.tel-aviv.gov.il/_vti_bin/TlvSP2013PublicSite/TlvList.svc/GetTables', data=body, headers={**UA, 'Content-Type': 'application/json; charset=utf-8'})
    tlv = json.load(urllib.request.urlopen(req, timeout=90))
    import re
    for it in tlv.get('items') or []:
        fl = {x['InternalName']: s(x.get('Value')) for x in it.get('Fields') or []}
        m = re.search(r'destination=([\d.]+),([\d.]+)', fl.get('GoToGoogle', ''))
        if not m: continue
        num = fl.get('SerialNumber', '')
        add('tlv_site', m.group(1), m.group(2), ('מקלט ' + num) if num else '', fl.get('address1', ''), 'מקלט ציבורי נגיש')
except Exception as e:
    SOURCES[-1]['note'] = f'שגיאת הורדה: {e}'
arc('tlv_gis', 'תל אביב-יפו – שכבת מקלטים (סכמת ה-GIS העירונית)', 'https://services6.arcgis.com/nG0E8qiB1KqDjFkh/arcgis/rest/services/מקלטים/FeatureServer/0',
    'ArcGIS Online; שדות זהים לשכבה 592 של ה-GIS העירוני של תל אביב-יפו (gisn.tel-aviv.gov.il), שמחזירה כיום 0 רשומות',
    mapper=lambda p: (('מקלט ' + s(p.get('msmiklat'))) if s(p.get('msmiklat')) else '', s(p.get('FullAddres')), s(p.get('tsug'))))
arc('tlv_ganim', 'תל אביב-יפו – מקלטים בשטח גינות', 'https://services3.arcgis.com/PcGFyTym9yKZBRgz/arcgis/rest/services/miklatim_ganim/FeatureServer/0',
    'ArcGIS Online, חשבון ta_orenn (עיריית תל אביב-יפו)',
    mapper=lambda p: (('מקלט ' + s(p.get('ms_miklat'))) if s(p.get('ms_miklat')) else '', ' '.join(x for x in [s(p.get('shem_recho')), s(p.get('ms_bait'))] if x), s(p.get('t_sug'))))

# Jerusalem
add_source('jerusalem', 'עיריית ירושלים – מקלטים ציבוריים', 'https://www.odata.org.il/dataset/jerusalem_dgpsync_public-shelters', 'ODbL', 'עיריית ירושלים (דרך odata.org.il)')
try:
    j = json.load(open(fetch('https://www.odata.org.il/dataset/2e497d39-d555-479e-9582-d098bc68af5d/resource/d7c656c9-41fd-458a-a78b-36963d1abf85/download/data.geojson', os.path.join(RAW, 'muni', 'jlm_public.geojson'))))
    for f in j['features']:
        pt = geom_point(f['geometry']); num = s(f['properties'].get('מספר מקלט')).replace('.0', '')
        if pt: add('jerusalem', pt[0], pt[1], ('מקלט ' + num) if num else '', '', 'מקלט ציבורי')
except Exception as e:
    SOURCES[-1]['note'] = f'שגיאה: {e}'
arc('jerusalem_all', 'מעלה אדומים – מקלטים (רשימת עיריית מעלה אדומים)', 'https://services8.arcgis.com/0sT7uxglS74LMFfS/arcgis/rest/services/MIKLATIM/FeatureServer/0',
    'ArcGIS Online; כתובות תואמות לרשימת עיריית ירושלים', mapper=lambda p: ('', s(p.get('Shelter_Ad')), 'מקלט'))

# Haifa
add_source('haifa', 'עיריית חיפה – מיגון בעיר', 'https://www.odata.org.il/dataset/haifa_dgpsync_migun', 'ODbL', 'עיריית חיפה (דרך odata.org.il)')
try:
    rows = list(csv.DictReader(open(fetch('https://www.odata.org.il/dataset/c8520a49-5667-4352-b73f-97c5607bfac0/resource/bc6dfea5-5178-4ff4-a6f7-eed16d20dae5/download/gis.csv', os.path.join(RAW, 'muni', 'haifa_migun.csv')), encoding='utf-8-sig')))
    for r in rows:
        try: lat, lon = itm(r['X'], r['Y'])
        except Exception: continue
        add('haifa', lat, lon, s(r.get('Migun_Name')), s(r.get('Migun_FullAddress')), s(r.get('Migun_Type')))
except Exception as e:
    SOURCES[-1]['note'] = f'שגיאה: {e}'

# Beer Sheva: data.gov.il blocks direct download from here; use the public Beer Sheva base layers copy + nothing else
arc('beer_sheva', 'באר שבע – מקלטים ציבוריים', 'https://services.arcgis.com/yMmxpT9KbBw0leTw/arcgis/rest/services/2023_Beer_Sheva_Base_Layers/FeatureServer/0',
    'ArcGIS Online (שכבות בסיס באר שבע 2023); מאגר data.gov.il «מקלטים בעיר באר שבע» חסום להורדה מהשרת שלנו',
    mapper=lambda p: (('מקלט ' + s(p.get('קוד_מקלט'))) if s(p.get('קוד_מקלט')) else '', '', 'מקלט ציבורי'))

OTHER = [
 ('ramat_gan', 'רעננה – מקלטים ציבוריים', 'https://services5.arcgis.com/PtYt6sZAX61iaSv2/arcgis/rest/services/Bublic_Shelters/FeatureServer/0', lambda p: ('', s(p.get('adress')), s(p.get('type')))),
 ('herzliya', 'הרצליה – מקלטים 2025', 'https://services3.arcgis.com/9qGhZGtb39XMVQyR/arcgis/rest/services/מקלטים_2025/FeatureServer/0', lambda p: (s(p.get('תיאור')), s(p.get('כתובת')), s(p.get('סוג')))),
 ('holon', 'חולון – מקלטים', 'https://services2.arcgis.com/cjDo9oPmimdHxumn/arcgis/rest/services/מקלטים_מאי_2024/FeatureServer/0', lambda p: (s(p.get('name')), s(p.get('address')), s(p.get('inst_type')))),
 ('petah_tikva', 'פתח תקווה – מיגוניות ומקלטים ציבוריים', 'https://services9.arcgis.com/tfeLX7LFVABzD11G/arcgis/rest/services/AGOL_AI/FeatureServer/160', lambda p: ('', s(p.get('Address')), '')),
 ('petah_tikva_inst', 'פתח תקווה – מרחבים מוגנים במוסדות ציבור', 'https://services9.arcgis.com/tfeLX7LFVABzD11G/arcgis/rest/services/מקלטים_ומחסות_לאגול/FeatureServer/179', lambda p: (s(p.get('PlaceName')), s(p.get('Address')), '')),
 ('rishon', 'רחובות – מקלטים פתוחים', 'https://services6.arcgis.com/U71MeVnZSuYULYvK/arcgis/rest/services/מקלטים_עם_כלביא_view/FeatureServer/0', lambda p: (s(p.get('NAME')), ' '.join(x for x in [s(p.get('STREET')), s(p.get('HOUSE_N'))] if x), s(p.get('sug')))),
 ('rosh_haayin', 'ראש העין – מקלטים', 'https://services2.arcgis.com/LRSgLpRWTkMT0jqN/arcgis/rest/services/miklat_bh/FeatureServer/0', lambda p: ('', s(p.get('adress')), s(p.get('place')))),
 ('kfar_saba', 'נתניה – מקלטים ציבוריים', 'https://services5.arcgis.com/ySpO9UsTrqoVbhLe/arcgis/rest/services/מקלטים_ציבוריים/FeatureServer/1', lambda p: (s(p.get('name')), ' '.join(x for x in [s(p.get('Street_Nam')), s(p.get('House_Numb'))] if x), 'מקלט ציבורי')),
 ('raanana', 'הוד השרון – מקלטים', 'https://services9.arcgis.com/Gj752T1BoB8BUa1n/arcgis/rest/services/MIKLATIM/FeatureServer/0', lambda p: (s(p.get('miklat_pla')), s(p.get('street')), s(p.get('tayp')))),
 ('ness_ziona', 'נס ציונה – מקלטים', 'https://services-eu1.arcgis.com/1SaThKhnIOL6Cfhz/arcgis/rest/services/miklatim/FeatureServer/0', lambda p: ('', s(p.get('כתובת')), s(p.get('שימוש_ראשי')))),
 ('kfar_yona', 'כפר יונה – מקלטים', 'https://services8.arcgis.com/2wOxeFVDLd1CVcYN/arcgis/rest/services/מקלטים/FeatureServer/1', lambda p: (s(p.get('name')), '', s(p.get('LayerNa')))),
 ('kfar_qasem', 'כפר קאסם – מרחבים מוגנים', 'https://services6.arcgis.com/Ol4ENCL43hnNo9iM/arcgis/rest/services/miklatim_oct26/FeatureServer/0', lambda p: (s(p.get("مواقع_الأماكن_المحمية_מיקומי_מרחב_מוגן")), '', '')),
 ('emek_hefer', 'עמק חפר – מקלטים', 'https://services5.arcgis.com/sifKFbbdIa4WOV8T/arcgis/rest/services/עמק_חפר_מקלטים/FeatureServer/24', lambda p: ('', s(p.get('כתובת')), s(p.get('סוג_ה')))),
 ('netanya_area', 'כפר סבא – מקלטים ציבוריים', 'https://services2.arcgis.com/CrAWtmFzBf9b3nM0/arcgis/rest/services/HlsFacilities_2026/FeatureServer/2', lambda p: ('', s(p.get('STR_NAME')), s(p.get('SUG')))),
 ('nahariya', 'נהריה – מקלטים ציבוריים', 'https://services-eu1.arcgis.com/mFG6VsJiT6hDsVLu/arcgis/rest/services/נהריה_מקלטים_ציבוריים/FeatureServer/0', lambda p: (s(p.get('FNAME')), '', 'מקלט ציבורי')),
 ('akko', 'עכו – מקלטים ציבוריים', 'https://services8.arcgis.com/GY0eO9hmNflcIYdR/arcgis/rest/services/מקלטים_ציבוריים/FeatureServer/0', lambda p: ('', s(p.get('address')), s(p.get('Type_of_shelter')))),
 ('nesher', 'נשר – מקלטים', 'https://services7.arcgis.com/EPYs7jIqde3L8ql3/arcgis/rest/services/מקלטים_נשר/FeatureServer/0', lambda p: (s(p.get('Name')), s(p.get('Address')), '')),
 ('nof_hagalil', 'נוף הגליל – מקלטים', 'https://services1.arcgis.com/aNzvrLxjvQddMgHb/arcgis/rest/services/miklatim/FeatureServer/0', lambda p: (('מקלט ' + s(p.get('מספר_מקלט'))) if s(p.get('מספר_מקלט')) else '', s(p.get('כתובת_חדשה')), '')),
 ('kiryat_yam', 'צפון והגולן – מקלטים (שכבה ציבורית)', 'https://services.arcgis.com/gBB6stG93dMQTbd4/arcgis/rest/services/מקלטים/FeatureServer/0', lambda p: (s(p.get('שם_מק')), '', '')),
 ('misgav', 'משגב – מקלטים ציבוריים', 'https://services5.arcgis.com/L6dfICHVBGbPmyQq/arcgis/rest/services/msg_miklat_public/FeatureServer/0', lambda p: (('מקלט ' + s(p.get('shelter_num'))) if s(p.get('shelter_num')) else '', s(p.get('settle')), s(p.get('type')))),
 ('beit_shean', 'בית שאן – מקלטים', 'https://services1.arcgis.com/yAQXemoDSgzdfV2A/arcgis/rest/services/_מקלטים_ינואר_2025_ביתשאן/FeatureServer/3', lambda p: ('', s(p.get('address_1')), '')),
 ('eilat', 'אילת – מקלטים ציבוריים', 'https://services5.arcgis.com/ovf8inh98nWtTVI9/arcgis/rest/services/EilatShelters/FeatureServer/0', lambda p: (s(p.get('ShelterName')), s(p.get('ShelterAddress')), '')),
 ('eilot', 'חבל אילות – מקלטים', 'https://services9.arcgis.com/czYNx0joeRNMma4B/arcgis/rest/services/מקלטים/FeatureServer/4', lambda p: (s(p.get('שם')), s(p.get('ישוב')), '')),
 ('ofakim', 'אופקים – מקלטים ציבוריים', 'https://services-eu1.arcgis.com/KQ1xZutWh0kD8nmL/arcgis/rest/services/חירום_וביטחון/FeatureServer/5', lambda p: (('מקלט ' + s(p.get('Serial'))) if s(p.get('Serial')) else '', '', 'מקלט ציבורי')),
 ('netivot', 'נתיבות – מקלטים ציבוריים', 'https://services7.arcgis.com/thA42rK5GLTTowD8/arcgis/rest/services/ביטחון_2025/FeatureServer/1', lambda p: ('', s(p.get('כתובת')), s(p.get('מיקום')))),
 ('netivot_mig', 'נתיבות – מיגוניות', 'https://services7.arcgis.com/thA42rK5GLTTowD8/arcgis/rest/services/ביטחון_2025/FeatureServer/6', lambda p: ('', s(p.get('כתובת')), 'מיגונית')),
 ('yeruham', 'ירוחם – מקלטים', 'https://services8.arcgis.com/o9mRsTJvcMg9lfkv/arcgis/rest/services/מקלטים/FeatureServer/0', lambda p: ('', s(p.get('כתובת')), '')),
 ('ramat_negev', 'רמת הנגב – מקלטים', 'https://services9.arcgis.com/PwnRxbfXq19ftNRF/arcgis/rest/services/מקלטים_רמת_הנגב/FeatureServer/0', lambda p: (s(p.get('Name')), s(p.get('ישוב')), s(p.get('Kind')))),
 ('ramat_negev_mig', 'רמת הנגב – מיגוניות', 'https://services9.arcgis.com/PwnRxbfXq19ftNRF/arcgis/rest/services/מקלטים_רמת_הנגב/FeatureServer/1', lambda p: ('', s(p.get('yeshuv')), 'מיגונית')),
 ('binyamin', 'בנימין – מקלטים', 'https://services3.arcgis.com/bpRpraFTxxp2yp0a/arcgis/rest/services/BIT_CollaborationPUB/FeatureServer/54', lambda p: ('', s(p.get('Street')), '')),
 ('binyamin_mig', 'בנימין – מיגוניות', 'https://services3.arcgis.com/bpRpraFTxxp2yp0a/arcgis/rest/services/BIT_CollaborationPUB/FeatureServer/12', lambda p: ('', s(p.get('שם_ישוב')), 'מיגונית')),
 ('har_hevron', 'הר חברון – מקלטים', 'https://services6.arcgis.com/RUh9fuEfluj2ltge/arcgis/rest/services/שכבות_אתר_ציבורי/FeatureServer/6', lambda p: ('', s(p.get('SETL_Name')), '')),
]
for sid, name, url, mp in OTHER:
    arc(sid, name, url, 'ArcGIS Online (שכבה ציבורית)', mapper=mp)

# ---------------- de-duplicate ----------------
def dist(a, b, c, d):
    R = 6371000
    p1, p2 = math.radians(a), math.radians(c)
    dp = p2 - p1; dl = math.radians(d - b)
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))

CELL = 0.0006  # ~60 m
grid = defaultdict(list)
merged = []
for p in sorted(PTS, key=lambda p: (p['pri'], 0 if (p['name'] or p['addr']) else 1)):
    ci, cj = int(p['lat'] / CELL), int(p['lon'] / CELL)
    hit = None
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            for k in grid.get((ci + di, cj + dj), []):
                m = merged[k]
                if dist(p['lat'], p['lon'], m['lat'], m['lon']) <= 30:
                    hit = m; break
            if hit: break
        if hit: break
    if hit:
        if p['src'] not in hit['srcs']: hit['srcs'].append(p['src'])
        if not hit['name'] and p['name']: hit['name'] = p['name']
        if not hit['addr'] and p['addr']: hit['addr'] = p['addr']
        if (not hit['kind'] or hit['kind'] == 'מקלט') and p['kind']: hit['kind'] = p['kind']
        continue
    m = dict(p); m['srcs'] = [p['src']]
    merged.append(m)
    grid[(ci, cj)].append(len(merged) - 1)

# ---------------- city assignment ----------------
admin = json.load(open(os.path.join(RAW, 'admin.json')))
areas = []
for a in admin:
    nm = a['name'] or a['name_en']
    if not nm: continue
    if nm == 'תל־אביב–יפו': nm = 'תל אביב-יפו'
    g = a['g']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    xs = [pt[0] for poly in polys for pt in poly[0]]; ys = [pt[1] for poly in polys for pt in poly[0]]
    areas.append((nm, a['level'], polys, (min(xs), min(ys), max(xs), max(ys))))
def inside(lon, lat, ring):
    c = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]; xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi:
            c = not c
        j = i
    return c
def city_of(lat, lon):
    best = ''
    for nm, lvl, polys, bb in areas:
        if not (bb[0] <= lon <= bb[2] and bb[1] <= lat <= bb[3]): continue
        for poly in polys:
            if inside(lon, lat, poly[0]) and not any(inside(lon, lat, h) for h in poly[1:]):
                if lvl == '8': return nm
                best = best or nm
    return best

cities = []
cidx = {}
src_ids = [x['id'] for x in SOURCES]
rows = []
city_count = Counter(); city_src = defaultdict(Counter)
for m in merged:
    c = city_of(m['lat'], m['lon'])
    if c not in cidx:
        cidx[c] = len(cities); cities.append(c)
    for sid in m['srcs']:
        city_src[c][sid] += 1
    city_count[c] += 1
    rows.append([round(m['lat'], 5), round(m['lon'], 5), cidx[c], [src_ids.index(x) for x in m['srcs']], m['name'][:60], m['addr'][:80], m['kind'][:40]])
for s_ in SOURCES:
    s_['used'] = sum(1 for m in merged if s_['id'] in m['srcs'])

out = {
    'v': 1,
    'built': time.strftime('%Y-%m-%d'),
    'fields': ['lat', 'lon', 'city', 'sources', 'name', 'addr', 'kind'],
    'sources': [{k: x[k] for k in ('id', 'name', 'license', 'publisher', 'url')} for x in SOURCES],
    'cities': cities,
    'points': rows,
}
js = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
open(os.path.join(OUT, 'shelters.json'), 'w').write(js)
report = {
    'total_input': len(PTS), 'total_merged': len(merged),
    'raw_bytes': len(js.encode()), 'gzip_bytes': len(gzip.compress(js.encode(), 9)),
    'sources': SOURCES,
    'cities': [{'city': c or '(לא משויך)', 'count': n, 'by_source': dict(city_src[c])} for c, n in city_count.most_common()],
}
json.dump(report, open(os.path.join(WORK, 'report.json'), 'w'), ensure_ascii=False, indent=1)
print('input', len(PTS), 'merged', len(merged), 'raw', report['raw_bytes'], 'gzip', report['gzip_bytes'])
for x in SOURCES: print(f"  {x['id']}: records {x['records']} used {x['used']}")
