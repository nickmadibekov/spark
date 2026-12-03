/*
 * Data-quality checks that run alongside the study.
 *
 * Proof of Human (docs.poh.org, formerly Roundtable) bot detection:
 *   - started only after consent, never in test runs (?emulator=1), and only if a site key is set;
 *   - tags each session with the run id (data-tags = SETTINGS.experiment_id, e.g. "spark-pilot"),
 *     so runs can be told apart in the Proof of Human dashboard;
 *   - sends no Prolific id: the tracker's own session id is saved on the participant document
 *     (poh_session_id), and `npm run poh-scores` later fetches the risk score for each session;
 *   - poh_status on the participant document records what happened:
 *       off | loading | ready | no_session_id | failed_to_load
 * The tracker is a hosted script, so it is the one thing that cannot be vendored into lib/.
 */
(function () {
  "use strict";

  function startProofOfHuman(saver, opts) {
    const siteKey = opts && opts.site_key;
    const record = () => {
      const id = typeof window.getPOHSessionId === "function" ? window.getPOHSessionId() : null;
      saver.updateParticipant(id ? { poh_status: "ready", poh_session_id: id } : { poh_status: "no_session_id" });
    };
    if (typeof window.getPOHSessionId === "function") return record();
    if ((opts && opts.test_run) || !siteKey) return saver.updateParticipant({ poh_status: "off" });
    if (document.getElementById("poh-script")) return; // already loading
    saver.updateParticipant({ poh_status: "loading" });
    window.addEventListener("poh:ready", record, { once: true });
    const s = document.createElement("script");
    s.id = "poh-script";
    s.src = "https://cdn.poh.org/v1/poh.js";
    s.setAttribute("data-site-key", siteKey);
    if (opts.tag) s.setAttribute("data-tags", opts.tag);
    s.onerror = () => saver.updateParticipant({ poh_status: "failed_to_load" });
    document.head.appendChild(s);
  }

  window.SparkIntegrity = { startProofOfHuman };
})();
