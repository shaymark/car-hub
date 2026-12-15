# Car Hub
Static landing page for the Car Hub Android Auto app: big tiles for points of interest, weather, food map, «כמה חסכת», «גאדג'טים של סוכן», Endless Road, the 10 km clock, Memory, 2048 and Sushi on the Table.
Plain HTML/CSS/JS, no build step. Deployed on Vercel as project `car-hub-il`.

## הורדה / Download
- **אתר חי / live site:** https://car-hub-il.vercel.app
- **APK (קישור ישיר / direct download):** https://car-hub-il.vercel.app/download/CarHub.apk
- **דף הורדה והתקנה / install page:** https://car-hub-il.vercel.app/download
- **קוד האפליקציה / Android Auto app source:** https://github.com/shaymark/biobeat-pulse-android-auto

## אוכל בדרך (/foodmap)
- Live map (Leaflet 1.9.4 bundled in foodmap/vendor, OpenStreetMap tiles) with the car as a moving arrow marker, follow/free-pan, +/− and recenter buttons, night mode.
- 1214 food places (restaurant / fast_food / cafe / food_court) from OpenStreetMap within ~3 km of Highways 6, 4, 3, 40 (lat 31.15–32.75), in foodmap/places.json (fetched 2026-11-27 via Overpass; ODbL, © OpenStreetMap contributors).
- Tap a dot → card (name, cuisine, kosher, opening hours with open-now, distance from the car) with «נווט» (app 2.5: `AACar.navigate` → Waze/Google Maps on the car screen; browser: geo:/Google Maps link). «קרוב אליי» = nearest 40 with filters.
- Car input: `AAInput.steer(dx,dy)` pans the map (app 2.3+), `AAInput.zoom(f,x,y)` from pinch (app 2.5+). Demo: `?sim=hw6` or `?sim=ashkelon-center` (`&x=5` faster).

## כמה חסכת (/money)
- Live ₪ counter of money saved by driving slower than a reference speed (default 120, settable 100/110/120). Speed comes from the app's location push (`speed` in m/s via `window.__aaLoc` / `carlocation`), derived from successive fixes when missing; browser geolocation fallback.
- Model: ₪/h = v × (C(ref) − C(v)) / 100 × price; accrues only for floor ≤ v < ref (floor: EV 15, hybrid 20, gas 20 km/h; EV curve bottoms out at ~10.2 kWh/100 km around 20–30). Gas crawl (3–20 km/h) is a LOSS: ₪/h = v × (C(v) − min C over 50–90) / 100 × price is subtracted (≈ ₪6/h, idle burn), coins get eaten; hybrid/EV have no crawl loss. Curves per 100 km (EV kWh / hybrid L / gas L) in money/money.js. EV home price gets +10% charging loss.
- Defaults (Dec 2026): 95 octane ₪7.61/L self-service (Energy Ministry), home electricity ₪0.64/kWh (Electricity Authority, Jul 2026), public fast charging ₪2.75/kWh. All settable; settings and stats in localStorage `bb_money_v1`.
- Game: coin heap (₪1 coins, ₪50 notes), +₪1 tink, +₪5 pop + ka-ching + optional spoken line (AACar.speak / Web Speech), 🔥 streak (minutes from the floor to 90, broken after 5 s above 90), 🏆 best session, lifetime total; session resumes if reopened within 20 min.
- Demo: `?sim=speed`, `?sim=hw6` or `?sim=crawl`, `&x=10` time multiplier.

## גאדג'טים של סוכן (/spy)
- Home tile «גאדג'טים של סוכן» opens a 4×4 grid of large gadget buttons over a rear-view night-drive stage. One tap plays a full-stage animation and a synthesized Web Audio effect (no audio files). Everything is on-screen only — nothing happens to a real car.
- Gadgets: swap license plate (Israeli-style plate cycling funny numbers), spikes, missiles, nitro, oil slick, smoke screen, ejector seat, rocket wings, invisibility cloak, radar jammer, machine guns, grappling hook, submarine mode, energy shield, police siren (on-screen gadget only; uses the page’s own Web Audio fallback), laser.
- A ⚡ charge meter is spent by each gadget and refills on its own; each button also has a short cooldown. Banner + toast for empty charge. Disclaimer on the stage: «הכל על המסך בלבד».

## קריוקי (/karaoke)
- Home tile «קריוקי» opens /karaoke/: lyrics of the song playing now in Spotify or any media player. Needs app v2.7+ with «גישה להתראות» (notification access) granted once; the app pushes `window.__aaNowPlaying(f)` + a `nowplaying` event (`{perm, active, pkg, title, artist, album, durationMs, positionMs, speed, state, sampleRt, nowRt}`) and the page also pulls `AACar.nowPlaying()` every few seconds when idle. The home tile subtitle shows the current song title when available.
- Lyrics from LRCLIB (CORS-open, free): `/api/get` (title, artist, album, duration), then `/api/search` by title+artist, free text, and title only; candidates scored by synced lyrics, title/artist match and duration (±2 s best). Cached per song in localStorage `bb_karaoke_v1` (40 songs; "not found" re-checked after 6 h).
- Synced (LRC): position = positionMs + (nowRt − sampleRt) × speed at push, then extrapolated with performance.now() while playing; pause/seek/skip apply on the next push. Current line big with a colour wipe (right-to-left for Hebrew, left-to-right for Latin), neighbours dimmed, smooth whole-page auto-scroll keeping it centred. Any manual scroll pauses following for 6 s or until «↺ חזרה לשורה». ±½ s sync offset per song (tap the value to reset). ⏮ ⏯ ⏭ via `AACar.mediaControl`.
- Plain lyrics only: shown for manual scrolling with a note. Not found / instrumental / nothing playing / no permission (button opens the settings screen via `AACar.openNowPlayingAccess`) / old app / plain browser each get a Hebrew card.
- Demo: `?sim=1` (Hebrew, שני משוגעים – עומר אדם, real LRCLIB lyrics), `?sim=en`, `?sim=plain`, `?sim=nf`, `?sim=none`, `?sim=perm`, `?sim=old`; `&t=seconds` start, `&paused=1`.

## YouTube (/youtube)
- Home tile «YouTube» opens /youtube/: search + results (thumbnail cards) + in-app playback through the YouTube IFrame API (`controls=0`, own big controls: ⏮ ⏪10 ⏯ ⏩10 ⏭ ✕, tap-to-seek bar). Recently watched videos (12) and recent searches (8) are kept in localStorage `bb_yt_v1`.
- Search needs no API key: `/api/yt-search?q=` (Vercel function `api/yt-search.js`) uses YouTube's public web Innertube search, falling back to public Invidious/Piped instances; the page itself falls back to Invidious directly. Returns `{ok, src, items:[{id,t,c,d,v,p}]}`.
- Typing: the car WebView only delivers click/scroll/fling, so there is an on-screen Hebrew/English keyboard (a hardware keyboard also works on the phone).
- Speed lock (decided by Shay): speed > 30 km/h (instantly; max of raw and smoothed) hides the video behind a Hebrew cover («הווידאו מוסתר בנסיעה – רק שמע»), audio keeps playing, search/results/keyboard are hidden, only title + ⏮ ⏪ ⏯ ⏩ ⏭ ✕ remain. Unlock when smoothed speed <= 25, or after 6 s held in 25–30. Only fresh fixes can unlock (GPS loss keeps the lock). No speed data at all: video stays visible with a notice.
- Speed source: `window.__aaLoc` / `carlocation` / `__carLocation` (speed field or derived), browser geolocation as fallback.
- Errors 101/150 (embedding disabled), 100, 2, 5, 153: Hebrew message; auto-skips to the next item in the list.
- Demo: `?sim=stop` (0 km/h) / `?sim=fast` (62 km/h), `?q=text` auto-search, `?v=VIDEOID&t=title` auto-play. No app change was needed (v2.6+ already has mediaPlaybackRequiresUserGesture=false).

## מה מתנגן? (/recognize)
- Home tile «מה מתנגן?» 📻 opens /recognize/: one huge «זהה שיר» button records ~10 s from the phone microphone (app v2.9+: `AACar.micAccess/requestMicAccess/recordClip/cancelClip`, results via `window.__aaMicClip(r)` + `micclip` event `{ok, wav(base64 WAV 16 kHz mono), ...}` and live level via `__aaMicLevel`/`miclevel`; plain browsers use `getUserMedia` instead), shows a listening animation with a level meter, sends the WAV to `/api/recognize` and shows a result card (cover, title, artist, album · year).
- Buttons: «🎤 מילים בקריוקי» → `/karaoke/?title=&artist=&from=recognize[&t=seconds]` (with `t` = timecode + time since the clip started – AudioTag gives no in-song position, so `t` is only present when the AudD fallback answered: synced lyrics follow from the recognised position on a local clock, ⏯ / ±15 s / ±½ s work on that clock; without `t` the lyrics are shown as plain text to scroll); «▶ ביוטיוב» → `/youtube/?q=title artist`; «🔄 זהה שוב». Last 30 recognised songs are kept in localStorage `bb_recog_v1`; the last result is restored for 15 min when coming back from karaoke/YouTube.
- Hebrew messages: not found, no permission (opens the phone screen/permission via the app), old app (needs 2.9), no internet, service not configured, quota used up, rate limited.
- `/api/recognize` (Vercel function `api/recognize.js`): POST raw `audio/*` body with header `X-BB: 1` (max 2 MB, min 8 KB; Origin must be this site/localhost) → AudioTag `https://audiotag.info/api` (`action=identify` multipart upload, then poll `action=get_result` with the token; free tier = 3 h of audio/month ≈ 1000 clips; no in-song timecode; album art looked up by title+artist on iTunes Search when the names match exactly). Key from env var `AUDIOTAG_API_KEY` (Production, sensitive; never sent to the client). Optional fallback to AudD (`https://api.audd.io/`) when `AUDD_API_TOKEN` is set and AudioTag errors or its quota is used up. Rate limits (best effort, per serverless instance): 6/min and 40/h per IP, 150/h overall. Responses: `{ok,found,song:{title,artist,album,year,cover,timecode,link,spotify,apple}}` or `{ok:false,error:'not_configured'|'quota'|'rate'|'too_big'|'too_small'|'bad_type'|'service'}`. AudD trial account active until 2026-12-16.
- Demo: `?sim=1` (fake result) | `nf` | `perm` | `old` | `net` | `cfg` | `rate` | `web`; `&auto=1` starts by itself, `&fast=1` shortens listening to 3 s.

## YouTube – התחברות לחשבון (/api/yt-acct, אופציונלי)
- בריבוע היוטיוב: «🔐 התחבר לחשבון יוטיוב» → קוד קצר + `google.com/device` (OAuth 2.0 **Device Flow**, סוג לקוח "TVs and Limited Input devices"; גוגל חוסמת התחברות בתוך WebView ולכן לא משתמשים ב-redirect). הדף שואל את השרת כל כמה שניות עד שמאשרים בטלפון. אחרי התחברות: **מנויים** (הסרטונים האחרונים מהערוצים, עד 40), **רשימות השמעה** (+ הסרטונים בכל רשימה, «עוד סרטונים»), **סרטונים שאהבתי**, **התנתק** (לחיצה כפולה; מבטל את הטוקן אצל גוגל). הניגון דרך הנגן הקיים (מסך מלא, נעילת מהירות – ללא שינוי). «לצפייה מאוחר» (WL) ו«היסטוריה» לא זמינים ב-API הרשמי מאז 2016 – לא מוצגים.
- הרשאה: `youtube.readonly` בלבד. לא נשמר אצלנו דבר: ה-refresh token נשמר רק בעוגיית `bb_yt` (httpOnly, SameSite=Lax, Secure, Path=/api) **מוצפנת AES-256-GCM**; הדף לא רואה אותו. אין מסד נתונים.
- Vercel env (Production, sensitive; לא ב-git ולא בדף): `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` (חובה). `YT_COOKIE_SECRET` (אופציונלי; מפתח הצפנה – אחרת נגזר מסוד הלקוח; החלפה מנתקת את כולם). בלי שני הראשונים: `status` מחזיר `enabled:false` והדף מציג «🔐 התחברות לחשבון יוטיוב – בקרוב». אחרי הגדרת משתנים צריך deployment חדש.
- API (`?a=`): `status` GET (עוגייה בלבד, בלי קריאה לגוגל) · `start`/`poll`/`signout` POST עם `X-BB: 1` · `subs` / `pls` / `pl&id=` / `liked` GET (`&pt=` לעמוד הבא). שגיאות: `{ok:false,error:'signed_out'|'quota'|'disabled'|'rate'|'forbidden'|'notfound'|'api'}`.
- מכסה (10,000 יחידות/יום, כל list = 1): מנויים ≈ 32 יחידות, רשימה = 2; מטמון בדפדפן (מנויים 15 דק׳, שאר 10 דק׳, `localStorage bb_yt_acc_cache`) + `Cache-Control: private, max-age=300`; הגבלת קצב (best effort): 12 התחלות התחברות ל-10 דק׳ לכל IP.
- סרטונים שאסור להטמיע / פרטיים מסוננים בשרת (אחרת הנגן נותן שגיאה 150).
- **הגדרה חד-פעמית בגוגל**: console.cloud.google.com → פרויקט חדש → APIs & Services → Library → YouTube Data API v3 → Enable → OAuth consent screen (External; Audience: Testing + הוספת מייל המשתמש כ-Test user, או Publish app כדי שהחיבור לא יפוג) → Credentials → Create credentials → OAuth client ID → Application type **TVs and Limited Input devices** → להעתיק Client ID + Client secret.
- הערה: אפליקציה בסטטוס Testing – ה-refresh token פג אחרי 7 ימים (המסך יציג «ההתחברות פגה» וכפתור התחברות מחדש). ב-Publish (אזהרת "unverified" – תקין לשימוש אישי) אין תפוגה כזו.
- WebView: עוגיות נשמרות כברירת מחדל (אין ניקוי עוגיות באפליקציה) – אין צורך בשינוי APK.
- בדיקות: שרת Google מדומה + דפדפן headless (נשמרו מחוץ ל-repo ב-/workspace/yt-signin-work).

## שיקוף מסך (/mirror)
- Home tile «🪞 שיקוף מסך» → /mirror/: view-only mirror of the phone screen on the car display (app v2.14+, `AACar.smStart/smStop/smPause/smRect/smState`). The app draws the picture natively over `#fbox`; the page shows the states («▶ התחל שיקוף», «אשר בטלפון את שיתוף המסך», stopped/denied/error messages), the ⛶ fullscreen button (tap shows ✕, Back exits first), «⏹ עצור שיקוף», and the note that protected apps appear black.
- Speed lock (same as YouTube): > 30 km/h covers the frame and calls `smPause(true)` (capture paused); unlock ≤ 25 or 6 s in 25–30. `pagehide` → `smStop`. The page polls `smState` every 400 ms (also the app's heartbeat; 12 s silence stops the capture).
- Demo: `?sim=stop` / `?sim=fast`. Without the app: «צריך את אפליקציית BioBeat Pulse 2.14 ומעלה».

## Offline (BioBeat Pulse app 2.15+)
The Android app serves this site from a local cache when there is no internet (and from a copy bundled in the APK on a first launch without internet).
`offline-manifest.json` lists every static file (path, sha1, size); the app re-checks it whenever it is online and downloads whatever changed.
**Before every deploy run `python3 tools/gen-offline-manifest.py`** and deploy the regenerated `offline-manifest.json` with the other files.
Pages that need the internet (YouTube, weather, song recognition, City Pulse) show a Hebrew "אין חיבור לאינטרנט" message and recover on their own.

The Android app is called **Car Hub** (the City Pulse tile was removed). Icons: `/icon.svg`, `/icon-192.png`, `/icon-512.png`, `/apple-touch-icon.png`, `/favicon.ico`, and `/manifest.webmanifest`.

## Prayer voice – ElevenLabs recordings (v2.30)
- תפילת הדרך (4 variants: with/without verses × returning today or not) and the 11 ברכות are pre-rendered mp3s in `tts/v1/<sha1>.mp3`, where sha1 = SHA-1 (UTF-8) of the exact text `CarHubSpeech.clean()` produces for the screen's read-aloud. Index: `tts/v1/clips.js` (`window.CarHubTtsClips = {v, credit, clips:[{h,t,f,d}]}`).
- Voice: ElevenLabs «Itamar – Israeli Hebrew Narrator» (`l7Q9rbdCC6j3J5dNlOOg`), model `eleven_v3`, prompt = `[elderly voice] [strong Ashkenazi Yiddish accent] ` + text. Re-encoded 64 kbps mono; ID3 title ends with «– elevenlabs.io».
- Free ElevenLabs plan → non-commercial use only, and the credit «קול התפילות: ElevenLabs (elevenlabs.io)» must stay visible (`#ttsCredit` on /tefila and /brachot, settings voice card, privacy page).
- `common/speech.js`: `clipPlan(text)` finds a clip – or a run of clips joined by spaces (e.g. «הקרא» of all brachot) – for the cleaned text. App 2.30+: `AACar.playClips(json, id)` (native MediaPlayer, same audio attributes/focus as the TTS, files from the offline cache or the bundled hub); `'cliperr'` → `AACar.speak` of the same text. Browser: `<audio>` in sequence, Web Speech on failure. Older apps (no `playClips`) and any other text: phone TTS as before.
- If a prayer text changes, its sha1 changes and the screen silently falls back to TTS until a new clip is rendered. Test: `node tools/test-tts-clips.js` (every prayer text maps to one clip, files exist).

## Icon-only fullscreen exit (v2.26)
- YouTube captions toggle: «CC כתוביות» button (`#ccBtn`) in `.ctl2` next to «⛶ מסך מלא» (same auto-hide bar in fullscreen). Stored choice in localStorage `carhub.ytCaptions` ('1' = on, '0' = off); with no stored choice nothing is touched (YouTube's own behaviour) and the first press turns captions off. OFF → `setOption('captions','track',{})` + `unloadModule('captions')` (and legacy `cc`); ON → `loadModule` and the Hebrew track (`iw`/`he`, manual preferred over ASR) when listed. Re-applied on ready, on playing/buffering, on `onApiChange` and on the next video (+400/1200/3000 ms). Test: `tools/test-yt-captions.js` (mocked IFrame API).

- The car action-strip «יציאה» button shown in true fullscreen is now icon-only (no title), so it is smaller. Exit is still possible via that button, a corner double-tap, or the car Back button. JVM guard: `StripIconRulesTest.fullscreenExitIsIconOnly`.

## «יהדות» folder (v2.25)
Home has one tile «🕍 יהדות» (`carhub.homeTiles` id `judaism`) → /yahadut/, a grid of 8 square sub-tiles. «תפילת הדרך» and «פרשת השבוע» moved into it. Settings migration is in `common/hometiles.js` (`migrate()`, once at load): unknown ids are dropped; if both old ids `tefila`+`parsha` were hidden, `judaism` becomes hidden; hiding `judaism` hides the folder. The drive-start prayer trigger (`carhub.tefilaAuto`) is unchanged.
- **/tehilim/ תהילים**: today's chapters by the **monthly cycle** (default, 30 days; 119 split in two; on a 29-day month day 29 reads 140-150) or **weekly cycle** (toggle, `carhub.tehilim.mode`), and «פרק לדרך» (121, also 91). Text: Sefaria "Tanach with Nikkud" (public domain), embedded in `tehilim/data.js` (offline). Prev/next, 150-chapter picker, read-aloud (all of today's chapters in a chain).
- **/halacha/ הלכה יומית**: curated set (`halacha/data.js`) of 26 verbatim items from Kitzur Shulchan Arukh (Sefaria "Kitzur Shulchan Arukh, On Your Way", public domain), incl. 11 «הלכות דרך» (ch. 68, 189, 190). Each item cites its siman/se'if with a Sefaria link; nothing invented. Daily pick = day number mod N.
- **/zmanim/ זמנים**: Hebcal `https://www.hebcal.com/zmanim?cfg=json&geonameid=295620|latitude&longitude&tzid&date=` (+ candle/havdalah from `https://www.hebcal.com/shabbat?cfg=json&M=on&geonameid=…&dt=`), location from the car (`carlocation` -> `carhub.lastLoc`), fallback Ashkelon geonameid 295620. Cache per day+location, then local NOAA calculation (`common/zcalc.js`, verified within 1-2 minutes of Hebcal). Read-aloud.
- **/shabbat/ תזכורת שבת** + `common/shabbatreminder.js`: on Friday / erev chag, while the hub is open, shows a banner and speaks N minutes before candle lighting. Setting `carhub.shabbatRem` = off | 30 | 60 | 90 (default 60; also in Settings). Fires once per day (`carhub.shabbatRem.state`); never speaks over other speech; the script is not loaded on youtube / media / karaoke / recognize. `?now=ISO`, `?norem=1` for tests.
- **/limud/ לימוד יומי**: Daf Yomi, Daily Rambam (1 and 3 chapters), Daily Mishnah from `https://www.sefaria.org/api/calendars?diaspora=0&custom=sephardi&year=Y&month=M&day=D`, plus the opening text from `https://www.sefaria.org/api/v3/texts/…` (Talmud: Davidson vocalized, CC-BY-NC; Rambam: Wikisource, CC-BY-SA; Mishnah: Romm Vilna, PD; attribution is shown on screen). Per-date cache; offline: local Daf Yomi table (`limud/dafyomi.js`).
- **/brachot/ ברכות לדרך**: 11 brachot with nikud (`brachot/data.js`), each with when it is said and a source (Shulchan Arukh OC 218-227 etc.). Consonants verified against Sefaria by `python3 tools/verify-brachot.py`.
- Read-aloud reads ה׳/יהוה as «השם» (`common/speech.js`).
- Tests: `node tools/test-yahadut.js` (PART=data,home,tehilim,halacha,zmanim,shabbat,limud,brachot,back,viewports; Hebcal and Sefaria are mocked).

## Spiritual tiles (v2.24)
- Home tile «🤲 תפילת הדרך» → /tefila/: full Tefilat HaDerech (nusach Ashkenaz, with nikud, plus the customary verses) and a «🔊 הקרא» button. Text lives in `tefila/text.js`, embedded for offline use. Source: Siddur Ashkenaz, Daat edition (public domain) via Sefaria (`Siddur Ashkenaz, Berachot, Tefillat HaDerech`), cross-checked against the Koren Ashkenaz siddur and Siddur Edot HaMizrach on Sefaria; the two clauses «ותשלח ברכה במעשה ידינו» and «ותשמע קול תחנונינו» (common in printed siddurim) were added. «ותחזירנו לשלום» can be switched off with the «חוזר היום» button. `ה׳` is read aloud as «השם».
- Home tile «📖 פרשת השבוע» → /parsha/: weekly Torah portion for the coming Shabbat (or today if Shabbat), **Israel schedule**. Name/date: Hebcal leyning API (`https://www.hebcal.com/leyning?cfg=json&i=on&start=D&end=D`, no key, CORS open), cached per Shabbat in `carhub.parsha.v1`; offline fallback is a local Hebrew-calendar computation (`parsha/hcal.js` molad arithmetic + `parsha/calc.js` + `parsha/parsha-data.js`, a table of the 14 year types × Israel reading order derived from Hebcal for Hebrew years 5787–5835, zero conflicts, and verified against 2,139 independent Shabbatot). Summaries (54 portions) are original short Hebrew texts written for the app, embedded in `parsha-data.js`. Holiday Shabbatot show the holiday and the next portion. `?date=YYYY-MM-DD` and `?offline=1` for demos.
- Speech: `common/speech.js` (same mechanism as the POI cards: `AACar.speak(text,id)` / `AACar.stop()` + `window.__aaTtsEvent`, Web Speech `he-IL` fallback).
- Optional auto-read (default OFF): `common/driveprayer.js`, set in «הגדרות» → «תפילת הדרך אוטומטית» (`carhub.tefilaAuto` = off | drive | day). Uses the `carlocation` speed: "armed" after 3 min below 3 km/h (or a fresh start while stopped), fires once when two consecutive fixes exceed 10 km/h; `day` = at most once per calendar day. Silent if the app opens mid-drive.
- Tests: `node tools/test-parsha-calc.js` (calendar + Israel/diaspora cases), `node tools/test-tefila-parsha.js` (headless Chrome: render, speech path, Hebcal online/cache/offline, trigger).
