# BioBeat Car Hub
Static landing page for the Android Auto WebView app: big tiles for City Pulse, points of interest, weather, Endless Road, the 10 km clock, Memory, 2048 and Sushi on the Table and «כמה חסכת» (money saved).
Plain HTML/CSS/JS, no build step. Deployed on Vercel as project `biobeat-car-hub`.

## אוכל בדרך (/foodmap)
- Live map (Leaflet 1.9.4 bundled in foodmap/vendor, OpenStreetMap tiles) with the car as a moving arrow marker, follow/free-pan, +/− and recenter buttons, night mode.
- 1214 food places (restaurant / fast_food / cafe / food_court) from OpenStreetMap within ~3 km of Highways 6, 4, 3, 40 (lat 31.15–32.75), in foodmap/places.json (fetched 2026-11-27 via Overpass; ODbL, © OpenStreetMap contributors).
- Tap a dot → card (name, cuisine, kosher, opening hours with open-now, distance from the car) with «נווט» (app 2.5: `AACar.navigate` → Waze/Google Maps on the car screen; browser: geo:/Google Maps link). «קרוב אליי» = nearest 40 with filters.
- Car input: `AAInput.steer(dx,dy)` pans the map (app 2.3+), `AAInput.zoom(f,x,y)` from pinch (app 2.5+). Demo: `?sim=hw6` or `?sim=ashkelon-center` (`&x=5` faster).

## כמה חסכת (/money)
- Live ₪ counter of money saved by driving slower than a reference speed (default 120, settable 100/110/120). Speed comes from the app's location push (`speed` in m/s via `window.__aaLoc` / `carlocation`), derived from successive fixes when missing; browser geolocation fallback.
- Model: ₪/h = v × (C(ref) − C(v)) / 100 × price; accrues only for 30 ≤ v < ref. Curves per 100 km (EV kWh / hybrid L / gas L) in money/money.js. EV home price gets +10% charging loss.
- Defaults (Dec 2026): 95 octane ₪7.61/L self-service (Energy Ministry), home electricity ₪0.64/kWh (Electricity Authority, Jul 2026), public fast charging ₪2.75/kWh. All settable; settings and stats in localStorage `bb_money_v1`.
- Game: coin heap (₪1 coins, ₪50 notes), +₪1 tink, +₪5 pop + ka-ching + optional spoken line (AACar.speak / Web Speech), 🔥 streak (minutes at 30–90, broken after 5 s above 90), 🏆 best session, lifetime total; session resumes if reopened within 20 min.
- Demo: `?sim=speed` or `?sim=hw6`, `&x=10` time multiplier.
