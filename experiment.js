/*
 * spark: dating-profile writing study (confirmatory run of the 2026 dating pilot).
 *
 * Flow: device check (phones/tablets stop here) -> consent -> instructions + comprehension check
 * (repeats until passed) -> "tune the model" preference screens -> 4 rounds (write, scoring,
 * appeal score, one question per page, profile preview) -> technical-issues question -> end
 * survey (7 pages) -> debrief -> save -> back to Prolific. The AI assistant is offered every
 * round; on solo rounds it fails to connect. On AI rounds people must send it 3+ messages.
 * The screens live in src/trials.js and src/content/; this file holds the settings and the order.
 *
 * URL parameters
 *   PROLIFIC_PID, STUDY_ID, SESSION_ID   added by Prolific; stored on the participant document
 *   ?emulator=1   test run: saves to the local Firestore emulator, uses the mock AI, never starts
 *                 Proof of Human, never redirects to Prolific
 *   Test runs only: ?cc=CODE (pretend completion code), ?group=1|2 (force the order group),
 *                 ?latin=0-3 (force the prompt-order row), ?device=mobile (pretend to be a
 *                 phone), ?chunk_size=N
 */

window.SPARK_VERSION = "0.4.0";

// ---------------------------------------------------------------------------
// Settings: everything you might change before a run lives here.
// ---------------------------------------------------------------------------
const SETTINGS = {
  // Firestore path: experiments/<id>/participants/... Use a new id for every run so that
  // development, pilot and main data never mix (e.g. "spark-dev", "spark-pilot", "spark-main").
  // Also the Proof of Human tag.
  experiment_id: "spark-dev",

  // Screens per Firestore write. 1 = save each screen as soon as it ends, so people who drop
  // out still leave data. The free tier allows 20,000 writes a day.
  chunk_size: 1,

  // Also store the whole dataset on the participant document at the end (one extra write).
  save_full_data_at_end: true,

  // Prolific completion code. Empty = no redirect (shows "All done" instead).
  prolific_completion_code: "",

  // Shown in the download fallback if saving fails. Carried over from the pilot's consent form.
  contact_email: "kpetrova@stanford.edu",

  // Proof of Human public site key ("pub-..."; safe to publish). Empty = bot detection off.
  // Same account key as zeelenberg1996. Sessions are tagged with experiment_id (above).
  poh_site_key: "pub-Z2xYPhR0yqVM24DUFI7V",

  // Study settings, as in the pilot.
  prompt_set: "craft",            // "craft" or "person" (src/trials.js)
  min_chars: 15,                  // minimum answer length before "Add to profile" is enabled
  min_ai_msgs: 3,                 // AI rounds: messages to the assistant before submitting
  require_slider_movement: true,  // every rating slider must be touched before Continue

  // AI writing assistant: the Cloudflare worker holds the API key.
  ai: {
    endpoint: "https://spark-proxy.alikhanm.workers.dev/",
    model: "claude-sonnet-5-5",   // the pilot used claude-sonnet-4-6
  },
};

const URL_PARAMS = new URLSearchParams(window.location.search);
const TEST_RUN = URL_PARAMS.get("emulator") === "1";
if (TEST_RUN && URL_PARAMS.get("cc")) SETTINGS.prolific_completion_code = URL_PARAMS.get("cc");
const CHUNK_SIZE = Number(URL_PARAMS.get("chunk_size")) || SETTINGS.chunk_size;
const FORCED_GROUP = TEST_RUN && ["1", "2"].includes(URL_PARAMS.get("group")) ? Number(URL_PARAMS.get("group")) : null;
const FORCED_LATIN = TEST_RUN && ["0", "1", "2", "3"].includes(URL_PARAMS.get("latin")) ? Number(URL_PARAMS.get("latin")) : null;
const FORCE_MOBILE = TEST_RUN && URL_PARAMS.get("device") === "mobile";
// Test runs only: ?rating=NN (always that 0-100 rating), ?rating=fail or ?rating=slow (no rating
// within the 8 s limit), to check the scoring and its random fallback.
const R = URL_PARAMS.get("rating");
const MOCK_RATING = !TEST_RUN || R === null ? undefined : (/^\d{1,3}$/.test(R) ? Number(R) : R);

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

  // Test runs never call the paid AI proxy.
  SparkAI.configure(TEST_RUN ? { mode: "mock", mockRating: MOCK_RATING } : { mode: "proxy", ...SETTINGS.ai });

  const jsPsych = initJsPsych({
    on_data_update: (trial) => saver.onTrial(trial),
    on_finish: () => finishStudy(jsPsych, saver),
  });

  // Random allocation to one of the two order groups (between subjects).
  const group = FORCED_GROUP || jsPsych.randomization.sampleWithoutReplacement([1, 2], 1)[0];
  // Prompt order: one row of the balanced Latin square, at random (src/trials.js).
  const latinRow = FORCED_LATIN !== null ? FORCED_LATIN : jsPsych.randomization.sampleWithoutReplacement([0, 1, 2, 3], 1)[0];
  const rounds = SparkTrials.assignRounds(jsPsych, SETTINGS.prompt_set, group, latinRow);

  // Every row carries the anonymous participant id (the participant document's id), so trials
  // join to participants on export. Prolific ids are stored once, on the participant document.
  jsPsych.data.addProperties({
    participant_id: saver.docId,
    experiment_id: SETTINGS.experiment_id,
    order_group: group,
    date_iso: new Date().toISOString(),
  });
  saver.updateParticipant({ order_group: group, prompt_set: SETTINGS.prompt_set, latin_row: latinRow,
    ai_model: TEST_RUN ? "mock" : SETTINGS.ai.model });

  // Bot detection starts once the participant agrees to take part.
  const startBotCheck = () => SparkIntegrity.startProofOfHuman(saver, {
    site_key: SETTINGS.poh_site_key, tag: SETTINGS.experiment_id, test_run: TEST_RUN,
  });

  const timeline = [
    SparkContent.deviceCheck(saver, { force_mobile: FORCE_MOBILE }),
    SparkContent.consent(startBotCheck),
    SparkContent.comprehensionLoop(jsPsych),
    ...SparkTrials.tuningScreens(),
    ...rounds.flatMap((t) => SparkTrials.round(t, jsPsych, SETTINGS, rounds.length)),
    SparkContent.techIssues,
    ...SparkContent.endSurvey,
    SparkContent.debrief,
  ];

  await jsPsych.run(timeline);
})();

// After the debrief: save everything, then send the participant back to Prolific only if
// saving worked. If it did not, save.js shows a download button instead, so no data are lost.
async function finishStudy(jsPsych, saver) {
  const el = jsPsych.getDisplayElement();
  el.innerHTML = '<div id="finish-message" class="instr-wrap"><div class="instr-title">Saving your responses…</div>' +
    '<div class="instr-text"><p>One moment.</p></div></div>';
  const result = await saver.finish(jsPsych);
  const msg = document.getElementById("finish-message");
  const code = SETTINGS.prolific_completion_code;

  if (result.ok && code && !TEST_RUN) {
    msg.innerHTML = '<div class="instr-title">Returning to Prolific…</div><div class="instr-text"><p>One moment.</p></div>';
    window.location.href = "https://app.prolific.com/submissions/complete?cc=" + encodeURIComponent(code);
    return;
  }
  // Test runs never navigate away, so setting a completion code can never break `npm test`.
  msg.innerHTML =
    '<div class="instr-title">All done</div><div class="instr-text">' +
    (result.ok ? "<p>Your responses were saved. Thank you for participating!</p>" : "") +
    (code ? "<p>Your completion code is <strong>" + code + "</strong>.</p>" : "") +
    "</div>";
}
