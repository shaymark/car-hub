/* Car Hub – IPTV: נגן שידורים חיים פתוחים (HLS) עם קטגוריות, מועדפים, מסך מלא ונעילת נסיעה */
(function () {
  'use strict';
  var LOCK_KMH = 30, UNLOCK_KMH = 25, UNLOCK_HOLD_MS = 6000, FRESH_MS = 10000;
  var SL = window.CarHubSpeedLock || { enabled: function () { return true; }, onChange: function () {} };
  var CATS = window.CARHUB_IPTV_CATEGORIES || [];
  var CHANNELS = window.CARHUB_IPTV_CHANNELS || [];
  var $ = function (id) { return document.getElementById(id); };
  var Q = new URLSearchParams(location.search);
  var sim = Q.get('sim'); if (sim && !/^(stop|fast)$/.test(sim)) sim = 'stop';

  var LS = 'bb_iptv_v1';
  var S = (function () {
    try {
      var o = JSON.parse(localStorage.getItem(LS) || '{}');
      return { cat: o.cat || 'israel', lastId: o.lastId || '', favs: Array.isArray(o.favs) ? o.favs : [] };
    } catch (e) { return { cat: 'israel', lastId: '', favs: [] }; }
  })();
  function saveS() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var vid = $('vid');
  var hls = null, cur = null, retries = 0, fsOn = false, hudTimer = null;
  var locked = false, belowSince = null;

  function isFav(id) { return S.favs.indexOf(id) !== -1; }
  function toggleFav(id) {
    if (!id) return;
    var i = S.favs.indexOf(id);
    if (i === -1) S.favs.push(id); else S.favs.splice(i, 1);
    saveS();
    renderCats();
    renderList();
    syncFavBtn();
  }
  function byId(id) {
    for (var i = 0; i < CHANNELS.length; i++) if (CHANNELS[i].id === id) return CHANNELS[i];
    return null;
  }
  function listForCat(catId) {
    if (catId === 'fav') return CHANNELS.filter(function (c) { return isFav(c.id); });
    return CHANNELS.filter(function (c) { return c.cat === catId; });
  }

  // ---------- offline banner ----------
  function syncOffline() { $('offNote').classList.toggle('hidden', navigator.onLine !== false); }
  window.addEventListener('online', syncOffline);
  window.addEventListener('offline', syncOffline);
  syncOffline();

  // ---------- speed lock (exact same convention as /youtube/) ----------
  var kmh = null, rawKmh = null, lastFresh = 0, lastTime = null, prevFix = null, lastNative = 0;
  function hav(a1, o1, a2, o2) {
    var R = 6371000, r = Math.PI / 180, dA = (a2 - a1) * r, dO = (o2 - o1) * r;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function feed(v) {
    v = Math.max(0, Math.min(250, v)); if (v < 2) v = 0;
    rawKmh = v;
    kmh = kmh == null ? v : (v >= (kmh || 0) ? v * 0.7 + kmh * 0.3 : v * 0.45 + kmh * 0.55);
    lastFresh = Date.now();
    evalLock();
  }
  function onFix(f, from) {
    if (!f || !isFinite(+f.lat) || !isFinite(+f.lon) || sim) return;
    if (from === 'browser' && Date.now() - lastNative < 5000) return;
    if (from === 'car' || from === 'phone') lastNative = Date.now();
    if (f.stale || (f.time && f.time === lastTime)) return;
    lastTime = f.time || null;
    var now = Date.now(), v = null;
    if (f.speed != null && isFinite(+f.speed) && +f.speed >= 0) v = +f.speed * 3.6;
    else if (prevFix && (+f.acc || 0) < 60) {
      var dt = (now - prevFix.t) / 1000;
      if (dt >= 0.8 && dt < 15) v = hav(prevFix.lat, prevFix.lon, +f.lat, +f.lon) / dt * 3.6;
    }
    prevFix = { lat: +f.lat, lon: +f.lon, t: now };
    if (v != null) feed(v);
  }
  window.__aaLoc = function (f) { onFix(f, f && f.src === 'car' ? 'car' : 'phone'); };
  window.addEventListener('carlocation', function (e) { if (e.detail) window.__aaLoc(e.detail); });
  if (window.__carLocation) window.__aaLoc(window.__carLocation);
  setTimeout(function () {
    if (Date.now() - lastNative > 3000 && !sim && navigator.geolocation) {
      try {
        navigator.geolocation.watchPosition(function (p) {
          onFix({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed, time: p.timestamp }, 'browser');
        }, function () {}, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
      } catch (e) {}
    }
  }, 1500);

  function fresh() { return sim || Date.now() - lastFresh < FRESH_MS; }
  function setChip(cls, t) {
    if (!SL.enabled()) t += ' · 🔓 ללא נעילה';
    var c = $('spd');
    if (c.className !== 'chip ' + cls) c.className = 'chip ' + cls;
    if (c.textContent !== t) c.textContent = t;
  }
  function paintChip() {
    if (sim) { setChip('sim', 'הדגמה · ' + Math.round(sim === 'fast' ? 62 : 0) + ' קמ"ש'); return; }
    if (kmh == null) { setChip('', 'מהירות לא ידועה'); return; }
    if (!fresh()) { setChip(locked ? 'lock' : '', locked ? 'נעול · אין אות GPS' : 'אין אות GPS'); return; }
    setChip(locked ? 'lock' : 'ok', Math.round(kmh) + ' קמ"ש' + (locked ? ' · נעול' : ''));
  }
  function applyLock() {
    document.body.classList.toggle('locked', locked);
    if (locked && fsOn) setFs(false, 'lock');
    $('cover').classList.toggle('hidden', !(locked && cur));
    $('lockMsg').classList.toggle('hidden', !(locked && !cur));
    $('shell').classList.toggle('hidden', locked && !cur);
  }
  function evalLock() {
    if (!SL.enabled()) { if (locked) { locked = false; belowSince = null; applyLock(); } paintChip(); return; }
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
  function simSync() {
    var want = sim === 'fast' && SL.enabled();
    if (want !== locked) { locked = want; applyLock(); }
    paintChip();
  }
  setInterval(function () { if (!sim) evalLock(); else simSync(); }, 1000);
  SL.onChange(function () { if (!sim) evalLock(); else simSync(); });
  if (sim) simSync(); else paintChip();

  // ---------- rendering ----------
  function renderCats() {
    var html = CATS.map(function (c) {
      var count = listForCat(c.id).length;
      var on = S.cat === c.id;
      return '<button class="catbtn' + (on ? ' on' : '') + '" type="button" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-cat="' + esc(c.id) + '">' +
        '<span>' + c.ic + '</span><span>' + esc(c.name) + '</span>' +
        (c.id === 'fav' && count ? '<small>(' + count + ')</small>' : '') +
      '</button>';
    }).join('');
    $('cats').innerHTML = html;
  }

  function renderList() {
    var items = listForCat(S.cat);
    if (!items.length) {
      $('chList').innerHTML = '<div class="emptyfav">עדיין אין ערוצים במועדפים.<br>לחץ על ☆ ליד כל ערוץ כדי לשמור אותו כאן.</div>';
      return;
    }
    $('chList').innerHTML = items.map(function (ch) {
      var isNow = cur && cur.id === ch.id;
      var fav = isFav(ch.id);
      return '<div class="chitem' + (isNow ? ' now' : '') + '" role="button" tabindex="0" data-ch="' + esc(ch.id) + '">' +
        '<div class="chbadge" style="background:' + esc(ch.color || '#2563eb') + '">' + esc(ch.badge || 'TV') + '</div>' +
        '<div class="chinfo"><b>' + esc(ch.name) + '</b><span>' + esc(ch.desc || '') + '</span></div>' +
        '<button class="chstar' + (fav ? ' on' : '') + '" type="button" data-fav="' + esc(ch.id) + '" aria-label="מועדף">' + (fav ? '★' : '☆') + '</button>' +
      '</div>';
    }).join('');
  }

  function syncFavBtn() {
    var btn = $('favBtn');
    if (!cur) { btn.textContent = '☆'; btn.classList.remove('star-on'); return; }
    var on = isFav(cur.id);
    btn.textContent = on ? '★' : '☆';
    btn.classList.toggle('star-on', on);
  }

  function syncPlayBtn() {
    $('playBtn').textContent = (!vid.paused && !vid.ended) ? '⏸' : '▶';
    $('muteBtn').textContent = vid.muted ? '🔇' : '🔊';
  }

  function syncResumeBtn() {
    var last = S.lastId ? byId(S.lastId) : null;
    var b = $('resumeBtn');
    if (last && !cur) {
      b.textContent = '▶ המשך לצפות: ' + last.name;
      b.classList.remove('hidden');
    } else {
      b.classList.add('hidden');
    }
  }

  // ---------- playback ----------
  function destroyHls() {
    if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
  }
  function showState(st, msg) {
    $('idleBox').classList.toggle('hidden', st !== 'idle');
    $('pload').classList.toggle('hidden', st !== 'loading');
    $('perr').classList.toggle('hidden', st !== 'error');
    if (st === 'loading' && msg) $('ploadTxt').textContent = msg;
    if (st === 'error' && msg) $('perrTxt').textContent = msg;
  }

  function playChannel(ch) {
    if (!ch) return;
    cur = ch;
    retries = 0;
    S.lastId = ch.id;
    saveS();
    $('wTitle').textContent = ch.name;
    $('wDesc').textContent = ch.desc || '';
    $('nowPillTxt').textContent = ch.name;
    $('nowPill').classList.remove('hidden');
    $('fsName').textContent = '🔴 ' + ch.name;
    syncFavBtn();
    renderList();
    applyLock();
    showState('loading', 'טוען את ' + ch.name + '…');
    startStream(ch);
  }

  function startStream(ch) {
    destroyHls();
    try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) {}
    var url = ch.url;

    if (window.Hls && window.Hls.isSupported()) {
      hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        manifestLoadingTimeOut: 12000,
        levelLoadingTimeOut: 12000,
        fragLoadingTimeOut: 15000
      });
      hls.loadSource(url);
      hls.attachMedia(vid);
      hls.on(window.Hls.Events.MANIFEST_PARSED, function () {
        var p = vid.play();
        if (p && p.catch) p.catch(function () {
          vid.muted = true;
          syncPlayBtn();
          vid.play().catch(function () {});
        });
      });
      hls.on(window.Hls.Events.ERROR, function (_ev, data) {
        if (!data || !data.fatal) return;
        if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR && retries < 2) {
          retries++;
          hls.startLoad();
          return;
        }
        if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && retries < 2) {
          retries++;
          hls.recoverMediaError();
          return;
        }
        destroyHls();
        showState('error', 'לא ניתן לטעון את ' + ch.name);
      });
    } else if (vid.canPlayType('application/vnd.apple.mpegurl')) {
      vid.src = url;
      vid.play().catch(function () {});
    } else {
      showState('error', 'הדפדפן לא תומך בשידורי HLS');
    }
  }

  vid.addEventListener('playing', function () { showState('playing'); syncPlayBtn(); });
  vid.addEventListener('waiting', function () { if (cur) showState('loading', 'טוען…'); });
  vid.addEventListener('pause', syncPlayBtn);
  vid.addEventListener('volumechange', syncPlayBtn);
  vid.addEventListener('error', function () { if (cur && !hls) showState('error', 'לא ניתן לטעון את ' + cur.name); });

  function stepChannel(dir) {
    var list = listForCat(S.cat);
    if (!list.length) list = CHANNELS;
    if (!list.length) return;
    var idx = -1;
    if (cur) for (var i = 0; i < list.length; i++) if (list[i].id === cur.id) { idx = i; break; }
    var next = list[(idx + dir + list.length) % list.length];
    playChannel(next);
  }

  // ---------- fullscreen (CarHubFS + in-page) ----------
  function showHud() {
    if (!fsOn) return;
    var h = $('fsHud');
    h.classList.remove('hidden', 'fade');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(function () { if (fsOn) h.classList.add('fade'); }, 3500);
  }
  function setFs(on, src) {
    if (on && locked) return;
    fsOn = !!on;
    document.body.classList.toggle('fs', fsOn);
    $('fsHud').classList.toggle('hidden', !fsOn);
    if (fsOn) showHud();
    if (src !== 'native' && window.CarHubFS) {
      try { window.CarHubFS.request(fsOn); } catch (e) {}
    }
  }
  if (window.CarHubFS && typeof window.CarHubFS.register === 'function') {
    window.CarHubFS.register({
      enter: function (src) { setFs(true, src || 'native'); },
      exit: function (src) { setFs(false, src || 'native'); }
    });
  }

  // ---------- events ----------
  $('homeBtn').addEventListener('click', function () {
    if (fsOn) { setFs(false); return; }
    location.href = '/';
  });
  $('cats').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]');
    if (!b) return;
    S.cat = b.getAttribute('data-cat');
    saveS();
    renderCats();
    renderList();
  });
  $('chList').addEventListener('click', function (e) {
    var star = e.target.closest('[data-fav]');
    if (star) { e.stopPropagation(); toggleFav(star.getAttribute('data-fav')); return; }
    var row = e.target.closest('[data-ch]');
    if (!row) return;
    var ch = byId(row.getAttribute('data-ch'));
    if (ch) playChannel(ch);
  });
  $('resumeBtn').addEventListener('click', function () {
    var ch = byId(S.lastId);
    if (ch) {
      if (S.cat !== 'fav' && ch.cat !== S.cat) { S.cat = ch.cat; renderCats(); }
      playChannel(ch);
    }
  });
  $('prevBtn').addEventListener('click', function () { stepChannel(-1); });
  $('nextBtn').addEventListener('click', function () { stepChannel(1); });
  $('playBtn').addEventListener('click', function () {
    if (!cur) {
      var list = listForCat(S.cat);
      if (list.length) playChannel(list[0]);
      return;
    }
    if (vid.paused) vid.play().catch(function () {}); else vid.pause();
  });
  $('muteBtn').addEventListener('click', function () { vid.muted = !vid.muted; syncPlayBtn(); });
  $('favBtn').addEventListener('click', function () { if (cur) toggleFav(cur.id); });
  $('fsBtn').addEventListener('click', function () { setFs(!fsOn); });
  $('fsExit').addEventListener('click', function () { setFs(false); });
  $('fsPrev').addEventListener('click', function (e) { e.stopPropagation(); stepChannel(-1); showHud(); });
  $('fsNext').addEventListener('click', function (e) { e.stopPropagation(); stepChannel(1); showHud(); });
  $('pbox').addEventListener('click', function () { if (fsOn) showHud(); });
  $('retryBtn').addEventListener('click', function () { if (cur) playChannel(cur); });
  $('errNextBtn').addEventListener('click', function () { stepChannel(1); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && fsOn) setFs(false);
  });

  // ---------- init ----------
  if (!CATS.some(function (c) { return c.id === S.cat; })) S.cat = 'israel';
  renderCats();
  renderList();
  syncResumeBtn();
  syncPlayBtn();

  var qCh = Q.get('ch');
  if (qCh) {
    var target = byId(qCh);
    if (target) {
      S.cat = target.cat;
      renderCats();
      playChannel(target);
    }
  }
})();
