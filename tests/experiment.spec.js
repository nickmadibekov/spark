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

  // 2. Instructions (6 pages), then the comprehension check (answers: True, True, False, False)
  for (let i = 0; i < 6; i++) await page.locator("#jspsych-instructions-next").click();
  const quiz = ["True", "True", "False", "False"];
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
    await expect(status).toHaveClass(/online|offline/, { timeout: 10000 });
    await page.locator("#pw-answer").fill(ANSWER(n));
    if (/online/.test(await status.getAttribute("class"))) {
      // AI round: send one message and wait for the assistant's reply.
      await page.locator("#pw-ai-input").fill("Can you help me with this one?");
      await page.locator("#pw-ai-send").click();
      await expect(page.locator(".bubble.assistant:not(.typing)")).toHaveCount(1, { timeout: 15000 });
      await expect(page.locator(".toast")).toHaveCount(0);
    } else {
      await expect(page.locator("#pw-ai-input")).toBeDisabled();
      await expect(page.locator(".toast.error")).toHaveCount(1);
      await expect(page.locator(".toast.info")).toContainText("Research team notified", { timeout: 10000 });
    }
    await page.locator("#pw-submit").click();
    await expect(page.locator(".toast")).toHaveCount(0); // notifications end with the round
    // Analyzing screen (2.6-6.2 s), then the score
    await page.getByRole("button", { name: "Continue" }).click({ timeout: 15000 });
    // Ratings: Continue stays disabled until every slider is moved and both text boxes are filled
    const next = page.getByRole("button", { name: "Continue" });
    await expect(next).toBeDisabled();
    await setSliders(page, 40 + n);
    await page.locator('textarea[name="regret_what_text"]').fill("Nothing much");
    await page.locator('textarea[name="wish_change_text"]').fill("A little");
    await expect(next).toBeEnabled();
    await next.click();
    // Profile preview: every answer so far, the newest highlighted
    await expect(page.locator(".pp-answer:not(.pp-empty)")).toHaveCount(n);
    await expect(page.locator(".pp-new .pp-text")).toHaveText(ANSWER(n));
    await page.getByRole("button", { name: n < 4 ? "Next prompt" : "Continue" }).click();
  }

  // 5. Technical issues (Continue waits for an answer), then the end survey (the five self-worth items are required)
  const techNext = page.getByRole("button", { name: "Continue" });
  await expect(techNext).toBeDisabled();
  await page.locator('input[name="tech_issues"][value="No"]').check();
  await techNext.click();
  await page.locator('input[name="score_believable"][value="Somewhat believable"]').check();
  await page.locator('textarea[name="suspicion"]').fill("Robot suspicion text");
  for (let i = 1; i <= 5; i++) await page.locator(`input[name="csw_${i}"][value="4"]`).check();
  await page.locator('input[name="relationship_status"][value="Single"]').check();
  await page.locator('input[name="age"]').fill("30");
  await page.getByRole("button", { name: "Finish" }).click();

  // 6. Debrief, then saving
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
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));

      await openStudy(page, `&group=${group}&PROLIFIC_PID=robot123&STUDY_ID=s1&SESSION_ID=sess1`);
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
        "wish_used_ai_unavailable"];
      for (const t of trials) for (const f of OLD) expect(t, `old field ${f}`).not.toHaveProperty(f);

      // Comprehension check and preferences
      const quiz = trials.find((t) => t.trial_type === "survey-multi-choice");
      expect(quiz.comprehension_correct).toBe(true);
      expect(quiz.comprehension_attempt).toBe(1);
      expect(trials.filter((t) => t.phase === "preference").length).toBe(5);

      // Writing rounds: the group's condition order, scores in the right band, AI chat saved.
      const writes = trials.filter((t) => t.phase === "profile_write");
      expect(writes.map((t) => t.condition)).toEqual(ORDER[group]);
      expect([...new Set(writes.map((t) => t.prompt_text))].length).toBe(4); // each prompt once
      writes.forEach((w, i) => {
        expect(w.trial_num).toBe(i + 1);
        expect(w.response_text).toBe(ANSWER(i + 1));
        expect(w.average_score).toBe(5.5);
        const ai = w.condition.startsWith("AI") ? 1 : 0;
        expect(w.ai_available).toBe(ai);
        expect(w.above_average).toBe(w.condition.endsWith("+") ? 1 : 0);
        if (w.above_average) expect(w.appeal_score).toBeGreaterThanOrEqual(7);
        else expect(w.appeal_score).toBeLessThanOrEqual(4);
        expect(w.ai_used).toBe(ai === 1);
        const chat = JSON.parse(w.ai_chat_json);
        expect(chat.length).toBe(ai ? 2 : 0);
        if (ai) expect(chat[1].content).toContain("Happy to help"); // mock assistant, not the proxy
        expect(w.ai_real_errors).toBe(0);
        // Staged outages: 503 on the 1st solo round, 504 on the 2nd; none on AI rounds.
        const soloBefore = writes.slice(0, i).filter((x) => x.condition.startsWith("Solo")).length;
        expect(w.error_code).toBe(ai ? "" : [503, 504][soloBefore]);
        expect(w.connect_ms).toBeGreaterThanOrEqual(ai ? 1500 : 3500);
      });

      // Ratings: one per round, renamed ownership item, the right AI follow-up questions.
      const ratings = trials.filter((t) => t.phase === "ratings");
      expect(ratings.length).toBe(4);
      ratings.forEach((r, i) => {
        expect(r.ownership).toBe(40 + i + 1);
        expect(r.regret_response).toBe(40 + i + 1);
        expect(r.appeal_score).toBe(writes[i].appeal_score);
        if (r.ai_available) expect(r.regret_relied_ai).toBe(40 + i + 1);
        else expect(r.wish_ai_connected).toBe(40 + i + 1);
      });

      // Profile previews, and the technical-issues question
      expect(trials.filter((t) => t.phase === "profile_preview").length).toBe(4);
      const tech = trials.find((t) => t.phase === "tech_issues");
      expect(tech.tech_issues).toBe("No");
      expect(tech.tech_issues_text).toBe("");

      // End survey
      const end = trials.find((t) => t.phase === "end_survey");
      expect(end.score_believable).toBe("Somewhat believable");
      expect(end.csw_3).toBe("4");
      expect(end.age).toBe(30);
    });
  }

  test("chunked writes (chunk_size > 1) save every screen", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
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
    const navigations = [];
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) navigations.push(f.url()); });
    await openStudy(page, "&cc=QA123CODE");
    await runThroughStudy(page);
    expect(navigations.some((u) => u.includes("prolific.com")), "must not go to Prolific").toBe(false);
    if (EMULATOR) await expect(page.getByText("QA123CODE")).toBeVisible();
  });

  test("a second run in the same browser is a new participant document", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    test.setTimeout(180000); // two full runs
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
    await expect(page.locator("#pw-ai-status")).toHaveClass(/online/, { timeout: 10000 });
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
    await page.locator("#pw-answer").fill(ANSWER(1));
    await page.locator("#pw-submit").click();
    await page.evaluate(() => window.__saver._settle());
    const docId = await page.evaluate(() => window.__saver.docId);
    const w = (await trialChunks(docId)).flatMap((d) => d.trials).find((t) => t.phase === "profile_write");
    expect(w.ai_real_errors).toBe(1);
    expect(w.ai_num_user_msgs).toBe(2);
    const chat = JSON.parse(w.ai_chat_json);
    expect(chat.map((m) => m.role)).toEqual(["user", "error", "user", "assistant"]);
  });
});
