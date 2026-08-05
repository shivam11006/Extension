// ─── content.js ───────────────────────────────────────────────────────────────
// Content script — loaded on all Bing pages.
// The actual typing logic is injected directly via chrome.scripting.executeScript
// in background.js (typeAndSearch function), so this file stays minimal.
// It is kept here for future extensibility (e.g. reading page results).

(function () {
  // Signal that the content script is active on this page
  chrome.runtime.sendMessage({ action: 'CONTENT_READY' }).catch(() => {});
})();
