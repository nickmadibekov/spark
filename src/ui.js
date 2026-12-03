/*
 * Shared look-and-feel pieces, used by the trial builders and the plugins.
 * Moved from the pilot, where the heart icon and brand were copied into four files.
 */
(function () {
  "use strict";

  // Inline SVG heart (no image files) and the "spark" brand shown at the top of every app screen.
  const HEART = '<svg class="ic-heart" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 21s-6.716-4.297-9.193-8.06C1.07 10.2 1.86 6.9 4.6 5.6 6.6 4.65 8.9 5.2 10.3 6.85L12 8.8l1.7-1.95C15.1 5.2 17.4 4.65 19.4 5.6c2.74 1.3 3.53 4.6 1.793 7.34C18.716 16.703 12 21 12 21z"/></svg>';
  const BRAND = '<div class="app-brand"><span class="brand-badge">' + HEART + '</span><span class="brand-name">spark</span></div>';

  // Make participant text safe to show inside HTML.
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // A 0-100 rating slider. It starts at 0 and counts as answered only once moved (data-moved).
  function slider(name, prompt, lo, hi) {
    return `
      <div class="regret-item">
        <div class="regret-prompt">${prompt}</div>
        <div class="regret-row">
          <input class="regret-range" type="range" name="${name}" id="${name}" min="0" max="100" step="1" value="0" data-moved="0" />
          <div class="regret-value-pill"><span id="${name}_val">0</span></div>
        </div>
        <div class="regret-ends"><span>${lo || "Not at all"}</span><span>${hi || "Extremely"}</span></div>
      </div>`;
  }

  // A short open-text answer box.
  function openText(name, prompt) {
    return `
      <div class="regret-item regret-open">
        <div class="regret-prompt">${prompt}</div>
        <textarea name="${name}" rows="2"></textarea>
      </div>`;
  }

  window.SparkUI = { HEART, BRAND, escapeHtml, slider, openText };
})();
