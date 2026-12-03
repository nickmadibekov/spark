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

// SKELETON flow: one placeholder screen. Replaced when the study is ported.
async function runThroughStudy(page) {
  await page.getByRole("button", { name: "Finish" }).click();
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
  });

  test("runs to the end and saves data", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e)));

    await openStudy(page, "&PROLIFIC_PID=robot123&STUDY_ID=s1&SESSION_ID=sess1");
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

    const pdoc = await participantDoc(docId);
    expect(pdoc.completed).toBe(true);
    expect(pdoc.prolific_pid).toBe("robot123");
    expect(pdoc.poh_status).toBe("off"); // bot detection never runs in test runs
    expect(typeof pdoc.full_data).toBe("string");
    expect(JSON.parse(pdoc.full_data).length).toBe(pdoc.n_trials);

    // chunk_size = 1: one chunk per screen, and every row carries the participant id.
    const chunks = await trialChunks(docId);
    expect(chunks.length).toBe(pdoc.n_trials);
    const trials = chunks.flatMap((d) => d.trials);
    expect([...new Set(trials.map((t) => t.participant_id))]).toEqual([docId]);
  });

  test("chunked writes (chunk_size > 1) save every screen", async ({ page }) => {
    test.skip(!EMULATOR, "needs the Firestore emulator");
    await openStudy(page, "&chunk_size=5");
    await runThroughStudy(page);
    const docId = await page.evaluate(() => window.__saver.docId);
    const pdoc = await participantDoc(docId);
    const chunks = await trialChunks(docId);
    expect(chunks.length).toBe(Math.ceil(pdoc.n_trials / 5));
    const idx = chunks.flatMap((d) => d.trials).map((t) => t.trial_index).sort((a, b) => a - b);
    expect(idx).toEqual([...Array(pdoc.n_trials).keys()]);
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
});
