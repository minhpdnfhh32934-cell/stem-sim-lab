# Gesture recordings (never committed)

This folder holds the hand and arm **joint coordinates** recorded for training SimLab's gesture
classifier (CLAUDE.md "Hand control by camera" → "Gesture training"). Everything here except this
`README.md` is git-ignored. Only the main checkout `D:\Projects\stem-sim-lab` holds recordings.

- `raw/<P#>/S<n>.jsonl`: recordings written by the dev-only recorder page (format: the gesture
  spec, "On-disk data format"). One file per person and session; append-only.
- `derived/`: arrays and per-fold weights computed from `raw/` by the gesture npm scripts. It is
  personal data exactly like `raw/`.
- `pilot/`: the adult volunteer's trial session; deleted after the pilot checks.

Recording (the consent form approved and signed first): `npm run dev` in the main checkout, then
`http://localhost:1420/?dev=gestures` in Chrome or Edge. For the pilot, start the dev server with
`SIMLAB_GESTURE_DIR=scripts/data/gesture_training/pilot` (only `raw/` and `pilot/` are accepted). A
linked worktree refuses to save. After a page reload, choose the same codes again: the page goes on
with the takes the file does not have yet.

Rules:

- People are coded P1–P9, drawn at random on paper at their first session. The code-to-name list
  and the signed consent forms (`docs/GESTURE_DATA_CONSENT.md`) stay on paper with the school or
  the project owner; never in this repository, a chat, a log or a picture.
- Never commit, copy, upload or send anything from this folder. Coding agents (Claude, agy, Codex)
  never open, list or print it; only the gesture npm scripts read it, and they print aggregates.
- To withdraw a person: delete `raw/<P#>/` and `derived/`, then retrain. A model already committed
  stays in git history (the consent form says so).
