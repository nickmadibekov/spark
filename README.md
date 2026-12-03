# spark

Web study on writing dating-profile answers with and without an AI assistant. It is the
confirmatory run of the 2026 dating-profile pilot (`nickmadibekov/dating-profile-study`).
jsPsych 8, served from GitHub Pages, saving to a Firebase (Firestore) project.

**Status: ported, with pre-launch changes** (staged AI outages, profile preview; see "Changed from the pilot"). Saves to Firestore.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Loads the libraries and scripts. No inline code. |
| `experiment.js` | `SETTINGS` (run id, Prolific code, contact, bot-detection key) and the timeline. |
| `src/save.js` | Firestore saver: anonymous sign-in, saves each screen as it ends, error log, download fallback. |
| `src/integrity.js` | Proof of Human bot detection (starts after consent, tagged with the run id). |
| `src/trials.js` | The 4 rounds (write, analyzing, score, ratings), order groups, scores, tuning screens. |
| `src/ai.js` | AI writing assistant: the Cloudflare proxy, or a mock in test runs. |
| `src/ui.js` | Shared icon, brand, sliders, text boxes. |
| `src/plugins/` | Custom jsPsych plugins: writing round, preference tiles, age-range slider. |
| `src/content/` | Consent, instructions + comprehension check, technical-issues question, end survey, debrief. |
| `src/style.css` | Styles (the pilot's, unchanged). |
| `lib/` | Pinned copies of jsPsych 8.2.2 and its plugins (same versions as the pilot) and the Firebase bundle. |
| `firebase-config.js` | The Firebase web-app config. Public by design. |
| `firebase/firestore.rules` | Participants can only add their own data; nobody can read from the browser. |
| `scripts/` | `export.js` (Firestore → CSV), `poh-scores.js` (bot-risk scores), `serve.js`, `vendor.js`. |
| `tests/` | Playwright robot that plays the study against the local Firestore emulator. |
| `report/spark.qmd` | Processing and analysis in one Quarto file. Renders with or without data. |
| `data/` | Exports land in `data/raw/<run>/`. Never committed. |

## Commands

```bash
npm install        # once
npm start          # http://localhost:8000 (add ?emulator=1 to save to the local emulator)
npm test           # emulator + Playwright end to end; run before every push (needs Java)
npm run export -- --experiment spark-pilot --key <path to service-account key>
npm run poh-scores -- --experiment spark-pilot --key-file <path to Proof of Human secret key>
```

Then render `report/spark.qmd` in RStudio (set `RUN` at the top to the run id).

## Data fields renamed from the pilot

`ai_score` → `appeal_score`, `avg_ref` → `average_score`, `win_status` → `above_average`,
`ai_cond` → `ai_available` (1/0 on every round screen), `ai_log_json` → `ai_chat_json`,
`self_responsibility` → `ownership`, `ai_score_believable` → `score_believable`,
`wish_used_ai_unavailable` → `wish_ai_connected`, end-survey `phase` `"demographics"` →
`"end_survey"`. Rows carry the anonymous `participant_id`; Prolific ids are on the participant
record only (export puts them in `identifiers.csv`).

## Changed from the pilot

- **Staged outages** (as in the wheel game). Participants are told the AI assistant is there
  every round. Each round opens with "Connecting to AI assistant…". On solo rounds it retries,
  fails, and shows an API error (503 on the 1st solo round, 504 on the 2nd), then a "research
  team notified, please continue" notice. `ai_available = 0` means the outage was shown. The
  debrief says it was planned.
- New fields on writing rows: `connect_ms`, `error_code` (503/504, empty on AI rounds), and
  `ai_real_errors` (failed calls to the real AI proxy; flag those rows).
- `comprehension_attempt` on each quiz try. Quiz items 2 and 4 were rewritten.
- A profile preview ends each round (`phase` `"profile_preview"`).
- A technical-issues question comes before the end survey (`phase` `"tech_issues"`,
  `tech_issues`, `tech_issues_text`).

## Runs

Each run gets its own `SETTINGS.experiment_id`, so data never mix: `spark-dev` (building),
`spark-pilot`, `spark-main`. Change it in `experiment.js` and in `RUN` in the report.

## Firebase setup

Done for project `spark-21cf4` (Dec 2026). For reference, the steps in the Firebase console:
1. Create a project for spark.
2. Add a web app and paste its config into `firebase-config.js`.
3. Enable **Authentication → Sign-in method → Anonymous**.
4. Create a Firestore database and publish `firebase/firestore.rules`.
5. For exports, generate a service-account key and keep it outside this repository.

Until step 2 is done the page runs in offline mode (red banner, JSON download at the end).

## Credits

`src/save.js`, the Firestore rules, the scripts and the tests are adapted from
[psych251/experiment-template](https://github.com/psych251/experiment-template) (MIT License,
© 2026 psych251); `scripts/poh-scores.js` and the Proof of Human setup from
psych251/zeelenberg1996.
