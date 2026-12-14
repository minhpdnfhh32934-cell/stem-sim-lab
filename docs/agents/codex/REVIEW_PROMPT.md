# Prompt template: Codex reviews a branch

Claude copies this file to `.agent-logs/`, fills every `<…>` and passes it to
`node scripts/agents/delegate.mjs --agent codex --task review --worktree <dir> --prompt <file>`
(read-only sandbox: Codex can read and run read-only commands, never write).

---

You review the change on branch `<feat/n-slug>` of SimLab against `main` (issue #<n>). Read
`AGENTS.md`, then run `git diff main...HEAD` and read the files it touches as far as you need.

**What the change should do:** <the plan's "Tiêu chí xong", or a short summary>

Look for, with file and line for every finding:

1. Bugs: wrong logic, edge cases, races, resources not released (camera tracks, workers, timers).
2. Security and privacy: data leaving the machine, frames or landmarks stored, a camera left on,
   new network hosts, secrets, a weakened Content-Security-Policy.
3. The project rules: no number from an AI (every number from deterministic code), the Science
   Card marks an intervention, i18n in `vi.ts` and `en.ts`, no test skipped or weakened.
4. Missing tests for new behaviour.

Trace a real path to each bug before reporting it; say how sure you are. Do not report style
preferences. Reply in English, findings ranked most severe first, each marked **must fix** or
**suggestion**; end with "Not checked:" and what you could not verify.
