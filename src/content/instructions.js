/*
 * Instructions and comprehension check, from the pilot (instructions.js).
 * Changes: the AI assistant is described as available every round (solo rounds are staged
 * outages, see src/trials.js); each quiz try is numbered (comprehension_attempt). The loop is
 * built by comprehensionLoop(jsPsych), because jsPsych is no longer a global; the brand comes
 * from src/ui.js.
 * Dec 2026 (CogSci run): product-test cover story (an unnamed new company's writing
 * assistant), at least 3 messages to the assistant each round, the scoring model described as
 * separate and validated; quiz items 2 and 3 rewritten to match.
 */
(function (global) {
  "use strict";

  const BRAND = global.SparkUI.BRAND;

  function page(inner, title, icon) {
    return `
      <div class="app-screen">
        <div class="app-chrome">
          ${BRAND}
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
      `<p>A new company is developing an AI writing assistant that helps people write better dating-profile answers. We're helping test it before it launches.</p>
       <p>In this session you'll write answers to <b>4 profile prompts</b> (like the ones on Hinge) and try out the assistant.</p>`,
      "What you'll do"
    ),
    page(
      `<p>In <b>every</b> round, the assistant appears in a chat box below your answer. Please send it <b>at least 3 messages</b> before you submit. What you do with its suggestions is up to you.</p>`,
      "The AI writing assistant"
    ),
    page(
      `<p>Once you submit, a scoring model rates your answer. It is separate from the writing assistant and well established: it was trained on 250,129 real Hinge and Tinder profiles and how they performed, and its predictions match real-world outcomes over 91% of the time.</p>
       <p>You'll get an <b>appeal score from 1 to 10</b>, personalized to your preferences.</p>`,
      "Your appeal score"
    ),
    page(
      `<p>After each estimate, we'll ask you a few quick questions about how you feel about that round.</p>`,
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
      { prompt: "Each round, you need to send the AI assistant at least 3 messages before you submit.", options: ["True", "False"], required: true },
      { prompt: "You have to use the assistant's suggestions in your answer.", options: ["True", "False"], required: true },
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
