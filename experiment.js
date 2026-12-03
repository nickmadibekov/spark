/*
 * spark: dating-profile writing study (confirmatory run of the 2026 dating pilot).
 *
 * SKELETON. This file currently only proves the plumbing works: Firebase saving, the finish
 * flow and the Prolific redirect. The study itself (consent, instructions, preference screens,
 * the 4 writing rounds with the AI assistant, ratings, end survey, debrief) is ported from
 * ~/Desktop/dating-profile-study in the next step.
 *
 * URL parameters
 *   ?emulator=1   save to the local Firestore emulator (used by `npm test`); never redirects
 *   ?cc=CODE      test runs only: pretend this is the Prolific completion code
 *   PROLIFIC_PID, STUDY_ID, SESSION_ID   added by Prolific; stored on the participant document
 */

window.SPARK_VERSION = "0.1.0";

// ---------------------------------------------------------------------------
// Settings: everything you might change before a run lives here.
// ---------------------------------------------------------------------------
const SETTINGS = {
  // Firestore path: experiments/<id>/participants/... Use a new id for every run so that
  // development, pilot and main data never mix (e.g. "spark-dev", "spark-pilot", "spark-main").
  experiment_id: "spark-dev",

  // Screens per Firestore write. 1 = save each screen as soon as it ends, so people who drop
  // out still leave data. The free tier allows 20,000 writes a day.
  chunk_size: 1,

  // Also store the whole dataset on the participant document at the end (one extra write).
  save_full_data_at_end: true,

  // Prolific completion code. Empty = no redirect (local testing).
  prolific_completion_code: "",

  // Shown in the download fallback if saving fails. Carried over from the pilot's consent form.
  contact_email: "kpetrova@stanford.edu",

  // Proof of Human public site key ("pub-..."; safe to publish). Empty = bot detection off.
  // Same account key as zeelenberg1996. Sessions are tagged with experiment_id (above).
  poh_site_key: "pub-Z2xYPhR0yqVM24DUFI7V",
};

const URL_PARAMS = new URLSearchParams(window.location.search);
const TEST_RUN = URL_PARAMS.get("emulator") === "1";
if (TEST_RUN && URL_PARAMS.get("cc")) SETTINGS.prolific_completion_code = URL_PARAMS.get("cc");
const CHUNK_SIZE = Number(URL_PARAMS.get("chunk_size")) || SETTINGS.chunk_size;

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
(async function main() {
  const saver = await DataSaver.init({
    experiment_id: SETTINGS.experiment_id,
    chunk_size: CHUNK_SIZE,
    save_full_data_at_end: SETTINGS.save_full_data_at_end,
    use_emulator: TEST_RUN,
    contact_email: SETTINGS.contact_email,
  });
  window.__saver = saver; // for debugging and the automated tests

  const jsPsych = initJsPsych({
    on_data_update: (trial) => saver.onTrial(trial),
    on_finish: () => finishStudy(jsPsych, saver),
  });

  // Every row carries the participant document id, so trials join to participants on export.
  jsPsych.data.addProperties({
    participant_id: saver.docId,
    experiment_id: SETTINGS.experiment_id,
  });

  // Placeholder timeline: replaced by the real study in the next step.
  const placeholder = {
    type: jsPsychHtmlButtonResponse,
    stimulus: "<h2>spark</h2><p>Skeleton build: the study screens are added in the next step.</p>",
    choices: ["Finish"],
    data: { task: "placeholder" },
    on_finish: () => SparkIntegrity.startProofOfHuman(saver, {
      site_key: SETTINGS.poh_site_key, tag: SETTINGS.experiment_id, test_run: TEST_RUN,
    }),
  };

  await jsPsych.run([placeholder]);
})();

// Save everything, then send the participant back to Prolific only if saving worked.
// If it did not, save.js shows a download button instead, so no data are lost.
async function finishStudy(jsPsych, saver) {
  const el = jsPsych.getDisplayElement();
  el.innerHTML = '<div id="finish-message"><p>Saving your responses…</p></div>';
  const result = await saver.finish(jsPsych);
  const msg = document.getElementById("finish-message");
  const code = SETTINGS.prolific_completion_code;

  if (result.ok && code && !TEST_RUN) {
    msg.innerHTML = "<p>Saved. Returning you to Prolific…</p>";
    window.location.href = "https://app.prolific.com/submissions/complete?cc=" + encodeURIComponent(code);
    return;
  }
  // Test runs never navigate away, so setting a completion code can never break `npm test`.
  msg.innerHTML =
    "<h2>All done</h2>" +
    (result.ok ? "<p>Your responses were saved. Thank you for participating!</p>" : "") +
    (code ? "<p>Your completion code is <strong>" + code + "</strong>.</p>" : "");
}
