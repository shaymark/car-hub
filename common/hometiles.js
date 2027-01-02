/* משבצות המסך הראשי (Car Hub): אילו אייקונים מוצגים בבית.
   ברירת מחדל: הכול מוצג. נשמר ב-localStorage (מפתח carhub.homeTiles) כמערך מזהים מוסתרים,
   כך שמשבצת חדשה שתתווסף בעתיד תופיע אוטומטית. משבצת «הגדרות» לעולם לא ניתנת להסתרה.
   API:  CarHubHomeTiles.catalog          -> [{id, ic, name, locked?}, ...] לפי סדר המסך
         CarHubHomeTiles.hidden()         -> מערך המזהים המוסתרים
         CarHubHomeTiles.isHidden(id)     -> true אם הוסתרה (הגדרות תמיד false)
         CarHubHomeTiles.setHidden(id,b)  -> מסתיר/מציג ומודיע לכל הדפים הפתוחים
         CarHubHomeTiles.showAll()        -> מציג הכול
         CarHubHomeTiles.apply(root?)     -> מוסיף/מסיר .hid על [data-tile]
         CarHubHomeTiles.onChange(fn)     -> fn(hidden[]) בכל שינוי (גם בסקירה כל שנייה)
   v2.25: «תפילת הדרך» ו«פרשת השבוע» עברו לתוך התיקייה «יהדות» (id: judaism). מיגרציה: מזהים לא מוכרים (כולל tefila/parsha הישנים) נמחקים מהאחסון
   פעם אחת; אם שניהם היו מוסתרים — התיקייה «יהדות» מוסתרת (הסתרת התיקייה מסתירה את כל הריבועים שבתוכה).
   מסך הרכב ומסך הטלפון חולקים אחסון; הסנכרון כמו ב-speedlock (BroadcastChannel + storage). */
(function () {
  'use strict';
  if (window.CarHubHomeTiles) return;
  var KEY = 'carhub.homeTiles', CH = 'carhub-hometiles', SETTINGS_ID = 'settings';
  var CATALOG = [
    { id: 'poi', ic: '🧭', name: 'נקודות עניין' },
    { id: 'weather', ic: '🌤️', name: 'מזג אוויר' },
    { id: 'food', ic: '🍽️', name: 'אוכל בדרך' },
    { id: 'shelter', ic: '🛡️', name: 'המקלט הקרוב' },
    { id: 'speedcam', ic: '📷', name: 'מצלמות מהירות' },
    { id: 'money', ic: '💰', name: 'כמה חסכת' },
    { id: 'recognize', ic: '📻', name: 'מה מתנגן?' },
    { id: 'karaoke', ic: '🎤', name: 'קריוקי' },
    { id: 'viz', ic: '🌈', name: 'ויזואלייזר' },
    { id: 'virtualwindow', ic: '🪟', name: 'חלון וירטואלי' },
    { id: 'media', ic: '📀', name: 'מהטלפון' },
    { id: 'phone', ic: '📞', name: 'חיוג מהיר' },
    { id: 'youtube', ic: '▶️', name: 'YouTube' },
    { id: 'iptv', ic: '📺', name: 'IPTV' },
    { id: 'browser', ic: '🌐', name: 'דפדפן' },
    { id: 'mirror', ic: '🪞', name: 'שיקוף מסך' },
    { id: 'spy', ic: '🕶️', name: 'גאדג\'טים של סוכן' },
    { id: 'road', ic: '🛣️', name: 'כביש ללא קצה' },
    { id: 'disttimer', ic: '📏', name: 'טיימר מרחק' },
    { id: 'parking', ic: '🅿️', name: 'תזכורת חנייה' },
    { id: 'tenkm', ic: '⏱️', name: 'שעון 10 ק"מ' },
    { id: 'memory', ic: '🃏', name: 'זיכרון' },
    { id: '2048', ic: '🔢', name: '2048' },
    { id: 'sushi', ic: '🍣', name: 'סושי על השולחן' },
    { id: 'judaism', ic: '🕍', name: 'יהדות' },
    { id: 'settings', ic: '⚙️', name: 'הגדרות', locked: true }
  ];
  var KNOWN = {}; CATALOG.forEach(function (c) { KNOWN[c.id] = 1; });
  var RETIRED_GROUP = { judaism: ['tefila', 'parsha'] };   // ריבועים שעברו לתיקייה
  var listeners = [], last = '', mem = null, bc = null;

  function norm(arr) {
    var out = [], seen = {};
    (Array.isArray(arr) ? arr : []).forEach(function (id) {
      id = String(id == null ? '' : id);
      if (!id || id === SETTINGS_ID || seen[id] || !KNOWN[id]) return;
      seen[id] = 1;
      out.push(id);
    });
    return out;
  }
  var memOrder = null;
  function defaults() { return CATALOG.map(function (c) { return c.id; }); }
  function normOrder(arr) {
    var out = [], seen = Object.create(null);
    (Array.isArray(arr) ? arr : []).forEach(function (id) {
      if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(KNOWN, id) || seen[id]) return;
      seen[id] = 1; out.push(id);
    });
    CATALOG.forEach(function (c) {
      if (!seen[c.id]) { seen[c.id] = 1; out.push(c.id); }
    });
    return out;
  }
  function state() {
    try {
      var v = localStorage.getItem(KEY);
      if (!v) return { h: mem ? norm(mem) : [], order: memOrder ? normOrder(memOrder) : null };
      var j = JSON.parse(v);
      if (Array.isArray(j)) return { h: norm(j), order: null };
      if (j && Array.isArray(j.h)) return { h: norm(j.h), order: Array.isArray(j.order) ? normOrder(j.order) : null };
      return { h: [], order: null };
    } catch (e) { return { h: mem ? norm(mem) : [], order: memOrder ? normOrder(memOrder) : null }; }
  }
  function keyOf(arr) { return norm(arr).slice().sort().join('\n') + '|' + JSON.stringify(state().order); }
  function read() { return state().h; }
  function order() { return state().order || defaults(); }
  function save(arr, custom) {
    var h = norm(arr);
    mem = h;
    memOrder = custom ? normOrder(custom) : null;
    try { localStorage.setItem(KEY, JSON.stringify(memOrder ? { h: h, order: memOrder } : h)); } catch (e) {}
    try { if (bc) bc.postMessage(h); } catch (e) {}
    check();
  }
  function write(arr) { save(arr, state().order); }
  function fire(h) { listeners.slice().forEach(function (f) { try { f(h); } catch (e) {} }); }
  function check() {
    var h = read(), k = keyOf(h);
    if (k !== last) { last = k; fire(h); }
  }
  // מיגרציה חד־פעמית של v2.24 -> v2.25 (תפילת הדרך + פרשת השבוע -> יהדות)
  function migrate() {
    try {
      var v = localStorage.getItem(KEY); if (!v) return;
      var j = JSON.parse(v), raw = Array.isArray(j) ? j : (j && Array.isArray(j.h) ? j.h : null);
      if (!raw) return;
      var out = norm(raw);
      Object.keys(RETIRED_GROUP).forEach(function (g) {
        var all = RETIRED_GROUP[g].every(function (id) { return raw.indexOf(id) >= 0; });
        if (all && out.indexOf(g) < 0) out.push(g);
      });
      if (JSON.stringify(out) !== JSON.stringify(raw)) {
        mem = out;
        var next = j && !Array.isArray(j) && Array.isArray(j.order) ? { h: out, order: j.order } : out;
        localStorage.setItem(KEY, JSON.stringify(next));
      }
    } catch (e) {}
  }
  migrate();
  last = keyOf(read());
  try { if (window.BroadcastChannel) { bc = new BroadcastChannel(CH); bc.onmessage = check; } } catch (e) {}
  window.addEventListener('storage', function (e) { if (!e || e.key === KEY || e.key === null) check(); });
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setInterval(check, 1000);

  window.CarHubHomeTiles = {
    SETTINGS_ID: SETTINGS_ID,
    catalog: CATALOG,
    hidden: function () { return read(); },
    isHidden: function (id) { return id !== SETTINGS_ID && read().indexOf(id) >= 0; },
    setHidden: function (id, hide) {
      if (!id || id === SETTINGS_ID) return;
      var h = read(), i = h.indexOf(id);
      if (hide && i < 0) h.push(id);
      else if (!hide && i >= 0) h.splice(i, 1);
      else return;
      write(h);
    },
    showAll: function () { write([]); },
    order: function () { return order(); },
    customOrder: function () { return !!state().order; },
    setOrder: function (arr) {
      if (!Array.isArray(arr)) return;
      var n = normOrder(arr), cur = state();
      if (cur.order && cur.order.join('\n') === n.join('\n')) return;
      if (!cur.order && defaults().join('\n') === n.join('\n')) return;
      save(cur.h, n);
    },
    resetOrder: function () { save(read(), null); },
    apply: function (root) {
      root = root || document;
      root.querySelectorAll('[data-tile]').forEach(function (el) {
        var id = el.getAttribute('data-tile');
        el.classList.toggle('hid', !!(id && id !== SETTINGS_ID && window.CarHubHomeTiles.isHidden(id)));
      });
      var grid = root.querySelector ? root.querySelector('body.home > main.grid') : null;
      if (!grid && root.matches && root.matches('main.grid')) grid = root;
      if (grid) {
        var tiles = Array.prototype.filter.call(grid.children, function (el) { return el.hasAttribute('data-tile'); });
        var idx = Object.create(null);
        order().forEach(function (id, i) { idx[id] = i; });
        var sorted = tiles.map(function (el, i) {
          var id = el.getAttribute('data-tile');
          return { el: el, rank: Object.prototype.hasOwnProperty.call(idx, id) ? idx[id] : CATALOG.length, i: i };
        }).sort(function (a, b) { return a.rank - b.rank || a.i - b.i; });
        if (sorted.some(function (x, i) { return x.el !== tiles[i]; })) {
          var active = document.activeElement;
          sorted.forEach(function (x) { grid.appendChild(x.el); });
          if (active && grid.contains(active) && active !== document.activeElement) {
            try { active.focus({ preventScroll: true }); } catch (e) {}
          }
        }
      }
    },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };
})();
