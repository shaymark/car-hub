/* «הגדרות» – מקום מרכזי להגדרות Car Hub. כרגע: נעילת נסיעה (30 קמ"ש) דרך /common/speedlock.js.
   כיבוי דורש אישור (הודעה שזה מיועד לנוסע, והנהג אסור שישתמש במסך); הדלקה מחדש מיידית.
   אי אפשר לכבות בזמן נסיעה (מהירות > 10 קמ"ש על נתון טרי). הדגמה: ?speed=62 מדמה מהירות.
   קלט ברכב הוא click בלבד, ולכן הדיאלוג הוא HTML ולא confirm(). */
(function () {
  'use strict';
  var SL = window.CarHubSpeedLock;
  var $ = function (id) { return document.getElementById(id); };
  var BLOCK_KMH = 10, FRESH_MS = 10000;
  var kmh = null, lastFresh = 0, lastTime = null;
  var simQ = new URLSearchParams(location.search).get('speed');
  var sim = simQ != null && isFinite(+simQ) ? +simQ : null;

  // ---------- מהירות (רק כדי לחסום כיבוי בנסיעה) ----------
  function onFix(f) {
    if (!f || f.stale || sim != null) return;
    if (f.time && f.time === lastTime) return; lastTime = f.time || null;
    if (f.speed != null && isFinite(+f.speed) && +f.speed >= 0) { kmh = +f.speed * 3.6; lastFresh = Date.now(); }
  }
  window.__aaLoc = function (f) { onFix(f); };
  window.addEventListener('carlocation', function (e) { if (e.detail) onFix(e.detail); });
  if (window.__carLocation) onFix(window.__carLocation);
  function speed() { return sim != null ? sim : (kmh != null && Date.now() - lastFresh < FRESH_MS ? kmh : null); }
  function moving() { var v = speed(); return v != null && v > BLOCK_KMH; }

  // ---------- תצוגה ----------
  function paint() {
    var on = SL.enabled(), v = speed();
    $('slSw').classList.toggle('on', on); $('slSw').setAttribute('aria-checked', on ? 'true' : 'false');
    $('slCard').classList.toggle('off', !on);
    $('slState').textContent = on ? 'פעילה' : 'כבויה';
    $('slDesc').textContent = on
      ? 'ברירת מחדל: מעל 30 קמ"ש הווידאו והחיפוש מכוסים, והשיקוף והשליטה בטלפון נעצרים. חוזרים אחרי שהמהירות יורדת.'
      : 'הנעילה כבויה: הווידאו, החיפוש והשיקוף זמינים גם בנסיעה, בכל מהירות.';
    $('slWarn').classList.toggle('hidden', on);
    var c = $('spd');
    c.className = 'chip ' + (sim != null ? 'sim' : v == null ? '' : 'ok');
    c.textContent = sim != null ? 'הדגמה · ' + Math.round(v) + ' קמ"ש' : v == null ? 'מהירות לא ידועה' : Math.round(v) + ' קמ"ש';
  }

  // ---------- דיאלוג אישור לכיבוי ----------
  function openDlg() { $('dlg').classList.remove('hidden'); try { $('dlgNo').focus(); } catch (e) {} }
  function closeDlg() { $('dlg').classList.add('hidden'); }
  $('slSw').addEventListener('click', function () {
    if (!SL.enabled()) { SL.set(true); $('slBlk').classList.add('hidden'); paint(); return; }   // הדלקה: מיידית
    if (moving()) { $('slBlk').classList.remove('hidden'); return; }
    openDlg();
  });
  $('dlgNo').addEventListener('click', closeDlg);
  $('dlgYes').addEventListener('click', function () {
    closeDlg();
    if (moving()) { $('slBlk').classList.remove('hidden'); return; }
    SL.set(false); $('slBlk').classList.add('hidden'); paint();
  });
  $('dlg').addEventListener('click', function (e) { if (e.target === this) closeDlg(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDlg(); });
  $('homeBtn').addEventListener('click', function () { location.href = '/'; });
  SL.onChange(paint);
  setInterval(function () { paint(); if (!moving()) $('slBlk').classList.add('hidden'); }, 1000);
  paint();
  window.__st = { on: function () { return SL.enabled(); }, dlg: function () { return !$('dlg').classList.contains('hidden'); } };
})();
