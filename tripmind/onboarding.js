/**
 * onboarding.js — Traveler profile wizard
 * Destination is locked to Austin, Texas (step 1 auto-filled).
 * Progress bar starts from step 2. Visible steps: 2 → 6.
 */

const ONBOARDING_STEPS = [
  // Step index 0 → displayed as "Step 2"
  {
    id: 'when',
    title: 'When are you going?',
    subtitle: 'Pick your travel dates'
  },
  {
    id: 'who',
    title: "Who's joining you?",
    subtitle: 'Set your group size and travel style'
  },
  {
    id: 'budget',
    title: "What's your budget?",
    subtitle: 'We\'ll keep your spending on track'
  },
  {
    id: 'interests',
    title: 'What do you love?',
    subtitle: 'Pick up to 5 interests to shape your itinerary'
  },
  {
    id: 'guide',
    title: 'Choose your guide',
    subtitle: "Your AI companion's personality — pick the vibe that fits"
  }
];

// Total steps including auto-filled destination (step 1)
const TOTAL_STEPS = ONBOARDING_STEPS.length + 1;

let currentStep = 0; // index into ONBOARDING_STEPS
let draftProfile = {
  destination: 'Austin, Texas' // hardcoded — user never touches this
};

function initOnboarding() {
  const section = document.getElementById('onboarding-section');
  section.innerHTML = `
    <div class="onboarding-container">
      <div class="onboarding-header">
        <div class="logo-mark">✈ TripMind</div>
        <p class="onboarding-tagline">Let's build your perfect Austin adventure</p>
      </div>

      <!-- Auto-filled destination banner (Step 1 ✓) -->
      <div class="destination-banner">
        <div class="dest-step-badge">Step 1 ✓</div>
        <div class="dest-card">
          <span class="dest-icon">📍</span>
          <div class="dest-info">
            <div class="dest-name">Austin, Texas</div>
            <div class="dest-tagline">Live Music Capital of the World</div>
          </div>
        </div>
      </div>

      <!-- Progress bar — starts at step 2 -->
      <div class="progress-bar-wrap">
        <div class="progress-labels">
          <span id="step-label">Step 2 of ${TOTAL_STEPS}</span>
          <span id="step-name">${ONBOARDING_STEPS[0].title}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" id="progress-fill" style="width: ${(1 / ONBOARDING_STEPS.length) * 100}%"></div>
        </div>
      </div>

      <!-- Step content area -->
      <div id="step-content" class="step-content"></div>

      <!-- Navigation -->
      <div class="step-nav">
        <button class="btn btn-ghost" id="back-btn" onclick="onboardingBack()">← Back</button>
        <button class="btn btn-primary" id="next-btn" onclick="onboardingNext()">Continue →</button>
      </div>
    </div>
  `;

  renderStep(0);
}

function renderStep(idx) {
  currentStep = idx;
  const step = ONBOARDING_STEPS[idx];
  const displayStepNum = idx + 2; // Step 1 is the auto-filled destination
  const progressPct = ((idx + 1) / ONBOARDING_STEPS.length) * 100;

  document.getElementById('step-label').textContent = `Step ${displayStepNum} of ${TOTAL_STEPS}`;
  document.getElementById('step-name').textContent = step.title;
  document.getElementById('progress-fill').style.width = `${progressPct}%`;

  const backBtn = document.getElementById('back-btn');
  backBtn.style.visibility = idx === 0 ? 'hidden' : 'visible';

  const nextBtn = document.getElementById('next-btn');
  nextBtn.textContent = idx === ONBOARDING_STEPS.length - 1 ? 'Build My Itinerary 🚀' : 'Continue →';

  const content = document.getElementById('step-content');
  content.innerHTML = `
    <div class="step-header">
      <h2 class="step-title">${step.title}</h2>
      <p class="step-subtitle">${step.subtitle}</p>
    </div>
    <div id="step-fields">${renderStepFields(step.id)}</div>
  `;

  // Wire up persona cards after render
  if (step.id === 'guide') bindPersonaCards();
  if (step.id === 'interests') bindInterestCards();
  if (step.id === 'when') bindDateFields();
}

function renderStepFields(stepId) {
  switch (stepId) {
    case 'when': {
      const today = new Date().toISOString().split('T')[0];
      const oneWeek = new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0];
      const start = draftProfile.startDate || today;
      const end   = draftProfile.endDate   || oneWeek;
      return `
        <div class="field-group two-col">
          <div class="field">
            <label class="field-label">Departure date</label>
            <input type="date" id="f-start" class="field-input" value="${start}" min="${today}">
          </div>
          <div class="field">
            <label class="field-label">Return date</label>
            <input type="date" id="f-end" class="field-input" value="${end}" min="${start}">
          </div>
        </div>
        <p id="nights-display" class="nights-note"></p>
      `;
    }
    case 'who': {
      const travelers = draftProfile.travelers || 2;
      const styleId = draftProfile.travelStyle || 'midrange';
      return `
        <div class="field">
          <label class="field-label">Number of travellers</label>
          <div class="traveler-counter">
            <button class="counter-btn" onclick="changeCount(-1)">−</button>
            <span id="traveler-count" class="counter-value">${travelers}</span>
            <button class="counter-btn" onclick="changeCount(1)">+</button>
          </div>
        </div>
        <div class="field" style="margin-top:1.5rem">
          <label class="field-label">Travel style</label>
          <div class="style-grid">
            ${TRAVEL_STYLES.map(s => `
              <div class="style-card ${s.id === styleId ? 'selected' : ''}" data-style-id="${s.id}" onclick="selectStyle('${s.id}')">
                <span class="style-icon">${s.icon}</span>
                <div class="style-label">${s.label}</div>
                <div class="style-desc">${s.desc}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }
    case 'budget': {
      const budget = draftProfile.budget || 2000;
      const currency = draftProfile.currency || 'USD';
      return `
        <div class="field-group two-col">
          <div class="field">
            <label class="field-label">Total budget</label>
            <div class="budget-input-wrap">
              <span class="currency-symbol" id="currency-symbol">${getCurrencySymbol(currency)}</span>
              <input type="number" id="f-budget" class="field-input budget-input" value="${budget}" min="100" step="50">
            </div>
          </div>
          <div class="field">
            <label class="field-label">Currency</label>
            <select id="f-currency" class="field-input" onchange="updateCurrencySymbol()">
              ${CURRENCIES.map(c => `<option value="${c.code}" ${c.code === currency ? 'selected' : ''}>${c.code} — ${c.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="budget-breakdown" class="budget-breakdown"></div>
      `;
    }
    case 'interests': {
      const selected = draftProfile.interests || [];
      return `
        <div class="interests-grid" id="interests-grid">
          ${INTERESTS.map(i => `
            <div class="interest-chip ${selected.includes(i.id) ? 'selected' : ''}" data-interest-id="${i.id}">
              <span>${i.icon}</span> ${i.label}
            </div>
          `).join('')}
        </div>
        <p class="interests-hint">Select 1–5 interests</p>
      `;
    }
    case 'guide': {
      const selectedId = draftProfile.personaId || PERSONAS[0].id;
      return `
        <div class="personas-list" id="personas-list">
          ${PERSONAS.map(p => renderPersonaCard(p, p.id === selectedId)).join('')}
        </div>
      `;
    }
    default:
      return '';
  }
}

// ── Field helpers ──────────────────────────────────────────────────

function bindDateFields() {
  const startEl = document.getElementById('f-start');
  const endEl   = document.getElementById('f-end');
  if (!startEl || !endEl) return;

  function updateNights() {
    const s = startEl.value;
    const e = endEl.value;
    const el = document.getElementById('nights-display');
    if (!el) return;
    if (s && e && e > s) {
      const days = Math.round((new Date(e) - new Date(s)) / 86400000);
      el.textContent = `${days} night${days !== 1 ? 's' : ''} in Austin`;
    } else {
      el.textContent = '';
    }
  }

  startEl.addEventListener('change', function () {
    if (endEl.value && endEl.value <= startEl.value) endEl.value = '';
    endEl.min = startEl.value;
    updateNights();
  });
  endEl.addEventListener('change', updateNights);
  updateNights();
}

function changeCount(delta) {
  const el = document.getElementById('traveler-count');
  const val = Math.max(1, Math.min(20, parseInt(el.textContent) + delta));
  el.textContent = val;
}

function selectStyle(id) {
  document.querySelectorAll('.style-card').forEach(c => c.classList.remove('selected'));
  document.querySelector(`.style-card[data-style-id="${id}"]`)?.classList.add('selected');
}

function getCurrencySymbol(code) {
  return CURRENCIES.find(c => c.code === code)?.symbol || code;
}

function updateCurrencySymbol() {
  const code = document.getElementById('f-currency')?.value;
  const sym = document.getElementById('currency-symbol');
  if (sym && code) sym.textContent = getCurrencySymbol(code);
}

function bindPersonaCards() {
  document.querySelectorAll('.persona-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.persona-card').forEach(c => c.classList.remove('selected'));
      card.classList.add('selected');
    });
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') card.click(); });
  });
}

function bindInterestCards() {
  document.querySelectorAll('.interest-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const selected = document.querySelectorAll('.interest-chip.selected');
      if (chip.classList.contains('selected')) {
        chip.classList.remove('selected');
      } else if (selected.length < 5) {
        chip.classList.add('selected');
      }
    });
  });
}

// ── Step validation & collection ────────────────────────────────────

function collectStepData(stepId) {
  switch (stepId) {
    case 'when': {
      const start = document.getElementById('f-start')?.value;
      const end   = document.getElementById('f-end')?.value;
      if (!start || !end) return { error: 'Please select both departure and return dates.' };
      if (end <= start)   return { error: 'Return date must be after departure date.' };
      const days = Math.round((new Date(end) - new Date(start)) / 86400000);
      return { startDate: start, endDate: end, numDays: days };
    }
    case 'who': {
      const travelers = parseInt(document.getElementById('traveler-count')?.textContent || '2');
      const styleEl = document.querySelector('.style-card.selected');
      if (!styleEl) return { error: 'Please select a travel style.' };
      return { travelers, travelStyle: styleEl.dataset.styleId };
    }
    case 'budget': {
      const budget = parseFloat(document.getElementById('f-budget')?.value);
      const currency = document.getElementById('f-currency')?.value;
      if (!budget || budget < 50) return { error: 'Please enter a budget of at least 50.' };
      return { budget, currency };
    }
    case 'interests': {
      const selected = [...document.querySelectorAll('.interest-chip.selected')].map(c => c.dataset.interestId);
      if (selected.length === 0) return { error: 'Please select at least one interest.' };
      return { interests: selected };
    }
    case 'guide': {
      const selected = document.querySelector('.persona-card.selected');
      if (!selected) return { error: 'Please choose your travel guide.' };
      return { personaId: selected.dataset.personaId };
    }
    default:
      return {};
  }
}

function onboardingNext() {
  const step = ONBOARDING_STEPS[currentStep];
  const data = collectStepData(step.id);

  if (data.error) {
    showStepError(data.error);
    return;
  }

  clearStepError();
  Object.assign(draftProfile, data);

  if (currentStep < ONBOARDING_STEPS.length - 1) {
    renderStep(currentStep + 1);
  } else {
    finishOnboarding();
  }
}

function onboardingBack() {
  if (currentStep > 0) renderStep(currentStep - 1);
}

function showStepError(msg) {
  let el = document.getElementById('step-error');
  if (!el) {
    el = document.createElement('p');
    el.id = 'step-error';
    el.className = 'step-error';
    document.getElementById('step-fields').after(el);
  }
  el.textContent = msg;
}

function clearStepError() {
  document.getElementById('step-error')?.remove();
}

// ── Finish & save ───────────────────────────────────────────────────

function finishOnboarding() {
  const profile = Object.assign({}, draftProfile, {
    destination: 'Austin, Texas',
    createdAt: new Date().toISOString()
  });

  // Ensure tripDays is saved as a number
  if (profile.startDate && profile.endDate) {
    profile.tripDays = Math.round(
      (new Date(profile.endDate) - new Date(profile.startDate)) / 86400000
    );
  }

  localStorage.setItem('tripmind_profile', JSON.stringify(profile));

  // Go to swipe screen — new flow
  window.location.href = 'swipe.html';
}
