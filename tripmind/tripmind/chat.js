/**
 * chat.js — Replanning chat interface
 * Persona affects ONLY tone — never structure, costs, or day logic.
 * Uses persona.emoji and persona.vibe (updated field names from data.js).
 */

const CHAT_HISTORY_KEY = 'tripmind_chat_history';

let _chatProfile  = null;
let _chatMessages = []; // { role: 'user'|'assistant', content: string, ts: ISO }

function initChat(profile) {
  _chatProfile  = profile;
  _chatMessages = loadChatHistory();
  renderChat();
}

// ── Persona resolution ────────────────────────────────────────────────
// Checks profile.personaId first, then tripmind_persona from localStorage.

function resolvePersona() {
  var id = (_chatProfile && _chatProfile.personaId) || null;
  if (!id) {
    try {
      var saved = JSON.parse(localStorage.getItem('tripmind_persona') || 'null');
      if (saved && saved.id) id = saved.id;
    } catch (_) {}
  }
  return PERSONAS.find(function (p) { return p.id === id; }) || PERSONAS[0];
}

// ── Render ────────────────────────────────────────────────────────────

function renderChat() {
  const container = document.getElementById('tab-chat');
  if (!container) return;

  const persona = resolvePersona();

  container.innerHTML = `
    <div class="chat-wrap">
      <div class="chat-persona-bar">
        <span class="chat-persona-avatar">${_getAvatarHtml(persona, 44, 'guide-avatar')}</span>
        <div class="chat-persona-info">
          <div class="chat-persona-name">${persona.name}</div>
          <div class="chat-persona-tagline">${persona.vibe}</div>
        </div>
        <button class="btn btn-ghost btn-sm" onclick="clearChatHistory()" title="Clear chat">Clear</button>
      </div>

      <div class="chat-messages" id="chat-messages">
        ${_chatMessages.length === 0 ? renderWelcomeMessage(persona) : _chatMessages.map(renderMessage).join('')}
      </div>

      <div class="chat-suggestions" id="chat-suggestions">
        ${renderSuggestions()}
      </div>

      <div class="chat-input-area">
        <textarea
          id="chat-input"
          class="chat-textarea"
          placeholder="Ask your guide anything — swap activities, find restaurants, adjust the pace…"
          rows="2"
          onkeydown="chatKeyDown(event)"
        ></textarea>
        <button class="chat-send-btn" id="chat-send" onclick="sendChatMessage()">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="22" y1="2" x2="11" y2="13"></line>
            <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
          </svg>
        </button>
      </div>
    </div>
  `;

  scrollChatToBottom();
}

function renderWelcomeMessage(persona) {
  // Try to surface the saved greeting from persona.html's API call
  var greeting = null;
  try {
    var guide = JSON.parse(localStorage.getItem('tripmind_guide') || 'null');
    if (guide && guide.greeting) greeting = guide.greeting;
  } catch (_) {}

  var welcome = greeting ||
    ("Hey, I'm " + persona.name + " — " + persona.vibe.toLowerCase() + ". " +
     "Ask me anything about Austin: swap activities, find the best spots, tweak your schedule, or just chat about what to expect.");

  return `
    <div class="chat-message assistant">
      <div class="msg-avatar">${_getAvatarHtml(persona, 36)}</div>
      <div class="msg-bubble">${escHtmlC(welcome)}</div>
    </div>
  `;
}

function renderMessage(msg) {
  const persona = resolvePersona();
  const isUser  = msg.role === 'user';
  return `
    <div class="chat-message ${isUser ? 'user' : 'assistant'}">
      ${!isUser ? `<div class="msg-avatar">${_getAvatarHtml(persona, 36)}</div>` : ''}
      <div class="msg-bubble">${formatMessageContent(msg.content)}</div>
      ${isUser ? `<div class="msg-avatar user-avatar">You</div>` : ''}
    </div>
  `;
}

function renderSuggestions() {
  const suggestions = [
    'Recommend the best BBQ spots in Austin',
    'Make Day 2 more relaxed',
    'Find live music venues on 6th Street',
    'Add an outdoor activity to the itinerary',
    "What's the best way to get around Austin?"
  ];
  return suggestions.map(s => `
    <button class="suggestion-chip" onclick="useSuggestion(this)">${escHtmlC(s)}</button>
  `).join('');
}

// ── Send message ───────────────────────────────────────────────────────

async function sendChatMessage() {
  const textarea = document.getElementById('chat-input');
  const text = textarea?.value.trim();
  if (!text) return;

  textarea.value = '';
  textarea.style.height = 'auto';

  const userMsg = { role: 'user', content: text, ts: new Date().toISOString() };
  _chatMessages.push(userMsg);
  appendMessageToDOM(userMsg);

  const typingId = showTypingIndicator();
  document.getElementById('chat-send').disabled = true;

  try {
    const systemPrompt     = buildChatSystemPrompt();
    const conversationText = buildConversationContext(text);
    const response         = await callClaude(systemPrompt, conversationText, 600);

    removeTypingIndicator(typingId);

    // Display the guide's reply as plain text — no JSON parsing needed
    const assistantMsg = { role: 'assistant', content: response, ts: new Date().toISOString() };
    _chatMessages.push(assistantMsg);
    appendMessageToDOM(assistantMsg);
    saveChatHistory();

    // ── Change-intent detection ───────────────────────────────────────────
    // If the guide's reply mentions schedule/change keywords, offer a
    // one-click confirmation bar to regenerate the itinerary JSON.
    if (containsChangeIntent(response)) {
      appendConfirmBar(response);
    }

  } catch (err) {
    removeTypingIndicator(typingId);
    const errMsg = {
      role: 'assistant',
      content: 'Sorry, I ran into an issue: ' + err.message + '. Please try again.',
      ts: new Date().toISOString(),
      isError: true
    };
    _chatMessages.push(errMsg);
    appendMessageToDOM(errMsg);
  } finally {
    document.getElementById('chat-send').disabled = false;
    scrollChatToBottom();
    const sug = document.getElementById('chat-suggestions');
    if (sug && _chatMessages.filter(m => m.role === 'user').length >= 1) sug.style.display = 'none';
  }
}

function appendMessageToDOM(msg) {
  const persona   = resolvePersona();
  const container = document.getElementById('chat-messages');
  if (!container) return;

  const div    = document.createElement('div');
  const isUser = msg.role === 'user';
  div.className = 'chat-message ' + msg.role;
  div.innerHTML =
    (!isUser ? `<div class="msg-avatar">${_getAvatarHtml(persona, 36)}</div>` : '') +
    `<div class="msg-bubble ${msg.isError ? 'msg-error' : ''}">${formatMessageContent(msg.content)}</div>` +
    (isUser  ? `<div class="msg-avatar user-avatar">You</div>` : '');
  container.appendChild(div);
  scrollChatToBottom();
}

function showTypingIndicator() {
  const container = document.getElementById('chat-messages');
  const persona   = resolvePersona();
  const id  = 'typing-' + Date.now();
  const div = document.createElement('div');
  div.id        = id;
  div.className = 'chat-message assistant';
  div.innerHTML =
    `<div class="msg-avatar">${_getAvatarHtml(persona, 36)}</div>` +
    `<div class="msg-bubble typing-bubble"><span></span><span></span><span></span></div>`;
  container?.appendChild(div);
  scrollChatToBottom();
  var guideAvatar = document.querySelector('.guide-avatar');
  if (guideAvatar) guideAvatar.classList.add('avatar-thinking');
  return id;
}

function removeTypingIndicator(id) {
  document.getElementById(id)?.remove();
  var guideAvatar = document.querySelector('.guide-avatar');
  if (guideAvatar) guideAvatar.classList.remove('avatar-thinking');
}

// ── System prompt ───────────────────────────────────────────────────────

function buildChatSystemPrompt() {
  var profile = _chatProfile || {};

  // localName from tripmind_guide (set by persona.html Claude call)
  var guide = null;
  try { guide = JSON.parse(localStorage.getItem('tripmind_guide') || 'null'); } catch (_) {}
  var localName = (guide && guide.localName) || resolvePersona().name;

  // Persona descriptor from tripmind_persona
  var personaObj = null;
  try { personaObj = JSON.parse(localStorage.getItem('tripmind_persona') || 'null'); } catch (_) {}
  var personaDesc = (personaObj && (personaObj.vibe || personaObj.name)) || resolvePersona().vibe;

  // Full profile from localStorage
  var fullProfile = profile;
  try {
    var saved = JSON.parse(localStorage.getItem('tripmind_profile') || 'null');
    if (saved) fullProfile = saved;
  } catch (_) {}

  // Current itinerary
  var itinerary = null;
  try { itinerary = JSON.parse(localStorage.getItem('tripmind_itinerary') || 'null'); } catch (_) {}

  var destination = fullProfile.destination || profile.destination || 'Austin, Texas';

  return 'You are ' + localName + ', a travel guide with the personality of ' + personaDesc + '. ' +
    'You are helping the user plan their trip to ' + destination + '. ' +
    'The current itinerary is: ' + JSON.stringify(itinerary) + '. ' +
    "The user's profile is: " + JSON.stringify(fullProfile) + '. ' +
    'Respond naturally and conversationally, fully in character. ' +
    'When suggesting itinerary changes, describe them clearly in plain language. ' +
    'Do NOT output JSON — speak like a real person.';
}

function buildConversationContext(latestMessage) {
  const history = _chatMessages.slice(-10);
  const formatted = history
    .filter(m => !(m.role === 'user' && m.content === latestMessage))
    .map(m => (m.role === 'user' ? 'Traveller' : 'Guide') + ': ' + m.content)
    .join('\n\n');
  return formatted
    ? 'Previous conversation:\n' + formatted + '\n\nTraveller: ' + latestMessage
    : latestMessage;
}

// ── Helpers ──────────────────────────────────────────────────────────────

function useSuggestion(btn) {
  const textarea = document.getElementById('chat-input');
  if (textarea) { textarea.value = btn.textContent; textarea.focus(); }
}

function chatKeyDown(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChatMessage(); }
}

function scrollChatToBottom() {
  const el = document.getElementById('chat-messages');
  if (el) el.scrollTop = el.scrollHeight;
}

function loadChatHistory() {
  try { return JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY) || '[]'); }
  catch (_) { return []; }
}

function saveChatHistory() {
  localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify(_chatMessages.slice(-50)));
}

function clearChatHistory() {
  _chatMessages = [];
  localStorage.removeItem(CHAT_HISTORY_KEY);
  renderChat();
}

function formatMessageContent(text) {
  if (!text) return '';
  return escHtmlC(text)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g,     '<em>$1</em>')
    .replace(/^- (.+)$/gm,    '<li>$1</li>')
    .replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g,   '<br>');
}

function escHtmlC(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// Background colours matching data.js personas
var _AVATAR_BG = { willie:'#b6e3f4', mcconaughey:'#c0aede', linklater:'#d1f4d1', rogan:'#ffd5dc', manning:'#ffe4b5' };

function _avatarFallbackSrc(personaId, emoji, size) {
  var bg = _AVATAR_BG[personaId] || '#e2e8f0';
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 100 100">' +
    '<circle cx="50" cy="50" r="50" fill="' + bg + '"/>' +
    '<text x="50" y="64" text-anchor="middle" font-size="48">' + emoji + '</text>' +
    '</svg>';
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function _getAvatarHtml(persona, size, extraClass) {
  if (!persona || !persona.avatar) {
    return persona ? persona.emoji : '🧭';
  }
  var sz = size + 'px';
  var pid = persona.id || '';
  var emo = persona.emoji || '';
  var cls = extraClass ? ' class="' + extraClass + '"' : '';
  return '<img src="' + persona.avatar + '" alt="' + emo + '"' + cls + ' ' +
    'width="' + size + '" height="' + size + '" ' +
    'crossorigin="anonymous" loading="lazy" ' +
    'style="width:' + sz + ';height:' + sz + ';border-radius:50%;object-fit:cover;object-position:center top;display:block" ' +
    'onerror="this.onerror=null;this.src=_avatarFallbackSrc(\'' + pid + '\',\'' + emo + '\',' + size + ')">';
}

// ── Change-intent detection ───────────────────────────────────────────────

function containsChangeIntent(text) {
  var lower = text.toLowerCase();
  var keywords = ['day', 'morning', 'afternoon', 'evening', 'move', 'swap', 'add', 'replace', 'reorganize'];
  return keywords.some(function (kw) { return lower.indexOf(kw) !== -1; });
}

// ── Itinerary confirm bar ─────────────────────────────────────────────────
// Appended below the guide's message when a change is detected.
// The guide message is stored by barId; onclick passes only the barId string.

var _pendingGuideMessages = {};

function appendConfirmBar(guideMessage) {
  var container = document.getElementById('chat-messages');
  if (!container) return;

  var barId = 'cbar-' + Date.now();
  _pendingGuideMessages[barId] = guideMessage;

  var bar = document.createElement('div');
  bar.id        = barId;
  bar.className = 'chat-confirm-bar';
  bar.innerHTML =
    '<span class="cbar-text">Update your itinerary with this plan?</span>' +
    '<button class="cbar-yes" onclick="confirmItineraryUpdate(\'' + barId + '\')">✅ Yes, update itinerary</button>' +
    '<button class="cbar-no"  onclick="dismissConfirmBar(\'' + barId + '\')">✕ Keep current</button>';

  container.appendChild(bar);
  scrollChatToBottom();
}

async function confirmItineraryUpdate(barId) {
  var guideMessage = _pendingGuideMessages[barId];
  if (!guideMessage) return;

  // Lock the bar during the API call
  var bar    = document.getElementById(barId);
  var yesBtn = bar ? bar.querySelector('.cbar-yes') : null;
  var noBtn  = bar ? bar.querySelector('.cbar-no')  : null;
  if (yesBtn) { yesBtn.disabled = true; yesBtn.textContent = 'Updating…'; }
  if (noBtn)  noBtn.disabled = true;

  // ── Guard: itinerary must exist ─────────────────────────────────────────
  var rawItin = localStorage.getItem('tripmind_itinerary');
  if (!rawItin) {
    showToast('No itinerary found — generate one first', 'error');
    if (yesBtn) { yesBtn.disabled = false; yesBtn.textContent = '✅ Yes, update itinerary'; }
    if (noBtn)  noBtn.disabled = false;
    return;
  }

  var currentItinerary = null;
  try { currentItinerary = JSON.parse(rawItin); } catch (_) {}
  if (!currentItinerary || !Array.isArray(currentItinerary.days)) {
    showToast('No itinerary found — generate one first', 'error');
    if (yesBtn) { yesBtn.disabled = false; yesBtn.textContent = '✅ Yes, update itinerary'; }
    if (noBtn)  noBtn.disabled = false;
    return;
  }

  // ── Compact itinerary context to keep prompt short ──────────────────────
  // Full JSON with notes/URLs can be 3000+ chars; send day/block summary instead.
  var itinSummary = currentItinerary.days.map(function (day) {
    var blocks = (day.blocks || []).map(function (b, i) {
      return i + ': ' + (b.time || '') + ' ' + (b.activity || b.name || '') +
        (b.location ? ' @ ' + b.location : '') +
        (b.estimatedCost != null ? ' ($' + b.estimatedCost + ')' : '') +
        (b.category ? ' [' + b.category + ']' : '');
    }).join(' | ');
    return 'Day ' + day.day + ' (' + (day.date || '') + '): ' + blocks;
  }).join('\n');

  var system =
    'You are a JSON travel planner for Austin TX. Read the current itinerary and the proposed change. ' +
    'Return ONLY a valid updated itinerary JSON in the exact same structure as the original. ' +
    'No explanation, no markdown.';

  var userMsg =
    'Current itinerary structure (JSON schema reference):\n' + JSON.stringify(currentItinerary).slice(0, 1200) +
    '\n\nCurrent itinerary day/activity summary:\n' + itinSummary +
    '\n\nProposed change from guide:\n' + guideMessage +
    '\n\nReturn the COMPLETE updated itinerary JSON matching the original schema exactly.';

  // ── Debug logging ────────────────────────────────────────────────────────
  console.log('[TripMind] confirmItineraryUpdate — system prompt:\n', system);
  console.log('[TripMind] confirmItineraryUpdate — user message:\n', userMsg);
  console.log('[TripMind] tripmind_itinerary (first 200 chars):', rawItin.slice(0, 200));

  try {
    // 2048 tokens — a 3-5 day itinerary JSON requires ~1500-2500 tokens to output fully.
    // 400 always truncated mid-JSON, causing every parse to fail.
    var raw = await callClaude(system, userMsg, 2048);

    console.log('[TripMind] raw API response (first 300 chars):', raw.slice(0, 300));

    // ── Parse — fence-strip first, then bracket-match fallback ─────────────
    var newItin = null;

    // Cause 2 fix: strip ``` fences in all forms before parsing
    var cleaned = raw.replace(/```json|```/g, '').trim();
    try { newItin = JSON.parse(cleaned); } catch (_) {}

    // Bracket-match fallback for any remaining leading/trailing text
    if (!newItin) {
      var s = cleaned.indexOf('{');
      if (s !== -1) {
        var depth2 = 0, inStr2 = false, esc2 = false, end2 = -1;
        for (var i = s; i < cleaned.length; i++) {
          var c = cleaned[i];
          if (esc2)        { esc2 = false; continue; }
          if (c === '\\')  { esc2 = true;  continue; }
          if (c === '"')   { inStr2 = !inStr2; continue; }
          if (inStr2)      continue;
          if (c === '{')   depth2++;
          if (c === '}' && --depth2 === 0) { end2 = i; break; }
        }
        if (end2 !== -1) {
          try { newItin = JSON.parse(cleaned.slice(s, end2 + 1)); } catch (_) {}
        }
      }
    }

    // Normalise wrapper objects Claude sometimes returns
    if (newItin && newItin.itinerary) newItin = newItin.itinerary;

    if (!newItin || !Array.isArray(newItin.days) || newItin.days.length === 0) {
      console.error('[TripMind] Parsed value failed validation:', newItin);
      throw new Error('Response did not contain a valid itinerary. Try rephrasing.');
    }

    console.log('[TripMind] Parsed itinerary OK —', newItin.days.length, 'days');

    newItin.generatedAt = new Date().toISOString();
    localStorage.setItem('tripmind_itinerary', JSON.stringify(newItin));
    if (typeof renderItinerary === 'function') renderItinerary(newItin);

    delete _pendingGuideMessages[barId];
    if (bar) bar.remove();

    showToast('✅ Itinerary updated!', 'success');
    var guideAvatar = document.querySelector('.guide-avatar');
    if (guideAvatar) {
      guideAvatar.classList.add('avatar-happy');
      setTimeout(function () { guideAvatar.classList.remove('avatar-happy'); }, 800);
    }

  } catch (err) {
    // Log the full error object so the exact failure is visible in the console
    console.error('[TripMind] confirmItineraryUpdate failed:', err);
    if (yesBtn) { yesBtn.disabled = false; yesBtn.textContent = '✅ Yes, update itinerary'; }
    if (noBtn)  noBtn.disabled = false;
    showToast('Update failed — try again', 'error');
  }
}

function dismissConfirmBar(barId) {
  delete _pendingGuideMessages[barId];
  var bar = document.getElementById(barId);
  if (bar) bar.remove();
}

// ── Itinerary update ─────────────────────────────────────────────────────

function applyItineraryUpdate(update) {
  try {
    var itin = JSON.parse(localStorage.getItem('tripmind_itinerary') || 'null');
    if (!itin || !Array.isArray(itin.days)) return;

    var dayObj = itin.days.find(function(d) { return d.day === update.day; });
    if (!dayObj || !Array.isArray(dayObj.blocks)) return;

    if (update.blockIndex >= 0 && update.blockIndex < dayObj.blocks.length) {
      dayObj.blocks[update.blockIndex] = update.updatedBlock;
    } else {
      // blockIndex out of range — append as a new block
      dayObj.blocks.push(update.updatedBlock);
    }

    localStorage.setItem('tripmind_itinerary', JSON.stringify(itin));

    // Re-render the itinerary tab in-place (renderItinerary is in itinerary.js)
    if (typeof renderItinerary === 'function') renderItinerary(itin);

    showToast('Itinerary updated!');
  } catch (e) {
    console.error('applyItineraryUpdate failed:', e);
  }
}

// ── Toast ────────────────────────────────────────────────────────────────

function showToast(msg, type) {
  var toast = document.createElement('div');
  toast.className = 'chat-toast' + (type === 'error' ? ' chat-toast-error' : '');
  toast.textContent = msg;
  document.body.appendChild(toast);
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { toast.classList.add('chat-toast-visible'); });
  });
  var duration = type === 'error' ? 4000 : 3000;
  setTimeout(function () {
    toast.classList.remove('chat-toast-visible');
    setTimeout(function () { toast.remove(); }, 300);
  }, duration);
}
