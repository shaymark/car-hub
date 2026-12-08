/* Car Hub – anonymous APK download count (download page only).
 * On a click on an APK link, sends ONE Mixpanel event "apk_download" (EU host, ip=0 → no IP geolocation).
 *  - No cookies, no stored id: a fresh random distinct_id per event, no $device_id → events can't be linked to
 *    each other or to a person, and it is independent of the in-app analytics consent.
 *  - Coarse properties only: app_version (from the versioned APK file name on the page), page path, referrer domain.
 *  - navigator.sendBeacon (fetch keepalive as fallback); never blocks, delays or cancels the download; errors ignored.
 *  - Fully inert while MP_TOKEN (common/analytics-config.js) is empty.
 */
(function () {
  "use strict";
  var CFG = window.CARHUB_ANALYTICS_CONFIG || {};
  var MP = String(CFG.MP_TOKEN || ""), HOST = String(CFG.MP_HOST || "https://api-eu.mixpanel.com");
  if (!MP) return;
  var APK = /\/download\/[^\/?#]+\.apk(?:[?#]|$)/i;

  function rnd() {
    var a = new Uint8Array(16);
    try { crypto.getRandomValues(a); } catch (e) { for (var i = 0; i < 16; i++) a[i] = Math.random() * 256 | 0; }
    return "dl-" + Array.prototype.map.call(a, function (x) { return (x + 256).toString(16).slice(1); }).join("");
  }
  function appVersion() {
    try {
      var a = document.querySelector('a[href*="/download/CarHub-v"]');
      var m = a && (a.getAttribute("href") || "").match(/CarHub-v([0-9]+(?:\.[0-9]+)*)\.apk/i);
      if (m) return m[1];
      var t = (document.querySelector(".meta") || {}).textContent || "";
      m = t.match(/גרסה\s+([0-9]+(?:\.[0-9]+)*)/);
      return m ? m[1] : "";
    } catch (e) { return ""; }
  }
  function refDomain() {
    try { return document.referrer ? new URL(document.referrer).hostname.slice(0, 64) : ""; } catch (e) { return ""; }
  }
  function payload() {
    var p = { token: MP, distinct_id: rnd(), time: Date.now(), $insert_id: rnd().slice(3, 19), mp_lib: "carhub-download",
              page: location.pathname || "/download/" };
    var v = appVersion(); if (v) p.app_version = v;
    var r = refDomain(); if (r && r !== location.hostname) p.referrer_domain = r;
    return "data=" + encodeURIComponent(JSON.stringify([{ event: "apk_download", properties: p }]));
  }
  function send() {
    try {
      var url = HOST + "/track?ip=0", body = payload();
      if (navigator.sendBeacon) {
        try { if (navigator.sendBeacon(url, new Blob([body], { type: "application/x-www-form-urlencoded" }))) return; } catch (e) {}
      }
      if (window.fetch) fetch(url, { method: "POST", body: body, keepalive: true, headers: { "Content-Type": "application/x-www-form-urlencoded" } }).catch(function () {});
    } catch (e) {}
  }
  function onClick(ev) {
    try {
      var a = ev.target && ev.target.closest ? ev.target.closest("a[href]") : null;
      if (!a) return;
      if (ev.type === "auxclick" && ev.button !== 1) return;
      var href = a.getAttribute("href") || "";
      var path = href; try { path = new URL(a.href, location.href).pathname; } catch (e) {}
      if (!APK.test(path)) return;
      send();
    } catch (e) {}
  }
  document.addEventListener("click", onClick, true);
  document.addEventListener("auxclick", onClick, true);   // middle click → new tab
})();
