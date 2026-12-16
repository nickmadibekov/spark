/*
 * Shared look-and-feel pieces, used by the trial builders and the plugins.
 * Moved from the pilot, where the heart icon and brand were copied into four files.
 */
(function () {
  "use strict";

  // Inline SVG heart (no image files) and the brand at the top of every app screen: the heart
  // badge only, with no app name (the cover story is an unnamed new company's tool).
  const HEART = '<svg class="ic-heart" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg"><path d="M12 21s-6.716-4.297-9.193-8.06C1.07 10.2 1.86 6.9 4.6 5.6 6.6 4.65 8.9 5.2 10.3 6.85L12 8.8l1.7-1.95C15.1 5.2 17.4 4.65 19.4 5.6c2.74 1.3 3.53 4.6 1.793 7.34C18.716 16.703 12 21 12 21z"/></svg>';
  const BRAND = '<div class="app-brand"><span class="brand-badge">' + HEART + '</span></div>';

  // Make participant text safe to show inside HTML.
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // A 0-100 rating slider, as in the wheel game: the handle is hidden until the person clicks
  // or drags the bar (so nothing pulls answers toward 0 or 50) and no number is shown.
  // It counts as answered once touched (data-moved="1"); see wireSliders().
  function slider(name, prompt, lo, hi) {
    return `
      <div class="regret-item">
        <div class="regret-prompt">${prompt}</div>
        <input class="rate-range untouched" type="range" name="${name}" id="${name}" min="0" max="100" step="1" value="50" data-moved="0" />
        <div class="regret-ends"><span>${lo || "Not at all"}</span><span>${hi || "Very much"}</span></div>
      </div>`;
  }

  // Marks each slider in `root` as answered on the first click, drag or arrow key, then calls
  // onChange(). (Tab alone does not count, so moving past a slider never answers it.)
  const SLIDER_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
  function wireSliders(root, onChange) {
    root.querySelectorAll("input.rate-range").forEach((s) => {
      const touch = () => { s.classList.remove("untouched"); s.dataset.moved = "1"; onChange(); };
      s.addEventListener("pointerdown", touch);
      s.addEventListener("input", touch);
      s.addEventListener("keydown", (e) => { if (SLIDER_KEYS.includes(e.key)) touch(); });
    });
  }

  // A short open-text answer box.
  function openText(name, prompt, rows) {
    return `
      <div class="regret-item regret-open">
        <div class="regret-prompt">${prompt}</div>
        <textarea name="${name}" id="${name}" rows="${rows || 2}"></textarea>
      </div>`;
  }

  // Radio buttons, one per line.
  function radios(name, prompt, options) {
    return `
      <div class="regret-item">
        <div class="regret-prompt">${prompt}</div>
        ${options.map((o) => `<label class="opt"><input type="radio" name="${name}" value="${escapeHtml(o)}"> <span>${o}</span></label>`).join("")}
      </div>`;
  }

  window.SparkUI = { HEART, BRAND, escapeHtml, slider, wireSliders, openText, radios };
})();
