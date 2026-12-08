/* Car Hub – anonymous usage analytics (Mixpanel + optional GA4).
 *
 * Rules:
 *  - OFF unless a token/id is configured (analytics-config.js) AND the user agreed (first-run notice or settings).
 *    Before the choice nothing is sent (opt-in).
 *  - The only identifier is a random install UUID (native AACar.anId() in the app, localStorage on the web).
 *  - Allow-listed events and keys only; values must be short tokens (ids / paths / numbers). No emails, names,
 *    coordinates, addresses, searched text, phone numbers, query strings or element text are ever sent.
 *  - Mixpanel is called with ip=0 (no IP geolocation). GA4: gtag with ads/signals personalisation disabled.
 *  - Never throws, never blocks: everything is wrapped and asynchronous; offline events are queued and retried.
 * In the Android app, Mixpanel events go through the native queue (AACar.anTrack); GA4 (if configured) runs here.
 */
(function () {
  "use strict";
  if (window.CarHubAnalytics) return;
  var CFG = window.CARHUB_ANALYTICS_CONFIG || {};
  var MP = String(CFG.MP_TOKEN || ""), GA = String(CFG.GA_ID || ""), HOST = String(CFG.MP_HOST || "https://api.mixpanel.com");
  var EVENTS = { session_start: 1, session_end: 1, page_view: 1, page_time: 1, tile_click: 1, button_click: 1, consent_on: 1 };
  var REQ = { tile_click: "tile", button_click: "button", page_time: "duration_s", session_end: "duration_s" };
  var KEYS = { page: 1, tile: 1, button: 1, surface: 1, duration_s: 1, web_version: 1, from: 1 };
  var K_CONSENT = "carhub.analytics", K_ID = "carhub.installId", K_Q = "carhub.anQueue", K_LAST = "carhub.anLast";
  var MAXQ = 300, IDLE_MS = 30 * 60 * 1000;
  var B = window.AACar || null;
  function has(fn) { try { return !!(B && typeof B[fn] === "function"); } catch (e) { return false; } }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  var configured = !!(MP || GA);
  var surface = "web";
  if (B) { surface = "app"; try { if (typeof B.anSurface === "function") surface = String(B.anSurface()) === "phone" ? "phone" : "car"; } catch (e) {} }

  function safeStr(s) {
    return typeof s === "string" && /^[A-Za-z0-9_\-./:]{1,64}$/.test(s) && s.indexOf("@") < 0 && !/\d{7,}/.test(s) && !/-?\d{1,3}\.\d{4,}/.test(s);
  }
  function sanitize(p) {
    var o = {};
    for (var k in (p || {})) {
      if (!KEYS[k]) continue;
      var v = p[k];
      if (typeof v === "boolean") o[k] = v;
      else if (typeof v === "number") { if (isFinite(v) && v >= 0 && v < 1e9) o[k] = v; }
      else if (safeStr(v)) o[k] = v;
    }
    return o;
  }
  function page() { var p = location.pathname || "/"; return safeStr(p) ? p : "/"; }   // never the query / hash

  function consent() {
    var c = "";
    if (has("anConsent")) { try { c = String(B.anConsent() || ""); } catch (e) {} }
    if (!c) c = ls(K_CONSENT) || "";
    return c === "1" ? "1" : c === "0" ? "0" : "";
  }
  function uuid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    var a = new Uint8Array(16); try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 16; i++) a[i] = Math.random() * 256 | 0; }
    a[6] = a[6] & 15 | 64; a[8] = a[8] & 63 | 128;
    var h = Array.prototype.map.call(a, function (x) { return (x + 256).toString(16).slice(1); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  function installId() {
    if (has("anId")) { try { var n = String(B.anId() || ""); if (n) return n; } catch (e) {} }
    var id = ls(K_ID); if (!id) { id = uuid(); ls(K_ID, id); }
    return id;
  }
  function active() { return configured && consent() === "1"; }

  // ---------- GA4 (gtag) – loaded only with an id + consent ----------
  var gaLoaded = false;
  function loadGa() {
    if (gaLoaded || !GA || !active() || !/^G-[A-Z0-9]{4,15}$/.test(GA)) return;
    gaLoaded = true;
    try {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", GA, {
        client_id: installId(), send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
        page_location: location.origin + page(), page_title: "Car Hub"
      });
      var s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA);
      (document.head || document.documentElement).appendChild(s);
    } catch (e) {}
  }

  // ---------- Mixpanel (web queue; in the app → native queue) ----------
  function readQ() { try { return JSON.parse(ls(K_Q) || "[]") || []; } catch (e) { return []; } }
  function writeQ(q) { if (q.length > MAXQ) q = q.slice(q.length - MAXQ); ls(K_Q, JSON.stringify(q)); }
  var flushing = false, retryT = 0;
  function flush(beacon) {
    if (!MP || !active() || flushing) return;
    var q = readQ(); if (!q.length) return;
    var batch = q.slice(0, 50), body = "data=" + encodeURIComponent(JSON.stringify(batch)), url = HOST + "/track?ip=0";
    if (beacon && navigator.sendBeacon) {
      try { if (navigator.sendBeacon(url, new Blob([body], { type: "application/x-www-form-urlencoded" }))) writeQ(readQ().slice(batch.length)); } catch (e) {}
      return;
    }
    if (!window.fetch) return;
    flushing = true;
    fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body, keepalive: true })
      .then(function (r) { return r.ok ? r.text() : "0"; })
      .then(function (t) {
        flushing = false;
        if (String(t).trim() === "0") throw 0;
        writeQ(readQ().slice(batch.length));
        if (readQ().length) setTimeout(flush, 500);
      })
      .catch(function () { flushing = false; clearTimeout(retryT); retryT = setTimeout(flush, 60000); });
  }

  function track(event, props) {
    try {
      if (!active() || !EVENTS[event]) return false;
      var p = sanitize(props);
      var need = REQ[event]; if (need && p[need] === undefined) return false;   // e.g. a click whose name was unsafe
      if (!p.page) p.page = page();
      if (!p.surface) p.surface = surface;
      if (window.CARHUB_WEB_VERSION) p.web_version = String(window.CARHUB_WEB_VERSION);
      p = sanitize(p);
      if (GA && gaLoaded && window.gtag) { try { window.gtag("event", event, p); } catch (e) {} }
      if (!MP) return true;
      if (has("anTrack")) { try { B.anTrack(event, JSON.stringify(p)); } catch (e) {} return true; }
      var id = installId(), props2 = { token: MP, distinct_id: id, $device_id: id, time: Date.now(), $insert_id: uuid().replace(/-/g, "").slice(0, 16), mp_lib: "carhub-web" };
      for (var k in p) props2[k] = p[k];
      var q = readQ(); q.push({ event: event, properties: props2 }); writeQ(q);
      clearTimeout(retryT); retryT = setTimeout(flush, 1500);
      return true;
    } catch (e) { return false; }
  }

  function setConsent(on) {
    try {
      ls(K_CONSENT, on ? "1" : "0");
      if (has("anSetConsent")) B.anSetConsent(!!on);
      if (!on) { ls(K_Q, null); return; }
      if (has("anConfig")) B.anConfig(MP);
      loadGa();
      track("consent_on", {});
      startPage();
    } catch (e) {}
  }

  // ---------- automatic events ----------
  var pageStart = Date.now(), started = false;
  function startPage() {
    if (started || !active()) return;
    started = true; pageStart = Date.now();
    if (!B) {   // web visitors: session_start after 30 min idle (the app sends native car/phone sessions)
      var last = +(ls(K_LAST) || 0);
      if (!last || Date.now() - last > IDLE_MS) track("session_start", {});
      ls(K_LAST, String(Date.now()));
    }
    track("page_view", {});
  }
  function endPage() {
    if (!started) return;
    var d = Math.round((Date.now() - pageStart) / 1000);
    if (d > 0) track("page_time", { duration_s: Math.min(d, 43200) });
    if (!B) ls(K_LAST, String(Date.now()));
    pageStart = Date.now();
    flush(true);
  }
  function onClick(ev) {
    try {
      if (!active()) return;
      var t = ev.target && ev.target.closest ? ev.target.closest("[data-tile],button,a,[role=button]") : null;
      if (!t) return;
      var tile = t.getAttribute("data-tile");
      if (tile) { track("tile_click", { tile: tile }); return; }
      if (t.tagName === "A" && !t.id) return;
      // Static element ids / data-an only. Never element text and never on-screen keyboard keys (data-k), which
      // would let typed searches be reconstructed.
      if (t.closest && t.closest(".krow,[data-no-an]")) return;
      var name = t.getAttribute("data-an") || t.id || "";
      if (name && safeStr(name)) track("button_click", { button: name });   // never element text
    } catch (e) {}
  }

  // ---------- first-run notice ----------
  function notice() {
    if (!configured || consent() || document.getElementById("anNotice")) return;
    if (page() !== "/" && page() !== "/index.html" && page() !== "/settings/") return;
    var d = document.createElement("div");
    d.id = "anNotice"; d.setAttribute("role", "dialog"); d.setAttribute("dir", "rtl"); d.setAttribute("aria-label", "סטטיסטיקות שימוש");
    d.style.cssText = "position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);font-family:inherit";
    d.innerHTML = '<div style="background:#1e2330;color:#fff;max-width:560px;margin:16px;padding:22px 24px;border-radius:18px;box-shadow:0 10px 40px rgba(0,0,0,.5);line-height:1.5">' +
      '<div style="font-size:22px;font-weight:700;margin-bottom:8px">📊 עזרה לשיפור Car Hub</div>' +
      '<div style="font-size:16px;opacity:.92">אפשר לשלוח לנו <b>סטטיסטיקות שימוש אנונימיות</b>: אילו מסכים וכפתורים נפתחו, כמה זמן נמשך השימוש, גרסת האפליקציה וסוג הגלישה (רכב/טלפון). ' +
      'המידע משויך רק למזהה אקראי של ההתקנה — <b>בלי</b> שם, אימייל, מיקום, יעדי ניווט, חיפושים או מספר טלפון. ' +
      'המידע נשמר אצל <bdi>Mixpanel</bdi>' + (GA ? ' ואצל <bdi>Google Analytics</bdi>' : '') + '. אפשר לשנות בכל רגע בהגדרות. <a href="/privacy/#analytics" style="color:#8ab4ff">מדיניות הפרטיות</a></div>' +
      '<div style="display:flex;gap:12px;margin-top:18px">' +
      '<button id="anYes" style="flex:1;font-size:18px;padding:12px;border:0;border-radius:12px;background:#2f7cf6;color:#fff;font-weight:700">אישור</button>' +
      '<button id="anNo" style="flex:1;font-size:18px;padding:12px;border:0;border-radius:12px;background:#3a4152;color:#fff">לא, תודה</button></div></div>';
    (document.body || document.documentElement).appendChild(d);
    document.getElementById("anYes").onclick = function (e) { e.stopPropagation(); d.remove(); setConsent(true); };
    document.getElementById("anNo").onclick = function (e) { e.stopPropagation(); d.remove(); setConsent(false); };
  }

  window.CarHubAnalytics = {
    track: track, setConsent: setConsent, consent: consent, configured: function () { return configured; },
    enabled: active, installId: installId, flush: flush, _sanitize: sanitize, _queue: readQ
  };

  try {
    if (!configured) return;   // nothing at all without a token / id
    if (has("anConfig") && consent() === "1") { try { B.anConfig(MP); } catch (e) {} }
    loadGa();
    document.addEventListener("click", onClick, true);
    window.addEventListener("pagehide", endPage);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") endPage(); else if (started) { pageStart = Date.now(); flush(); } });
    window.addEventListener("online", function () { flush(); });
    var go = function () { startPage(); notice(); flush(); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
  } catch (e) {}
})();
