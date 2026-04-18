# TripMind — Session Notes
**Last updated:** 2026-04-09 ~13:35 (local)

---

## Files in ~/tripmind

| File | Lines | Status |
|------|-------|--------|
| `index.html` | 202 | Complete — landing page, API key input, "Resume →" banner |
| `app.html` | 233 | Complete — 4-tab layout (Itinerary, Map, Budget, Chat), Leaflet CDN |
| `persona.html` | 382 | Complete — standalone persona picker |
| `style.css` | 1878 | Complete — all layout + map tab + gem + photo popup styles |
| `api.js` | 88 | Complete — `callClaude()` with reference-counted spinner |
| `data.js` | 100 | Complete — PERSONAS, TRAVEL_STYLES, INTERESTS, CURRENCIES |
| `persona.js` | 86 | Complete — `getPersona()`, `buildPersonaSystemPrompt()` |
| `onboarding.js` | 349 | Complete — 5-step wizard |
| `itinerary.js` | 441 | Complete — persona-aware generation, timeline renderer |
| `budget.js` | 293 | Complete — category bars, per-day table, tier comparison |
| `chat.js` | 511 | Complete — two-call chat + confirm bar + update flow |
| `map.js` | 733 | Complete — full map tab (see details below) |

**Total source lines: ~5,296**

---

## What Was Completed This Session (2026-04-09)

### 1. Map Tab — Full Build (`map.js` + `app.html` + `style.css`)

**app.html changes:**
- Added Leaflet 1.9.4 CSS + JS via unpkg CDN (no SRI — avoids hash mismatch failures)
- Added `📍 Map` sidebar tab button between Itinerary and Budget
- Added `#tab-map` panel in main content area
- Added `initMap(profile)` call in `showApp()`
- Added `refreshMap()` call in `switchTab()` to fix Leaflet resize after display:none
- Added `<script src="map.js"></script>` before chat.js

**map.js — complete feature set:**
- Stadia Maps Alidade Smooth Dark tile layer (free, no API key)
- Claude geocoding: one API call (400 tokens) for all itinerary locations
- Category-colored circular markers with white border (food=#ff6b35, activity=#4ade80, transport=#60a5fa, accommodation=#c084fc, other=#94a3b8)
- Day filter bar (All Days | Day 1 | Day 2 …) built dynamically after geocoding
- Category filter bar (All | Food | Activities | Stay) + Hidden Gems toggle
- Day filtering: `setOpacity(1)` for active day, `setOpacity(0.15)` for other days — markers NEVER removed
- Per-day route line: solid coral polyline (weight 2, opacity 0.6) with bearing-rotated ➤ arrowheads at each segment midpoint
- `_bearing()` haversine compass calculation for correct arrow orientation
- Real-time geolocation: `getCurrentPosition` triggers permission prompt immediately, then `watchPosition` updates pulsing blue dot
- `centerOnUser()` "Find Me" button
- Location-denied grey banner
- Hidden Gems layer (`L.layerGroup`):
  - One Claude API call (500 tokens), cache-first (`tripmind_gems` localStorage)
  - Exclusion list: all itinerary location names passed in prompt
  - Post-parse validation: removes gems whose names overlap any itinerary location
  - Gold square markers (16×16, `border-radius: 3px`, `gemPulse` scale animation)
  - Toggle via `map.addLayer(gemsLayer)` / `map.removeLayer(gemsLayer)` (fixes the `getElement()` null bug)
  - Special gem popup: gold header, type badge, italic secret, coral guide quote, persona emoji
- Photo strip in all popups:
  - `_fetchPhotos(names)`: Wikipedia REST API → `thumbnail.source`; Unsplash fallback on miss/fail
  - `Promise.allSettled()` — parallel, never blocks other markers
  - `photoCache = {}` keyed by location name — no refetching
  - Shimmer skeleton shown until photo resolves; `marker.setPopupContent()` updates all popups (even open ones) after fetch
  - `onerror` handler shows category emoji fallback if image 404s
- `.tripmind-popup` CSS class: `padding: 0`, `overflow: hidden`, `220px` fixed width
- Full legend strip, location-denied banner, toast system (info / success / error)
- Mobile-responsive controls at ≤768px

---

## Known Bugs / Issues to Fix Next Session

1. **`containsChangeIntent` too broad in chat.js** — keywords like `"day"` and `"morning"` appear in almost any travel response, so the confirm bar fires too often. Fix: require at least one *action* keyword (`move`, `swap`, `add`, `replace`, `reorganize`) alongside a time word.

2. **Unsplash Source API deprecated** — `source.unsplash.com` is officially deprecated by Unsplash. Photos from that fallback URL may stop working. Alternative: use Wikimedia Commons image search (`https://commons.wikimedia.org/w/api.php?action=query&titles=[name]&prop=pageimages&format=json`) or just show the category emoji placeholder.

3. **Stadia Maps tile layer may require registration** — Stadia Maps recently changed their terms; anonymous tile access may be rate-limited or blocked in production. The map will still render but tiles may stop loading. Fallback: revert to `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`.

4. **Gem popups show skeleton and never update if map tab is never revisited** — `_fetchPhotos` is called but if the tab is closed before photos load, the `setPopupContent` callback never fires. Not a crash, just means skeleton persists until next open.

5. **`tripmind_gems` cache never expires** — if the user's itinerary changes, gems might still reference old exclusion logic. Fix: invalidate `tripmind_gems` whenever `tripmind_itinerary` changes (add a hash or timestamp check).

6. **Mobile layout untested on real devices** — map at ≤768px is CSS-confirmed but never tested on a physical phone.

7. **No loading state on Budget tab** — clicking Budget while itinerary is still generating shows "No itinerary yet" with no indication that one is in progress.

8. **`estimatedCost` may be missing from some itinerary blocks** — blocks show $0. No validation or fallback.

---

## Remaining Feature Ideas (not yet built)

- **PDF / print export** — `window.print()` with `@media print` stylesheet
- **Weather widget** — free Open-Meteo API for Austin during trip dates (no key needed)
- **Packing list tab** — Claude-generated list based on activities, travel style, trip length
- **Multi-destination support** — currently hardcoded to Austin, Texas
- **OSRM street-following routes** — `https://router.project-osrm.org/route/v1/walking/{coords}?geometries=geojson` to replace straight-line route polylines with real road paths

---

## Architecture Reference

```
index.html          Landing + API key entry
  └─► app.html      Onboarding wizard (if no profile)
        └─► persona.html   Persona picker (after onboarding)
              └─► app.html  Main 4-panel app
                    ├── Itinerary tab  (itinerary.js)
                    ├── Map tab        (map.js)  ← NEW THIS SESSION
                    ├── Budget tab     (budget.js)
                    └── Chat tab       (chat.js)

localStorage keys:
  tripmind_api_key        Anthropic API key
  tripmind_profile        Onboarding answers (destination, dates, budget, etc.)
  tripmind_persona        Chosen persona object from PERSONAS[]
  tripmind_guide          { localName, greeting } from persona.html Claude call
  tripmind_itinerary      { days: [...blocks] } — generated + updated in place
  tripmind_chat_history   Last 50 chat messages
  tripmind_gems           Cached hidden gem locations (array of gem objects)

Global JS load order in app.html:
  leaflet.js → data.js → api.js → persona.js → onboarding.js →
  itinerary.js → budget.js → map.js → chat.js

map.js public functions (called from app.html or inline onclick):
  initMap(profile)        — render HTML shell into #tab-map
  refreshMap()            — called by switchTab('map'); first call inits Leaflet
  loadAndPlotItinerary()  — reload from localStorage + re-geocode
  setMapFilter(category)  — category filter button handler
  setMapDay(day)          — day filter button handler
  toggleGems()            — Hidden Gems layer toggle
  centerOnUser()          — "Find Me" button handler
```

---

## Exact Next Step to Resume

**Start server:**
```
cd ~/tripmind && npx serve . -p 8080
```

**Test the map tab end-to-end:**
1. Open `http://localhost:8080` → enter API key → complete onboarding → pick persona
2. Wait for Itinerary tab to generate
3. Click **📍 Map** tab — map should appear (Stadia dark tiles)
4. Wait ~5 s for geocoding → coloured markers appear + toast "Plotted N places"
5. Wait for photos: click a marker → popup should show a shimmer → then a real image
6. Click **Day 1** — other day markers dim to 15% opacity, route line + arrows appear
7. Click **✨ Hidden Gems** to toggle — gold square markers pulse on/off
8. Click a gem marker → popup with gold header, type badge, secret sentence
9. Click **📍 Find Me** — browser prompts for location; pulsing blue dot appears
10. Open DevTools Console and check for `Gems loaded: 6 [...]` log

**If map is black (no tiles):** hard-refresh with Ctrl+Shift+R to clear cached Leaflet bundle.

**If gems never appear:** open DevTools → Network tab → look for a failed Claude API call; check `tripmind_api_key` in Application → Local Storage.
