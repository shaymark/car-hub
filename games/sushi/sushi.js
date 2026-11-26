/* BioBeat Car Hub – סושי על השולחן.
   כל נגיעה (onclick) אוכלת חתיכת סושי וחושפת את מפת השולחן.
   תמונה מותאמת נשמרת במכשיר בלבד (IndexedDB), ולא נשלחת לשום מקום. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LS_CLOTH = 'sushi-cloth', LS_DIFF = 'sushi-diff';
  var DIFFS = [
    { n: 8, label: 'קל · 8' },
    { n: 16, label: 'בינוני · 16' },
    { n: 24, label: 'קשה · 24' }
  ];
  var PATS = [
    { id: 'picnic', name: 'משבצות' },
    { id: 'seigaiha', name: 'גלים יפניים' },
    { id: 'wood', name: 'עץ' },
    { id: 'bamboo', name: 'במבוק' },
    { id: 'asanoha', name: 'עלה קנבוס' },
    { id: 'navy', name: 'כחול כהה' },
    { id: 'crimson', name: 'אדום יין' },
    { id: 'cream', name: 'קרם' },
    { id: 'forest', name: 'ירוק יער' }
  ];

  var clothId = localStorage.getItem(LS_CLOTH) || 'picnic';
  var diff = +localStorage.getItem(LS_DIFF) || 16;
  if (DIFFS.every(function (d) { return d.n !== diff; })) diff = 16;
  var customUrl = null, customBlob = null;
  var total = 0, left = 0, startedAt = 0, tick = null, won = false;
  var audioCtx = null;

  function svg(inner) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" width="100%" height="100%" aria-hidden="true">' + inner + '</svg>';
  }
  function sh(cx, cy, rx, ry) {
    return '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="rgba(0,0,0,.28)"/>';
  }
  function rice(cx, cy, rx, ry) {
    var g = sh(cx, cy + ry + 6, rx * .92, 5);
    g += '<ellipse cx="' + cx + '" cy="' + (cy + 3) + '" rx="' + rx + '" ry="' + ry + '" fill="#e2d3b0"/>';
    g += '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + rx + '" ry="' + ry + '" fill="#f7f1e4"/>';
    var i, a, x, y;
    for (i = 0; i < 8; i++) {
      a = i * 0.8;
      x = cx + Math.cos(a) * rx * 0.45;
      y = cy + Math.sin(a * 1.4) * ry * 0.4;
      g += '<ellipse cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" rx="5" ry="3" fill="#fff" opacity=".45"/>';
    }
    return g;
  }
  function fatLines(color) {
    return '<path d="M36 40 Q60 48 84 40" fill="none" stroke="' + color + '" stroke-width="1.6" stroke-linecap="round"/>' +
      '<path d="M40 47 Q60 53 80 47" fill="none" stroke="' + color + '" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>';
  }
  function nigiri(top, fat, name) {
    return { name: name, html: svg(
      rice(60, 62, 40, 20) +
      '<path d="M22 50 C28 30 92 30 98 50 C92 62 28 62 22 50Z" fill="' + top + '"/>' +
      fatLines(fat)
    ) };
  }
  function shrimp() {
    return { name: 'ניגירי שרימפס', html: svg(
      rice(60, 66, 38, 18) +
      '<path d="M24 52 C30 34 70 28 88 40 C100 48 104 62 92 66 C78 54 40 50 28 58 C24 60 22 56 24 52Z" fill="#f09070"/>' +
      '<path d="M28 50 C36 38 68 34 86 44" fill="none" stroke="#ffd0b8" stroke-width="2" stroke-linecap="round"/>' +
      '<path d="M92 66 C100 70 108 64 110 56 C106 60 100 62 96 60" fill="#e87858"/>' +
      '<path d="M50 44 C54 40 62 40 66 46" fill="none" stroke="#6a2a20" stroke-width="1.1" opacity=".5"/>'
    ) };
  }
  function tamago() {
    return { name: 'ניגירי טמאגו', html: svg(
      rice(60, 66, 38, 18) +
      '<rect x="26" y="34" width="68" height="32" rx="6" fill="#e8b83a"/>' +
      '<rect x="26" y="34" width="68" height="11" rx="6" fill="#ffe58a"/>' +
      '<rect x="26" y="42" width="68" height="8" fill="#f0c84a"/>' +
      '<rect x="26" y="55" width="68" height="11" rx="6" fill="#d4a020"/>' +
      '<path d="M26 46 H94" stroke="#fff3c0" stroke-width="1.4" opacity=".7"/>' +
      '<path d="M26 54 H94" stroke="#fff3c0" stroke-width="1.2" opacity=".5"/>' +
      '<rect x="54" y="32" width="12" height="38" rx="1.5" fill="#1a1a18"/>'
    ) };
  }
  function maki(center, name, extra) {
    return { name: name, html: svg(
      sh(60, 86, 28, 6) +
      '<circle cx="60" cy="52" r="32" fill="#1b1d16"/>' +
      '<circle cx="60" cy="52" r="27" fill="#f4eee0"/>' +
      '<circle cx="60" cy="52" r="11" fill="' + center + '"/>' +
      (extra || '') +
      '<circle cx="60" cy="52" r="32" fill="none" stroke="#0e100c" stroke-width="2.2"/>'
    ) };
  }
  function california() {
    return { name: 'רול קליפורניה', html: svg(
      sh(60, 88, 30, 6) +
      '<circle cx="60" cy="52" r="33" fill="#f3c9a0"/>' +
      '<circle cx="60" cy="52" r="33" fill="none" stroke="#d8a878" stroke-width="4"/>' +
      '<circle cx="60" cy="52" r="24" fill="#f4eee0"/>' +
      '<circle cx="52" cy="50" r="8" fill="#e06b8a"/>' +
      '<circle cx="66" cy="54" r="8" fill="#6db36a"/>' +
      '<circle cx="60" cy="44" r="5" fill="#f28b50"/>'
    ) };
  }
  function sashimi(c1, c2, name) {
    return { name: name, html: svg(
      sh(60, 86, 40, 7) +
      '<path d="M18 58 C24 36 70 30 96 48 C90 64 30 72 18 58Z" fill="' + c1 + '"/>' +
      '<path d="M22 64 C30 44 78 38 100 56 C92 72 32 78 22 64Z" fill="' + c2 + '" opacity=".95"/>' +
      '<path d="M28 46 Q58 54 86 44" fill="none" stroke="#fff" stroke-width="1.4" opacity=".35"/>' +
      '<path d="M34 58 Q62 64 90 56" fill="none" stroke="#fff" stroke-width="1.2" opacity=".3"/>' +
      '<ellipse cx="22" cy="70" rx="8" ry="5" fill="#3a7a3a" opacity=".85"/>'
    ) };
  }
  function gunkan() {
    var roe = '', i, a, r, x, y;
    for (i = 0; i < 14; i++) {
      a = i * 2.2;
      r = 8 + (i % 4) * 3.2;
      x = 60 + Math.cos(a) * r;
      y = 40 + Math.sin(a) * r * 0.7;
      roe += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5.2" fill="' + (i % 2 ? '#ff6a2a' : '#ff8a3a') + '" stroke="#c44018" stroke-width=".6"/>';
      roe += '<circle cx="' + (x - 1.4).toFixed(1) + '" cy="' + (y - 1.2).toFixed(1) + '" r="1.4" fill="#fff" opacity=".45"/>';
    }
    return { name: 'גונקן איקרה', html: svg(
      rice(60, 70, 28, 16) +
      '<rect x="30" y="36" width="60" height="38" rx="4" fill="#1b1d16"/>' +
      '<rect x="33" y="36" width="54" height="22" rx="2" fill="none"/>' +
      '<ellipse cx="60" cy="40" rx="26" ry="16" fill="#3a1208"/>' +
      roe
    ) };
  }
  function onigiri() {
    return { name: 'אוניגירי', html: svg(
      sh(60, 90, 32, 6) +
      '<path d="M60 14 C86 18 100 70 88 86 C78 96 42 96 32 86 C20 70 34 18 60 14Z" fill="#f7f1e4"/>' +
      '<path d="M60 18 C82 22 94 66 84 82 C76 90 44 90 36 82 C24 66 38 22 60 18Z" fill="#fff" opacity=".25"/>' +
      '<path d="M42 62 H78 V92 C78 96 42 96 42 92Z" fill="#1b1d16"/>' +
      '<circle cx="60" cy="48" r="6" fill="#1a1a18"/>'
    ) };
  }
  function unagi() {
    return { name: 'ניגירי אונגי', html: svg(
      rice(60, 66, 40, 20) +
      '<path d="M20 48 C28 30 92 30 100 48 C94 62 26 62 20 48Z" fill="#4a2a14"/>' +
      '<path d="M24 46 C32 34 88 34 96 46 C90 56 30 56 24 46Z" fill="#6b3a18"/>' +
      '<path d="M30 42 Q60 50 90 42" fill="none" stroke="#d4a020" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M34 50 Q60 56 86 50" fill="none" stroke="#d4a020" stroke-width="1.5" opacity=".8"/>'
    ) };
  }

  var MENU = [
    nigiri('#ff7a45', '#ffd0b8', 'ניגירי סלמון'),
    nigiri('#c4302b', '#f0a8a0', 'ניגירי טונה'),
    nigiri('#f2a0b4', '#ffe0e8', 'ניגירי טונה שומנונית'),
    shrimp(),
    tamago(),
    unagi(),
    maki('#c4302b', 'מאקי טונה'),
    maki('#6db36a', 'מאקי מלפפון'),
    maki('#f0c84a', 'מאקי ביצה', '<circle cx="60" cy="52" r="5" fill="#f7f1e4"/>'),
    california(),
    sashimi('#ff7a45', '#ff8d5c', 'סשימי סלמון'),
    sashimi('#b01e24', '#d03a36', 'סשימי טונה'),
    gunkan(),
    onigiri()
  ];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ':' + pad(s % 60);
  }
  function fmtHe(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    if (s < 1) return 'פחות משנייה';
    if (s < 60) return s + ' שניות';
    var m = Math.floor(s / 60), r = s % 60;
    if (!r) return m + ' דקות';
    return m + ':' + pad(r) + ' דקות';
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function applyCloth() {
    var el = $('cloth');
    el.className = '';
    el.style.backgroundImage = '';
    if (clothId === 'custom' && customUrl) {
      el.className = 'pat-custom';
      el.style.backgroundImage = 'url("' + customUrl + '")';
    } else {
      if (clothId === 'custom') clothId = 'picnic';
      el.className = 'pat-' + clothId;
    }
    highlightPat();
    $('clearBtn').classList.toggle('hidden', !customUrl);
    syncCustomTile();
  }

  function syncCustomTile() {
    var box = $('patterns');
    if (!box) return;
    var old = box.querySelector('.pbtn[data-id="custom"]');
    if (customUrl && !old) addPatBtn(box, 'custom', 'התמונה שלי', 'pat-custom', customUrl);
    else if (customUrl && old) {
      var sw = old.querySelector('.psw');
      if (sw) sw.style.backgroundImage = 'url("' + customUrl + '")';
    } else if (!customUrl && old && old.parentNode) old.parentNode.removeChild(old);
    highlightPat();
  }
  function highlightPat() {
    var btns = document.querySelectorAll('#patterns .pbtn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('sel', btns[i].dataset.id === clothId);
    }
  }

  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no idb')); return; }
      var req = indexedDB.open('sushi-table', 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbGet(key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var q = db.transaction('kv', 'readonly').objectStore('kv').get(key);
        q.onsuccess = function () { resolve(q.result || null); };
        q.onerror = function () { reject(q.error); };
      });
    });
  }
  function idbSet(key, val) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var q = db.transaction('kv', 'readwrite').objectStore('kv').put(val, key);
        q.onsuccess = function () { resolve(); };
        q.onerror = function () { reject(q.error); };
      });
    });
  }
  function idbDel(key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var q = db.transaction('kv', 'readwrite').objectStore('kv').delete(key);
        q.onsuccess = function () { resolve(); };
        q.onerror = function () { reject(q.error); };
      });
    });
  }

  function resizeImage(file, cb) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      var max = 1600, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      var scale = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#222';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (blob) {
        cb(blob || file);
      }, 'image/jpeg', 0.86);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      cb(file);
    };
    img.src = url;
  }

  function useCustomBlob(blob) {
    if (customUrl) URL.revokeObjectURL(customUrl);
    customBlob = blob;
    customUrl = URL.createObjectURL(blob);
    clothId = 'custom';
    localStorage.setItem(LS_CLOTH, 'custom');
    applyCloth();
  }

  function loadCustom() {
    return idbGet('customCloth').then(function (blob) {
      if (blob) useCustomBlob(blob);
    }).catch(function () { /* no idb – ignore */ });
  }

  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function eatSound() {
    var ctx = ensureAudio();
    if (!ctx) return;
    var t = ctx.currentTime, i, n = 2 * ctx.sampleRate * 0.09 | 0;
    var buf = ctx.createBuffer(1, n, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.8;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(bp); bp.connect(g); g.connect(ctx.destination);
    src.start(t);
    var osc = ctx.createOscillator();
    var g2 = ctx.createGain();
    osc.type = 'sine'; osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.1);
    g2.gain.setValueAtTime(0.2, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g2); g2.connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.12);
  }

  function crumbs(x, y) {
    var box = $('pieces');
    var i, s;
    for (i = 0; i < 6; i++) {
      s = document.createElement('span');
      s.className = 'crumb';
      s.style.left = x + 'px';
      s.style.top = y + 'px';
      s.style.background = i % 2 ? '#f7f1e4' : '#e07a4a';
      s.style.setProperty('--cx', rnd(-28, 28) + 'px');
      s.style.setProperty('--cy', rnd(-36, 10) + 'px');
      box.appendChild(s);
      (function (el) { setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 520); })(s);
    }
  }

  function paintHud() {
    $('count').textContent = (total - left) + ' מתוך ' + total;
    if (!startedAt) $('time').textContent = '0:00';
  }
  function startClock() {
    if (startedAt) return;
    startedAt = Date.now();
    tick = setInterval(function () {
      if (!won) $('time').textContent = fmt(Date.now() - startedAt);
    }, 200);
  }
  function stopClock() {
    if (tick) { clearInterval(tick); tick = null; }
  }

  function placePieces() {
    var box = $('pieces');
    box.innerHTML = '';
    var w = box.clientWidth, h = box.clientHeight;
    if (w < 40 || h < 40) return;
    var n = diff, size = Math.max(72, Math.min(w, h) * (n <= 8 ? 0.26 : n <= 16 ? 0.2 : 0.165));
    if (n >= 24) size = Math.max(64, size);
    var cols = Math.max(2, Math.round(Math.sqrt(n * (w / h))));
    var rows = Math.ceil(n / cols);
    while (cols * rows < n) cols++;
    var cellW = w / cols, cellH = h / rows;
    size = Math.min(size, cellW * 0.9, cellH * 0.9);
    size = Math.max(58, size);
    var cells = [], i, j, x, y, rot, el, item, tmp, maxJx, maxJy;
    for (i = 0; i < rows; i++) for (j = 0; j < cols; j++) cells.push([j, i]);
    for (i = cells.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = cells[i]; cells[i] = cells[j]; cells[j] = tmp;
    }
    for (i = 0; i < n; i++) {
      maxJx = Math.max(0, cellW - size - 8);
      maxJy = Math.max(0, cellH - size * 0.86 - 8);
      x = cells[i][0] * cellW + 4 + rnd(0, maxJx);
      y = cells[i][1] * cellH + 4 + rnd(0, maxJy);
      rot = rnd(-26, 26);
      item = pick(MENU);
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'piece';
      el.setAttribute('aria-label', item.name);
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.width = size + 'px';
      el.style.height = size * 0.86 + 'px';
      el.style.zIndex = String(10 + i);
      el.style.setProperty('--rot', rot.toFixed(1) + 'deg');
      el.innerHTML = '<span class="art">' + item.html + '</span>';
      el.onclick = onEat;
      box.appendChild(el);
    }
    total = n; left = n; won = false; startedAt = 0;
    stopClock();
    $('win').classList.add('hidden');
    paintHud();
    $('time').textContent = '0:00';
  }

  function onEat(ev) {
    var el = ev.currentTarget;
    if (!el || el.classList.contains('eaten') || won) return;
    ev.preventDefault();
    startClock();
    ensureAudio();
    eatSound();
    try { if (navigator.vibrate) navigator.vibrate(18); } catch (e) {}
    var r = el.getBoundingClientRect();
    var box = $('pieces').getBoundingClientRect();
    crumbs(r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top);
    el.classList.add('eaten');
    left--;
    paintHud();
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
    if (left <= 0) setTimeout(win, 420);
  }

  function win() {
    if (won) return;
    won = true;
    stopClock();
    var ms = Date.now() - startedAt;
    $('time').textContent = fmt(ms);
    $('winTime').textContent = fmtHe(ms);
    $('win').classList.remove('hidden');
  }

  function restart() {
    $('win').classList.add('hidden');
    placePieces();
  }

  function addPatBtn(box, id, name, className, bg) {
    var b = document.createElement('button'), sw, sp;
    b.type = 'button';
    b.className = 'pbtn';
    b.dataset.id = id;
    sw = document.createElement('div');
    sw.className = 'psw ' + className;
    if (bg) sw.style.backgroundImage = 'url("' + bg + '")';
    b.appendChild(sw);
    sp = document.createElement('span');
    sp.textContent = name;
    b.appendChild(sp);
    b.onclick = function () {
      clothId = id;
      localStorage.setItem(LS_CLOTH, id);
      applyCloth();
    };
    box.appendChild(b);
    return b;
  }
  function buildSettings() {
    var box = $('patterns'), i, p, b;
    box.innerHTML = '';
    for (i = 0; i < PATS.length; i++) {
      p = PATS[i];
      addPatBtn(box, p.id, p.name, 'pat-' + p.id, null);
    }
    if (customUrl) addPatBtn(box, 'custom', 'התמונה שלי', 'pat-custom', customUrl);
    var diffs = $('diffs');
    diffs.innerHTML = '';
    for (i = 0; i < DIFFS.length; i++) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn' + (DIFFS[i].n === diff ? ' sel' : '');
      b.dataset.n = String(DIFFS[i].n);
      b.textContent = DIFFS[i].label;
      b.onclick = (function (n) {
        return function () {
          diff = n;
          localStorage.setItem(LS_DIFF, String(n));
          var all = diffs.querySelectorAll('.btn');
          for (var k = 0; k < all.length; k++) all[k].classList.toggle('sel', +all[k].dataset.n === n);
        };
      })(DIFFS[i].n);
      diffs.appendChild(b);
    }
  }

  function openSettings() {
    document.documentElement.classList.add('set');
    document.body.classList.add('set');
    $('settings').classList.remove('hidden');
    $('stage').classList.add('hidden');
    $('win').classList.add('hidden');
    highlightPat();
    $('againTop').textContent = 'התחל';
    $('againTop').onclick = closeSettings;
  }
  function closeSettings() {
    document.documentElement.classList.remove('set');
    document.body.classList.remove('set');
    $('settings').classList.add('hidden');
    $('stage').classList.remove('hidden');
    applyCloth();
    $('againTop').textContent = 'שוב';
    $('againTop').onclick = restart;
    requestAnimationFrame(function () { requestAnimationFrame(restart); });
  }

  $('setBtn').onclick = openSettings;
  $('closeSet').onclick = closeSettings;
  $('againTop').onclick = restart;
  $('againWin').onclick = restart;
  $('pickBtn').onclick = function () { $('file').click(); };
  $('file').onchange = function () {
    var f = $('file').files && $('file').files[0];
    $('file').value = '';
    if (!f || !/^image\//.test(f.type) && !f.type) return;
    resizeImage(f, function (blob) {
      useCustomBlob(blob);
      idbSet('customCloth', blob).catch(function () { /* still used this session */ });
    });
  };
  $('clearBtn').onclick = function () {
    if (customUrl) URL.revokeObjectURL(customUrl);
    customUrl = null; customBlob = null;
    clothId = 'picnic';
    localStorage.setItem(LS_CLOTH, 'picnic');
    idbDel('customCloth').catch(function () {});
    applyCloth();
  };

  window.addEventListener('resize', function () {
    if (document.body.classList.contains('set') || won) return;
    if (left === total && !startedAt) placePieces();
  });

  buildSettings();
  applyCloth();
  loadCustom().then(function () {
    applyCloth();
    placePieces();
  }).catch(function () { placePieces(); });
  requestAnimationFrame(function () { requestAnimationFrame(placePieces); });
})();
