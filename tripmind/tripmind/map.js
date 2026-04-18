/* map.js — Interactive map tab for TripMind
   Leaflet + Stadia Alidade Smooth Dark, Claude geocoding, geolocation,
   day filter, per-day route lines.
   ------------------------------------------------------------------ */

'use strict';

// ── State ─────────────────────────────────────────────────────────────────
var _map          = null;   // Leaflet map instance
var _markers      = [];     // [{ marker, category, days:number[], latLng }]
var _blockCoords  = [];     // [{ block, latLng }]  — one entry per itinerary block
var _routeLayers  = [];     // active polyline + midpoint circle layers
var _userMarker   = null;
var _userLatLng   = null;
var _watchId      = null;
var _allBlocks    = [];     // all itinerary blocks (annotated with _dayNum)
var _activeFilter = 'all'; // category filter
var _activeDay    = 'all'; // day filter ('all' | number)
var gemsLayer     = null;  // L.layerGroup holding all gem markers
var _gemsVisible  = true;  // Hidden Gems layer toggle state
var _gemsLoading  = false; // true while the Claude call is in-flight
var photoCache    = {};    // { locationName: imageUrl } — persists across reloads

var AUSTIN = [30.2672, -97.7431];

var CAT_COLORS = {
  food:          '#ff6b35',
  activity:      '#4ade80',
  transport:     '#60a5fa',
  accommodation: '#c084fc',
  'default':     '#94a3b8'
};

var ROUTE_COLOR = '#ff6b6b';

// ── Entry point: render shell HTML ────────────────────────────────────────

function initMap(profile) {
  var el = document.getElementById('tab-map');
  if (!el) return;

  el.innerHTML = [
    '<div class="map-tab-wrap">',

    '  <div class="map-controls-top">',
    '    <div class="map-filters-col">',

    /* category filter row */
    '      <div class="map-filter-bar" id="map-filter-bar">',
    '        <button class="map-filter-btn active" data-cat="all"           onclick="setMapFilter(\'all\')">All</button>',
    '        <button class="map-filter-btn"         data-cat="food"          onclick="setMapFilter(\'food\')">🍴 Food</button>',
    '        <button class="map-filter-btn"         data-cat="activity"      onclick="setMapFilter(\'activity\')">🎯 Activities</button>',
    '        <button class="map-filter-btn"         data-cat="accommodation" onclick="setMapFilter(\'accommodation\')">🏨 Stay</button>',
    '        <span class="map-filter-sep">|</span>',
    '        <button class="map-gems-btn active" id="map-gems-btn" onclick="toggleGems()">✨ Hidden Gems</button>',
    '      </div>',

    /* day filter row — populated after geocoding */
    '      <div class="map-day-bar hidden" id="map-day-bar"></div>',

    '    </div>',
    '    <div class="map-ctrl-group">',
    '      <button class="map-ctrl-btn" id="map-findme-btn"  onclick="centerOnUser()">📍 Find Me</button>',
    '      <button class="map-ctrl-btn" id="map-reload-btn"  onclick="loadAndPlotItinerary()">🔄 Reload</button>',
    '    </div>',
    '  </div>',

    '  <div class="map-denied-banner hidden" id="map-denied-banner">',
    '    📵 Location access denied — enable it in your browser settings to see your position.',
    '  </div>',

    '  <div id="map-container"></div>',

    '  <div class="map-legend">',
    '    <span class="map-legend-dot" style="background:#ff6b35"></span> Food&nbsp;&nbsp;',
    '    <span class="map-legend-dot" style="background:#4ade80"></span> Activities&nbsp;&nbsp;',
    '    <span class="map-legend-dot" style="background:#60a5fa"></span> Transport&nbsp;&nbsp;',
    '    <span class="map-legend-dot" style="background:#c084fc"></span> Stay&nbsp;&nbsp;',
    '    <span class="map-legend-dot" style="background:#94a3b8"></span> Other&nbsp;&nbsp;',
    '    <span class="map-legend-gem">✨</span> Hidden Gems',
    '  </div>',

    '</div>'
  ].join('\n');
}

// ── Called by switchTab('map') each time the panel becomes visible ─────────

function refreshMap() {
  if (!_map) {
    requestAnimationFrame(function () {
      _setupLeafletMap();
      requestAnimationFrame(function () {
        _map.invalidateSize();
        loadAndPlotItinerary();
        _startGeolocation();
      });
    });
  } else {
    setTimeout(function () { _map.invalidateSize(); }, 50);
  }
}

// ── Leaflet init ──────────────────────────────────────────────────────────

function _setupLeafletMap() {
  if (typeof L === 'undefined') {
    _showMapToast('Map library failed to load — check your internet connection.', 'error');
    return;
  }
  _map = L.map('map-container', { center: AUSTIN, zoom: 13, zoomControl: true });
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ' +
      '© <a href="https://carto.com/attributions">CARTO</a>',
    maxZoom: 20
  }).addTo(_map);
}

// ── Itinerary loading ─────────────────────────────────────────────────────

function loadAndPlotItinerary() {
  var raw = localStorage.getItem('tripmind_itinerary');
  if (!raw) { _showMapToast('No itinerary yet — generate one on the Itinerary tab first.', 'info'); return; }

  var itinerary;
  try { itinerary = JSON.parse(raw); } catch (_) {
    _showMapToast('Could not read itinerary data.', 'error'); return;
  }

  _allBlocks = [];
  (itinerary.days || []).forEach(function (day) {
    (day.blocks || []).forEach(function (block) {
      _allBlocks.push(Object.assign({}, block, { _dayNum: day.day, _dayDate: day.date }));
    });
  });

  var seen = {}, locationNames = [];
  _allBlocks.forEach(function (b) {
    var loc = (b.location || '').trim();
    if (loc && !seen[loc]) { seen[loc] = true; locationNames.push(loc); }
  });

  if (!locationNames.length) { _showMapToast('No locations found in itinerary.', 'info'); return; }
  _geocodeLocations(locationNames);
}

// ── Geocoding ─────────────────────────────────────────────────────────────

function _geocodeLocations(locationNames) {
  var btn = document.getElementById('map-reload-btn');
  if (btn) { btn.textContent = '⏳ Loading…'; btn.disabled = true; }

  var systemPrompt =
    'You are a geocoding assistant. Respond ONLY with valid JSON. ' +
    'No markdown fences, no explanation, no extra text whatsoever.';
  var userMsg =
    'Return approximate GPS coordinates for these Austin, TX locations.\n' +
    'Schema (respond with this exact shape, nothing else):\n' +
    '{"locations":[{"name":"string","lat":0.0,"lng":0.0}]}\n\n' +
    'Locations to geocode:\n' + locationNames.join('\n');

  callClaude(systemPrompt, userMsg, 400)
    .then(function (raw) {
      var cleaned = raw.replace(/```json|```/g, '').trim();
      var parsed  = JSON.parse(cleaned);
      var coords  = {};
      (parsed.locations || []).forEach(function (item) {
        if (item.name && item.lat && item.lng) coords[item.name] = { lat: item.lat, lng: item.lng };
      });
      _plotMarkers(coords);
    })
    .catch(function (err) {
      console.error('[TripMind Map] Geocoding failed:', err);
      _showMapToast('Could not geocode locations — try Reload.', 'error');
    })
    .finally(function () {
      if (btn) { btn.textContent = '🔄 Reload'; btn.disabled = false; }
    });
}

// ── Marker plotting ───────────────────────────────────────────────────────

function _plotMarkers(coords) {
  if (!_map) return;

  // Clear previous state
  _markers.forEach(function (m) { m.marker.remove(); });
  _markers = [];
  _blockCoords = [];
  _clearRoute();
  _activeDay = 'all';

  // Build per-block coord lookup (used for route drawing)
  _allBlocks.forEach(function (block) {
    var loc = (block.location || '').trim();
    var c   = coords[loc];
    if (c && c.lat && c.lng) {
      _blockCoords.push({ block: block, latLng: [c.lat, c.lng] });
    }
  });

  // Group blocks by location → one Leaflet marker per unique place
  var byLoc = {};
  _allBlocks.forEach(function (block) {
    var loc = (block.location || '').trim();
    if (!loc || !coords[loc]) return;
    if (!byLoc[loc]) byLoc[loc] = [];
    byLoc[loc].push(block);
  });

  var leafletMarkers = [];

  Object.keys(byLoc).forEach(function (loc) {
    var c      = coords[loc];
    var blocks = byLoc[loc];

    // Collect all day numbers that visit this location
    var daySet = {};
    blocks.forEach(function (b) { daySet[b._dayNum] = true; });
    var days = Object.keys(daySet).map(Number).sort(function (a, b) { return a - b; });

    var category = (blocks[0].category || 'default').toLowerCase();
    var color    = CAT_COLORS[category] || CAT_COLORS['default'];

    var icon = L.divIcon({
      className:   '',
      html:        '<div class="map-marker" style="background:' + color + '"></div>',
      iconSize:    [16, 16],
      iconAnchor:  [8, 8],
      popupAnchor: [0, -14]
    });

    var marker = L.marker([c.lat, c.lng], { icon: icon });
    marker.bindPopup(_buildPopupHtml(blocks, loc), { maxWidth: 220, className: 'tripmind-popup' });
    marker.addTo(_map);
    leafletMarkers.push(marker);

    _markers.push({ marker: marker, category: category, days: days, latLng: [c.lat, c.lng], blocks: blocks, loc: loc });
  });

  // Build and show the day filter bar
  _buildDayBar();

  // Initial bounds fit (all days, all categories)
  if (leafletMarkers.length) {
    _map.fitBounds(L.featureGroup(leafletMarkers).getBounds().pad(0.2));
  }

  var count = leafletMarkers.length;
  _showMapToast(
    count ? 'Plotted ' + count + ' place' + (count === 1 ? '' : 's') + ' from your itinerary.' : 'No places could be located.',
    count ? 'success' : 'info'
  );

  // Fetch photos for all itinerary locations in parallel; update popup content when done
  var itinLocNames = Object.keys(byLoc);
  _fetchPhotos(itinLocNames).then(function () {
    _markers.forEach(function (m) {
      m.marker.setPopupContent(_buildPopupHtml(m.blocks, m.loc));
    });
  });

  // Load hidden gems after itinerary markers are ready
  _loadGems();
}

// ── Popup HTML ────────────────────────────────────────────────────────────

function _buildPopupHtml(blocks, loc) {
  var cat        = blocks[0] ? (blocks[0].category || 'default').toLowerCase() : 'default';
  var catEmojis  = { food: '🍽️', activity: '🎯', accommodation: '🏨', transport: '🚌', 'default': '🗺️' };
  var photoHtml  = _buildPhotoHtml(loc ? photoCache[loc] : null, catEmojis[cat] || '🗺️');

  var lines = blocks.map(function (b) {
    var costStr = b.estimatedCost ? '&nbsp;·&nbsp;$' + b.estimatedCost : '';
    return (
      '<div class="mp-block">' +
        '<div class="mp-header">' +
          '<div class="mp-activity">' + _esc(b.activity || b.location) + '</div>' +
          '<span class="mp-day-badge">Day&nbsp;' + b._dayNum + '</span>' +
        '</div>' +
        '<div class="mp-meta">' + (b.time ? _esc(b.time) : '') + costStr + '</div>' +
        '<a class="mp-link" href="#" onclick="event.preventDefault();switchTab(\'itinerary\')">View in Itinerary&nbsp;→</a>' +
      '</div>'
    );
  });
  return (
    '<div class="tripmind-popup-inner">' +
      photoHtml +
      '<div class="popup-body map-popup-inner">' + lines.join('<hr class="mp-sep">') + '</div>' +
    '</div>'
  );
}

function _esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Photo helpers ─────────────────────────────────────────────────────────

// Returns the photo section HTML: real img if url known, skeleton if not, error slot always present
function _buildPhotoHtml(url, fallbackEmoji) {
  if (url) {
    return (
      '<div class="popup-photo-wrap">' +
        '<img src="' + url + '" class="popup-photo" alt="" loading="lazy" ' +
          'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'">' +
        '<div class="popup-photo-error">' + (fallbackEmoji || '🗺️') + '</div>' +
      '</div>'
    );
  }
  // URL not yet cached — show shimmer skeleton
  return '<div class="popup-photo-wrap"><div class="popup-photo-skeleton"></div></div>';
}

// Fetch Wikipedia thumbnail for each name; Unsplash fallback on miss/error.
// Runs all requests in parallel; never throws.
function _fetchPhotos(names) {
  var uncached = (names || []).filter(function (n) { return n && photoCache[n] === undefined; });
  if (!uncached.length) return Promise.resolve();

  var promises = uncached.map(function (name) {
    var encoded = encodeURIComponent(name);
    var wikiUrl = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + encoded;

    return fetch(wikiUrl, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (data) {
        photoCache[name] = (data.thumbnail && data.thumbnail.source)
          ? data.thumbnail.source
          : 'https://source.unsplash.com/200x120/?' + encoded + ',Austin,Texas';
      })
      .catch(function () {
        photoCache[name] = 'https://source.unsplash.com/200x120/?' + encodeURIComponent(name) + ',Austin,Texas';
      });
  });

  return Promise.allSettled(promises);
}

// ── Hidden Gems: toggle ───────────────────────────────────────────────────

function toggleGems() {
  if (!_map) return;
  if (_gemsLoading) return; // ignore clicks while loading

  _gemsVisible = !_gemsVisible;
  var btn = document.getElementById('map-gems-btn');
  if (btn) btn.classList.toggle('active', _gemsVisible);

  if (!gemsLayer) return; // gems not yet loaded — state is stored, will apply on load

  if (_gemsVisible) {
    _map.addLayer(gemsLayer);
  } else {
    _map.removeLayer(gemsLayer);
  }
}

// ── Hidden Gems: load (cache-first, then Claude) ──────────────────────────

function _loadGems() {
  // ── 1. Cache check ──────────────────────────────────────────────────────
  var cached = localStorage.getItem('tripmind_gems');
  if (cached) {
    try {
      var gems = JSON.parse(cached);
      if (Array.isArray(gems) && gems.length) { _plotGems(gems); return; }
    } catch (_) { /* corrupt cache — fall through to API */ }
  }

  // ── 2. Build exclusion list from ALL itinerary days ─────────────────────
  var itineraryNames = [];
  var seenLoc = {};
  _allBlocks.forEach(function (b) {
    var loc = (b.location || '').trim();
    if (loc && !seenLoc[loc]) { seenLoc[loc] = true; itineraryNames.push(loc); }
  });

  // ── 3. Read persona for in-character quotes ─────────────────────────────
  var persona = null;
  try { persona = JSON.parse(localStorage.getItem('tripmind_persona') || 'null'); } catch (_) {}
  var personaName = persona ? (persona.name || 'your guide') : 'your guide';
  var personaTone = persona ? (persona.tone || 'knowledgeable and enthusiastic') : 'knowledgeable and enthusiastic';

  // ── 4. Show loading state in button ─────────────────────────────────────
  _gemsLoading = true;
  var btn = document.getElementById('map-gems-btn');
  if (btn) btn.textContent = '⏳ Gems…';

  // ── 5. Claude API call ──────────────────────────────────────────────────
  var systemPrompt =
    'You are a hyper-local Austin expert. Respond only in valid JSON. No markdown. No explanation.';

  var userMsg =
    'These places are already in my Austin itinerary and must NOT appear as hidden gems: ' +
    itineraryNames.join(', ') + '.\n\n' +
    'Find me exactly 6 hidden gems in Austin TX. Each must be:\n' +
    '- A real place with accurate GPS coordinates\n' +
    '- Small and non-touristy: a hidden garden, tiny plaza, street mural, ' +
    'unusual architecture, secret viewpoint, local chapel, unmarked historic site\n' +
    '- NOT any of the places listed above\n' +
    '- Located within 3km of downtown Austin (lat ~30.267, lng ~-97.743)\n\n' +
    'Return ONLY this JSON with no extra text:\n' +
    '{"gems":[{"name":string,"lat":number,"lng":number,' +
    '"type":string,"secret":string,"guideQuote":string}]}\n' +
    'type = one of: garden / mural / architecture / chapel / plaza / viewpoint\n' +
    'secret = why locals love it, max 12 words\n' +
    'guideQuote = in-character quote from ' + personaName + ', max 10 words\n' +
    'Current guide: ' + personaName + ', tone: ' + personaTone;

  callClaude(systemPrompt, userMsg, 500)
    .then(function (raw) {
      // ── 6. Parse + validate ─────────────────────────────────────────────
      var cleaned = raw.replace(/```json|```/g, '').trim();
      var parsed  = JSON.parse(cleaned);
      var allGems = parsed.gems || [];

      // Filter out any gem whose name overlaps with an itinerary location
      var itinLower = itineraryNames.map(function (n) { return n.toLowerCase(); });
      var valid = allGems.filter(function (gem) {
        if (!gem.name || !gem.lat || !gem.lng) return false;
        var gLow = gem.name.toLowerCase();
        return !itinLower.some(function (loc) {
          return loc && (gLow.includes(loc) || loc.includes(gLow));
        });
      });

      console.log('Gems loaded:', valid.length, valid);

      if (valid.length > 0) {
        localStorage.setItem('tripmind_gems', JSON.stringify(valid));
        _plotGems(valid);
      }
    })
    .catch(function (err) {
      console.error('[TripMind Map] Hidden gems failed:', err);
      _showMapToast('Could not load hidden gems — tap Reload to retry', 'error');
    })
    .finally(function () {
      _gemsLoading = false;
      if (btn) btn.textContent = '✨ Hidden Gems';
    });
}

// ── Hidden Gems: plot into a dedicated layerGroup ─────────────────────────

function _plotGems(gems) {
  if (!_map) return;

  // Tear down any previous layer
  if (gemsLayer) { _map.removeLayer(gemsLayer); gemsLayer = null; }

  var persona = null;
  try { persona = JSON.parse(localStorage.getItem('tripmind_persona') || 'null'); } catch (_) {}

  gemsLayer = L.layerGroup();

  var validGems = gems.filter(function (g) { return g.lat && g.lng; });

  validGems.forEach(function (gem) {
    var icon = L.divIcon({
      className:   '',
      html:        '<div class="gem-marker"></div>',
      iconSize:    [16, 16],
      iconAnchor:  [8, 8],
      popupAnchor: [0, -12]
    });

    var marker = L.marker([gem.lat, gem.lng], { icon: icon, zIndexOffset: 400 });
    marker.bindPopup(_buildGemPopupHtml(gem, persona), { maxWidth: 220, className: 'tripmind-popup' });
    marker._gemData = gem; // stored for post-photo-fetch popup update
    gemsLayer.addLayer(marker);
  });

  // Respect current toggle state: only add to map if visible
  if (_gemsVisible) _map.addLayer(gemsLayer);

  // Fetch photos for gem locations; update each gem's popup content when done
  var gemNames = validGems.map(function (g) { return g.name; });
  _fetchPhotos(gemNames).then(function () {
    if (!gemsLayer) return;
    var p = null;
    try { p = JSON.parse(localStorage.getItem('tripmind_persona') || 'null'); } catch (_) {}
    gemsLayer.getLayers().forEach(function (m) {
      if (m._gemData) m.setPopupContent(_buildGemPopupHtml(m._gemData, p));
    });
  });
}

// ── Hidden Gems: popup HTML ───────────────────────────────────────────────

function _buildGemPopupHtml(gem, persona) {
  var emoji    = persona ? (persona.emoji || '✨') : '✨';
  var type     = gem.type ? ('<span class="gem-type-badge">' + _esc(gem.type) + '</span>') : '';
  var photoHtml = _buildPhotoHtml(photoCache[gem.name] || null, '✨');
  return (
    '<div class="tripmind-popup-inner">' +
      photoHtml +
      '<div class="popup-body gem-popup">' +
        '<div class="gem-popup-header"><span>✨ Hidden Gem</span>' + type + '</div>' +
        '<div class="gem-popup-name">'         + _esc(gem.name)       + '</div>' +
        (gem.secret
          ? '<div class="gem-popup-secret">'   + _esc(gem.secret)     + '</div>'
          : '') +
        (gem.guideQuote
          ? '<div class="gem-popup-quote">'    + _esc(emoji) + '&nbsp;"' + _esc(gem.guideQuote) + '"</div>'
          : '') +
        '<div class="gem-popup-disclaimer">🤫&nbsp;Not on most tourist maps</div>' +
      '</div>' +
    '</div>'
  );
}

// ── Day filter bar ────────────────────────────────────────────────────────

function _buildDayBar() {
  var bar = document.getElementById('map-day-bar');
  if (!bar) return;

  // Collect distinct day numbers that have at least one geocoded marker
  var daySet = {};
  _markers.forEach(function (m) { m.days.forEach(function (d) { daySet[d] = true; }); });
  var days = Object.keys(daySet).map(Number).sort(function (a, b) { return a - b; });

  if (days.length < 2) { bar.classList.add('hidden'); return; }  // no point showing for 1 day

  var html = '<button class="map-day-btn active" data-day="all" onclick="setMapDay(\'all\')">All Days</button>';
  days.forEach(function (d) {
    html += '<button class="map-day-btn" data-day="' + d + '" onclick="setMapDay(' + d + ')">Day ' + d + '</button>';
  });
  bar.innerHTML = html;
  bar.classList.remove('hidden');
}

// ── Filter: category ─────────────────────────────────────────────────────

function setMapFilter(category) {
  _activeFilter = category;
  document.querySelectorAll('.map-filter-btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.dataset.cat === category);
  });
  _applyVisibility(true);
}

// ── Filter: day ───────────────────────────────────────────────────────────

function setMapDay(day) {
  _activeDay = (day === 'all') ? 'all' : Number(day);

  document.querySelectorAll('.map-day-btn').forEach(function (btn) {
    var val = btn.dataset.day === 'all' ? 'all' : Number(btn.dataset.day);
    btn.classList.toggle('active', val === _activeDay);
  });

  _clearRoute();
  _applyVisibility(true);  // fade-in + flyToBounds

  if (_activeDay !== 'all') _drawRoute(_activeDay);
}

// ── Visibility: apply both category and day filters ───────────────────────

function _applyVisibility(animate) {
  var activeBoundsMarkers = [];

  _markers.forEach(function (m) {
    var catOk = (_activeFilter === 'all') || (m.category === _activeFilter);
    var dayOk = (_activeDay   === 'all') || (m.days.indexOf(_activeDay) !== -1);

    if (!catOk) {
      // Category filter: remove from map entirely
      if (_map.hasLayer(m.marker)) m.marker.remove();
      return;
    }

    // Category matches — always keep the marker on the map
    if (!_map.hasLayer(m.marker)) m.marker.addTo(_map);

    // Day filter: opacity only — markers are NEVER removed for day filtering
    if (dayOk) {
      m.marker.setOpacity(1);
      activeBoundsMarkers.push(m);
    } else {
      m.marker.setOpacity(0.15);
    }
  });

  // Fly to fit only the active-day markers
  if (activeBoundsMarkers.length && animate) {
    var group = L.featureGroup(activeBoundsMarkers.map(function (m) { return m.marker; }));
    _map.flyToBounds(group.getBounds().pad(0.25), { duration: 0.6, easeLinearity: 0.5 });
  }
}

// ── Route line ────────────────────────────────────────────────────────────

function _drawRoute(dayNum) {
  // Get all geocoded blocks for this day, sorted by time
  var dayBlocks = _blockCoords
    .filter(function (bc) { return bc.block._dayNum === dayNum; })
    .sort(function (a, b) { return _parseTime(a.block.time) - _parseTime(b.block.time); });

  if (dayBlocks.length < 2) return;

  // Deduplicate consecutive identical locations
  var latlngs = [];
  var lastKey = null;
  dayBlocks.forEach(function (bc) {
    var key = bc.latLng[0] + '|' + bc.latLng[1];
    if (key !== lastKey) { latlngs.push(bc.latLng); lastKey = key; }
  });

  if (latlngs.length < 2) return;

  // Solid route line
  var line = L.polyline(latlngs, {
    color:   ROUTE_COLOR,
    weight:  2,
    opacity: 0.6
  }).addTo(_map);
  _routeLayers.push(line);

  // Bearing-rotated arrow divIcon at each segment midpoint
  for (var i = 0; i < latlngs.length - 1; i++) {
    var mid = [
      (latlngs[i][0] + latlngs[i + 1][0]) / 2,
      (latlngs[i][1] + latlngs[i + 1][1]) / 2
    ];
    // ➤ naturally points right (East). CSS rotation is from North, so offset by -90°.
    var rotation = _bearing(latlngs[i], latlngs[i + 1]) - 90;
    var arrowIcon = L.divIcon({
      className: '',
      html: '<div style="color:#ff6b6b;font-size:16px;line-height:1;' +
            'transform:rotate(' + rotation + 'deg);transform-origin:center center">➤</div>',
      iconSize:   [16, 16],
      iconAnchor: [8, 8]
    });
    _routeLayers.push(
      L.marker(mid, { icon: arrowIcon, interactive: false, zIndexOffset: 200 }).addTo(_map)
    );
  }
}

// Compass bearing from A to B in degrees (0 = North, 90 = East)
function _bearing(from, to) {
  var R    = Math.PI / 180;
  var lat1 = from[0] * R, lat2 = to[0] * R;
  var dLng = (to[1] - from[1]) * R;
  var y = Math.sin(dLng) * Math.cos(lat2);
  var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function _clearRoute() {
  _routeLayers.forEach(function (layer) { layer.remove(); });
  _routeLayers = [];
}

// Parse "9:00 AM" / "14:30" → minutes since midnight for sorting
function _parseTime(str) {
  if (!str) return 9999;
  var s   = String(str).trim().toUpperCase();
  var pm  = s.indexOf('PM') !== -1;
  var am  = s.indexOf('AM') !== -1;
  s = s.replace(/[^0-9:]/g, '');
  var parts = s.split(':');
  var h = parseInt(parts[0], 10) || 0;
  var m = parseInt(parts[1], 10) || 0;
  if (pm && h !== 12) h += 12;
  if (am && h === 12) h = 0;
  return h * 60 + m;
}

// ── Geolocation ───────────────────────────────────────────────────────────

function _startGeolocation() {
  if (!navigator.geolocation) return;
  navigator.geolocation.getCurrentPosition(
    function (pos) {
      _userLatLng = [pos.coords.latitude, pos.coords.longitude];
      _updateUserDot(_userLatLng);
      if (_watchId === null) {
        _watchId = navigator.geolocation.watchPosition(
          function (p) { _userLatLng = [p.coords.latitude, p.coords.longitude]; _updateUserDot(_userLatLng); },
          function ()  { /* silent */ },
          { enableHighAccuracy: false, maximumAge: 10000, timeout: 20000 }
        );
      }
    },
    function (err) { if (err.code === err.PERMISSION_DENIED) _showLocationDenied(); },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 }
  );
}

function _updateUserDot(latLng) {
  if (!_map) return;
  if (_userMarker) _userMarker.remove();
  var icon = L.divIcon({
    className: '', html: '<div class="user-location-dot"></div>',
    iconSize: [18, 18], iconAnchor: [9, 9]
  });
  _userMarker = L.marker(latLng, { icon: icon, zIndexOffset: 1000 }).addTo(_map);
}

function centerOnUser() {
  if (!_userLatLng) { _showMapToast('Your location is not available yet — allow it in the browser prompt.', 'info'); return; }
  _map.setView(_userLatLng, 15);
}

function _showLocationDenied() {
  var el = document.getElementById('map-denied-banner');
  if (el) el.classList.remove('hidden');
}

// ── Toast ─────────────────────────────────────────────────────────────────

function _showMapToast(msg, type) {
  var wrap = document.getElementById('tab-map');
  if (!wrap) return;
  var toast = document.createElement('div');
  toast.className = 'map-toast' +
    (type === 'error'   ? ' map-toast-error'   : '') +
    (type === 'success' ? ' map-toast-success' : '');
  toast.textContent = msg;
  wrap.style.position = 'relative';
  wrap.appendChild(toast);
  setTimeout(function () { if (toast.parentNode) toast.parentNode.removeChild(toast); },
    type === 'error' ? 4500 : 3000);
}
