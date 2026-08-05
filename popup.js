// ─── popup.js ─────────────────────────────────────────────────────────────────
// Manages popup UI state and communicates with the background service worker.

let countdownInterval = null;
let totalSearches = 0;

// ── DOM refs ────────────────────────────────────────────────────────────────
const startBtn       = document.getElementById('startBtn');
const stopBtn        = document.getElementById('stopBtn');
const statusDot      = document.getElementById('statusDot');
const statusText     = document.getElementById('statusText');
const countBadge     = document.getElementById('countBadge');
const wordText       = document.getElementById('wordText');
const cursor         = document.getElementById('cursor');
const wordSubtitle   = document.getElementById('wordSubtitle');
const totalSearchEl  = document.getElementById('totalSearches');
const nextInEl       = document.getElementById('nextIn');
const delayLabel     = document.getElementById('delayLabel');
const progressFill   = document.getElementById('progressFill');
const logBox         = document.getElementById('logBox');

// ── Helpers ─────────────────────────────────────────────────────────────────
function addLog(wordOrMsg, type = 'search') {
  const now = new Date();
  const t = now.toLocaleTimeString('en-US', { hour12: false, hour:'2-digit', minute:'2-digit', second:'2-digit' });
  const entry = document.createElement('div');
  entry.className = 'log-entry';

  if (type === 'search') {
    entry.innerHTML = `<span class="log-time">[${t}]</span> 🔍 Searching: <span class="log-word">"${wordOrMsg}"</span> <span class="log-ok">✓</span>`;
  } else if (type === 'stop') {
    entry.innerHTML = `<span class="log-time">[${t}]</span> <span class="log-stop">⛔ Search stopped by user</span>`;
  } else {
    entry.innerHTML = `<span class="log-time">[${t}]</span> ${wordOrMsg}`;
  }

  logBox.appendChild(entry);
  logBox.scrollTop = logBox.scrollHeight;
}

function setActiveUI() {
  statusDot.classList.add('active');
  statusText.classList.add('active');
  statusText.textContent = 'Running — Auto-searching Bing';
  startBtn.disabled = true;
  stopBtn.disabled = false;
  cursor.style.display = 'inline-block';
}

function setIdleUI() {
  statusDot.classList.remove('active');
  statusText.classList.remove('active');
  statusText.textContent = 'Idle — Ready to start';
  startBtn.disabled = false;
  stopBtn.disabled = true;
  cursor.style.display = 'none';
  wordText.textContent = '—';
  wordSubtitle.textContent = 'Press Start to begin auto-searching on Bing';
  nextInEl.textContent = '—';
  delayLabel.textContent = '—';
  progressFill.style.width = '0%';

  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
}

function startCountdown(delaySec) {
  if (countdownInterval) clearInterval(countdownInterval);

  let remaining = delaySec;
  nextInEl.textContent = remaining;
  delayLabel.textContent = `${delaySec}s delay`;
  progressFill.style.width = '0%';

  countdownInterval = setInterval(() => {
    remaining--;
    nextInEl.textContent = Math.max(remaining, 0);
    const pct = ((delaySec - remaining) / delaySec) * 100;
    progressFill.style.width = Math.min(pct, 100) + '%';
    if (remaining <= 0) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }, 1000);
}

function animateWord(word) {
  // Simulate typing the word in the word display box
  wordText.textContent = '';
  cursor.style.display = 'inline-block';
  let i = 0;
  const interval = setInterval(() => {
    wordText.textContent += word[i];
    i++;
    if (i >= word.length) clearInterval(interval);
  }, 50);
  wordSubtitle.textContent = `Typing on Bing with human-like delay…`;
}

// ── Restore state on popup open ─────────────────────────────────────────────
chrome.storage.local.get(['isRunning', 'searchCount', 'lastWord', 'lastDelay'], (data) => {
  totalSearches = data.searchCount || 0;
  totalSearchEl.textContent = totalSearches;
  countBadge.textContent = `${totalSearches} searches`;

  if (data.isRunning) {
    setActiveUI();
    if (data.lastWord) animateWord(data.lastWord);
    if (data.lastDelay) startCountdown(data.lastDelay);
  }
});

// ── Button handlers ──────────────────────────────────────────────────────────
startBtn.addEventListener('click', () => {
  setActiveUI();
  addLog('Auto-search started on Bing.', 'info');
  chrome.runtime.sendMessage({ action: 'START_SEARCH' });
});

stopBtn.addEventListener('click', () => {
  setIdleUI();
  addLog('', 'stop');
  chrome.runtime.sendMessage({ action: 'STOP_SEARCH' });
});

// ── Listen for background updates ────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'SEARCH_UPDATE') {
    totalSearches = msg.count;
    totalSearchEl.textContent = totalSearches;
    countBadge.textContent = `${totalSearches} searches`;
    animateWord(msg.word);
    addLog(msg.word, 'search');
    startCountdown(msg.delay);
  }

  if (msg.action === 'SEARCH_STOPPED') {
    setIdleUI();
  }
});
