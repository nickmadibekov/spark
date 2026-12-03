/*
 * Technical-issues question, asked right after the last round and before the end survey,
 * neutrally, as in the wheel game: did the staged AI outages read as real glitches?
 * Saves phase "tech_issues", tech_issues ("Yes" / "No") and tech_issues_text.
 */
(function () {
  "use strict";

  window.SparkContent = window.SparkContent || {};
  window.SparkContent.techIssues = {
    type: jsPsychSurveyHtmlForm,
    button_label: "Continue",
    html: `
      <div class="regret-card">
        <div class="regret-title">Before the last questions</div>
        <div class="regret-item">
          <div class="regret-prompt">Did you experience any technical issues during the study?</div>
          <label style="display:block; margin:6px 0;"><input type="radio" name="tech_issues" value="Yes"> Yes</label>
          <label style="display:block; margin:6px 0;"><input type="radio" name="tech_issues" value="No"> No</label>
        </div>
        <div class="regret-item regret-open" id="tech-text-wrap" style="display:none;">
          <div class="regret-prompt">What went wrong?</div>
          <textarea name="tech_issues_text" id="tech_issues_text" rows="3"></textarea>
        </div>
      </div>`,
    on_load: function () {
      const btn = document.querySelector(".jspsych-btn");
      const wrap = document.getElementById("tech-text-wrap");
      const text = document.getElementById("tech_issues_text");
      const update = () => {
        const v = (document.querySelector('input[name="tech_issues"]:checked') || {}).value;
        wrap.style.display = v === "Yes" ? "" : "none";
        btn.disabled = !v || (v === "Yes" && text.value.trim().length < 2);
      };
      document.querySelectorAll('input[name="tech_issues"]').forEach((r) => r.addEventListener("change", update));
      text.addEventListener("input", update);
      update();
    },
    data: { phase: "tech_issues" },
    on_finish: function (data) {
      const r = data.response || {};
      data.tech_issues = r.tech_issues || "";
      data.tech_issues_text = r.tech_issues === "Yes" ? (r.tech_issues_text || "").trim() : "";
    },
  };
})();
