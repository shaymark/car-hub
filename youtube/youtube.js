/* יוטיוב בכוננית: חיפוש (/api/yt-search, עם גיבוי ישיר ל-Invidious), נגן מוטמע (YouTube IFrame API),
   נעילה בנסיעה: מעל 30 קמ"ש הווידאו מוסתר (השמע ממשיך) וגם החיפוש/התוצאות מוסתרים.
   מהירות: window.__aaLoc / אירוע carlocation / __carLocation (שדה speed במ'/ש' או נגזר מהמיקום), גיבוי navigator.geolocation,
   הדגמה: ?sim=stop (עומד) / ?sim=fast (62 קמ"ש); ?q=חיפוש ו-?v=מזהה&t=כותרת לפתיחה אוטומטית.
   הקלט מהמסך ברכב הוא click בלבד, ולכן יש מקלדת עברית/אנגלית על המסך.
   מסך מלא: כפתור ⛶ / הקשה כפולה על המגן מעל ה-iframe (ה-iframe בולע נגיעות). CSS על #watch, בלי requestFullscreen.
   נעילת הנסיעה נשארת גם במסך מלא. Back יוצא קודם ממסך מלא. */
(function () {
  'use strict';
  var LOCK_KMH = 30, UNLOCK_KMH = 25, UNLOCK_HOLD_MS = 6000, FRESH_MS = 10000;
  var $ = function (id) { return document.getElementById(id); };
  var Q = new URLSearchParams(location.search);
  var sim = Q.get('sim'); if (sim && !/^(stop|fast)$/.test(sim)) sim = 'stop';
  var LS = 'bb_yt_v1';
  var H = (function () { try { var h = JSON.parse(localStorage.getItem(LS) || '{}'); return { q: h.q || [], v: h.v || [] }; } catch (e) { return { q: [], v: [] }; } })();
  function saveH() { try { localStorage.setItem(LS, JSON.stringify(H)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var QUICK = ['מוזיקה ישראלית', 'חדשות', 'פודקאסט', 'מתכונים', 'בדיחות', 'סרטון לילדים', 'שירי רכב', 'כדורגל'];

  // ---------- state ----------
  var view = 'home';              // home | kbd | results
  var query = '', typed = '', lang = 'he';
  var items = [], status = 'idle', errMsg = '';   // idle | loading | ok | err
  var queue = [], qi = -1, cur = null;
  var locked = false, belowSince = null;

  // ---------- speed ----------
  var kmh = null, rawKmh = null, lastFresh = 0, lastTime = null, prev = null, lastNative = 0, src = null;
  function hav(a1, o1, a2, o2) {
    var R = 6371000, r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function feed(v, from) {      // v in km/h, fresh reading
    v = Math.max(0, Math.min(250, v)); if (v < 2) v = 0;
    rawKmh = v;
    kmh = kmh == null ? v : (v >= (kmh || 0) ? v * 0.7 + kmh * 0.3 : v * 0.45 + kmh * 0.55);   // up fast, down a bit slower
    lastFresh = Date.now(); src = from;
    evalLock();
  }
  function onFix(f, from) {
    if (!f || !isFinite(+f.lat) || !isFinite(+f.lon)) return;
    if (sim) return;
    if (from === 'browser' && Date.now() - lastNative < 5000) return;
    if (from === 'car' || from === 'phone') lastNative = Date.now();
    if (f.stale || (f.time && f.time === lastTime)) { return; }   // keep-alive re-send is not a new reading
    lastTime = f.time || null;
    var now = Date.now(), v = null;
    if (f.speed != null && isFinite(+f.speed) && +f.speed >= 0) v = +f.speed * 3.6;
    else if (prev && (+f.acc || 0) < 60) {
      var dt = (now - prev.t) / 1000;
      if (dt >= 0.8 && dt < 15) v = hav(prev.lat, prev.lon, +f.lat, +f.lon) / dt * 3.6;
    }
    prev = { lat: +f.lat, lon: +f.lon, t: now };
    if (v != null) feed(v, from);
  }
  window.__aaLoc = function (f) { onFix(f, f && f.src === 'car' ? 'car' : 'phone'); };
  window.addEventListener('carlocation', function (e) { if (e.detail) window.__aaLoc(e.detail); });
  if (window.__carLocation) window.__aaLoc(window.__carLocation);
  var watchId = null;
  function startBrowserGps() {
    if (watchId != null || !navigator.geolocation || sim) return;
    try {
      watchId = navigator.geolocation.watchPosition(function (p) {
        onFix({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed, time: p.timestamp }, 'browser');
      }, function () {}, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    } catch (e) {}
  }
  setTimeout(function () { if (Date.now() - lastNative > 3000 && !sim) startBrowserGps(); }, 1500);

  function speedKnown() { return sim || kmh != null; }
  function fresh() { return sim || Date.now() - lastFresh < FRESH_MS; }

  // Lock: immediately when speed > 30. Unlock: smoothed <= 25, or 25..30 held for UNLOCK_HOLD_MS. Only on fresh data (GPS loss keeps the lock).
  function evalLock() {
    var now = Date.now(), was = locked;
    if (kmh != null) {
      var hi = Math.max(kmh, rawKmh || 0);
      if (hi > LOCK_KMH) { locked = true; belowSince = null; }
      else if (locked && fresh()) {
        if (kmh <= UNLOCK_KMH) { locked = false; belowSince = null; }
        else { if (belowSince == null) belowSince = now; if (now - belowSince >= UNLOCK_HOLD_MS) { locked = false; belowSince = null; } }
      }
    }
    if (locked !== was) applyLock();
    paintChip();
  }
  function setChip(cls, t) { var c = $('spd'); if (c.className !== 'chip ' + cls) c.className = 'chip ' + cls; if (c.textContent !== t) c.textContent = t; }
  function paintChip() {
    if (sim) { setChip('sim', 'הדגמה · ' + Math.round(kmh == null ? 0 : kmh) + ' קמ"ש'); return; }
    if (kmh == null) { setChip('', 'מהירות לא ידועה'); return; }
    if (!fresh()) { setChip(locked ? 'lock' : '', locked ? 'נעול · אין אות GPS' : 'אין אות GPS'); return; }
    setChip(locked ? 'lock' : 'ok', Math.round(kmh) + ' קמ"ש' + (locked ? ' · נעול' : ''));
  }
  setInterval(function () { if (!sim) evalLock(); else paintChip(); }, 1000);

  function applyLock() {
    document.body.classList.toggle('locked', locked);
    if (locked && view === 'kbd') { view = query ? 'results' : 'home'; typed = ''; setTyping(false); }
    if (locked) { try { window.scrollTo(0, 0); } catch (e) {} }
    $('cover').classList.toggle('hidden', !(locked && cur));
    $('lockMsg').classList.toggle('hidden', !(locked && !cur));
    $('watch').classList.toggle('hidden', !cur);
    renderAll();
  }

  // ---------- persistence ----------
  function pushQ(q) { H.q = [q].concat(H.q.filter(function (x) { return x !== q; })).slice(0, 8); saveH(); }
  function pushV(v) { H.v = [{ id: v.id, t: v.t, c: v.c, d: v.d }].concat(H.v.filter(function (x) { return x.id !== v.id; })).slice(0, 12); saveH(); }

  // ---------- rendering ----------
  function cardHtml(v, i, from) {
    return '<button class="card' + (cur && cur.id === v.id ? ' now' : '') + '" type="button" data-i="' + i + '" data-from="' + from + '">' +
      '<div class="th"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/' + esc(v.id) + '/mqdefault.jpg">' + (v.d ? '<em>' + esc(v.d) + '</em>' : '') + '</div>' +
      '<div class="tx"><b>' + esc(v.t) + '</b><span>' + esc(v.c || '') + '</span><span>' + esc([v.v, v.p].filter(Boolean).join(' · ')) + '</span></div></button>';
  }
  function chipsHtml(arr, kind) { return arr.map(function (t, i) { return '<button class="cp" type="button" data-' + kind + '="' + i + '">' + esc(t) + '</button>'; }).join(''); }
  var lists = { quick: QUICK };
  function renderMain() {
    var m = $('main'), h = '';
    if (view === 'results' || (view === 'home' && status !== 'idle' && query)) {
      h += '<div class="sec">תוצאות עבור «' + esc(query) + '»</div>';
      if (status === 'loading') h += '<div class="state"><div class="spin"></div><br>מחפש…</div>';
      else if (status === 'err') h += '<div class="state">' + esc(errMsg || 'החיפוש נכשל') + '<small>בדוק חיבור אינטרנט בטלפון ונסה שוב</small><br><button class="btn" type="button" id="retryBtn">נסה שוב ↻</button></div>';
      else if (!items.length) h += '<div class="state">לא נמצאו סרטונים<small>נסה מילים אחרות</small></div>';
      else h += '<div class="cards">' + items.map(function (v, i) { return cardHtml(v, i, 'r'); }).join('') + '</div>';
      h += '<button class="big-search" type="button" id="newSearch">🔍 חיפוש חדש</button>';
    } else {
      h += '<button class="big-search" type="button" id="newSearch">🔍 חיפוש ביוטיוב</button>';
      if (H.v.length) { h += '<div class="sec">נצפו לאחרונה</div><div class="cards">' + H.v.map(function (v, i) { return cardHtml(v, i, 'h'); }).join('') + '</div>'; }
      if (H.q.length) { h += '<div class="sec">חיפושים אחרונים</div><div class="chips">' + chipsHtml(H.q, 'hq') + '</div>'; }
      h += '<div class="sec">חיפושים מהירים</div><div class="chips">' + chipsHtml(QUICK, 'qk') + '</div>';
    }
    m.innerHTML = h;
  }
  function setTyping(on) {
    document.body.classList.toggle('typing', on);
    document.documentElement.classList.toggle('kb', on);
    $('goBtn').classList.toggle('hidden', !on);
    $('kbd').classList.toggle('hidden', !on);
    paintSbox();
  }
  function paintSbox() {
    var typing = view === 'kbd', t = typing ? typed : query, el = $('sTxt');
    el.textContent = t || 'חיפוש ביוטיוב';
    el.classList.toggle('ph', !t);
  }
  function renderAll() { renderMain(); paintSbox(); paintMini(); }

  // ---------- keyboard ----------
  var KB = {
    he: [['1','2','3','4','5','6','7','8','9','0'], ['׳','ק','ר','א','ט','ו','ן','ם','פ'], ['ש','ד','ג','כ','ע','י','ח','ל','ך','ף'], ['ז','ס','ב','ה','נ','מ','צ','ת','ץ']],
    en: [['1','2','3','4','5','6','7','8','9','0'], ['q','w','e','r','t','y','u','i','o','p'], ['a','s','d','f','g','h','j','k','l'], ['z','x','c','v','b','n','m','-','\'']]
  };
  function buildKeys() {
    var rows = KB[lang], h = '';
    rows.forEach(function (r, ri) {
      h += '<div class="krow" dir="' + (lang === 'he' ? 'rtl' : 'ltr') + '">' + r.map(function (k) { return '<button class="k' + (ri === 0 ? ' num' : '') + '" type="button" data-k="' + esc(k) + '">' + esc(k) + '</button>'; }).join('') + '</div>';
    });
    h += '<div class="krow" dir="ltr"><button class="k fn" type="button" data-fn="lang">' + (lang === 'he' ? 'EN' : 'עב') + ' 🌐</button>' +
      '<button class="k sp" type="button" data-fn="space">רווח</button>' +
      '<button class="k fn" type="button" data-fn="del">⌫</button>' +
      '<button class="k fn" type="button" data-fn="clear">נקה</button>' +
      '<button class="k go" type="button" data-fn="go">🔍 חפש</button></div>';
    $('keys').innerHTML = h;
  }
  function paintSugs() {
    var a = H.q.slice(0, 5);
    $('kSugs').innerHTML = a.length ? a.map(function (t, i) { return '<button class="cp" type="button" data-sq="' + i + '">' + esc(t) + '</button>'; }).join('') : '<span style="opacity:.6;font-size:3vh">הקש על האותיות ואז «חפש»</span>';
  }
  function openKbd() {
    if (locked) return;
    if (fs) exitFs(false);
    view = 'kbd'; typed = ''; setTyping(true); buildKeys(); paintSugs(); renderMain();
  }
  function closeKbd() { view = query ? 'results' : 'home'; typed = ''; setTyping(false); renderMain(); }
  function typeKey(k) { if (typed.length < 80) typed += k; paintSbox(); }
  function submitTyped() { var q = typed.replace(/\s+/g, ' ').trim(); if (!q) return; typed = ''; setTyping(false); doSearch(q); }

  // ---------- search ----------
  var searchSeq = 0;
  function doSearch(q) {
    if (locked) return;
    query = q; view = 'results'; status = 'loading'; items = []; errMsg = ''; pushQ(q); setTyping(false); renderMain();
    var my = ++searchSeq;
    searchVia(q).then(function (list) {
      if (my !== searchSeq) return;
      items = list; status = 'ok'; renderMain();
    }, function (e) {
      if (my !== searchSeq) return;
      status = 'err'; errMsg = 'החיפוש ביוטיוב לא זמין כרגע'; renderMain();
    });
  }
  function fetchJson(url, ms) {
    return new Promise(function (res, rej) {
      var done = false, t = setTimeout(function () { if (!done) { done = true; rej(new Error('timeout')); } }, ms);
      fetch(url).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).then(function (j) { if (!done) { done = true; clearTimeout(t); res(j); } }, function (e) { if (!done) { done = true; clearTimeout(t); rej(e); } });
    });
  }
  var INV = ['https://inv.nadeko.net', 'https://yewtu.be', 'https://invidious.nerdvpn.de'];
  function dur(s) { s = Math.round(+s || 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x; }
  function searchVia(q) {
    return fetchJson('/api/yt-search?q=' + encodeURIComponent(q), 15000).then(function (j) {
      if (!j.ok || !j.items || !j.items.length) throw new Error('empty'); return j.items;
    }).catch(function () {
      // גיבוי: ישירות ממופע Invidious ציבורי (אם הוא מאפשר CORS)
      var p = Promise.reject(new Error('none'));
      INV.forEach(function (b) {
        p = p.catch(function () {
          return fetchJson(b + '/api/v1/search?type=video&q=' + encodeURIComponent(q), 6000).then(function (a) {
            var out = a.filter(function (x) { return x.type === 'video' && x.videoId; }).map(function (x) { return { id: x.videoId, t: x.title, c: x.author, d: x.liveNow ? 'שידור חי' : dur(x.lengthSeconds), v: '', p: x.publishedText || '' }; });
            if (!out.length) throw new Error('empty'); return out;
          });
        });
      });
      return p;
    });
  }

  // ---------- player ----------
  var player = null, apiState = 'none', pending = null, ready = false, wantPlay = false, pstate = -1, lastTick = 0, pausedSince = 0;
  var bad = {}, lastErr = null;   // ids that refuse embedding (this session)
  function loadApi(cb) {
    if (window.YT && YT.Player) { cb(true); return; }
    if (apiState === 'loading') { pending = cb; return; }
    apiState = 'loading'; pending = cb;
    var prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { apiState = 'ready'; if (prevReady) try { prevReady(); } catch (e) {} var c = pending; pending = null; if (c) c(true); };
    var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = function () { apiState = 'none'; var c = pending; pending = null; if (c) c(false); };
    document.head.appendChild(s);
    setTimeout(function () { if (apiState === 'loading') { apiState = 'none'; var c = pending; pending = null; if (c) c(false); } }, 15000);
  }
  function showLoad(on) { $('pload').classList.toggle('hidden', !on); }
  function showErr(msg) { $('perrTxt').textContent = msg; $('perr').classList.remove('hidden'); showLoad(false); }
  function hideErr() { $('perr').classList.add('hidden'); }
  function setCur(v) {
    cur = v; $('watch').classList.toggle('hidden', !cur);
    $('wTitle').textContent = v ? v.t : ''; $('wChan').textContent = v ? (v.c || '') : '';
    $('cover').classList.toggle('hidden', !(locked && cur));
    $('lockMsg').classList.toggle('hidden', !(locked && !cur));
    $('tCur').textContent = '0:00'; $('tDur').textContent = v && v.d && /^\d/.test(v.d) ? v.d : '0:00'; $('seekFill').style.width = '0';
    paintMini(); paintNote();
  }
  function playItem(v, list, idx) {
    if (!v || !v.id) return;
    queue = list || [v]; qi = typeof idx === 'number' ? idx : 0;
    setCur(v); pushV(v); hideErr(); showLoad(true); wantPlay = true; pstate = -1;
    if (!locked) { try { window.scrollTo(0, 0); } catch (e) {} }
    loadApi(function (ok) {
      if (!ok) { showErr('לא ניתן לטעון את נגן יוטיוב. בדוק חיבור אינטרנט'); return; }
      if (player && ready) { try { player.loadVideoById(v.id); } catch (e) {} return; }
      if (player) { return; }
      var origin = location.protocol.indexOf('http') === 0 ? location.origin : undefined;
      player = new YT.Player('ytp', {
        videoId: v.id, host: 'https://www.youtube.com',
        playerVars: { autoplay: 1, controls: 0, playsinline: 1, rel: 0, fs: 0, disablekb: 1, iv_load_policy: 3, modestbranding: 1, hl: 'he', origin: origin },
        events: { onReady: onReady, onStateChange: onState, onError: onError }
      });
    });
    renderMain();
  }
  function onReady() { ready = true; try { if (wantPlay) player.playVideo(); } catch (e) {} }
  function onState(e) {
    pstate = e.data;
    if (pstate === 1 || pstate === 3) { showLoad(pstate === 3 && !lastTick); if (pstate === 1) { hideErr(); showLoad(false); } }
    if (pstate === 1) { try { var d = player.getVideoData(); if (cur && d && d.title && (!cur.t || cur.t === cur.id)) { cur.t = d.title; $('wTitle').textContent = d.title; paintMini(); } } catch (x) {} }
    if (pstate === 0) { wantPlay = false; step(1, true); }
    paintPlayBtn();
  }
  function onError(e) {
    var c = e.data, msg; lastErr = c;
    if (c === 101 || c === 150) { msg = 'בעל הסרטון לא מאפשר ניגון מחוץ ליוטיוב'; if (cur) bad[cur.id] = 1; }
    else if (c === 100) msg = 'הסרטון הוסר או שהוא פרטי';
    else if (c === 2) msg = 'מזהה הסרטון לא תקין';
    else if (c === 153) msg = 'שגיאה בהגדרת הנגן. נסה סרטון אחר';
    else msg = 'הנגן לא הצליח לנגן את הסרטון';
    wantPlay = false; showErr(msg);
    if (locked || (queue.length > qi + 1 && (c === 101 || c === 150))) { setTimeout(function () { if ($('perr') && !$('perr').classList.contains('hidden') && cur) step(1, true); }, locked ? 2500 : 4000); }
  }
  function step(d, auto) {
    var i = qi + d;
    while (i >= 0 && i < queue.length && bad[queue[i].id]) i += d;
    if (i < 0 || i >= queue.length) { if (auto) paintPlayBtn(); return; }
    playItem(queue[i], queue, i);
  }
  function playing() { return pstate === 1 || pstate === 3; }
  function toggle() {
    if (!player || !ready) return;
    try { if (playing()) { wantPlay = false; player.pauseVideo(); } else { wantPlay = true; player.playVideo(); } } catch (e) {}
  }
  function seekBy(s) { if (!player || !ready) return; try { var t = player.getCurrentTime() + s; player.seekTo(Math.max(0, t), true); } catch (e) {} }
  function closeVideo() {
    if (fs) exitFs(false);
    wantPlay = false; try { if (player && ready) player.stopVideo(); } catch (e) {}
    cur = null; queue = []; qi = -1; hideErr(); showLoad(false);
    $('watch').classList.add('hidden'); $('cover').classList.add('hidden'); $('lockMsg').classList.toggle('hidden', !locked);
    paintMini(); renderMain();
  }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (x < 10 ? '0' : '') + x; }
  function paintPlayBtn() { $('playBtn').textContent = playing() ? '⏸' : '▶'; $('miniPlay').textContent = playing() ? '⏸' : '▶'; }
  setInterval(function () {
    if (!player || !ready || !cur) return;
    try {
      var t = player.getCurrentTime(), d = player.getDuration();
      lastTick = t;
      var vd = {}; try { vd = player.getVideoData() || {}; } catch (x) {}
      if (vd.isLive || (cur && cur.d === 'שידור חי')) { $('seekFill').style.width = '100%'; $('tDur').textContent = 'שידור חי'; $('tCur').textContent = ''; }
      else { if (d > 0) { $('seekFill').style.width = Math.min(100, t / d * 100) + '%'; $('tDur').textContent = fmt(d); }
        $('tCur').textContent = fmt(t); }
    } catch (e) {}
    // שמירה על שמע בזמן שהווידאו מוסתר: אם הנגן נעצר מעצמו בלי שביקשו, מנגנים שוב
    if (wantPlay && locked && pstate === 2) { if (!pausedSince) pausedSince = Date.now(); else if (Date.now() - pausedSince > 1200) { try { player.playVideo(); } catch (e) {} pausedSince = 0; } } else pausedSince = 0;
  }, 500);
  function paintNote() { $('spdNote').classList.toggle('hidden', !(cur && !locked && !speedKnown())); }
  setInterval(paintNote, 1500);

  // mini bar (only while browsing under a video that scrolled off-screen)
  var watchVisible = true;
  function paintMini() {
    var show = !!cur && !locked && view !== 'kbd' && !watchVisible;
    $('mini').classList.toggle('hidden', !show);
    $('miniT').textContent = cur ? cur.t : '';
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { watchVisible = es[0].isIntersecting; paintMini(); }, { threshold: 0.15 }).observe($('watch'));
  }

  // ---------- מסך מלא (CSS על #watch; המגן מעל ה-iframe קולט לחיצות כי ה-iframe בולע אותן) ----------
  var fs = false, fsChrome = false, fsChromeTO = null, popIgnore = 0, lastTap = 0, tapTO = null;
  function setFsChrome(on) {
    fsChrome = !!(fs && on);
    document.body.classList.toggle('fschrome', fsChrome);
    $('fsExit').classList.toggle('hidden', !fsChrome);
    clearTimeout(fsChromeTO);
    if (fsChrome) fsChromeTO = setTimeout(function () { setFsChrome(false); }, 4000);
    paintFsBtn();
  }
  function paintFsBtn() {
    $('fsBtn').textContent = fs ? '⛶ יציאה' : '⛶ מסך מלא';
    $('fsBtn').classList.toggle('on', fs);
  }
  function enterFs() {
    if (!cur) return;
    if (!fs) { fs = true; try { history.pushState({ yt: 'fs' }, ''); } catch (e) {} }
    document.body.classList.add('fs');
    $('watch').classList.add('fs');
    setFsChrome(true);
    try { window.scrollTo(0, 0); } catch (e) {}
  }
  function exitFs(fromPop) {
    if (!fs) return;
    fs = false; fsChrome = false; clearTimeout(fsChromeTO);
    document.body.classList.remove('fs', 'fschrome');
    $('watch').classList.remove('fs');
    $('fsExit').classList.add('hidden');
    paintFsBtn();
    if (!fromPop) { popIgnore++; try { history.back(); } catch (e) { popIgnore--; } }
  }
  function toggleFs() { if (fs) exitFs(false); else enterFs(); }
  window.addEventListener('popstate', function () {
    if (popIgnore > 0) { popIgnore--; return; }
    if (fs) exitFs(true);
  });

  // ---------- events ----------
  function init() {
    $('homeBtn').addEventListener('click', function () { location.href = '/'; });
    $('sBox').addEventListener('click', function () { if (view === 'kbd') return; openKbd(); });
    $('goBtn').addEventListener('click', submitTyped);
    $('keys').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.k != null) { typeKey(b.dataset.k); return; }
      var f = b.dataset.fn;
      if (f === 'space') { if (typed && typed.slice(-1) !== ' ') typeKey(' '); }
      else if (f === 'del') { typed = typed.slice(0, -1); paintSbox(); }
      else if (f === 'clear') { typed = ''; paintSbox(); }
      else if (f === 'lang') { lang = lang === 'he' ? 'en' : 'he'; buildKeys(); }
      else if (f === 'go') submitTyped();
    });
    $('kSugs').addEventListener('click', function (e) { var b = e.target.closest('[data-sq]'); if (b) { setTyping(false); doSearch(H.q[+b.dataset.sq]); } });
    $('main').addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.id === 'newSearch') { openKbd(); return; }
      if (t.id === 'retryBtn') { doSearch(query); return; }
      if (t.dataset.hq != null) { doSearch(H.q[+t.dataset.hq]); return; }
      if (t.dataset.qk != null) { doSearch(QUICK[+t.dataset.qk]); return; }
      if (t.classList.contains('card')) {
        var i = +t.dataset.i;
        if (t.dataset.from === 'r') playItem(items[i], items, i); else playItem(H.v[i], H.v.slice(), i);
      }
    });
    $('playBtn').addEventListener('click', toggle); $('miniPlay').addEventListener('click', toggle);
    $('shield').addEventListener('click', function () {
      var now = Date.now();
      if (now - lastTap < 420) { clearTimeout(tapTO); tapTO = null; lastTap = 0; toggleFs(); return; }
      lastTap = now;
      if (fs) { clearTimeout(tapTO); tapTO = setTimeout(function () { tapTO = null; setFsChrome(!fsChrome); }, 420); }
      else { clearTimeout(tapTO); tapTO = setTimeout(function () { tapTO = null; toggle(); }, 420); }
    });
    $('cover').addEventListener('click', function () { if (fs) setFsChrome(!fsChrome); });
    $('fsBtn').addEventListener('click', function (e) { e.stopPropagation(); toggleFs(); });
    $('fsExit').addEventListener('click', function (e) { e.stopPropagation(); exitFs(false); });
    $('watch').addEventListener('click', function (e) {
      if (!fs || e.target.closest('#pbox') || e.target.closest('#fsExit') || e.target.closest('#fsBtn')) return;
      setFsChrome(true);
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && fs) { exitFs(false); e.preventDefault(); } }, true);
    $('backBtn').addEventListener('click', function () { seekBy(-10); });
    $('fwdBtn').addEventListener('click', function () { seekBy(10); });
    $('prevBtn').addEventListener('click', function () { step(-1); });
    $('nextBtn').addEventListener('click', function () { step(1); });
    $('closeBtn').addEventListener('click', closeVideo);
    $('perrNext').addEventListener('click', function () { step(1); });
    $('perrClose').addEventListener('click', closeVideo);
    $('miniUp').addEventListener('click', function () { try { window.scrollTo(0, 0); } catch (e) {} });
    $('seek').addEventListener('click', function (e) {
      if (!player || !ready) return;
      var r = this.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      try { var d = player.getDuration(); if (d > 0) player.seekTo(d * f, true); } catch (x) {}
    });
    // מקלדת פיזית (טלפון / בלוטות')
    document.addEventListener('keydown', function (e) {
      if (view !== 'kbd') { if (!locked && e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !playerFocus()) { openKbd(); typeKey(e.key); } return; }
      if (e.key === 'Enter') submitTyped(); else if (e.key === 'Backspace') { typed = typed.slice(0, -1); paintSbox(); }
      else if (e.key === 'Escape') closeKbd(); else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) typeKey(e.key);
    });
    function playerFocus() { return false; }

    if (sim) {
      feed(sim === 'fast' ? 62 : 0, 'sim'); locked = sim === 'fast'; kmh = sim === 'fast' ? 62 : 0; rawKmh = kmh;
      document.body.classList.toggle('locked', locked);
    }
    renderAll(); paintChip(); applyLock();
    var v = Q.get('v'), q = Q.get('q');
    if (q) { doSearch(q); }
    if (v) { playItem({ id: v, t: Q.get('t') || v, c: Q.get('c') || '', d: '' }); }
  }
  window.__yt = { state: function () { return { locked: locked, kmh: kmh, view: view, cur: cur && cur.id, pstate: pstate, status: status, n: items.length, err: lastErr, fs: fs, fsChrome: fsChrome, wantPlay: wantPlay }; }, feed: function (v) { feed(v, 'test'); }, lock: function () { return locked; } };
  init();
})();
