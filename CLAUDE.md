# spark: notes for agents

Read `README.md` for the layout and commands.

## Working with the researcher
- Plan first and ask for confirmation before every choice: wording, measures, conditions,
  exclusions, settings, file layout. Offer a few options with a recommendation.
- Never touch data files (`data/`, or the pilot's data in `~/Desktop/dating-profile-study`).
- Commits: plain messages, the researcher as sole author. Never add `Co-Authored-By` or any
  other AI attribution. Commit or push only when asked.
- R code: tidyverse, lme4/lmerTest, emmeans, kableExtra, and the pastel palette in
  `report/spark.qmd`. Keep code simple and commented.

## Boundaries
- **Keys.** Never search for, open, print or copy a key file. Ask for the path and pass it to
  the script (`--key`, `--key-file`). Keys never go in the repository.
- **Accounts.** Firebase, GitHub, Prolific and Proof of Human settings are the researcher's to
  change (creating projects, publishing rules, enabling sign-in, enabling Pages). Give the steps.
- **Live data.** Test against the emulator (`npm test`, `?emulator=1`). Ask before any write to
  the real Firebase project, and say afterwards which test records to delete.
- **Data stay private.** `data/` is gitignored and must stay that way: answers are free text
  from a deception study.

## Code rules
- jsPsych is version 8.2.2 (`lib/VERSIONS.json`): plugins are globals such as
  `jsPsychHtmlButtonResponse`, `initJsPsych()` returns the instance. No CDN links; add plugins
  to `scripts/vendor.js` and run `npm run vendor`. The one exception is the Proof of Human
  tracker, which is a hosted script.
- Save through `src/save.js` (`saver.onTrial`, `saver.updateParticipant`); never call Firestore
  directly. Use `saver.docId` as the participant id.
- Test runs (`?emulator=1`) never redirect to Prolific and never start Proof of Human.
- When the timeline changes, update `runThroughStudy` in `tests/experiment.spec.js` and run
  `npm test`.
- Do not loosen `firebase/firestore.rules`.
- `report/spark.qmd` must render with no data, with pilot data, and with main data.
