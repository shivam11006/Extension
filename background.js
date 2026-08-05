// ─── background.js ────────────────────────────────────────────────────────────
// Service Worker: manages the auto-search loop, reuses a single Bing tab.

// ── Word list ────────────────────────────────────────────────────────────────
const words = [
  "Attack", "Mitigation", "Recovery", "Resilience", "Incident Management",
  "Disaster Recovery", "Business Continuity", "Risk Management", "Actuarial",
  "Underwriting", "Claims", "Brokerage", "Financial Planning", "Tax",
  "Regulatory", "Reporting", "Governance", "Insurance",
  "Investment", "Stocks", "Bonds", "Derivatives", "Commodities",
  "Cryptocurrencies", "Fiscal", "Monetary", "Policy", "Regulation",
  "Compliance", "Audit", "Corporate", "Legal", "Contract",
  "Intellectual", "Property", "Litigation", "Negotiation", "Mediation",
  "Arbitration", "Consulting", "Advisory", "Strategic", "Operational",
  "Administrative", "Human Resources", "Training", "Recruitment", "Performance",
  "Assessment", "Career", "Professional", "Workplace", "Culture",
  "Teamwork", "Collaboration", "Creativity", "Design Thinking", "User Experience",
  "Product Management", "Project Management", "Agile", "Scrum", "Kanban",
  "Lean", "Six Sigma", "Quality", "Testing", "Validation", "Optimization",
  "Automation", "Integration", "Deployment", "Maintenance", "Support",
  "Systems", "Applications", "Framework", "Library", "API",
  "Protocol", "Standards", "Best Practices", "Incident", "Response",
  "Forensics", "Penetration", "Vulnerability", "Threat",
  "hello bhai", "aayuman", "youtube", "arjun script", "yt aayushman",
  "subcribe", "bsss", "salechutiya", "pappu passs", "chutiya hu me",
  "sub. kr", "modi ji", "rahul gandhi", "akhilesh", "amit sah",
  "kaisa h", "free", "earn10k", "aayushman yt", "yt.aayushman",
  "sub aayush", "bjp", "modi me", "tera box", "free fire",
  "free fire max", "hackfire", "aayushmannn yt", "neript", "1111", "2222",
  "3333", "4444", "ushman", "giftrd", "lodetum",
  "madhartchod", "bsdkale", "gandu", "subbee"
];

// ── Random delays between searches (in ms) ───────────────────────────────────
// Picked randomly each cycle — wider spread = harder to fingerprint as a bot.
const DELAYS_MS = [7000, 8000, 9000, 10000, 11000, 12000, 15000];

// ── State ────────────────────────────────────────────────────────────────────
let isRunning = false;
let searchCount = 0;
let bingTabId = null;   // ← REUSED across all searches

// ── Utilities ────────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Wait up to 15 s for a specific tab to fully load. */
function waitForTabLoad(tabId) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(handler);
      reject(new Error('Tab load timed out'));
    }, 15000);

    function handler(id, changeInfo) {
      if (id === tabId && changeInfo.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(handler);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(handler);
  });
}

/** Check whether a tab with this ID is still open. */
async function tabStillOpen(tabId) {
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns the existing Bing tab ID if still open.
 * Only creates a NEW tab (once) if this is the first run or the user closed it.
 * Waits for the initial bing.com load before returning so the tab is ready to use.
 */
async function getOrCreateBingTab() {
  if (bingTabId !== null && (await tabStillOpen(bingTabId))) {
    return bingTabId;   // ← reuse same tab, already on results page ✓
  }
  // First time or tab was manually closed — create exactly one new tab
  const tab = await chrome.tabs.create({ url: 'https://www.bing.com', active: true });
  bingTabId = tab.id;
  await chrome.storage.local.set({ bingTabId: tab.id });
  await waitForTabLoad(bingTabId);   // wait for bing.com home to load before first search
  return bingTabId;
}

// ── Typing function injected into the Bing page ──────────────────────────────
// (Runs inside the page context — must be self-contained, no closures over
//  background variables.)
async function typeAndSearch(word) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // Find Bing's search input
  const input =
    document.querySelector('#sb_form_q') ||
    document.querySelector('input[name="q"]') ||
    document.querySelector('input[type="search"]');

  if (!input) return 'NO_INPUT';

  // Clear previous text
  input.focus();
  input.select();
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(350);

  // ── Type character by character with random keystroke timing ──────────────
  for (const char of word) {
    input.value += char;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keypress', { key: char, bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true, cancelable: true }));

    // Human-like random delay between keystrokes: 55 – 145 ms
    await sleep(55 + Math.random() * 90);
  }

  // Brief pause — like a human re-reading what they typed
  await sleep(400 + Math.random() * 700);

  // Submit the search form
  const form = document.querySelector('#sb_form') || input.closest('form');
  if (form) {
    form.submit();
  } else {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', keyCode: 13, bubbles: true, cancelable: true }));
  }
  return 'OK';
}

// ── Main search loop ─────────────────────────────────────────────────────────
async function searchLoop() {
  // Get (or create) the Bing tab ONCE before the loop starts.
  // From this point on we NEVER navigate away — we type directly into
  // whichever Bing page is open (home page on first run, results page after).
  let tabId;
  try {
    tabId = await getOrCreateBingTab();
  } catch (err) {
    console.error('[AutoSearch] Could not open Bing tab:', err);
    isRunning = false;
    await chrome.storage.local.set({ isRunning: false });
    return;
  }

  while (isRunning) {
    const word = pickRandom(words);
    const delay = pickRandom(DELAYS_MS);
    searchCount++;

    // Persist state so popup can read it after being reopened
    await chrome.storage.local.set({
      isRunning: true,
      searchCount,
      lastWord: word,
      lastDelay: delay / 1000
    });

    // Notify popup (if open)
    try {
      chrome.runtime.sendMessage({
        action: 'SEARCH_UPDATE',
        word,
        count: searchCount,
        delay: delay / 1000
      });
    } catch (_) { /* popup closed — ignore */ }

    try {
      // ── If the tab was closed externally, recreate it once ───────────────
      if (!(await tabStillOpen(tabId))) {
        const tab = await chrome.tabs.create({ url: 'https://www.bing.com', active: true });
        tabId = tab.id;
        bingTabId = tabId;
        await chrome.storage.local.set({ bingTabId: tabId });
        await waitForTabLoad(tabId);
      }

      // ── Short natural pause before touching the page ─────────────────────
      await sleep(500 + Math.random() * 500);

      // ── Register load-listener BEFORE submitting so we don't miss the ────
      // ── results-page 'complete' event (avoids race condition).           ──
      const resultsLoaded = waitForTabLoad(tabId);

      // ── Inject human-like typing into the CURRENT page's search box ──────
      // ── Works on both bing.com home AND bing.com/search?q=... results ────
      await chrome.scripting.executeScript({
        target: { tabId },
        func: typeAndSearch,
        args: [word]
      });

      // ── Wait for results page to fully load after form submission ─────────
      await resultsLoaded;

      // ── Random delay (7 / 8 / 10 s) while user reads results ─────────────
      await sleep(delay);

      // ── Next iteration: typeAndSearch will type into the results-page ─────
      // ── search box — no navigation needed.                             ─────

    } catch (err) {
      console.error('[AutoSearch] Error during search cycle:', err);
      bingTabId = null;
      tabId = null;
      await sleep(2000);

      // Attempt recovery — open fresh Bing tab
      try {
        const tab = await chrome.tabs.create({ url: 'https://www.bing.com', active: true });
        tabId = tab.id;
        bingTabId = tabId;
        await chrome.storage.local.set({ bingTabId: tabId });
        await waitForTabLoad(tabId);
      } catch (_) { /* give up this iteration */ }
    }
  }

  // Loop ended — clean up
  await chrome.storage.local.set({ isRunning: false });
  try { chrome.runtime.sendMessage({ action: 'SEARCH_STOPPED' }); } catch (_) { }
}

// ── Message listener (from popup) ────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'START_SEARCH' && !isRunning) {
    isRunning = true;
    searchLoop();
  }

  if (msg.action === 'STOP_SEARCH') {
    isRunning = false;
    // searchLoop's `while` will exit after current iteration
  }
});

// ── On service-worker startup: restore tab ref but never auto-resume ─────────
chrome.storage.local.get(['searchCount', 'bingTabId'], async (data) => {
  searchCount = data.searchCount || 0;

  if (data.bingTabId && (await tabStillOpen(data.bingTabId))) {
    bingTabId = data.bingTabId;   // remember the tab so we reuse it next run
  }

  // Always reset running flag on startup (user must press Start)
  await chrome.storage.local.set({ isRunning: false });
});
