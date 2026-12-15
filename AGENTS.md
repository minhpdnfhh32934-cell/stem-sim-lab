# AGENTS.md — SimLab

The rules of this repository are in **`CLAUDE.md`** at the root (and `game/CLAUDE.md` for the
SimLab 3D game in `game/`). They apply to every coding agent — Codex, Antigravity, Gemini or any
other — not only to Claude. Read them before changing anything; where the two differ, the root
`CLAUDE.md` wins. (The copy of the old rules that used to be here, with a "pilot" edition and "no
local AI", was out of date: do not follow it.)

The points most often missed:

- **Scientific integrity** ("Supreme rule" in `CLAUDE.md`): an AI never computes or invents
  numbers or data; unsure data gets a `TODO` and a `docs/DATA_REVIEW.md` entry,
  `review_status: "pending"`.
- **Generated files are never edited by hand**: `data/*.json` (generators in `scripts/data/`),
  `data/game_guide.json` (`npm run game-guide`), `data/app_guide.json` (`npm run app-guide`), `docs/VERSION_HISTORY.md`, `docs/CHANGELOG.md`
  (`npm run release-notes`).
- **AI Teacher prompts**: any change to an on-device prompt or decoding is benchmarked before it
  ships; the golden prompts (`src/teacher/chat/promptGolden.test.ts`) must not change otherwise.
  Game knowledge goes through the SimLab 3D guide (`src/teacher/chat/gameGuide.ts`), never into
  the science library (`knowledge.ts` `STARTER`).
- **Tests**: never skip or disable a failing test; fix the code or report the problem.
- **Git**: one task = one branch = one agent; every PR targets `main`; never push to `main`; only Claude
  merges, under the rule in `CLAUDE.md` "Merging" (user decision 14/12/2026); never work on a branch another agent is using.
- **Text**: every user-visible string through i18n (`vi.ts` is the source, `en.ts` same keys).
- **Gesture recordings** (`scripts/data/gesture_training/`, except its `README.md`): never open,
  list, print or copy them, and never open the separate Windows account that holds them; they are people's
  (partly minors') hand coordinates. Only the gesture npm scripts read them.

## Roles: several AI agents on one machine (user decision 14/12/2026)

One GitHub account works on this repository, so GitHub cannot tell the agents apart, and Claude's
permission settings (`.claude/settings.json`) do not bind any other agent. These rules do:

| Agent                       | Role                                                                                                                   | Where                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Claude Code                 | lead: plans, splits work, writes prompts, creates worktrees, runs the checks, commits, pushes, opens PRs, reviews last | main checkout `D:\Projects\stem-sim-lab` and its worktrees                         |
| Antigravity (`agy`, Gemini) | builder for well-specified work: pure modules with tests, dev tools, scripts, docs                                     | its own worktree `D:\Projects\stem-sim-lab-agy\<issue>` on `feat/<issue>-…`        |
| Codex (`codex`, GPT)        | second reviewer (another model family) and security / privacy critic; builder when Claude asks                         | the PR's worktree, read-only to review, `workspace-write` without network to build |
| The user                    | approves plans (label `approved`), may merge any PR, owns releases                                                     | GitHub                                                                             |

- Claude starts the other agents through `node scripts/agents/delegate.mjs` (pinned model, mode and
  timeout, deny rules, log in `.agent-logs/delegate/`); how: `docs/agents/README.md`, prompt
  templates in `docs/agents/agy/` and `docs/agents/codex/`, command `/sl-delegate`. The Codex
  plugin is only for a quick question, never a pre-merge review.
- **If you are agy or Codex:** edit files only inside the worktree you were started in. Never
  `git commit / push / merge / rebase / reset / checkout / switch`, never `gh`, never install or
  remove packages, never run the E2E suite (Claude runs it under `.agent-logs/e2e.lock`), never use
  `--admin`, `--no-verify` or a `--dangerously-*` flag. When done, stop and report: files changed,
  checks run with their result, what is left or unsure.
- Checks, the same as CI: `npm run lint`, `npm run typecheck`, `npx vitest run <files>`,
  `npm run format:check`; Claude also runs `npm run check` and `npm run test:e2e` before pushing.
- **Cross review:** code is reviewed by another model family than its writer: Claude's by Codex,
  agy's and Codex's by Claude (and by Codex too when it touches security, privacy or the camera).
  Claude checks every finding before posting it: a reviewer's report is information, not proof.
- Codex models (user decision 15/12/2026, `CODEX_MODELS` in `delegate.mjs`): reviews and security /
  privacy reviews on `gpt-6.3-astra`, builds on `gpt-6-luna`. One review per PR head (a fix commit
  gets its own short review), no review loops. A Codex build needs a real `npm ci` `node_modules`
  in its worktree, never a link (its sandbox cannot write elsewhere, so tests would not run).
- One task = one issue = one branch = one worktree = one agent. Every PR targets `main`.
- The command rules stop mistakes, not a determined agent (a test hook could start any command).
  Backstops: the agent's environment cannot push or use `gh`, `delegate.mjs` flags any change of
  HEAD, branch, reflog or branch refs (exit 3), Claude reads the whole diff, and only Claude (under every condition of `CLAUDE.md` "Merging") or the user merges.
