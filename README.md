# spark

Web study on writing dating-profile answers with and without an AI assistant. It is the
confirmatory run of the 2026 dating-profile pilot (`nickmadibekov/dating-profile-study`).
jsPsych 8, served from GitHub Pages, saving to a Firebase (Firestore) project.

**Status: skeleton.** Saving, export and tests work; the study screens are ported next.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Loads the libraries and scripts. No inline code. |
| `experiment.js` | `SETTINGS` (run id, Prolific code, contact, bot-detection key) and the timeline. |
| `src/save.js` | Firestore saver: anonymous sign-in, saves each screen as it ends, error log, download fallback. |
| `src/integrity.js` | Proof of Human bot detection (starts after consent). |
| `src/style.css` | Styles. |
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

## Runs

Each run gets its own `SETTINGS.experiment_id`, so data never mix: `spark-dev` (building),
`spark-pilot`, `spark-main`. Change it in `experiment.js` and in `RUN` in the report.

## Firebase setup

Not done yet. You do these steps yourself in the Firebase console:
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
