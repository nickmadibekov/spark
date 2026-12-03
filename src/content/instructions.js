/*
 * Instructions and comprehension check, from the pilot (instructions.js).
 * Changes: the AI assistant is described as available every round (solo rounds are staged
 * outages, see src/trials.js); quiz items 2 and 4 rewritten; each quiz try is numbered
 * (comprehension_attempt). The loop is built by comprehensionLoop(jsPsych), because jsPsych
 * is no longer a global; the shared heart icon comes from src/ui.js.
 */
(function (global) {
  "use strict";

  const HEART = global.SparkUI.HEART;

  function page(inner, title, icon) {
    return `
      <div class="app-screen">
        <div class="app-chrome">
          <div class="app-brand"><span class="brand-badge">${HEART}</span><span class="brand-name">spark</span></div>
          <div class="app-step">Getting started</div>
        </div>
        <div class="app-body" style="text-align:center;">
          ${icon ? `<div class="instr-icon">${icon}</div>` : ""}
          ${title ? `<div class="instr-title">${title}</div>` : ""}
          <div class="instr-text">${inner}</div>
        </div>
      </div>`;
  }

  const instructions_pages = [
    page(
      `<p><b>Thanks for taking part!</b> Please read these instructions carefully. Use the on-screen buttons to move between pages.</p>`,
      "Welcome"
    ),
    page(
       `<p>We're studying how people write short dating-profile answers, and how different writing approaches tend to land. In this session you'll write a few profile answers and see how an automated tool rates them.</p>
       <p>You'll complete <b>4 short rounds</b>. In each round you'll see a profile prompt (the kind you'd find on an app like Hinge) and write a short response to it.</p>`,
      "What you'll do"
    ),
    page(
      `<p>In <b>every</b> round, an AI writing assistant is available in a chat box below your answer. Using it is entirely up to you — some people won't use it at all, some will use it a little, and some will use it a lot. None of these is better or more expected than the others.</p>
       <p>If you do use it, use it however you normally would: a quick question, a back-and-forth, or nothing at all. Please just do whatever feels natural to you for each prompt.</p>
       <div class="instr-note">There's no right or wrong amount to use it, and no expectation either way.</div>`,
    ),
    page(
      `<p>Once you submit, a separate scoring model (not the writing assistant) evaluates your finished profile. It was trained on 250,129 real Hinge and Tinder profiles and how they performed. In testing, its predictions matched real-world outcomes over 91% of the time, so the score is a strong estimate of how your profile would actually land.</p>
       <p>The model gives an <b>appeal score from 1 to 10</b>, personalized to your preferences. Some answers score above average and some below, and it reflects writing style as the model sees it.</p>`,
    ),
    page(
      `<p>After each estimate, we'll ask you a few quick questions about how you feel about that round.</p>
       <div class="instr-note"><b>Please answer openly and honestly.</b> There are no right or wrong answers — we just want your genuine reactions.</div>`,
      "A few questions each round"
    ),
    page(
      `<p>When you're ready, continue to a quick comprehension check.</p>`,
      "Almost ready"
    )
  ];

  const instructions = {
    type: jsPsychInstructions,
    pages: instructions_pages,
    show_clickable_nav: true,
    button_label_previous: "Previous",
    button_label_next: "Next"
  };

  // Built per run, so each try can be numbered.
  const comprehension = (attempt) => ({
    type: jsPsychSurveyMultiChoice,
    preamble: `<h3>Quick check</h3><p>Just to make sure everything's clear:</p>`,
    questions: [
      { prompt: "You'll write short responses to dating-profile prompts.", options: ["True", "False"], required: true },
      { prompt: "In every round, an optional AI assistant is available in a chat box.", options: ["True", "False"], required: true },
      { prompt: "You must use the AI whenever it is available.", options: ["True", "False"], required: true },
      { prompt: "The appeal score is based on how long your answer is.", options: ["True", "False"], required: true }
    ],
    on_finish: function (data) {
      data.comprehension_attempt = attempt();
      data.comprehension_correct =
        data.response.Q0 === "True" &&
        data.response.Q1 === "True" &&
        data.response.Q2 === "False" &&
        data.response.Q3 === "False";
    }
  });

  function comprehensionLoop(jsPsych) {
    let tries = 0;
    const attempt = () => ++tries;

    const fail_comprehension = {
      timeline: [{
        type: jsPsychHtmlButtonResponse,
        stimulus: `<h3>Not quite</h3><p>One or more answers were off. Please review the instructions and try again.</p>`,
        choices: ["Review instructions"]
      }],
      conditional_function: function () {
        const last = jsPsych.data.get().filter({ trial_type: "survey-multi-choice" }).last(1).values()[0];
        return !(last && last.comprehension_correct === true);
      }
    };

    return {
      timeline: [instructions, comprehension(attempt), fail_comprehension],
      loop_function: function () {
        const last = jsPsych.data.get().filter({ trial_type: "survey-multi-choice" }).last(1).values()[0];
        return !(last && last.comprehension_correct === true);
      }
    };
  }

  global.SparkContent = global.SparkContent || {};
  global.SparkContent.comprehensionLoop = comprehensionLoop;
})(window);
