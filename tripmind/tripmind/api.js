/**
 * api.js — Single file for all Claude API calls
 * Model: claude-haiku-4-5-20251001
 * API key sourced from localStorage("tripmind_api_key")
 *
 * Every call automatically:
 *  - Shows #global-spinner while in-flight (reference-counted for concurrent calls)
 *  - Shows #api-error-banner on failure
 */

var _pendingClaude = 0;

async function callClaude(systemPrompt, userMessage, maxTokens = 1024) {
  // Show global spinner
  _pendingClaude++;
  var spinner = document.getElementById('global-spinner');
  if (spinner) spinner.classList.remove('hidden');

  const apiKey = localStorage.getItem('tripmind_api_key');
  if (!apiKey) {
    _claudeFinally(spinner);
    _showApiError('No API key found — please enter it on the home page.');
    throw new Error('No API key found. Please return to the home page and enter your Anthropic API key.');
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [
          { role: 'user', content: userMessage }
        ]
      })
    });

    if (!response.ok) {
      let message = 'API error ' + response.status;
      try {
        const err = await response.json();
        message = err.error?.message || message;
      } catch (_) {}
      throw new Error(message);
    }

    const data = await response.json();

    if (!data.content || data.content.length === 0) {
      throw new Error('Empty response from Claude.');
    }

    const block = data.content.find(b => b.type === 'text');
    if (!block) throw new Error('No text block in Claude response.');
    return block.text;

  } catch (err) {
    _showApiError(err.message);
    throw err;
  } finally {
    _claudeFinally(spinner);
  }
}

function _claudeFinally(spinner) {
  _pendingClaude = Math.max(0, _pendingClaude - 1);
  if (_pendingClaude === 0 && spinner) spinner.classList.add('hidden');
}

function _showApiError(msg) {
  var banner = document.getElementById('api-error-banner');
  if (!banner) return;
  var msgEl = banner.querySelector('.api-error-msg');
  if (msgEl) msgEl.textContent = msg;
  banner.classList.remove('hidden');
  // Auto-dismiss after 10 s
  clearTimeout(banner._dismissTimer);
  banner._dismissTimer = setTimeout(function () {
    banner.classList.add('hidden');
  }, 10000);
}
