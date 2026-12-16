/*
 * Debrief, from the pilot (index.html): explains that the appeal scores were pre-set and (new)
 * that the AI connection errors were planned. Dec 2026: the study's focus now includes
 * responsibility; also explains that the scoring model and the "new company" were not real, and
 * (Dec 17) that an AI rating only nudged the exact score while above/below average was pre-set.
 * Its button ends the study; experiment.js then saves and returns the participant to Prolific.
 */
(function () {
  "use strict";
  const BRAND = window.SparkUI.BRAND;

  window.SparkContent = window.SparkContent || {};
  window.SparkContent.debrief = {
    type: jsPsychHtmlButtonResponse,
    choices: ["I understand — continue to Prolific"],
    stimulus: `
      <div class="app-screen" style="max-width:600px;">
        <div class="app-chrome">${BRAND}<div class="app-step">Debrief</div></div>
        <div class="app-body" style="text-align:left;">
          <div class="instr-title" style="text-align:center; margin-bottom:14px;">Thank you — a note about this study</div>

          <p style="line-height:1.6; margin:12px 0;">
            Thank you so much for taking part. Your time and effort genuinely help our research, and we're grateful for it.
          </p>

          <p style="line-height:1.6; margin:12px 0;">
            <b>What this study was really about.</b> We're studying how people feel about outcomes, and how much responsibility they take for them, when they write with an AI assistant versus on their own.
          </p>

          <div class="instr-note" style="margin:16px 0;">
            <b>Important:</b> whether your appeal score was above or below average in each round was <b>set by us in advance</b> and did not depend on what you wrote. An AI gave your answer a quick rating that only nudged the exact number. The scoring model and its figures (250,129 profiles, 91%) were made up, so please don't take the scores as feedback on you or your writing.
          </div>

          <div class="instr-note" style="margin:16px 0;">
            <b>There is no new company or product.</b> The writing assistant was a general-purpose AI model (Claude, made by Anthropic) that our research team set up for this study.
          </div>

          <div class="instr-note" style="margin:16px 0;">
            <b>The connection errors were also planned.</b> In two rounds we made the AI assistant unavailable on purpose, so we could compare writing with and without it. The notice that the research team had been notified was part of this too. Nothing went wrong on your end.
          </div>

          <p style="line-height:1.6; margin:12px 0;">
            We used this approach because reactions are most natural when people aren't told in advance what is pre-arranged. We're sorry for these small deceptions, and we hope this explanation clears things up.
          </p>

          <p style="line-height:1.6; margin:12px 0;">
            <b>You did great</b>, and we truly appreciate your participation. If you have any questions or concerns, please reach out to Kate Petrova at
            <a href="mailto:kpetrova@stanford.edu">kpetrova@stanford.edu</a>.
          </p>

          <p style="line-height:1.6; margin:16px 0 4px; text-align:center; color:rgba(36,27,29,.6);">
            When you're ready, click below to return to Prolific and complete your submission.
          </p>
        </div>
      </div>`
  };
})();
