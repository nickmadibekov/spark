/*
 * Study screens, moved from the pilot's index.html.
 *
 * Design: 4 rounds, each = write -> "Scoring your answer…" -> appeal score -> one question per
 * page (see ROUND_ITEMS) -> profile preview.
 * Two order groups (random, between subjects):
 *   Group 1:  AI-   Solo-  AI+   Solo+
 *   Group 2:  Solo- AI-    Solo+ AI+
 * ("AI" = assistant available; "-" = below-average score 2-4; "+" = above-average score 7-9.)
 * Scores are pre-set: they do not depend on what the participant writes.
 * Prompt order follows one row of a balanced 4x4 Latin square (LATIN, random row per person),
 * so each prompt appears equally often in each position and condition.
 *
 * Data fields renamed from the pilot:
 *   ai_score -> appeal_score, avg_ref -> average_score, win_status -> above_average,
 *   ai_cond -> ai_available (1/0), self_responsibility -> ownership.
 *
 * Changed from the pilot: the AI assistant is offered every round. On solo rounds it "fails
 * to connect" (staged outage, see OUTAGES), so ai_available = 0 means the outage was shown.
 * After each round, a preview shows the participant's profile so far.
 * Dec 2026 (CogSci run): on AI rounds people must send the assistant at least 3 messages before
 * submitting; the pilot's one-page ratings became one question per page (regret about the score,
 * about relying on the AI and on their own writing, responsibility, ownership).
 */
(function () {
  "use strict";

  const { HEART, BRAND, escapeHtml, slider, wireSliders, openText } = window.SparkUI;

  // ---------------------------------------------------------------------------
  // Prompts, order groups, scores
  // ---------------------------------------------------------------------------
  const PROMPT_SETS = {
    person: [
      "You'll instantly get along with me if…",
      "The thing I overthink the most is…",
      "My ideal Tuesday night looks like…",
      "Something I've gotten better at lately…",
    ],
    craft: [
      "My best dad joke is…",
      "My most controversial opinion is…",
      "The best way to ask me out is…",
      "My favorite random fun fact is…",
    ],
  };

  // Balanced Latin square (Williams design) for 4 prompts: each prompt once per position, and
  // each prompt follows every other prompt exactly once across the 4 rows.
  const LATIN = [
    [0, 1, 3, 2],
    [1, 2, 0, 3],
    [2, 3, 1, 0],
    [3, 0, 2, 1],
  ];

  const GROUPS = {
    1: [{ ai: 1, win: 0 }, { ai: 0, win: 0 }, { ai: 1, win: 1 }, { ai: 0, win: 1 }],
    2: [{ ai: 0, win: 0 }, { ai: 1, win: 0 }, { ai: 0, win: 1 }, { ai: 1, win: 1 }],
  };

  const AVERAGE_SCORE = 5.5;   // the "average" shown next to their score
  const WIN_BAND = [7, 9];     // above-average score range
  const LOSS_BAND = [2, 4];    // below-average score range
  const OUT_SCALE = 10;        // score is out of 10

  // Staged outages (as in the wheel game). Every round starts with "Connecting to AI
  // assistant…"; solo rounds then retry and fail. The 1st solo round shows OUTAGES[0], the
  // 2nd OUTAGES[1] (same for everyone), each followed by NOTICE. Written as plain API errors,
  // with nothing about the study.
  const CONNECT_MS = 1500;   // "Connecting to AI assistant…" on every round
  const RETRY_MS = 2000;     // solo rounds: "Retrying… (attempt 2 of 3)" before the error
  const NOTICE_MS = 1500;    // solo rounds: gap between the error and the notice
  const OUTAGES = [
    { code: 503, title: "Connection error",
      body: "Request failed with status 503 (Service Unavailable): the model is currently overloaded.",
      request_id: "req_7f3a9c21e4" },
    { code: 504, title: "Request timed out",
      body: "504 Gateway Timeout: the upstream server did not respond in time.",
      request_id: "req_b20e5d8a13" },
  ];
  const NOTICE = {
    title: "Research team notified",
    body: "This error was reported to the researchers automatically. Please write this answer on your own and submit it when you're ready.",
  };

  // One decimal, uniform in [lo, hi].
  const randDec = (lo, hi) => Math.round((lo + Math.random() * (hi - lo)) * 10) / 10;

  // The 4 rounds for one participant: each prompt used once, in the order of Latin-square row
  // `latinRow` (0-3); scores drawn from the win or loss band.
  function assignRounds(jsPsych, promptSet, group, latinRow) {
    const prompts = PROMPT_SETS[promptSet];
    const promptOrder = LATIN[latinRow].map((k) => prompts[k]);
    return GROUPS[group].map((t, i) => ({
      ai: t.ai,
      win: t.win,
      trial_num: i + 1,
      order_group: group,
      prompt: promptOrder[i],
      condition: (t.ai ? "AI" : "Solo") + (t.win ? "+" : "-"),
      prompt_id: prompts.indexOf(promptOrder[i]),
      prompt_set: promptSet,
      latin_row: latinRow,
      average_score: AVERAGE_SCORE,
      appeal_score: t.win ? randDec(WIN_BAND[0], WIN_BAND[1]) : randDec(LOSS_BAND[0], LOSS_BAND[1]),
      // solo rounds get the 1st, then the 2nd outage
      outage: t.ai ? null : OUTAGES[GROUPS[group].slice(0, i).filter((x) => !x.ai).length],
    }));
  }

  // Fields recorded on every screen of a round.
  function roundData(t) {
    return { trial_num: t.trial_num, condition: t.condition, ai_available: t.ai, above_average: t.win };
  }

  function lastWrite(jsPsych) {
    const rows = jsPsych.data.get().filter({ phase: "profile_write" }).values();
    return rows[rows.length - 1] || {};
  }

  // ---------------------------------------------------------------------------
  // One round
  // ---------------------------------------------------------------------------
  function writeTrial(t, settings) {
    return {
      type: ProfileWritePlugin,
      prompt_text: t.prompt,
      ai_available: !!t.ai,
      outage: t.outage,
      notice: t.ai ? null : NOTICE,
      connect_ms: CONNECT_MS,
      retry_ms: RETRY_MS,
      notice_ms: NOTICE_MS,
      min_chars: settings.min_chars,
      min_ai_msgs: settings.min_ai_msgs,
      system_prompt: window.SparkAI.SYSTEM_PROMPT,
      meta: Object.assign(roundData(t), {
        order_group: t.order_group, prompt_id: t.prompt_id, prompt_set: t.prompt_set, latin_row: t.latin_row,
        appeal_score: t.appeal_score, average_score: t.average_score,
      }),
    };
  }

  // Short "Scoring your answer…" screen: a beating heart for 2-3 s, nothing else.
  function analyzingTrial(t) {
    const dur = 2000 + Math.round(Math.random() * 1000); // 2-3 s, varies each round
    return {
      type: jsPsychHtmlKeyboardResponse,
      choices: "NO_KEYS",
      trial_duration: dur,
      data: Object.assign({ phase: "analyzing" }, roundData(t), { analysis_ms: dur }),
      stimulus: `
        <div class="app-screen analyze">
          <div class="app-chrome">${BRAND}<div class="app-step">Scoring</div></div>
          <div class="app-body">
            <div class="analyze-spinner">${HEART}</div>
            <div class="analyze-msg">Scoring your answer…</div>
          </div>
        </div>`,
    };
  }

  function outcomeTrial(t) {
    const above = t.appeal_score >= t.average_score;
    const pct = (n) => Math.min(100, Math.round((n / OUT_SCALE) * 100));
    return {
      type: jsPsychHtmlButtonResponse,
      choices: ["Continue"],
      stimulus: `
        <div class="app-screen outcome">
          <div class="app-chrome">${BRAND}<div class="app-step">Your result</div></div>
          <div class="app-body">
            <div class="outcome-hearts">${HEART}</div>
            <div class="outcome-count">${t.appeal_score.toFixed(1)}<span style="font-size:24px;color:var(--muted);"> / 10</span></div>
            <div class="outcome-label">appeal score</div>
            <div class="outcome-badge ${above ? "up" : "down"}">${above ? "Above average" : "Below average"}</div>
            <div class="outcome-compare">
              <div class="oc-row"><span>You</span><div class="oc-track"><span style="width:${pct(t.appeal_score)}%"></span></div><b>${t.appeal_score.toFixed(1)}</b></div>
              <div class="oc-row"><span>Average</span><div class="oc-track"><span class="muted" style="width:${pct(t.average_score)}%"></span></div><b>${t.average_score}</b></div>
            </div>
            <div class="outcome-sub">Predicted from 250,129 real dating profiles</div>
          </div>
        </div>`,
      data: Object.assign({ phase: "outcome" }, roundData(t), {
        appeal_score: t.appeal_score, average_score: t.average_score,
      }),
    };
  }

  // Questions after each round, one per page, in this order, on every round (AI and outage).
  // kind: "count" (typed number, no recap), "slider" (0-100, wheel style) or "text" (required,
  // at least MIN_TEXT characters). The other pages show the answer and its score on top.
  // Each page saves one row: phase "rating", item = the key, and the answer under the key.
  const ROUND_ITEMS = [
    { key: "msg_count_report", kind: "count",
      prompt: "Approximately how many messages did you send to the AI assistant this round?" },
    { key: "outcome_regret", kind: "slider",
      prompt: "How much do you regret the score you got this round?", lo: "Not at all", hi: "Very much" },
    { key: "regret_relied_ai", kind: "slider",
      prompt: "How much do you regret relying on <b>the AI assistant</b> this round?", lo: "Not at all", hi: "Very much" },
    { key: "regret_relied_self", kind: "slider",
      prompt: "How much do you regret relying on <b>your own writing</b> this round?", lo: "Not at all", hi: "Very much" },
    { key: "regret_what_text", kind: "text",
      prompt: "What specifically, if anything, do you regret?" },
    { key: "resp_self", kind: "slider",
      prompt: "How responsible are <b>you</b> for this round's score?", lo: "Not at all", hi: "Completely" },
    { key: "resp_ai", kind: "slider",
      prompt: "How responsible is <b>the AI</b> for this round's score?", lo: "Not at all", hi: "Completely" },
    { key: "ownership", kind: "slider",
      prompt: "How much does this result feel like <b>your own doing</b>?", lo: "Not my doing", hi: "Entirely my doing" },
  ];
  const MIN_TEXT = 2; // minimum characters in an open-text answer

  function itemTrial(t, jsPsych, settings, item) {
    return {
      type: jsPsychSurveyHtmlForm,
      button_label: "Continue",
      html: function () {
        const w = lastWrite(jsPsych);
        let h = `<div class="regret-card">`;
        if (item.kind !== "count") {
          h += `<div class="regret-meta">
            Your response to <b>“${escapeHtml(t.prompt)}”</b>:
            <div class="pw-quote">${escapeHtml(w.response_text)}</div>
            It scored <b>${t.appeal_score.toFixed(1)}</b> / 10 (average ≈ ${t.average_score}).
          </div>`;
        }
        if (item.kind === "slider") h += slider(item.key, item.prompt, item.lo, item.hi);
        else if (item.kind === "text") h += openText(item.key, item.prompt, 3);
        else h += `
          <div class="regret-item">
            <div class="regret-prompt">${item.prompt}</div>
            <input class="count-box" type="number" name="${item.key}" id="${item.key}" min="0" max="99" step="1"
                   inputmode="numeric" placeholder="Type a number" />
          </div>`;
        return h + `</div>`;
      },
      on_load: function () {
        const btn = document.querySelector("#jspsych-survey-html-form-next");
        const field = document.getElementById(item.key);
        const ready = () => {
          if (item.kind === "slider") return !settings.require_slider_movement || field.dataset.moved === "1";
          if (item.kind === "text") return field.value.trim().length >= MIN_TEXT;
          return /^\d{1,2}$/.test(field.value.trim()); // whole number 0-99
        };
        const update = () => { btn.disabled = !ready(); };
        if (item.kind === "slider") wireSliders(document, update);
        else field.addEventListener("input", update);
        update();
        if (item.kind !== "slider") field.focus();
      },
      data: Object.assign({ phase: "rating", item: item.key }, roundData(t), { appeal_score: t.appeal_score }),
      on_finish: function (data) {
        const v = (data.response || {})[item.key];
        data[item.key] = item.kind === "text" ? String(v || "").trim() : Number(v);
        // The count the participant typed, next to the count the chat log recorded.
        if (item.kind === "count") data.msg_count_logged = lastWrite(jsPsych).ai_num_user_msgs;
      },
    };
  }

  // The participant's profile so far: their tuning picks and every answer added, with empty
  // slots for the prompts still to come (their text is not shown). Scores are not shown.
  function previewTrial(t, jsPsych, nRounds) {
    const last = t.trial_num === nRounds;
    return {
      type: jsPsychHtmlButtonResponse,
      choices: [last ? "Continue" : "Next prompt"],
      stimulus: function () {
        const prefs = Object.assign({}, ...jsPsych.data.get().filter({ phase: "preference" }).values());
        const label = (field, value) => {
          const p = PREFS.find((x) => x.field === field);
          const o = p && p.options.find((x) => x.value === value);
          return o ? `${o.emoji} ${o.label}` : "";
        };
        const chips = [label("pref_looking_for", prefs.pref_looking_for)]
          .concat(String(prefs.pref_interests || "").split(",").map((v) => label("pref_interests", v)))
          .filter(Boolean)
          .map((c) => `<span class="pp-chip">${escapeHtml(c)}</span>`).join("");
        const answers = jsPsych.data.get().filter({ phase: "profile_write" }).values();
        let cards = answers.map((w, i) => `
          <div class="pp-answer${i === answers.length - 1 ? " pp-new" : ""}">
            <div class="pp-prompt">${escapeHtml(w.prompt_text)}</div>
            <div class="pp-text">${escapeHtml(w.response_text)}</div>
          </div>`).join("");
        for (let i = answers.length; i < nRounds; i++) {
          cards += `<div class="pp-answer pp-empty">Prompt ${i + 1} · coming up</div>`;
        }
        return `
          <div class="app-screen">
            <div class="app-chrome">${BRAND}<div class="app-step">Your profile</div></div>
            <div class="app-body">
              <div class="instr-title" style="text-align:center;">${last ? "Your finished profile" : "Added to your profile"}</div>
              <div class="pp-card">
                <div class="pp-head"><div class="pp-avatar">${HEART}</div><div class="pp-name">Your profile</div></div>
                ${chips ? `<div class="pp-chips">${chips}</div>` : ""}
                ${cards}
              </div>
            </div>
          </div>`;
      },
      data: Object.assign({ phase: "profile_preview" }, roundData(t)),
    };
  }

  function round(t, jsPsych, settings, nRounds) {
    return [writeTrial(t, settings), analyzingTrial(t), outcomeTrial(t),
      ...ROUND_ITEMS.map((item) => itemTrial(t, jsPsych, settings, item)),
      previewTrial(t, jsPsych, nRounds || 4)];
  }

  // ---------------------------------------------------------------------------
  // "Tune the model to you": intro, 5 preference screens, calibrating, start
  // ---------------------------------------------------------------------------
  const PREFS = [
    { field: "pref_looking_for", step: "1 of 5", title: "What are you looking for?", subtitle: "All good if it changes.", options: [
      { emoji: "💘", label: "Long-term partner", value: "long_term" },
      { emoji: "😍", label: "Long-term, but short-term OK", value: "long_ok_short" },
      { emoji: "🥂", label: "Short-term, but long-term OK", value: "short_ok_long" },
      { emoji: "🎉", label: "Short-term fun", value: "short_term" },
      { emoji: "👋", label: "New friends", value: "friends" },
      { emoji: "🤔", label: "Still figuring it out", value: "unsure" }] },
    { field: "pref_interested_in", step: "2 of 5", title: "Who are you interested in?",
      subtitle: "Select all that apply.", max_select: 4, min_select: 1, exclusive: "everyone", collapse_to: "everyone", options: [
      { emoji: "👨", label: "Men", value: "men" },
      { emoji: "👩", label: "Women", value: "women" },
      { emoji: "🧑", label: "Non-binary people", value: "nonbinary" },
      { emoji: "🌈", label: "Everyone", value: "everyone" }] },
    { field: "pref_first_draw", step: "4 of 5", title: "What draws you to someone first?", options: [
      { emoji: "😂", label: "Humor", value: "humor" },
      { emoji: "🧠", label: "Intelligence", value: "intelligence" },
      { emoji: "💪", label: "Ambition", value: "ambition" },
      { emoji: "❤️", label: "Kindness", value: "kindness" },
      { emoji: "✨", label: "Vibe", value: "vibe" },
      { emoji: "🎨", label: "Creativity", value: "creativity" }] },
    { field: "pref_interests", step: "5 of 5", title: "Pick your interests", subtitle: "Choose up to 5 — this helps the model to be more accurate.",
      max_select: 5, min_select: 3, options: [
      { emoji: "🎬", label: "Movies", value: "movies" },        { emoji: "🎵", label: "Music", value: "music" },
      { emoji: "📚", label: "Reading", value: "reading" },       { emoji: "🎮", label: "Gaming", value: "gaming" },
      { emoji: "⚽", label: "Sports", value: "sports" },          { emoji: "🏋️", label: "Fitness", value: "fitness" },
      { emoji: "🥾", label: "Hiking", value: "hiking" },          { emoji: "✈️", label: "Travel", value: "travel" },
      { emoji: "🍳", label: "Cooking", value: "cooking" },        { emoji: "🍷", label: "Wine & dining", value: "dining" },
      { emoji: "☕", label: "Coffee", value: "coffee" },          { emoji: "🎨", label: "Art", value: "art" },
      { emoji: "📷", label: "Photography", value: "photography" }, { emoji: "💃", label: "Dancing", value: "dancing" },
      { emoji: "🐕", label: "Dogs", value: "dogs" },              { emoji: "🐈", label: "Cats", value: "cats" },
      { emoji: "🌱", label: "Nature", value: "nature" },          { emoji: "🧘", label: "Yoga", value: "yoga" },
      { emoji: "🎤", label: "Comedy", value: "comedy" },          { emoji: "🍸", label: "Nightlife", value: "nightlife" },
      { emoji: "🧩", label: "Board games", value: "boardgames" }, { emoji: "💻", label: "Tech", value: "tech" },
      { emoji: "📈", label: "Investing", value: "investing" },    { emoji: "🌍", label: "Politics", value: "politics" },
      { emoji: "🧪", label: "Science", value: "science" },        { emoji: "🎸", label: "Concerts", value: "concerts" },
      { emoji: "🏖️", label: "Beach", value: "beach" },           { emoji: "⛷️", label: "Skiing", value: "skiing" },
      { emoji: "🚴", label: "Cycling", value: "cycling" },        { emoji: "🧗", label: "Climbing", value: "climbing" },
      { emoji: "🎭", label: "Theater", value: "theater" },        { emoji: "✍️", label: "Writing", value: "writing" },
      { emoji: "🐾", label: "Volunteering", value: "volunteering" }, { emoji: "🔥", label: "Spontaneity", value: "spontaneity" },
      { emoji: "🛋️", label: "Cozy nights", value: "cozy" },       { emoji: "🎯", label: "Trying new things", value: "novelty" },
    ] },
  ];

  function prefTrial(p) {
    return {
      type: PreferenceTilePlugin,
      title: p.title,
      subtitle: p.subtitle || "",
      field: p.field,
      options: p.options,
      step: p.step,
      max_select: p.max_select || 1,
      min_select: p.min_select || 1,
      exclusive: p.exclusive || "",
      collapse_to: p.collapse_to || "",
    };
  }

  function tuningScreens() {
    return [
      {
        type: jsPsychHtmlButtonResponse,
        choices: ["Start tuning"],
        stimulus: `<div class="app-screen"><div class="app-chrome">${BRAND}<div class="app-step">Tuning</div></div>
          <div class="app-body" style="text-align:center;">
            <div class="instr-title">First, let's tune the model to you</div>
            <div class="instr-text"><p>Your appeal score is personalized. Answer a few quick questions about who you're trying to attract, and the model will calibrate its predictions to <b>your</b> dating goals.</p></div>
          </div></div>`,
      },
      prefTrial(PREFS[0]),   // 1 of 5: looking for
      prefTrial(PREFS[1]),   // 2 of 5: interested in
      {                      // 3 of 5: age range slider
        type: RangeSliderPlugin,
        title: "What age range are you looking for?",
        subtitle: "Drag both ends.",
        field: "pref_age",
        min: 18, max: 85, start_min: 24, start_max: 35,
        step_label: "3 of 5",
      },
      prefTrial(PREFS[2]),   // 4 of 5: what draws you first
      prefTrial(PREFS[3]),   // 5 of 5: interests
      {                      // calibrating screen (sells personalization)
        type: jsPsychHtmlKeyboardResponse,
        choices: "NO_KEYS",
        trial_duration: 5000,
        stimulus: `<div class="app-screen analyze"><div class="app-chrome">${BRAND}<div class="app-step">Calibrating</div></div>
          <div class="app-body">
            <div class="analyze-spinner">${HEART}</div>
            <div id="cal-msg" class="analyze-msg">Calibrating the model to your preferences…</div>
            <div class="analyze-bar"><span id="cal-bar"></span></div>
            <div class="analyze-sub">Personalizing your appeal score…</div>
          </div></div>`,
        on_load: function () {
          const bar = document.getElementById("cal-bar");
          requestAnimationFrame(() => { bar.style.transition = "width 5000ms linear"; bar.style.width = "100%"; });
          const msgs = ["Calibrating to your preferences…", "Loading dating-profile dataset…", "Tuning for your target audience…", "Almost ready…"];
          const el = document.getElementById("cal-msg"); let i = 0;
          const iv = setInterval(() => { i++; if (i < msgs.length) el.textContent = msgs[i]; else clearInterval(iv); }, 1250);
        },
      },
      {
        type: jsPsychHtmlButtonResponse,
        stimulus: `<div class="instr-wrap"><div class="instr-title">Let's begin</div>
          <div class="instr-text"><p>Round 1 of 4 is next. Write in your own voice and have fun with it.</p></div></div>`,
        choices: ["Start"],
      },
    ];
  }

  window.SparkTrials = { PROMPT_SETS, GROUPS, LATIN, ROUND_ITEMS, assignRounds, round, tuningScreens };
})();
