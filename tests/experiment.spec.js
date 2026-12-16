// End-to-end tests: a robot participant runs the study in headless Chromium.
//
//   npm test                 starts the local Firestore/Auth emulators, then runs every test
//   npx playwright test      without emulators: only the offline-mode checks run
//
// When the timeline in experiment.js changes, update `runThroughStudy` so the robot still
// knows which buttons to press. The function doubles as a description of the flow.
//
// Adapted from psych251/experiment-template, tests/experiment.spec.js (MIT License).

const { test, expect } = require("@playwright/test");

const EMULATOR = process.env.EMULATOR === "1" || !!process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-spark";
const EXPERIMENT_ID = "spark-dev";
const FS = `http://localhost:8080/v1/projects/${PROJECT}/databases/(default)/documents`;

// Answers the robot gives in every round (at least 15 characters, the minimum).
const ANSWER = (n) => `Robot answer for round ${n}, written in my own voice.`;

// Messages the robot sends on AI rounds (the study needs at least 3).
const MESSAGES = ["Can you help me with this one?", "Make it shorter?", "Thanks, one more idea?"];

// Move every rating slider on the screen to a value, the way a drag would.
async function setSliders(page, value) {
  await page.evaluate((v) => {
    for (const s of document.querySelectorAll('input[type="range"]')) {
      s.value = String(v);
      s.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, value);
}

// Consent, instructions, quiz and tuning: everything up to the first writing round.
async function reachFirstRound(page) {
  // 1. Consent
  await page.getByRole("button", { name: "I agree" }).click();

  // 2. Instructions (6 pages), then the comprehension check (answers: True, True, False)
  for (let i = 0; i < 6; i++) await page.locator("#jspsych-instructions-next").click();
  const quiz = ["True", "True", "False"];
  for (let q = 0; q < quiz.length; q++) {
    await page.locator(`input[name="jspsych-survey-multi-choice-response-${q}"][value="${quiz[q]}"]`).check();
  }
  await page.locator("#jspsych-survey-multi-choice-next").click();

  // 3. Tuning: intro, 5 preference screens, calibrating (5 s), start
  // Single-choice screens advance by themselves after a short delay, so wait for each title.
  const title = (text) => expect(page.locator(".pref-title")).toHaveText(text);
  await page.getByRole("button", { name: "Start tuning" }).click();
  await title("What are you looking for?");                               // 1 (auto-advances)
  await page.locator(".pref-tile").first().click();
  await title("Who are you interested in?");                              // 2
  await page.getByRole("button", { name: /Women/ }).click();
  await page.locator("#pref-continue").click();
  await title("What age range are you looking for?");                     // 3
  await page.locator("#rs-continue").click();
  await title("What draws you to someone first?");                        // 4 (auto-advances)
  await page.locator(".pref-tile").first().click();
  await title("Pick your interests");                                     // 5: 3 of max 5
  for (let i = 0; i < 3; i++) await page.locator(".pref-tile").nth(i).click();
  await page.locator("#pref-continue").click();
  await page.getByRole("button", { name: "Start", exact: true }).click({ timeout: 15000 });
}

// The whole study, in order. Returns nothing; checks only that each screen can be passed.
async function runThroughStudy(page) {
  await reachFirstRound(page);

  // 4. Four rounds
  for (let n = 1; n <= 4; n++) {
    // Every round starts with "Connecting…" and a locked answer box. AI rounds connect;
    // solo rounds fail with an error notification, then the "research team notified" notice.
    await expect(page.locator("#pw-answer")).toBeDisabled();
    const status = page.locator("#pw-ai-status");
    await expect(status).toHaveClass(/online|offline/, { timeout: 20000 }); // up to 6 s, with slack
    await page.locator("#pw-answer").fill(ANSWER(n));
    const ai = /online/.test(await status.getAttribute("class"));
    if (ai) {
      // AI round: after one message, "Add to profile" only shows a note; after three it submits.
      for (let m = 0; m < MESSAGES.length; m++) {
        await page.locator("#pw-ai-input").fill(MESSAGES[m]);
        await page.locator("#pw-ai-send").click();
        await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(m + 1, { timeout: 15000 });
        if (m === 0) {
          await page.locator("#pw-submit").click();
          await expect(page.locator("#pw-hint")).toHaveText("Please send the assistant at least 3 messages first.");
          await expect(page.locator("#pw-answer")).toBeVisible(); // still on the writing screen
        }
      }
      await expect(page.locator(".toast")).toHaveCount(0);
    } else {
      await expect(page.locator("#pw-ai-input")).toBeDisabled();
      await expect(page.locator(".toast.error")).toHaveCount(1);
      await expect(page.locator(".toast.info")).toContainText("write this answer on your own", { timeout: 10000 });
    }
    await page.locator("#pw-submit").click();
    await expect(page.locator(".toast")).toHaveCount(0); // notifications end with the round
    // "Scoring your answer…" (2-3 s), then the score
    await page.getByRole("button", { name: "Continue" }).click({ timeout: 15000 });

    // Questions, one per page; Continue stays disabled until each is answered.
    const next = page.getByRole("button", { name: "Continue" });
    await expect(page.locator(".pw-quote")).toHaveCount(0);                 // no recap on the count page
    await expect(next).toBeDisabled();
    await page.locator("#msg_count_report").fill(ai ? "3" : "0");
    await expect(next).toBeEnabled();
    await next.click();
    for (const key of ["outcome_regret", "regret_relied_ai", "regret_relied_self", "regret_what_text",
                       "resp_self", "resp_ai"]) {
      await expect(page.locator(`[name="${key}"]`)).toBeVisible();
      await expect(page.locator(".pw-quote")).toHaveText(ANSWER(n));        // recap: their answer
      await expect(next).toBeDisabled();
      if (key === "regret_what_text") await page.locator(`[name="${key}"]`).fill("Nothing much");
      else await setSliders(page, 40 + n);
      await expect(next).toBeEnabled();
      await next.click();
    }
    // Profile preview: every answer so far, the newest highlighted
    await expect(page.locator(".pp-answer:not(.pp-empty)")).toHaveCount(n);
    await expect(page.locator(".pp-new .pp-text")).toHaveText(ANSWER(n));
    await page.getByRole("button", { name: n < 4 ? "Next prompt" : "Continue" }).click();
  }

  // 5. Technical issues (Continue waits for an answer)
  const next = page.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  await page.locator('input[name="tech_issues"][value="No"]').check();
  await next.click();

  // 6. End questions, one page each; every one is required except the comments box.
  await expect(next).toBeDisabled();                                         // 1 anything unusual?
  await page.locator('textarea[name="suspicion"]').fill("Nothing unusual");
  await next.click();
  await expect(next).toBeDisabled();                                         // 2 study purpose
  await page.locator('textarea[name="purpose"]').fill("Writing with AI");
  await next.click();
  await expect(next).toBeDisabled();                                         // 3 believability
  await page.locator('input[name="score_believable"][value="Somewhat believable"]').check();
  await next.click();
  await expect(next).toBeDisabled();                                         // 4 how they used it
  await page.locator('input[name="ai_use_how_1"]').check();
  await page.locator('input[name="ai_use_how_2"]').check();
  await next.click();
  await expect(next).toBeDisabled();                                         // 5 three sliders
  await setSliders(page, 60);
  await next.click();
  await expect(next).toBeDisabled();                                         // 6 AI, dating, relationship
  await page.locator('input[name="ai_trust_general"][value="Moderately"]').check();
  await page.locator('input[name="ai_use_freq"][value="Weekly"]').check();
  await page.locator('input[name="ai_freq_dating"][value="Not at all"]').check();
  await page.locator('input[name="dating_app_use"][value="A few times"]').check();
  await page.locator('input[name="relationship_status"][value="In a relationship"]').check();
  await expect(next).toBeDisabled();                                         // ...needs "how long"
  await page.locator('input[name="relationship_duration"]').fill("2 months");
  await next.click();
  const finish = page.getByRole("button", { name: "Finish" });               // 7 demographics
  await expect(finish).toBeDisabled();
  await page.locator('input[name="age"]').fill("30");
  await page.locator('input[name="gender"][value="Female"]').check();
  await page.locator('input[name="race_0"]').check();
  await page.locator('input[name="race_3"]').check();
  await page.locator('input[name="ethnicity"][value="Non-Hispanic"]').check();
  await expect(finish).toBeEnabled();                                        // comments are optional
  await finish.click();

  // 7. Debrief, then saving
  await page.getByRole("button", { name: "I understand — continue to Prolific" }).click();
  await expect(page.getByText("All done")).toBeVisible({ timeout: 30000 });
}

async function openStudy(page, query = "") {
  await page.goto((EMULATOR ? "/?emulator=1" : "/?") + query);
  await page.waitForFunction(() => window.__saver && window.__saver.docId);
}

async function fsGet(path) {
  // "Bearer owner" is the emulator's admin token: it bypasses the rules, like the Admin SDK.
  const r = await fetch(`${FS}/${path}`, { headers: { Authorization: "Bearer owner" } });
  return { status: r.status, body: r.status === 200 ? await r.json() : null };
}

// Firestore REST "fields" encoding -> plain JS.
function decode(v) {
  if (v == null) return null;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return v.timestampValue;
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  return v;
}
function decodeFields(fields) {
  const out = {};
  for (const k of Object.keys(fields)) out[k] = decode(fields[k]);
  return out;
}

async function participantDoc(docId) {
  const p = await fsGet(`experiments/${EXPERIMENT_ID}/participants/${docId}`);
  expect(p.status).toBe(200);
  return decodeFields(p.body.fields);
}

async function trialChunks(docId) {
  const c = await fsGet(`experiments/${EXPERIMENT_ID}/participants/${docId}/trials?pageSize=500`);
  expect(c.status).toBe(200);
  return (c.body.documents || []).map((d) => decodeFields(d.fields));
}

test.describe("spark", () => {
  // Without the emulator, firebase-config.js points at the REAL project. Block every Google /
  // Firebase request so a plain `npx playwright test` can never write live data: sign-in fails
  // and the page falls back to offline mode, which is what those runs check.
  test.beforeEach(async ({ page }) => {
    if (EMULATOR) return;
    // The same goes for the Proof of Human tracker, which would otherwise log real sessions.
    await page.route(/googleapis\.com|firebaseio\.com|firebaseapp\.com|gstatic\.com|poh\.org/, (route) => route.abort());
    // The AI proxy would spend real API credit: answer it here with a canned reply instead.
    await page.route(/workers\.dev/, (route) => route.fulfill({
      status: 200, contentType: "application/json", body: JSON.stringify({ text: "Happy to help! (offline stub)" }),
    }));
  });

  // The order of conditions each group sees (src/trials.js).
  const ORDER = { 1: ["AI-", "Solo-", "AI+", "Solo+"], 2: ["Solo-", "AI-", "Solo+", "AI+"] };

  for (const group of [1, 2]) {
    test(`group ${group}: runs to the end and saves the study data`, async ({ page }) => {
      test.setTimeout(150000);
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));
      const latin = group + 1; // rows 2 and 3 here; other rows are covered by random runs

      await openStudy(page, `&group=${group}&latin=${latin}&PROLIFIC_PID=robot123&STUDY_ID=s1&SESSION_ID=sess1`);
      const { LATIN, PROMPTS } = await page.evaluate(() => ({ LATIN: SparkTrials.LATIN, PROMPTS: SparkTrials.PROMPT_SETS.craft }));
      expect(await page.evaluate(() => window.__saver.mode)).toBe(EMULATOR ? "emulator" : "offline");
      await runThroughStudy(page);
      expect(pageErrors, "uncaught page errors").toEqual([]);

      if (!EMULATOR) {
        // Offline: red banner + download fallback.
        await expect(page.locator("#data-saver-banner")).toHaveAttribute("data-kind", "offline");
        await expect(page.locator("#data-saver-fallback")).toBeVisible();
        return;
      }

      const docId = await page.evaluate(() => window.__saver.docId);
      expect(await page.evaluate(() => window.__saver.stats.writes_failed)).toBe(0);
      await expect(page.locator("#data-saver-fallback")).toHaveCount(0);

      // Participant document
      const pdoc = await participantDoc(docId);
      expect(pdoc.completed).toBe(true);
      expect(pdoc.prolific_pid).toBe("robot123");
      expect(pdoc.order_group).toBe(group);
      expect(pdoc.prompt_set).toBe("craft");
      expect(pdoc.poh_status).toBe("off"); // bot detection never runs in test runs
      expect(pdoc.latin_row).toBe(latin);
      expect(pdoc.ai_model).toBe("mock");
      expect(pdoc.device_mobile).toBe(0);
      expect(pdoc.screen_w).toBeGreaterThan(0);
      expect(JSON.parse(pdoc.full_data).length).toBe(pdoc.n_trials);

      // chunk_size = 1: one chunk per screen; every row carries the anonymous participant id
      // and the group, and no row carries a Prolific id.
      const chunks = await trialChunks(docId);
      expect(chunks.length).toBe(pdoc.n_trials);
      const trials = chunks.flatMap((d) => d.trials);
      expect([...new Set(trials.map((t) => t.participant_id))]).toEqual([docId]);
      expect(trials.every((t) => t.order_group === group)).toBe(true);
      expect(trials.some((t) => "prolific_pid" in t || "prolific_session_id" in t)).toBe(false);

      // The pilot's old field names are gone everywhere.
      const OLD = ["ai_score", "avg_ref", "win_status", "ai_cond", "ai_log_json", "self_responsibility", "ai_score_believable",
        "wish_used_ai_unavailable", "regret_response", "pride", "satisfaction", "wish_written_differently", "csw_1", "feedback",
        "ownership"];
      for (const t of trials) for (const f of OLD) expect(t, `old field ${f}`).not.toHaveProperty(f);

      // Comprehension check and preferences
      const quiz = trials.find((t) => t.trial_type === "survey-multi-choice");
      expect(quiz.comprehension_correct).toBe(true);
      expect(quiz.comprehension_attempt).toBe(1);
      expect(trials.filter((t) => t.phase === "preference").length).toBe(5);

      // Writing rounds: the group's condition order, AI chat saved. (The score is set later.)
      const writes = trials.filter((t) => t.phase === "profile_write");
      expect(writes.map((t) => t.condition)).toEqual(ORDER[group]);
      expect(writes.map((t) => t.prompt_text)).toEqual(LATIN[latin].map((k) => PROMPTS[k])); // Latin-square order
      expect(writes.every((t) => t.latin_row === latin)).toBe(true);
      writes.forEach((w, i) => {
        expect(w.trial_num).toBe(i + 1);
        expect(w.response_text).toBe(ANSWER(i + 1));
        expect(w.average_score).toBe(5.5);
        const ai = w.condition.startsWith("AI") ? 1 : 0;
        expect(w.ai_available).toBe(ai);
        expect(w.above_average).toBe(w.condition.endsWith("+") ? 1 : 0);
        expect(w.appeal_score).toBeUndefined();
        expect(w.ai_used).toBe(ai === 1);
        expect(w.ai_num_user_msgs).toBe(ai ? 3 : 0);
        const chat = JSON.parse(w.ai_chat_json);
        expect(chat.length).toBe(ai ? 6 : 0);
        if (ai) expect(chat[1].content).toContain("Happy to help"); // mock assistant, not the proxy
        expect(w.ai_real_errors).toBe(0);
        // Staged outages: 503 on the 1st solo round, 504 on the 2nd; none on AI rounds.
        const soloBefore = writes.slice(0, i).filter((x) => x.condition.startsWith("Solo")).length;
        expect(w.error_code).toBe(ai ? "" : [503, 504][soloBefore]);
        expect(w.connect_ms).toBeGreaterThanOrEqual(ai ? 3000 : 6000);
        expect(w.paste_count).toBe(0);
        expect(w.paste_chars_outside).toBe(0);
        expect(typeof w.tab_away_count).toBe("number");
        expect(typeof w.tab_away_s).toBe("number");
      });

      // Scoring: the mock rating is 30 + answer length (max 95). The score sits where that rating
      // puts it in the round's band (2-4 or 7-9), within the ±0.2 nudge, and never repeats.
      const scorings = trials.filter((t) => t.phase === "analyzing");
      const outcomes = trials.filter((t) => t.phase === "outcome");
      expect(scorings.length).toBe(4);
      scorings.forEach((s, i) => {
        const rating = Math.min(95, 30 + ANSWER(i + 1).length);
        const lo = writes[i].above_average ? 7 : 2;
        expect(s.trial_num).toBe(i + 1);
        expect(s.score_source).toBe("rating");
        expect(s.appeal_rating).toBe(rating);
        expect(s.rating_error).toBe("");
        expect(s.rating_ms).toBeGreaterThanOrEqual(0);
        expect(s.appeal_score).toBeGreaterThanOrEqual(lo);
        expect(s.appeal_score).toBeLessThanOrEqual(lo + 2);
        expect(Math.abs(s.appeal_score - (lo + 2 * rating / 100))).toBeLessThanOrEqual(0.25);
        expect(s.analysis_ms).toBeGreaterThanOrEqual(2000);   // at least 2-3 s on screen
        expect(s.analysis_ms).toBeLessThan(9000);             // never past the 8 s limit
        expect(outcomes[i].appeal_score).toBe(s.appeal_score);
        expect(outcomes[i].appeal_rating).toBe(rating);
        expect(outcomes[i].score_source).toBe("rating");
      });
      expect(new Set(scorings.map((s) => s.appeal_score)).size).toBe(4);

      // Questions after each round: 8 pages, one row each, in order, on every round.
      const ratings = trials.filter((t) => t.phase === "rating");
      const ITEMS = ["msg_count_report", "outcome_regret", "regret_relied_ai", "regret_relied_self",
        "regret_what_text", "resp_self", "resp_ai"];
      expect(ratings.length).toBe(4 * ITEMS.length);
      writes.forEach((w, i) => {
        const mine = ratings.filter((r) => r.trial_num === i + 1);
        expect(mine.map((r) => r.item)).toEqual(ITEMS);
        const ai = w.ai_available === 1;
        const get = (k) => mine.find((r) => r.item === k)[k];
        expect(get("msg_count_report")).toBe(ai ? 3 : 0);
        expect(mine[0].msg_count_logged).toBe(ai ? 3 : 0);
        expect(get("regret_what_text")).toBe("Nothing much");
        for (const k of ["outcome_regret", "regret_relied_ai", "regret_relied_self", "resp_self", "resp_ai"]) {
          expect(get(k)).toBe(40 + i + 1);
        }
        expect(mine.every((r) => r.appeal_score === scorings[i].appeal_score && r.ai_available === w.ai_available
          && r.score_source === "rating")).toBe(true);
      });

      // Profile previews, and the technical-issues question
      expect(trials.filter((t) => t.phase === "profile_preview").length).toBe(4);
      const tech = trials.find((t) => t.phase === "tech_issues");
      expect(tech.tech_issues).toBe("No");
      expect(tech.tech_issues_text).toBe("");

      // End questions: 7 pages, one row each
      const ends = trials.filter((t) => t.phase === "end_survey");
      expect(ends.map((t) => t.page)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      const end = Object.assign({}, ...ends);
      expect(end.suspicion).toBe("Nothing unusual");
      expect(end.purpose).toBe("Writing with AI");
      expect(end.score_believable).toBe("Somewhat believable");
      expect(end.ai_use_how).toBe("Edited them; Took ideas but wrote my own");
      expect(end.ai_use_how_text).toBe("");
      expect([end.ai_trying_to_help, end.ai_better_than_alone, end.ai_trust_task]).toEqual([60, 60, 60]);
      expect(end.ai_trust_general).toBe("Moderately");
      expect(end.ai_use_freq).toBe("Weekly");
      expect(end.ai_freq_dating).toBe("Not at all");
      expect(end.dating_app_use).toBe("A few times");
      expect(end.relationship_status).toBe("In a relationship");
      expect(end.relationship_duration).toBe("2 months");
      expect(end.age).toBe(30);
      expect(end.gender).toBe("Female");
      expect(end.race).toBe("White; Asian");
      expect(end.ethnicity).toBe("Non-Hispanic");
      expect(end.comments).toBe("");
    });
  }

  test("chunked writes (chunk_size > 1) save every screen", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    test.setTimeout(150000);
    await openStudy(page, "&chunk_size=5");
    await runThroughStudy(page);
    const docId = await page.evaluate(() => window.__saver.docId);
    const pdoc = await participantDoc(docId);
    const chunks = await trialChunks(docId);
    expect(chunks.length).toBe(Math.ceil(pdoc.n_trials / 5));
    // Every screen in full_data is also in the chunks. (trial_index is not consecutive: jsPsych
    // skips an index for the "Not quite" screen when the quiz is passed first time.)
    const idx = chunks.flatMap((d) => d.trials).map((t) => t.trial_index).sort((a, b) => a - b);
    const fullIdx = JSON.parse(pdoc.full_data).map((t) => t.trial_index).sort((a, b) => a - b);
    expect(idx).toEqual(fullIdx);
    expect(idx.length).toBe(pdoc.n_trials);
  });

  test("a completion code never redirects a test run", async ({ page }) => {
    test.setTimeout(150000);
    const navigations = [];
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) navigations.push(f.url()); });
    await openStudy(page, "&cc=QA123CODE");
    await runThroughStudy(page);
    expect(navigations.some((u) => u.includes("prolific.com")), "must not go to Prolific").toBe(false);
    if (EMULATOR) await expect(page.getByText("QA123CODE")).toBeVisible();
  });

  test("a second run in the same browser is a new participant document", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    test.setTimeout(300000); // two full runs
    const ids = [];
    for (let run = 0; run < 2; run++) {
      await openStudy(page, "&PROLIFIC_PID=rerun" + run);
      await runThroughStudy(page);
      ids.push(await page.evaluate(() => ({ uid: window.__saver.uid, docId: window.__saver.docId })));
    }
    expect(ids[0].uid).toBe(ids[1].uid);         // same browser, same anonymous identity
    expect(ids[0].docId).not.toBe(ids[1].docId); // but separate records
    for (let run = 0; run < 2; run++) {
      const pdoc = await participantDoc(ids[run].docId);
      expect(pdoc.completed).toBe(true);
      expect(pdoc.prolific_pid).toBe("rerun" + run);
    }
  });

  test("a refused write is announced on the page", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    await openStudy(page);
    await expect(page.locator('#data-saver-banner[data-kind="offline"]')).toHaveCount(0);
    // Aim at someone else's document: the rules refuse it, exactly as unpublished rules would.
    await page.evaluate(async () => {
      window.__saver.docId = "someone-else-deadbeef";
      await window.__saver.updateParticipant({ blocked: true });
    });
    const banner = page.locator("#data-saver-banner");
    await expect(banner).toHaveAttribute("data-kind", "offline");
    await expect(banner).toContainText("NOT being saved");
    await expect(banner).toContainText("permission-denied");
  });

  test("the download fallback says where to send the file", async ({ page }) => {
    await openStudy(page);
    await page.evaluate(() => window.__saver._offerDownload(null, "[]"));
    const box = page.locator("#data-saver-fallback");
    await expect(box).toBeVisible();
    await expect(box).toContainText("you will be paid");
    await expect(box.getByRole("link")).toHaveAttribute("href", /^mailto:/);
  });

  test("security rules reject reads and writes to other participants", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    await openStudy(page);
    const results = await page.evaluate(async () => {
      const s = window.__saver;
      const fb = s.fb;
      const exp = s.opts.experiment_id;
      const out = {};
      const attempt = async (name, fn) => {
        try { await fn(); out[name] = "allowed"; } catch (e) { out[name] = e.code || e.message; }
      };
      await attempt("read own doc", () => fb.getDoc(fb.doc(s.db, "experiments", exp, "participants", s.docId)));
      await attempt("write other participant", () =>
        fb.setDoc(fb.doc(s.db, "experiments", exp, "participants", "someone-else"), { x: 1 }));
      await attempt("write other participant trials", () =>
        fb.setDoc(fb.doc(s.db, "experiments", exp, "participants", "someone-else", "trials", "c0"), { trials: [] }));
      await attempt("write unrelated collection", () => fb.setDoc(fb.doc(s.db, "spam", "doc"), { x: 1 }));
      await attempt("error doc with wrong uid", () =>
        fb.addDoc(fb.collection(s.db, "experiments", exp, "errors"), { uid: "not-me", message: "x" }));
      await attempt("own chunk", () =>
        fb.setDoc(fb.doc(s.db, "experiments", exp, "participants", s.docId, "trials", "chunk-test"), { trials: [{ a: 1 }] }));
      await attempt("doc without run suffix", () =>
        fb.setDoc(fb.doc(s.db, "experiments", exp, "participants", s.uid), { x: 1 }));
      return out;
    });
    expect(results["read own doc"]).toBe("permission-denied");
    expect(results["write other participant"]).toBe("permission-denied");
    expect(results["write other participant trials"]).toBe("permission-denied");
    expect(results["write unrelated collection"]).toBe("permission-denied");
    expect(results["error doc with wrong uid"]).toBe("permission-denied");
    expect(results["own chunk"]).toBe("allowed");
    expect(results["doc without run suffix"]).toBe("permission-denied");
  });

  test("Proof of Human gets the site key and the run tag, and its status is saved", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    // Block the real tracker: this checks only what spark sends and records.
    await page.route(/cdn\.poh\.org/, (route) => route.abort());
    await openStudy(page);
    const docId = await page.evaluate(() => window.__saver.docId);
    await page.evaluate(() => SparkIntegrity.startProofOfHuman(window.__saver, {
      site_key: SETTINGS.poh_site_key, tag: SETTINGS.experiment_id, test_run: false,
    }));
    const script = page.locator("#poh-script");
    await expect(script).toHaveAttribute("data-site-key", /^pub-/);
    await expect(script).toHaveAttribute("data-tags", EXPERIMENT_ID);
    await expect(script).not.toHaveAttribute("data-user-id", /.*/); // no Prolific id is sent
    await page.waitForFunction(async () => { await window.__saver._settle(); return true; });
    await expect.poll(async () => (await participantDoc(docId)).poh_status).toBe("failed_to_load");

    // With a tracker present, its session id is saved on the participant document.
    await page.evaluate(() => {
      window.getPOHSessionId = () => "sess-robot";
      SparkIntegrity.startProofOfHuman(window.__saver, { site_key: "pub-x", tag: "t", test_run: false });
    });
    await expect.poll(async () => (await participantDoc(docId)).poh_session_id).toBe("sess-robot");
    expect((await participantDoc(docId)).poh_status).toBe("ready");
  });

  test("uncaught errors are logged to the errors collection", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    await openStudy(page);
    const uid = await page.evaluate(() => window.__saver.uid);
    await page.evaluate(() => { setTimeout(() => { throw new Error("simulated bug"); }, 0); });
    await page.waitForFunction(() => window.__saver.stats.errors_logged >= 1);
    await page.evaluate(() => window.__saver._settle());
    await page.waitForTimeout(1000);
    const errs = await fsGet(`experiments/${EXPERIMENT_ID}/errors?pageSize=100`);
    const mine = (errs.body.documents || []).map((d) => decodeFields(d.fields)).filter((d) => d.uid === uid);
    expect(mine.length).toBe(1);
    expect(mine[0].message).toContain("simulated bug");
  });

  test("a real AI failure shows an error and is counted, and the chat still works after", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator (and ?group=, which only test runs accept)");
    await openStudy(page, "&group=1"); // group 1 starts with an AI round
    await reachFirstRound(page);
    await expect(page.locator("#pw-ai-status")).toHaveClass(/online/, { timeout: 20000 });
    // Make the next reply fail the way the proxy would (HTTP 500).
    await page.evaluate(() => {
      const real = window.SparkAI.getReply;
      window.SparkAI.getReply = async () => {
        window.SparkAI.getReply = real;
        const e = new Error("AI proxy returned status 500"); e.status = 500; throw e;
      };
    });
    await page.locator("#pw-ai-input").fill("Help?");
    await page.locator("#pw-ai-send").click();
    await expect(page.locator(".toast.error")).toContainText("status 500");
    await expect(page.locator("#pw-ai-send")).toBeEnabled();
    await page.locator("#pw-ai-input").fill("Help, second try?");
    await page.locator("#pw-ai-send").click();
    await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(1, { timeout: 15000 });
    // The failed send counts toward the 3 messages, so one more is enough.
    await page.locator("#pw-ai-input").fill("And a third?");
    await page.locator("#pw-ai-send").click();
    await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(2, { timeout: 15000 });
    await page.locator("#pw-answer").fill(ANSWER(1));
    await page.locator("#pw-submit").click();
    await page.evaluate(() => window.__saver._settle());
    const docId = await page.evaluate(() => window.__saver.docId);
    const w = (await trialChunks(docId)).flatMap((d) => d.trials).find((t) => t.phase === "profile_write");
    expect(w.ai_real_errors).toBe(1);
    expect(w.ai_num_user_msgs).toBe(3);
    const chat = JSON.parse(w.ai_chat_json);
    expect(chat.map((m) => m.role)).toEqual(["user", "error", "user", "assistant", "user", "assistant"]);
  });

  test("pastes and time away are logged on the writing row", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator (and ?group=, which only test runs accept)");
    await openStudy(page, "&group=1"); // group 1 starts with an AI round
    await reachFirstRound(page);
    await expect(page.locator("#pw-ai-status")).toHaveClass(/online/, { timeout: 20000 });
    for (let m = 0; m < 3; m++) {
      await page.locator("#pw-ai-input").fill(MESSAGES[m]);
      await page.locator("#pw-ai-send").click();
      await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(m + 1, { timeout: 15000 });
    }
    // Two pastes: one copied from the assistant's reply (as shown on screen), one from elsewhere.
    // Then the page loses focus once.
    await page.evaluate(() => {
      const answer = document.getElementById("pw-answer");
      const paste = (text) => {
        const dt = new DataTransfer();
        dt.setData("text/plain", text);
        answer.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      };
      paste(document.querySelector(".bubble.assistant").textContent.slice(0, 40));
      paste("Text from somewhere else");
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
    });
    await page.locator("#pw-answer").fill(ANSWER(1));
    await page.locator("#pw-submit").click();
    await page.evaluate(() => window.__saver._settle());
    const docId = await page.evaluate(() => window.__saver.docId);
    const w = (await trialChunks(docId)).flatMap((d) => d.trials).find((t) => t.phase === "profile_write");
    expect(w.paste_count).toBe(2);
    expect(w.paste_chars_outside).toBe("Text from somewhere else".length);
    expect(w.tab_away_count).toBe(1);
    expect(w.tab_away_s).toBeGreaterThanOrEqual(0);
  });

  test("a long AI reply opens at its first line, not its last", async ({ page }) => {
    test.skip(!EMULATOR, "needs ?group=, which only test runs accept");
    await openStudy(page, "&group=1"); // group 1 starts with an AI round
    await reachFirstRound(page);
    await expect(page.locator("#pw-ai-status")).toHaveClass(/online/, { timeout: 20000 });
    await page.evaluate(() => {
      window.SparkAI.getReply = async () =>
        Array.from({ length: 30 }, (_, i) => `Line ${i + 1} of a long suggestion.`).join("\n");
    });
    for (let m = 0; m < 2; m++) {
      await page.locator("#pw-ai-input").fill(MESSAGES[m]);
      await page.locator("#pw-ai-send").click();
      await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(m + 1, { timeout: 15000 });
      // The newest reply's top sits at the top of the chat box (within its 12px padding).
      const gap = await page.evaluate(() => {
        const chat = document.getElementById("pw-chat");
        const last = [...chat.querySelectorAll(".bubble.assistant")].pop();
        return last.offsetTop - chat.scrollTop;
      });
      expect(gap).toBeGreaterThanOrEqual(0);
      expect(gap).toBeLessThanOrEqual(14);
    }
  });

  test("the assistant is told the round's prompt and not to give scores", async ({ page }) => {
    test.skip(!EMULATOR, "needs ?group=, which only test runs accept");
    await openStudy(page, "&group=1"); // group 1 starts with an AI round
    await reachFirstRound(page);
    await expect(page.locator("#pw-ai-status")).toHaveClass(/online/, { timeout: 20000 });
    await page.evaluate(() => {
      const real = window.SparkAI.getReply;
      window.SparkAI.getReply = async (messages, system) => { window.__system = system; return real(messages, system); };
    });
    await page.locator("#pw-ai-input").fill(MESSAGES[0]);
    await page.locator("#pw-ai-send").click();
    await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(1, { timeout: 15000 });
    const prompt = await page.locator(".prompt-text").textContent();
    const system = await page.evaluate(() => window.__system);
    expect(system).toContain(`to this prompt: "${prompt.trim()}"`);
    expect(system).toContain("Don't give scores, ratings or predictions");
  });

  for (const mode of ["fail", "slow"]) {
    test(`a ${mode === "fail" ? "failed" : "slow"} rating falls back to a random score in the band`, async ({ page }) => {
      test.skip(!EMULATOR, "needs ?rating= and ?group=, which only test runs accept");
      test.setTimeout(90000);
      await openStudy(page, `&group=2&rating=${mode}`); // group 2 starts with a below-average solo round
      await reachFirstRound(page);
      await expect(page.locator("#pw-ai-status")).toHaveClass(/offline/, { timeout: 20000 });
      await page.locator("#pw-answer").fill(ANSWER(1));
      await expect(page.locator(".toast.info")).toContainText("write this answer on your own", { timeout: 10000 });
      await page.locator("#pw-submit").click();
      await expect(page.getByRole("button", { name: "Continue" })).toBeVisible({ timeout: 15000 });
      const shown = Number(await page.locator(".outcome-count").evaluate((el) => el.firstChild.textContent));
      await page.evaluate(() => window.__saver._settle());
      const docId = await page.evaluate(() => window.__saver.docId);
      const s = (await trialChunks(docId)).flatMap((d) => d.trials).find((t) => t.phase === "analyzing");
      expect(s.score_source).toBe("fallback");
      expect(s.appeal_rating).toBeNull();
      expect(s.rating_ms).toBeNull();
      expect(s.rating_error).toContain(mode === "fail" ? "status 500" : "no rating within 8 s");
      expect(s.appeal_score).toBe(shown);
      expect(s.appeal_score).toBeGreaterThanOrEqual(2);
      expect(s.appeal_score).toBeLessThanOrEqual(4);
      if (mode === "slow") {
        expect(s.analysis_ms).toBeGreaterThanOrEqual(8000);
        expect(s.analysis_ms).toBeLessThan(10000);
      }
    });
  }

  test("scores never repeat for one person, even when the rating never changes", async ({ page }) => {
    await openStudy(page);
    // A rating of 100 always lands at the top of the band, so after a few draws the nudge runs
    // out of new values and the score has to come from elsewhere in the band.
    const s = await page.evaluate(() => [
      ...Array.from({ length: 6 }, () => SparkTrials.scoreFor(false, 100)),
      ...Array.from({ length: 6 }, () => SparkTrials.scoreFor(true, 50)),
    ]);
    expect(new Set(s).size).toBe(12);
    s.forEach((v, i) => {
      const lo = i < 6 ? 2 : 7;
      expect(v).toBeGreaterThanOrEqual(lo);
      expect(v).toBeLessThanOrEqual(lo + 2);
      expect(Math.round(v * 10) / 10).toBe(v); // one decimal
    });
    expect(s[0]).toBeGreaterThanOrEqual(3.8);             // first draw: top of the band, within the nudge
    expect(Math.abs(s[6] - 8)).toBeLessThanOrEqual(0.2);  // rating 50: middle of 7-9, within the nudge
  });

  test("phones and tablets stop at the device check", async ({ page }) => {
    test.skip(!EMULATOR, "needs ?device=mobile, which only test runs accept");
    await openStudy(page, "&device=mobile");
    await expect(page.locator("#device-blocked")).toHaveText("Please use a computer");
    await expect(page.getByRole("button", { name: "I agree" })).toHaveCount(0);
    const docId = await page.evaluate(() => window.__saver.docId);
    await page.evaluate(() => window.__saver._settle());
    expect((await participantDoc(docId)).device_mobile).toBe(1);
  });
});
