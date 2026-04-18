/**
 * itinerary.js — Itinerary generation, timeline rendering, inline editing
 * Data format: { days: [ { day, date, blocks: [ { time, activity, location,
 *   category, estimatedCost, currency, bookingUrl, notes } ] } ] }
 */

const ITINERARY_KEY = 'tripmind_itinerary';

// In-memory copy so edits don't require repeated JSON.parse
let _itin    = null;
let _profile = null;

// ── Category metadata ──────────────────────────────────────────────────
const CAT = {
  food:          { color: '#f59e0b', bg: 'rgba(245,158,11,.13)', icon: '🍽️',  label: 'Food'          },
  transport:     { color: '#3b82f6', bg: 'rgba(59,130,246,.13)',  icon: '🚌',  label: 'Transport'     },
  activity:      { color: '#22c55e', bg: 'rgba(34,197,94,.13)',   icon: '🎯',  label: 'Activity'      },
  activities:    { color: '#22c55e', bg: 'rgba(34,197,94,.13)',   icon: '🎯',  label: 'Activity'      },
  accommodation: { color: '#8b5cf6', bg: 'rgba(139,92,246,.13)',  icon: '🏨',  label: 'Accommodation' },
  shopping:      { color: '#ec4899', bg: 'rgba(236,72,153,.13)',  icon: '🛍️',  label: 'Shopping'      },
  other:         { color: '#6b7280', bg: 'rgba(107,114,128,.13)', icon: '📌',  label: 'Other'         }
};
function cat(id) { return CAT[id] || CAT.other; }

// ── Prompt ─────────────────────────────────────────────────────────────

function buildUserMessage(profile) {
  const n          = profile.travelers || 1;
  const styleKey   = profile.travelStyle || 'midrange';
  const styleMeta  = {
    budget:    { pace: 'budget-conscious, active',  housing: 'hostel or budget hotel',  food: 'street food and local spots'           },
    midrange:  { pace: 'comfortable, moderate',     housing: '3-star hotel',             food: 'casual dining and local favourites'    },
    luxury:    { pace: 'leisurely, refined',         housing: 'boutique or luxury hotel', food: 'fine dining and curated experiences'   },
    family:    { pace: 'relaxed, family-friendly',  housing: 'family hotel or apartment',food: 'family-friendly restaurants'           },
    romantic:  { pace: 'slow, intimate',             housing: 'boutique hotel',           food: 'romantic restaurants and wine bars'    },
    adventure: { pace: 'active, adventurous',        housing: 'budget hotel or hostel',   food: 'quick meals and local spots'           }
  }[styleKey] || { pace: 'comfortable', housing: 'hotel', food: 'local dining' };

  const groupType = n === 1 ? 'a solo traveler'
    : styleKey === 'romantic' ? `${n} travelers (couple)`
    : styleKey === 'family'   ? `a family of ${n}`
    : `${n} travelers`;

  const interests = (profile.interests || [])
    .map(id => (INTERESTS || []).find(i => i.id === id)?.label || id)
    .join(', ') || 'general sightseeing';

  const currency = profile.currency || 'USD';

  return `Create a travel itinerary for ${groupType} traveling to ${profile.destination || 'Austin, Texas'} from ${profile.startDate} to ${profile.endDate}. Budget tier: ${styleMeta.pace} (total $${profile.budget || 1000} ${currency}). Interests: ${interests}. Pace: ${styleMeta.pace}. Housing: ${styleMeta.housing}. Food style: ${styleMeta.food}. Return JSON: { "days": [ { "day": 1, "date": "YYYY-MM-DD", "blocks": [ { "time": "HH:MM", "activity": "string", "location": "string", "category": "food|transport|activity|accommodation", "estimatedCost": 0, "currency": "${currency}", "bookingUrl": "", "notes": "string" } ] } ] }`;
}

// ── Generate ───────────────────────────────────────────────────────────

function buildItinerarySystemPrompt(profile) {
  // Resolve persona — prefer profile.personaId, then localStorage tripmind_persona
  var personaId = profile && profile.personaId;
  if (!personaId) {
    try {
      var saved = JSON.parse(localStorage.getItem('tripmind_persona') || 'null');
      if (saved && saved.id) personaId = saved.id;
    } catch (_) {}
  }
  var persona = typeof getPersona === 'function' ? getPersona(personaId) : null;
  var personaLine = persona
    ? 'You are ' + persona.name + ', an Austin guide with this tone: ' + persona.tone + '. ' +
      'Your focus areas: ' + (persona.focus || []).join(', ') + '. ' +
      'Write activity names and notes that reflect your personality and perspective. '
    : '';
  return personaLine +
    'You are a travel planner for Austin, Texas. ' +
    'Respond ONLY with valid JSON matching the schema exactly. No explanation, no markdown fences.';
}

function buildUserMessageFromActivities(profile, activities) {
  const n         = profile.travelers || 1;
  const currency  = profile.currency || 'USD';
  const styleKey  = profile.travelStyle || 'midrange';
  const groupType = n === 1 ? 'a solo traveler'
    : styleKey === 'romantic' ? `${n} travelers (couple)`
    : styleKey === 'family'   ? `a family of ${n}`
    : `${n} travelers`;

  const activityList = activities
    .map(a => `- ${a.name} (${a.category}, ${a.priceRange})`)
    .join('\n');

  return `Create a travel itinerary for ${groupType} visiting Austin, Texas from ${profile.startDate} to ${profile.endDate}. Total budget: $${profile.budget || 1000} ${currency}.\n\nBuild the schedule around these chosen activities:\n${activityList}\n\nSpread them across the trip days logically. Fill gaps with meals, transport and rest. Return JSON: { "days": [ { "day": 1, "date": "YYYY-MM-DD", "blocks": [ { "time": "HH:MM", "activity": "string", "location": "string", "category": "food|transport|activity|accommodation", "estimatedCost": 0, "currency": "${currency}", "bookingUrl": "", "notes": "string" } ] } ] }`;
}

async function generateItinerary(profile) {
  const system = buildItinerarySystemPrompt(profile);

  // Prefer selected activities from swipe flow; fall back to profile-based prompt
  let userMessage;
  try {
    const raw = localStorage.getItem('tripmind_selected_activities');
    const selected = raw ? JSON.parse(raw) : null;
    if (selected && Array.isArray(selected) && selected.length > 0) {
      userMessage = buildUserMessageFromActivities(profile, selected);
    }
  } catch (_) {}
  if (!userMessage) userMessage = buildUserMessage(profile);

  // 2048 tokens fits ~3-4 days; more than 800 which always truncated mid-JSON
  const raw = await callClaude(system, userMessage, 2048);

  let data = parseItineraryResponse(raw);

  // Normalise: some models return { itinerary: { days: [...] } }
  if (data.itinerary) data = data.itinerary;
  if (!Array.isArray(data.days) || data.days.length === 0) {
    throw new Error('Response missing "days" array. Please try again.');
  }

  data.generatedAt = new Date().toISOString();
  data.destination = profile.destination;
  localStorage.setItem(ITINERARY_KEY, JSON.stringify(data));
  _itin = data;
  return data;
}

/**
 * Parse Claude's raw text into a { days: [...] } object.
 * Handles three failure modes:
 *   1. Perfect JSON — just JSON.parse it.
 *   2. JSON wrapped in markdown fences — strip fences, then parse.
 *   3. Truncated JSON — extract every complete day object individually
 *      and stitch them into a valid response so the user sees whatever
 *      days Claude managed to finish before hitting the token limit.
 */
function parseItineraryResponse(raw) {
  // Mode 1 & 2 — strip optional markdown fence then parse
  const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  try { return JSON.parse(stripped); } catch (_) {}

  // Mode 3 — truncation recovery: pull out complete day objects.
  // A complete day looks like { "day": N, "date": "...", "blocks": [...] }
  // We scan for "day" keys and try to parse each candidate chunk.
  const days = [];
  const dayPattern = /\{\s*"day"\s*:\s*\d+[\s\S]*?\}\s*(?=[,\]\}]|$)/g;
  let m;
  while ((m = dayPattern.exec(stripped)) !== null) {
    try {
      const candidate = balanceJson(stripped, m.index);
      if (candidate) {
        const parsed = JSON.parse(candidate);
        if (parsed.day && Array.isArray(parsed.blocks)) days.push(parsed);
      }
    } catch (_) {}
  }

  if (days.length > 0) return { days };

  // Last resort — throw a clean error
  throw new Error('Claude returned incomplete JSON. Try again or reduce the trip length.');
}

/**
 * Extract a balanced JSON object/array starting at `startIdx` in `src`.
 * Returns the substring, or null if it never closes.
 */
function balanceJson(src, startIdx) {
  let depth = 0, inStr = false, esc = false;
  for (let i = startIdx; i < src.length; i++) {
    const ch = src[i];
    if (esc)          { esc = false; continue; }
    if (ch === '\\')  { esc = true;  continue; }
    if (ch === '"')   { inStr = !inStr; continue; }
    if (inStr)        continue;
    if (ch === '{' || ch === '[') depth++;
    if (ch === '}' || ch === ']') { depth--; if (depth === 0) return src.slice(startIdx, i + 1); }
  }
  return null; // never closed — truncated
}

// ── Load / init ────────────────────────────────────────────────────────

async function loadItinerary(profile) {
  _profile = profile;
  const container = document.getElementById('tab-itinerary');
  if (!container) return;

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(ITINERARY_KEY) || 'null'); } catch (_) {}

  if (saved && saved.destination !== profile.destination) {
    saved = null;
    localStorage.removeItem(ITINERARY_KEY);
  }

  if (saved) {
    _itin = saved;
    renderItinerary(saved);
  } else {
    showLoading(container);
    try {
      const fresh = await generateItinerary(profile);
      renderItinerary(fresh);
    } catch (err) {
      showError(container, err.message);
    }
  }
}

async function regenerateItinerary() {
  const profile = _profile || JSON.parse(localStorage.getItem('tripmind_profile') || '{}');
  localStorage.removeItem(ITINERARY_KEY);
  _itin = null;
  const container = document.getElementById('tab-itinerary');
  showLoading(container);
  try {
    const fresh = await generateItinerary(profile);
    renderItinerary(fresh);
  } catch (err) {
    showError(container, err.message);
  }
}

// ── Render ─────────────────────────────────────────────────────────────

function renderItinerary(data) {
  const container = document.getElementById('tab-itinerary');
  if (!container) return;

  const daysHtml = (data.days || []).map((day, di) => renderDay(day, di)).join('');

  container.innerHTML = `
    <div class="itin-panel">
      <div class="itin-topbar">
        <div>
          <h2 class="itin-heading">Your Austin Itinerary</h2>
          <p class="itin-meta">${data.days ? data.days.length : 0} days · generated ${fmtRelative(data.generatedAt)}</p>
        </div>
        <div class="itin-topbar-actions">
          <button class="btn btn-ghost btn-sm" onclick="regenerateItinerary()">↺ Regenerate</button>
          <button class="btn-share" onclick="shareTrip()">🔗 Share My Trip</button>
        </div>
      </div>
      <div class="itin-days">${daysHtml}</div>
    </div>
  `;
}

function renderDay(day, di) {
  const blocksHtml = (day.blocks || []).map((block, bi) => renderBlock(block, di, bi)).join('');
  return `
    <div class="t-day" data-day-idx="${di}">
      <div class="t-day-header">
        <span class="t-day-num">Day ${day.day}</span>
        <span class="t-day-date">${fmtDate(day.date)}</span>
      </div>
      <div class="t-blocks">${blocksHtml}</div>
    </div>
  `;
}

function renderBlock(block, di, bi) {
  const c   = cat(block.category);
  const sym = getCurrencySymbol(block.currency || (_profile && _profile.currency) || 'USD');
  const cost = block.estimatedCost > 0 ? `${sym}${block.estimatedCost}` : 'Free';
  const bookHtml = block.bookingUrl && block.bookingUrl.startsWith('http')
    ? `<a class="t-book-btn" href="${escAttr(block.bookingUrl)}" target="_blank" rel="noopener">Book →</a>`
    : '';
  const notesHtml = block.notes
    ? `<button class="t-notes-btn" onclick="toggleNotes('${di}-${bi}')" title="${escAttr(block.notes)}">💬</button>
       <div class="t-notes hidden" id="t-notes-${di}-${bi}">${escHtml(block.notes)}</div>`
    : '';

  return `
    <div class="t-block" id="t-block-${di}-${bi}">
      <div class="t-time">${escHtml(block.time || '')}</div>
      <div class="t-spine">
        <div class="t-dot" style="background:${c.color}"></div>
        <div class="t-line"></div>
      </div>
      <div class="t-card">
        <div class="t-display" id="t-display-${di}-${bi}">
          <div class="t-card-top">
            <span class="t-activity">${escHtml(block.activity || '')}</span>
            <button class="t-edit-btn" onclick="startEditBlock(${di},${bi})">Edit</button>
          </div>
          ${block.location ? `<div class="t-location">📍 ${escHtml(block.location)}</div>` : ''}
          <div class="t-footer">
            <span class="t-cat-badge" style="color:${c.color};background:${c.bg}">${c.icon} ${c.label}</span>
            <span class="t-cost ${block.estimatedCost === 0 ? 'free' : ''}">${cost}</span>
            ${bookHtml}
            ${notesHtml}
          </div>
        </div>
        <div class="t-edit-form hidden" id="t-editform-${di}-${bi}">
          ${renderEditForm(block, di, bi)}
        </div>
      </div>
    </div>
  `;
}

function renderEditForm(block, di, bi) {
  const catOptions = ['food','transport','activity','accommodation','shopping','other']
    .map(c => `<option value="${c}" ${block.category === c ? 'selected' : ''}>${cat(c).icon} ${cat(c).label}</option>`)
    .join('');

  return `
    <div class="edit-grid">
      <div class="edit-row two-col">
        <div class="edit-field">
          <label class="edit-label">Time</label>
          <input type="time" class="edit-input" id="ef-time-${di}-${bi}" value="${escAttr(block.time || '')}">
        </div>
        <div class="edit-field">
          <label class="edit-label">Category</label>
          <select class="edit-input" id="ef-cat-${di}-${bi}">${catOptions}</select>
        </div>
      </div>
      <div class="edit-field">
        <label class="edit-label">Activity</label>
        <input type="text" class="edit-input" id="ef-act-${di}-${bi}" value="${escAttr(block.activity || '')}">
      </div>
      <div class="edit-field">
        <label class="edit-label">Location</label>
        <input type="text" class="edit-input" id="ef-loc-${di}-${bi}" value="${escAttr(block.location || '')}">
      </div>
      <div class="edit-row two-col">
        <div class="edit-field">
          <label class="edit-label">Est. Cost</label>
          <input type="number" class="edit-input" id="ef-cost-${di}-${bi}" value="${block.estimatedCost || 0}" min="0">
        </div>
        <div class="edit-field">
          <label class="edit-label">Currency</label>
          <input type="text" class="edit-input" id="ef-cur-${di}-${bi}" value="${escAttr(block.currency || 'USD')}" maxlength="3">
        </div>
      </div>
      <div class="edit-field">
        <label class="edit-label">Booking URL</label>
        <input type="url" class="edit-input" id="ef-url-${di}-${bi}" value="${escAttr(block.bookingUrl || '')}" placeholder="https://...">
      </div>
      <div class="edit-field">
        <label class="edit-label">Notes</label>
        <textarea class="edit-input edit-textarea" id="ef-notes-${di}-${bi}" rows="2">${escHtml(block.notes || '')}</textarea>
      </div>
    </div>
    <div class="edit-actions">
      <button class="btn btn-primary btn-sm" onclick="saveBlockEdit(${di},${bi})">Save</button>
      <button class="btn btn-ghost btn-sm"   onclick="cancelBlockEdit(${di},${bi})">Cancel</button>
    </div>
  `;
}

// ── Edit actions ────────────────────────────────────────────────────────

function startEditBlock(di, bi) {
  document.getElementById(`t-display-${di}-${bi}`)?.classList.add('hidden');
  document.getElementById(`t-editform-${di}-${bi}`)?.classList.remove('hidden');
}

function cancelBlockEdit(di, bi) {
  document.getElementById(`t-editform-${di}-${bi}`)?.classList.add('hidden');
  document.getElementById(`t-display-${di}-${bi}`)?.classList.remove('hidden');
}

function saveBlockEdit(di, bi) {
  if (!_itin || !_itin.days[di] || !_itin.days[di].blocks[bi]) return;

  const get = (id) => document.getElementById(id);
  const block = _itin.days[di].blocks[bi];

  block.time          = get(`ef-time-${di}-${bi}`)?.value  || block.time;
  block.activity      = get(`ef-act-${di}-${bi}`)?.value   || block.activity;
  block.location      = get(`ef-loc-${di}-${bi}`)?.value   || block.location;
  block.category      = get(`ef-cat-${di}-${bi}`)?.value   || block.category;
  block.estimatedCost = parseFloat(get(`ef-cost-${di}-${bi}`)?.value) || 0;
  block.currency      = get(`ef-cur-${di}-${bi}`)?.value   || block.currency;
  block.bookingUrl    = get(`ef-url-${di}-${bi}`)?.value   || '';
  block.notes         = get(`ef-notes-${di}-${bi}`)?.value || '';

  localStorage.setItem(ITINERARY_KEY, JSON.stringify(_itin));

  // Patch just the affected block DOM instead of full re-render
  const blockEl = document.getElementById(`t-block-${di}-${bi}`);
  if (blockEl) {
    const c   = cat(block.category);
    const sym = getCurrencySymbol(block.currency);
    const cost = block.estimatedCost > 0 ? `${sym}${block.estimatedCost}` : 'Free';
    const bookHtml = block.bookingUrl && block.bookingUrl.startsWith('http')
      ? `<a class="t-book-btn" href="${escAttr(block.bookingUrl)}" target="_blank" rel="noopener">Book →</a>`
      : '';
    const notesHtml = block.notes
      ? `<button class="t-notes-btn" onclick="toggleNotes('${di}-${bi}')" title="${escAttr(block.notes)}">💬</button>
         <div class="t-notes hidden" id="t-notes-${di}-${bi}">${escHtml(block.notes)}</div>`
      : '';

    blockEl.querySelector('.t-dot').style.background = c.color;
    blockEl.querySelector('.t-time').textContent = block.time || '';
    document.getElementById(`t-display-${di}-${bi}`).innerHTML = `
      <div class="t-card-top">
        <span class="t-activity">${escHtml(block.activity)}</span>
        <button class="t-edit-btn" onclick="startEditBlock(${di},${bi})">Edit</button>
      </div>
      ${block.location ? `<div class="t-location">📍 ${escHtml(block.location)}</div>` : ''}
      <div class="t-footer">
        <span class="t-cat-badge" style="color:${c.color};background:${c.bg}">${c.icon} ${c.label}</span>
        <span class="t-cost ${block.estimatedCost === 0 ? 'free' : ''}">${cost}</span>
        ${bookHtml}
        ${notesHtml}
      </div>
    `;
    // Refresh edit form with new values
    document.getElementById(`t-editform-${di}-${bi}`).innerHTML = renderEditForm(block, di, bi);
    cancelBlockEdit(di, bi);
  }
}

// ── Notes toggle ────────────────────────────────────────────────────────

function toggleNotes(key) {
  const el = document.getElementById(`t-notes-${key}`);
  if (el) el.classList.toggle('hidden');
}

// ── Loading / error states ──────────────────────────────────────────────

function showLoading(container) {
  container.innerHTML = `
    <div class="loading-state">
      <div class="loading-spinner"></div>
      <p class="loading-text">Building your Austin itinerary…</p>
      <p class="loading-sub">Claude is crafting your personalised plan</p>
    </div>
  `;
}

function showError(container, message) {
  container.innerHTML = `
    <div class="error-state">
      <div class="error-icon">⚠️</div>
      <p class="error-text">Failed to generate itinerary</p>
      <p class="error-detail">${escHtml(message)}</p>
      <button class="btn btn-primary" onclick="regenerateItinerary()">Try Again</button>
    </div>
  `;
}

// ── Utilities ────────────────────────────────────────────────────────────

function getCurrencySymbol(code) {
  return (CURRENCIES || []).find(c => c.code === code)?.symbol || (code || '$');
}

function fmtDate(str) {
  if (!str) return '';
  try { return new Date(str + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }); }
  catch (_) { return str; }
}

function fmtRelative(iso) {
  if (!iso) return 'just now';
  const mins = Math.round((Date.now() - new Date(iso)) / 60000);
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function escHtml(s) {
  if (!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function escAttr(s) {
  if (!s) return '';
  return String(s).replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// ── Share ────────────────────────────────────────────────────────────────

function shareTrip() {
  const itinerary = JSON.parse(localStorage.getItem('tripmind_itinerary') || '{}');
  const profile   = JSON.parse(localStorage.getItem('tripmind_profile')   || '{}');
  const persona   = JSON.parse(localStorage.getItem('tripmind_persona')   || '{}');

  if (!itinerary.days) {
    showToast('No itinerary to share yet!');
    return;
  }

  let text = `✈️ My Austin Trip Plan\n`;
  text += `📅 ${profile.startDate} → ${profile.endDate}\n`;
  text += `🎸 Guide: ${persona.name || 'TripMind'}\n\n`;

  itinerary.days.forEach(function (day) {
    text += `Day ${day.day} — ${day.theme || day.date}\n`;
    (day.blocks || []).forEach(function (block) {
      text += `  ${block.time} · ${block.activity}\n`;
    });
    text += '\n';
  });

  text += `\nPlanned with TripMind 🤖\n`;
  text += `https://tripmind-austin.netlify.app`;

  if (navigator.share) {
    navigator.share({ title: 'My Austin Trip Plan', text: text })
      .catch(function () { fallbackCopy(text); });
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  navigator.clipboard.writeText(text)
    .then(function ()  { showToast('✅ Trip copied to clipboard!'); })
    .catch(function () { showToast('Could not copy — try again'); });
}
