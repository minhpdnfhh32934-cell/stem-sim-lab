---
description: Lead — hand one approved, well-specified step to Antigravity or Codex in its own worktree, check it, then open the PR
argument-hint: <issue number> <agy|codex> [step summary]
---

You are the **Lead** handing one step to another coding agent: $ARGUMENTS

Rules: `AGENTS.md` "Roles" and `CLAUDE.md`. Only you commit, push and open the PR; merging follows
`CLAUDE.md` "Merging". Never skip or weaken a test.

1. `gh issue view <n> --comments`: the issue must have the label `approved`; else stop and say so.
   The step must be well specified (files, facts, tests); else do it yourself or ask the user.
2. Worktree: `git -C D:/Projects/stem-sim-lab fetch origin`, then
   `git -C D:/Projects/stem-sim-lab worktree add -b feat/<n>-<slug> D:/Projects/stem-sim-lab-agy/<n> origin/main`
   (Codex builds use the same folder name). In the worktree run `npm ci` yourself: the agents
   may not install packages.
3. Prompt: copy `docs/agents/agy/BUILD_PROMPT.md` (or write a Codex build prompt in the same
   shape) to `.agent-logs/delegate-<n>.md`, fill every `<…>` from the approved plan and the code
   (graphify first: `graphify explain "<symbol>"`), with the exact files, facts and tests.
4. Run, in the background (it may take many minutes):
   `node scripts/agents/delegate.mjs --agent <agy|codex> --task build --worktree D:/Projects/stem-sim-lab-agy/<n> --prompt .agent-logs/delegate-<n>.md --minutes 30`
   Exit 0 ok · 1 failed · 2 something was denied (read `answer.md`) · 3 the agent committed or
   switched branch (stop; tell the user) · 4 bad input.
5. Check the work yourself in the worktree: `git status`, `git diff`, every file it touched
   against the prompt; then `npm run check` and, with `.agent-logs/e2e.lock`, `npm run test:e2e`.
   Fix small problems yourself; send a large one back with a new prompt (at most twice).
6. Cross review: code written by agy or Codex is reviewed by you; when it touches security,
   privacy or the camera, also run
   `node scripts/agents/delegate.mjs --agent codex --task review --worktree <dir> --prompt <filled docs/agents/codex/REVIEW_PROMPT.md>`
   and check each finding before acting on it.
7. Commit (small commits, English message, `Refs #<n>`, a body line "Written by <agy|Codex>,
   checked by Claude"), push the branch, open the PR on `main` with labels `needs-review` and
   `agent:<agy|codex>`; the body (Vietnamese) says who wrote what, who reviewed, and the checks.
8. Write the session log (`/sl-log`) and report in short simple Vietnamese with the PR link.
