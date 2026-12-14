# Prompt template: Antigravity (`agy`) builds one well-specified step

Claude copies this file to `.agent-logs/`, fills every `<…>` and passes it to
`node scripts/agents/delegate.mjs --agent agy --task build --worktree <dir> --prompt <file>`.
Keep it under 24 000 characters; put long details in a file inside the worktree and name it.

---

You are the builder for one step of SimLab (issue #<n>). You work in this worktree only:
`<worktree>`, branch `<feat/n-slug>`. Read `AGENTS.md` first (its "Roles" section binds you).

**Goal:** <one or two sentences: what exists when you are done>

**Files to add or change (nothing else):**

- `<path>`: <what it holds>
- `<path>.test.ts`: <the cases the test must cover>

**Facts you must use (do not invent any number, constant or data):**

- <interfaces, existing helpers to reuse with file:line, thresholds already decided>

**Rules:** TypeScript strict, no `any`, comments in English, user-visible text only through
i18n (`vi.ts` source, `en.ts` same keys), colours from tokens, Lucide icons only. Never skip or
weaken a test. If something is unclear or a fact is missing, stop and say so instead of guessing.

**Tools:** read, list and edit files with your own file tools, not the terminal; use the terminal only for the checks below. Any other command is refused and ends your run without an answer.

**You may not:** commit, push, merge, switch branch, use `gh`, install packages, run the E2E
suite, or edit outside the files above. Those commands are refused anyway.

**Checks to run before you stop:** `npx vitest run <test files>`, `npm run typecheck`,
`npx eslint <files>`, `npx prettier --check <files>`.

**Reply with:** files changed; each check and its result (last lines of output); anything left or
unsure.
