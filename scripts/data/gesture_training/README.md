# Gesture recordings (never committed)

This folder holds the hand and arm **joint coordinates** recorded for training SimLab's gesture
classifier (CLAUDE.md "Hand control by camera" → "Gesture training"). Everything here except this
`README.md` is git-ignored. Recordings exist only in a clone inside a separate Windows
account without coding agents (user decision 15/12/2026; how: `docs/GESTURE_RECORDING_ACCOUNT.md`).

- `raw/<P#>/S<n>.jsonl`: recordings written by the dev-only recorder page (format: the gesture
  spec, "On-disk data format"). One file per person and session; append-only.
- `derived/`: arrays and per-fold weights computed from `raw/` by the gesture npm scripts. It is
  personal data exactly like `raw/`.
- `pilot/<P#>/`: the adult volunteer's trial session. Right after its checks:
  `node scripts/gestures/forget.mjs pilot`.

Recording (the consent form approved and signed first): once, `npm run fetch-models` (the hand and
arm models; without them the camera does not start). Then `npm run dev` in that account's clone, then
`http://localhost:1420/?dev=gestures` in Chrome or Edge. The page asks for the kind of session (trial →
`pilot/`, real → `raw/`) and every code, and chooses nothing by itself. A linked worktree, and a
clone outside the signed-in account's own folder, refuse to save. After a page reload, choose the same codes again: the page says that the file already has
takes and waits for "Ghi tiếp" (is it the same person?), then records the ones still missing.

Rules:

- People are coded P1–P9, drawn at random on paper at their first session. The code-to-name list
  and the signed consent forms (`docs/GESTURE_DATA_CONSENT.md`) stay on paper with the school or
  the project owner; never in this repository, a chat, a log or a picture.
- Never commit, copy, upload or send anything from this folder. Coding agents (Claude, agy, Codex)
  never open, list or print it; only the gesture npm scripts read it, and they print aggregates.
- To withdraw a person: `node scripts/gestures/forget.mjs P<n>` deletes their real and trial
  recordings and all of `derived/`. Close their recording page first. It prints what is left to do by
  hand: an uncommitted report or model (delete them before the next `gestures:eval`, which archives
  the old report). Then retrain; the evaluation needs five people, so with four left no trained model
  ships and the rules stay, until a new person is recorded.
  Also take the report and the model out of every commit that is not pushed yet (ask Claude: a later
  push would publish them, even with the files deleted). What is already on GitHub stays in its
  history (the consent form says so).

Commands (that clone only; they print totals of everybody and never a code; only the trial's
checks are about one person):

1. `npm run gestures:trial`: checks the pilot recordings. What it prints is about the one adult:
   never paste it anywhere.
2. `npm run gestures:prepare`: writes the training rows of the five folds and of everybody. Needs a
   committed `docs/gesture-eval/plan-v<n>.md`.
3. Run `npm run gestures:pytest` before `npm run gestures:torch`; `gestures:torch` uses an NVIDIA
   card only and fills `derived/torch/`.
4. `npm run gestures:eval`: trains, scores each person with models that never saw them, writes
   `docs/GESTURE_EVAL.md` (an estimate: over an hour).
5. `npm run gestures:export`: writes `data/gesture_model.json`, only if something was adopted.
