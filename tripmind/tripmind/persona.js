/**
 * persona.js — Guide persona system
 * Works with the Austin-specific PERSONAS defined in data.js.
 * Persona affects ONLY tone — never structure, costs, or itinerary logic.
 */

function getPersona(id) {
  return PERSONAS.find(p => p.id === id) || PERSONAS[0];
}

/**
 * Build a system prompt that injects tone only.
 * Itinerary structure, costs, and day logic are never altered by persona.
 */
function buildPersonaSystemPrompt(personaId, profile) {
  const persona  = getPersona(personaId);
  const dest     = (profile && profile.destination) || 'Austin, Texas';
  const style    = (profile && profile.travelStyle)  || 'comfortable';
  const rawInterests = (profile && profile.interests) || [];
  const interests = rawInterests
    .map(function (id) { var i = INTERESTS.find(function (x) { return x.id === id; }); return i ? i.label : id; })
    .join(', ') || 'general sightseeing';

  var focusStr = (persona.focus || []).join(', ');

  return 'You are ' + persona.name + ', a local Austin guide with the following communication style.\n\n' +
    'TONE: ' + persona.tone + '\n' +
    'SIGNATURE FOCUS AREAS: ' + focusStr + '\n\n' +
    'TRIP CONTEXT:\n' +
    '- Destination: ' + dest + '\n' +
    '- Travel style: ' + style + '\n' +
    '- Traveller interests: ' + interests + '\n\n' +
    'STRICT RULES — these never change regardless of persona:\n' +
    '- Never alter itinerary day structure, activity order, or estimated costs\n' +
    '- Never invent booking links or phone numbers\n' +
    '- Only use persona tone to colour language, greetings, and suggestions\n' +
    '- Keep responses concise unless the user explicitly asks for detail\n' +
    '- Always give practical, accurate Austin-specific information';
}

/**
 * Render a compact persona card used inside the onboarding wizard (Step 6).
 * Uses the updated field names: emoji, vibe, description.
 */
function renderPersonaCard(persona, isSelected) {
  return [
    '<div class="persona-card ' + (isSelected ? 'selected' : '') + '" data-persona-id="' + persona.id + '" role="button" tabindex="0">',
    '  <div class="persona-avatar">' + persona.emoji + '</div>',
    '  <div class="persona-info">',
    '    <div class="persona-name">' + persona.name + '</div>',
    '    <div class="persona-tagline">' + persona.vibe + '</div>',
    '    <div class="persona-desc">' + persona.description + '</div>',
    '  </div>',
    '  <div class="persona-check">✓</div>',
    '</div>'
  ].join('\n');
}

/**
 * Render the compact badge shown in the app header.
 */
function renderPersonaBadge(personaId) {
  var persona = getPersona(personaId);
  var el = document.getElementById('persona-badge');
  if (!el) return;
  el.innerHTML =
    '<span class="badge-avatar">' + persona.emoji + '</span>' +
    '<span class="badge-name">' + persona.name + '</span>';
}

/**
 * Called by app.html after the main app section becomes visible.
 * Also reads the richer guide greeting saved by persona.html if present.
 */
function initPersonaDisplay(personaId) {
  renderPersonaBadge(personaId);

  // Optionally surface the saved guide greeting in the UI
  try {
    var guide = JSON.parse(localStorage.getItem('tripmind_guide') || 'null');
    if (guide && guide.greeting) {
      var greetEl = document.getElementById('guide-greeting');
      if (greetEl) greetEl.textContent = guide.greeting;
    }
  } catch (_) {}
}
