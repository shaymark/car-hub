/* 2.52 / 2.54: compact Home Front Command alert banner for the home and shelter screens.
   Not a replacement for the official alerts. */
(function () {
  'use strict';
  var DISCLAIMER = 'יש לפעול לפי הנחיות פיקוד העורף. המידע על המקלטים נאסף ממקורות פתוחים, עשוי להיות חלקי או לא מעודכן, והאפליקציה אינה אחראית לנכונותו.';
  var KEY = 'carhub.oref.dismissed.v1';
  var memory = [];

  var style = document.createElement('style');
  style.textContent =
    '.ch-alert{box-sizing:border-box;position:relative;flex:0 0 auto;width:100%;margin:0;padding:4px 10px 5px;' +
    'background:#a5121b;color:#fff;border:0;border-bottom:3px solid #ffd166;border-radius:0;font:600 13px/1.25 system-ui,sans-serif;' +
    'text-align:start;direction:rtl;overflow:hidden;box-shadow:none}' +
    '.ch-alert[hidden]{display:none!important}' +
    '.ch-alert .cha-head{display:flex;align-items:center;gap:8px;min-width:0}' +
    '.ch-alert .cha-main{flex:1;min-width:0}' +
    '.ch-alert .cha-title,.ch-alert .cha-text{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}' +
    '.ch-alert .cha-title{font-size:15px;font-weight:800;line-height:1.25}' +
    '.ch-alert .cha-text{font-size:13px;line-height:1.3}' +
    '.ch-alert .cha-actions{display:flex;align-items:center;gap:6px;flex:0 0 auto}' +
    '.ch-alert button{box-sizing:border-box;margin:0;min-height:36px;min-width:36px;padding:3px 10px;border:1px solid rgba(255,255,255,.85);' +
    'border-radius:8px;background:#7f0d14;color:#fff;font:700 13px/1.2 system-ui,sans-serif;cursor:pointer;white-space:nowrap;touch-action:manipulation}' +
    '.ch-alert .cha-close{width:40px;min-width:40px;padding:0;font-size:21px;line-height:1}' +
    '.ch-alert .cha-open{background:transparent}' +
    '.ch-alert .cha-details{box-sizing:border-box;max-height:min(110px,14vh);overflow-x:hidden;overflow-y:auto;touch-action:pan-y;' +
    'overscroll-behavior:contain;-webkit-overflow-scrolling:touch;margin-top:4px;padding:4px 6px;border-top:1px solid rgba(255,255,255,.45);' +
    'font-size:12px;font-weight:400;line-height:1.35;overflow-wrap:anywhere;white-space:normal}' +
    '.ch-alert .cha-details[hidden]{display:none!important}' +
    '.ch-alert .cha-details p{margin:0 0 4px}' +
    '.ch-alert .cha-disc{margin:3px 0 0;font-size:10px;font-weight:400;line-height:1.15;color:#fff}' +
    '@media(max-width:560px){' +
      '.ch-alert .cha-head{flex-wrap:wrap;gap:2px 6px}' +
      '.ch-alert .cha-main{flex:1 1 0}' +
      '.ch-alert .cha-actions{display:contents}' +
      '.ch-alert .cha-close{order:0}' +
      '.ch-alert .cha-toggle,.ch-alert .cha-open{order:2;min-height:28px;padding:1px 8px;font-size:12px}' +
      '' +
    '}' +
    '@media(orientation:landscape) and (max-height:500px){' +
      '.ch-alert{padding-top:2px;padding-bottom:3px;border-bottom-width:2px}' +
      '.ch-alert button{min-height:30px}' +
      '.ch-alert .cha-details{max-height:12vh}' +
      '.ch-alert .cha-disc{margin-top:1px;font-size:9px}' +
    '}';
  (document.head || document.documentElement).appendChild(style);

  function dismissed() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(v)) return v;
    } catch (e) {}
    return memory;
  }
  function isDismissed(id) { return memory.indexOf(id) >= 0 || dismissed().indexOf(id) >= 0; }
  function dismiss(id) {
    if (memory.indexOf(id) < 0) memory.push(id);
    memory = memory.slice(-50);
    try {
      var v = dismissed().filter(function (x) { return x !== id; });
      v.push(id);
      localStorage.setItem(KEY, JSON.stringify(v.slice(-50)));
    } catch (e) {}
  }
  function alertId(a) {
    if (a.id != null && String(a.id) !== '') return String(a.id);
    return JSON.stringify([a.cat || '', a.title || '', a.areas || []]);
  }
  function norm(s) {
    return String(s || '').replace(/״/g, '"').replace(/׳/g, "'").replace(/[–־-]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function matched(areas, locality) {
    var me = norm(locality);
    if (!me) return '';
    var vs = [me, me.replace('יפו', '').trim(), me.split(' ')[0]].filter(function (v) { return v.length >= 2; });
    for (var i = 0; i < areas.length; i++) {
      if (norm(areas[i]) === me) return areas[i];
    }
    for (var j = 0; j < areas.length; j++) {
      var z = norm(areas[j]);
      if (vs.some(function (v) { return z === v || z.indexOf(v + ' ') === 0 || z.indexOf(v + '(') === 0; })) return areas[j];
    }
    return '';
  }
  function node(tag, cls, text) {
    var e = document.createElement(tag);
    e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text, label) {
    var b = node('button', cls, text);
    b.type = 'button';
    if (label) { b.setAttribute('aria-label', label); b.title = label; }
    return b;
  }

  function create(root, opts) {
    opts = opts || {};
    root.classList.add('ch-alert');
    root.setAttribute('role', 'alert');
    root.innerHTML = '';
    var head = node('div', 'cha-head');
    var main = node('div', 'cha-main');
    var title = opts.title || node('b', '');
    var text = opts.text || node('span', '');
    title.className = 'cha-title';
    text.className = 'cha-text';
    main.appendChild(title); main.appendChild(text);

    var actions = node('div', 'cha-actions');
    var open = null;
    if (opts.home) {
      open = button('cha-open', 'למקלט הקרוב');
      open.addEventListener('click', function () { location.href = '/shelter/?alert=1'; });
      main.style.cursor = 'pointer';
      main.addEventListener('click', function () { location.href = '/shelter/?alert=1'; });
      actions.appendChild(open);
    }
    var toggle = button('cha-toggle', 'הצג הכל');
    toggle.setAttribute('aria-expanded', 'false');
    var close = button('cha-close', '✕', 'סגירת ההתרעה');
    actions.appendChild(toggle);
    actions.appendChild(close);
    head.appendChild(main); head.appendChild(actions);
    root.appendChild(head);

    var details = node('div', 'cha-details');
    details.hidden = true;
    var areaLine = node('p', 'cha-areas');
    var desc = node('p', 'cha-desc');
    details.appendChild(areaLine); details.appendChild(desc);
    root.appendChild(details);
    if (opts.home) root.appendChild(node('div', 'cha-disc', DISCLAIMER));

    var current = null, signature = '';
    function changed() { if (opts.onChange) opts.onChange(); }
    function setExpanded(on) {
      details.hidden = !on;
      toggle.setAttribute('aria-expanded', on ? 'true' : 'false');
      toggle.textContent = on ? 'הצג פחות' : 'הצג הכל';
      if (!on) details.scrollTop = 0;
      changed();
    }
    function hide() {
      root.hidden = true;
      root.classList.add('hidden');
      changed();
    }
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      setExpanded(details.hidden);
    });
    close.addEventListener('click', function (e) {
      e.stopPropagation();
      if (current != null) dismiss(current);
      setExpanded(false);
      signature = '';
      hide();
    });
    ['wheel', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'pointerdown', 'dblclick'].forEach(function (type) {
      root.addEventListener(type, function (e) { e.stopPropagation(); }, { passive: true });
    });

    return {
      update: function (st) {
        var a = st && st.enabled && st.alert && st.alert.active ? st.alert : null;
        if (!a) { current = null; signature = ''; hide(); return; }
        var id = alertId(a);
        if (isDismissed(id)) { current = id; hide(); return; }

        var areas = Array.isArray(a.areas) ? a.areas.map(String) : [];
        var locality = matched(areas, a.locality || a.matched || st.locality || '');
        if (!locality && a.locality) locality = String(a.locality);
        var sig = JSON.stringify([id, a.title, a.cat, a.desc, areas, locality]);
        if (current !== id) {
          current = id;
          details.hidden = true;
          details.scrollTop = 0;
          toggle.setAttribute('aria-expanded', 'false');
          toggle.textContent = 'הצג הכל';
        }
        root.hidden = false;
        root.classList.remove('hidden');
        root.setAttribute('data-alert-id', id);
        if (sig !== signature) {
          signature = sig;
          title.textContent = '🚨 התרעת פיקוד העורף';
          var type = String(a.title || (a.cat ? 'סוג התרעה ' + a.cat : 'התרעה'));
          var parts = [type];
          if (locality) parts.push(locality);
          if (areas.length > 1) parts.push('ועוד ' + (areas.length - 1) + ' יישובים');
          text.textContent = parts.join(' · ');
          text.title = text.textContent;
          var ordered = areas.slice();
          if (locality && ordered.indexOf(locality) > 0) {
            ordered.splice(ordered.indexOf(locality), 1);
            ordered.unshift(locality);
          }
          areaLine.textContent = ordered.length ? 'יישובים (' + ordered.length + '): ' + ordered.join(', ') : '';
          desc.textContent = (a.desc ? String(a.desc) + ' ' : '') + 'היכנסו למרחב המוגן הקרוב.';
        }
        changed();
      },
      details: details
    };
  }

  window.CarHubAlert = { create: create };
  if (document.getElementById('alertBanner')) return;
  if (!window.AACar || typeof AACar.orefState !== 'function') return;
  var home = null;
  function tick() {
    var st;
    try { st = JSON.parse(AACar.orefState() || '{}'); } catch (e) { return; }
    if (!home) {
      var el = document.createElement('div');
      el.id = 'shelterAlert';
      document.body.insertBefore(el, document.body.firstChild);
      home = create(el, { home: true });
    }
    home.update(st);
  }
  window.__aaOref = tick;
  setInterval(tick, 5000);
  tick();
})();
