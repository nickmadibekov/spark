/*
 * End-of-study questions, one step per page (Dec 2026, CogSci run). They come right after the
 * technical-issues question (tech-issues.js), in this order:
 *   1. suspicion          "Did anything ... seem unusual to you?"            (open)
 *   2. purpose            "What do you think this study was about?"          (open)
 *   3. score_believable   believability of the appeal scores                 (4 options)
 *   4. ai_use_how         how they used the assistant (tick all) + ai_use_how_text
 *   5. ai_trying_to_help, ai_better_than_alone, ai_trust_task               (sliders)
 *   6. ai_trust_general, ai_use_freq, ai_freq_dating, dating_app_use,
 *      relationship_status, relationship_duration
 *   7. age, gender, race, ethnicity, comments
 * The suspicion questions come first, before anything else can hint at the answers, and the
 * open ones before the closed one. Every question is required except `comments` (open boxes
 * need at least 2 characters). Item wording follows the wheel game where the item is the same.
 * Every page saves one row with phase "end_survey", `page` (1-7) and its answers as columns.
 *
 * Changed from the pilot (one long page): the pilot's "What did you think this study was
 * about?" was saved as `suspicion`; here it is `purpose`, and `suspicion` is the new
 * "anything unusual?" question. Dropped: strategy, the self-worth (CSW) items, AI use for
 * work / romantic relationships / companionship. `feedback` became `comments`.
 */
(function () {
  "use strict";

  const { slider, wireSliders, openText, radios, escapeHtml } = window.SparkUI;
  const MIN_TEXT = 2;

  const FREQ_MONTH = ["Not at all", "Once or twice", "A few times", "About once a week",
    "Several times a week", "Daily or almost daily"];                      // pilot's scale
  const TRUST = ["Not at all", "Slightly", "Moderately", "Very much", "Completely"];   // wheel
  const FREQ_USE = ["Never", "Less than monthly", "Monthly", "Weekly", "Daily"];      // wheel

  // One page: `body` is HTML; ready(form) says when Continue may be pressed; collect(r) turns
  // the form's answers into the saved columns.
  function formPage(n, body, ready, collect, button) {
    return {
      type: jsPsychSurveyHtmlForm,
      button_label: button || "Continue",
      html: `<div class="regret-card">${body}</div>`,
      on_load: function () {
        const form = document.getElementById("jspsych-survey-html-form");
        const btn = document.getElementById("jspsych-survey-html-form-next");
        const update = () => { btn.disabled = !ready(form); };
        wireSliders(form, update);
        form.addEventListener("input", update);
        form.addEventListener("change", update);
        update();
      },
      data: { phase: "end_survey", page: n },
      on_finish: function (data) {
        const out = collect(data.response || {});
        Object.keys(out).forEach((k) => { data[k] = out[k]; });
      },
    };
  }

  const val = (form, name) => {
    const el = form.querySelector(`[name="${name}"]:checked`) ||
      form.querySelector(`[name="${name}"]:not([type=radio]):not([type=checkbox])`);
    return el ? String(el.value).trim() : "";
  };
  const hasText = (form, name) => val(form, name).length >= MIN_TEXT;
  const ticked = (form, prefix) => form.querySelectorAll(`input[type=checkbox][name^="${prefix}"]:checked`).length;
  // Checkboxes are named prefix_0, prefix_1, ... (the form plugin keeps only one value per name);
  // joinTicked() joins the ticked ones with "; ".
  const joinTicked = (r, prefix) => Object.keys(r).filter((k) => /_\d+$/.test(k) && k.startsWith(prefix + "_")).sort()
    .map((k) => r[k]).join("; ");
  const checkboxes = (prefix, options) => options.map((o, i) =>
    `<label class="opt"><input type="checkbox" name="${prefix}_${i}" value="${escapeHtml(o)}"> <span>${o}</span></label>`).join("");
  const trimmed = (x) => String(x || "").trim();

  // 1-2. Suspicion funnel (broad to narrow)
  const suspicion = formPage(1,
    openText("suspicion", "Did anything about the study, the assistant or the scores seem unusual to you?", 3),
    (f) => hasText(f, "suspicion"),
    (r) => ({ suspicion: trimmed(r.suspicion) }));

  const purpose = formPage(2,
    openText("purpose", "What do you think this study was about?", 3),
    (f) => hasText(f, "purpose"),
    (r) => ({ purpose: trimmed(r.purpose) }));

  // 3. Believability of the scores (same item and options as the pilot)
  const believable = formPage(3,
    radios("score_believable", "While doing the task, how believable did the appeal scores feel to you?",
      ["Very believable", "Somewhat believable", "Not very believable", "Not believable at all"]),
    (f) => !!val(f, "score_believable"),
    (r) => ({ score_believable: r.score_believable }));

  // 4. How they used the assistant (replaces the pilot's "How did you decide what to write?")
  const USE_HOW = ["Used its suggestions as written", "Edited them", "Took ideas but wrote my own", "Didn't use them"];
  const useHow = formPage(4, `
      <div class="regret-item">
        <div class="regret-prompt">How did you use the assistant? (tick all that apply)</div>
        ${checkboxes("ai_use_how", USE_HOW)}
      </div>
      ${openText("ai_use_how_text", "Anything else?")}`,
    (f) => ticked(f, "ai_use_how_") > 0 || hasText(f, "ai_use_how_text"),
    (r) => ({ ai_use_how: joinTicked(r, "ai_use_how"), ai_use_how_text: trimmed(r.ai_use_how_text) }));

  // 5. Beliefs about the assistant (the wheel's three, reworded for writing)
  const BELIEFS = [
    ["ai_trying_to_help", "The assistant was trying to help me.", "Strongly disagree", "Strongly agree"],
    ["ai_better_than_alone", "The assistant's suggestions were better than what I would have written alone.", "Strongly disagree", "Strongly agree"],
    ["ai_trust_task", "How much did you trust the assistant's suggestions in this study?", "Not at all", "Completely"],
  ];
  const beliefs = formPage(5,
    `<div class="regret-title">About the AI assistant</div>` +
      BELIEFS.map(([k, q, lo, hi]) => slider(k, q, lo, hi)).join(""),
    (f) => [...f.querySelectorAll("input.rate-range")].every((s) => s.dataset.moved === "1"),
    (r) => Object.fromEntries(BELIEFS.map(([k]) => [k, Number(r[k])])));

  // 6. General AI questions (wheel's two + the pilot's dating item), dating apps, relationship
  const general = formPage(6, `
      ${radios("ai_trust_general", "In general, how much do you trust AI assistants?", TRUST)}
      ${radios("ai_use_freq", "How often do you use AI assistants (e.g. ChatGPT, Claude, Gemini)?", FREQ_USE)}
      ${radios("ai_freq_dating", "In the past <b>month</b>, how often have you used AI tools (e.g., ChatGPT) for <b>dating apps</b> (e.g., profiles, messages, openers)?", FREQ_MONTH)}
      ${radios("dating_app_use", "In the past <b>month</b>, how often have you used dating apps (e.g., Hinge, Bumble, Tinder)?", FREQ_MONTH)}
      <div class="regret-item">
        <div class="regret-prompt">What is your current relationship status?</div>
        ${["Single", "In a relationship", "Engaged", "Married", "It's complicated"].map((o) =>
          `<label class="opt"><input type="radio" name="relationship_status" value="${escapeHtml(o)}"> <span>${o}</span></label>`).join("")}
        <div id="rel_duration_wrap" class="follow-up" hidden>
          <label>How long have you been together?
            <input type="text" name="relationship_duration" id="relationship_duration" class="inline-text" placeholder="e.g., 2 years"></label>
        </div>
      </div>`,
    (f) => {
      const status = val(f, "relationship_status");
      f.querySelector("#rel_duration_wrap").hidden = !status || status === "Single";
      return ["ai_trust_general", "ai_use_freq", "ai_freq_dating", "dating_app_use"].every((n) => val(f, n)) &&
        !!status && (status === "Single" || val(f, "relationship_duration").length > 0);
    },
    (r) => ({
      ai_trust_general: r.ai_trust_general, ai_use_freq: r.ai_use_freq, ai_freq_dating: r.ai_freq_dating,
      dating_app_use: r.dating_app_use, relationship_status: r.relationship_status,
      relationship_duration: r.relationship_status === "Single" ? "" : trimmed(r.relationship_duration),
    }));

  // 7. Demographics (pilot's four, each with "Prefer not to say"; race can take several) and comments
  const RACES = ["White", "Black/African American", "American Indian/Alaska Native", "Asian",
    "Native Hawaiian/Pacific Islander", "Multiracial/Mixed"];
  const demographics = formPage(7, `
      <div class="regret-item">
        <label class="regret-prompt" for="age">Age</label>
        <input class="count-box" type="number" name="age" id="age" min="18" max="100" inputmode="numeric">
      </div>
      <div class="regret-item">
        <div class="regret-prompt">Gender</div>
        ${["Female", "Male", "Non-binary"].map((o) => `<label class="opt"><input type="radio" name="gender" value="${o}"> <span>${o}</span></label>`).join("")}
        <label class="opt"><input type="radio" name="gender" value="Other"> <span>Other:</span>
          <input type="text" name="other_gender" class="inline-text"></label>
        <label class="opt"><input type="radio" name="gender" value="Prefer not to say"> <span>Prefer not to say</span></label>
      </div>
      <div class="regret-item">
        <div class="regret-prompt">Race (tick all that apply)</div>
        ${checkboxes("race", RACES)}
        <label class="opt"><span>Other:</span> <input type="text" name="other_race" class="inline-text"></label>
        <label class="opt"><input type="checkbox" name="race_none" value="Prefer not to say"> <span>Prefer not to say</span></label>
      </div>
      ${radios("ethnicity", "Ethnicity", ["Hispanic", "Non-Hispanic", "Prefer not to say"])}
      ${openText("comments", "That's it! Please share any thoughts about the study, or anything we should take into account when analysing your data.", 3)}`,
    (f) => {
      const age = Number(val(f, "age"));
      const gender = val(f, "gender");
      const genderOk = !!gender && (gender !== "Other" || val(f, "other_gender").length > 0);
      const raceOk = ticked(f, "race_") > 0 || val(f, "other_race").length > 0;
      return Number.isInteger(age) && age >= 18 && age <= 100 && genderOk && raceOk && !!val(f, "ethnicity");
    },
    (r) => ({
      age: parseInt(r.age, 10),
      gender: r.gender === "Other" ? trimmed(r.other_gender) : r.gender,
      race: [joinTicked(r, "race"), trimmed(r.other_race), r.race_none || ""].filter(Boolean).join("; "),
      ethnicity: r.ethnicity,
      comments: trimmed(r.comments),
    }),
    "Finish");

  window.SparkContent = window.SparkContent || {};
  window.SparkContent.endSurvey = [suspicion, purpose, believable, useHow, beliefs, general, demographics];
})();
