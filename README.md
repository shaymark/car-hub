# BioBeat Car Hub
Static landing page for the Android Auto WebView app: big tiles for City Pulse, points of interest, weather, Endless Road, the 10 km clock, Memory, 2048 and Sushi on the Table.
Plain HTML/CSS/JS, no build step. Deployed on Vercel as project `biobeat-car-hub`.

## אוכל בדרך (/foodmap)
- Live map (Leaflet 1.9.4 bundled in foodmap/vendor, OpenStreetMap tiles) with the car as a moving arrow marker, follow/free-pan, +/− and recenter buttons, night mode.
- 1214 food places (restaurant / fast_food / cafe / food_court) from OpenStreetMap within ~3 km of Highways 6, 4, 3, 40 (lat 31.15–32.75), in foodmap/places.json (fetched 2026-11-27 via Overpass; ODbL, © OpenStreetMap contributors).
- Tap a dot → card (name, cuisine, kosher, opening hours with open-now, distance from the car) with «נווט» (app 2.5: `AACar.navigate` → Waze/Google Maps on the car screen; browser: geo:/Google Maps link). «קרוב אליי» = nearest 40 with filters.
- Car input: `AAInput.steer(dx,dy)` pans the map (app 2.3+), `AAInput.zoom(f,x,y)` from pinch (app 2.5+). Demo: `?sim=hw6` or `?sim=ashkelon-center` (`&x=5` faster).
