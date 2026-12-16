# spark

Web study on writing dating-profile answers with and without an AI assistant. It is the
confirmatory run of the 2026 dating-profile pilot (`nickmadibekov/dating-profile-study`).
jsPsych 8, served from GitHub Pages, saving to a Firebase (Firestore) project.

**Status: ported, with pre-launch changes** (staged AI outages, profile preview, and the Dec 2026
CogSci design; see "Changed from the pilot"). Saves to Firestore.

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Loads the libraries and scripts. No inline code. |
| `experiment.js` | `SETTINGS` (run id, Prolific code, contact, bot-detection key) and the timeline. |
| `src/save.js` | Firestore saver: anonymous sign-in, saves each screen as it ends, error log, download fallback. |
| `src/integrity.js` | Proof of Human bot detection (starts after consent, tagged with the run id). |
| `src/trials.js` | The 4 rounds (write, scoring, score, one question per page), order groups, Latin square, scores, tuning screens. |
| `src/ai.js` | AI writing assistant: the Cloudflare proxy, or a mock in test runs. |
| `src/ui.js` | Shared icon, brand, sliders, text boxes. |
| `src/plugins/` | Custom jsPsych plugins: writing round, preference tiles, age-range slider. |
| `src/content/` | Device check, consent, instructions + comprehension check, technical-issues question, end questions, debrief. |
| `src/style.css` | Styles (the pilot's, plus the wheel-style slider and the new pages). |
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

### Dec 2026: CogSci design (v0.4.0)

- **Cover story:** a product test of an unnamed new company's writing assistant. The header
  shows only the heart badge (no app name). The scoring model is described as separate and
  validated. The debrief adds that the scoring model and the company were not real and names
  the model (Claude). Since Dec 17 it also says above/below average was set in advance and an
  AI rating only nudged the exact number.
- **At least 3 messages** to the assistant on AI rounds (`SETTINGS.min_ai_msgs`). Clicking
  "Add to profile" earlier shows "Please send the assistant at least 3 messages first." Failed
  sends count, so a broken proxy never traps anyone. Quiz item 2 now tests this rule; the
  pilot's "must use the AI" item was dropped (3 items). The outage notice now says to write the
  answer alone. "Connecting to AI assistant…" takes 3 s every round; outage rounds then retry for
  3 s before the error. A new assistant reply opens at its first line.
- **Prompt order** follows a row of a balanced 4x4 Latin square (`latin_row`, random per
  person), instead of a shuffle.
- **Scoring screen** is a "Scoring your answer…" heart, with no progress bar or countdown.
- **Appeal score from an AI rating** (Dec 17). Whether a round is below average (2-4) or above
  average (7-9) is still pre-set. Within that band, the answer's 0-100 rating from Claude
  (`SparkAI.rateAnswer`, prompt in `src/ai.js`) sets the score:
  band low + 2 × rating / 100, plus a random nudge of up to ±0.2, rounded to one decimal. No
  one sees the same score twice. The scoring screen shows for at least 2-3 s and waits for the
  rating up to 8 s; with no usable rating the score is random in the band, as in the pilot. New
  fields on the scoring row (`phase` `"analyzing"`): `appeal_score`, `appeal_rating` (0-100,
  empty on fallback), `score_source` (`"rating"` or `"fallback"`), `rating_ms`, `rating_error`.
  The result and question rows carry `appeal_score`, `appeal_rating` and `score_source` too;
  the writing row no longer has `appeal_score` (the score doesn't exist yet when it is saved).
  Junk answers are excluded by hand, not flagged automatically. Test runs: `?rating=NN`,
  `?rating=fail`, `?rating=slow`.
- **Assistant prompt** (Dec 17): the pilot's, plus the round's profile prompt and "Don't give
  scores, ratings or predictions of how well an answer will do; you can't see the app's appeal
  score." (`SparkAI.assistantPrompt`).
- **Questions after each round**, one per page, every round (`phase` `"rating"`, one row per
  page, `item` = the column it fills): `msg_count_report` (typed number; `msg_count_logged` is
  the chat log's count, on the same row; no recap on this page), `outcome_regret`,
  `regret_relied_ai`, `regret_relied_self`, `regret_what_text` (required text), `resp_self`,
  `resp_ai`. The other pages show the answer and its score on top. Sliders work
  as in the wheel game: 0-100, handle hidden until touched, no number shown. Dropped from the
  pilot: `ownership`, `regret_response`, `pride`, `satisfaction`, `disappointment`,
  `wish_written_differently`, `wish_change_text`, `effort`, `perceived_quality`,
  `authenticity`, `difficulty`, `ai_helpful`, `ai_satisfying`, `wish_used_ai_declined`,
  `wish_ai_connected`.
- **Writing rows** also log `paste_count`, `paste_chars_outside` (pasted characters not found
  in that round's chat), `tab_away_count` and `tab_away_s` (page lost focus). Nothing is blocked.
- **End questions**, one page each, all required except `comments` (`phase` `"end_survey"`,
  `page` 1-7): `suspicion` (anything unusual?), `purpose` (what was the study about? The pilot
  saved this as `suspicion`), `score_believable`, `ai_use_how` + `ai_use_how_text`,
  `ai_trying_to_help`, `ai_better_than_alone`, `ai_trust_task`, `ai_trust_general`,
  `ai_use_freq`, `ai_freq_dating`, `dating_app_use`, `relationship_status`,
  `relationship_duration`, `age`, `gender`, `race` (several allowed, joined with "; "),
  `ethnicity`, `comments`. Dropped: `strategy`, `csw_1`-`csw_5`, `ai_freq_work`,
  `ai_freq_romantic`, `ai_freq_companion`, `feedback` (now `comments`).
- **Device check** before consent: phones and tablets see "Please use a computer" and stop.
  Participant record: `device_mobile`, `screen_w`, `screen_h`, plus `latin_row` and `ai_model`.
- **Model:** `claude-sonnet-5-5` (the pilot used `claude-sonnet-4-6`).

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
