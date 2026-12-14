import { describe, expect, it } from 'vitest';
import {
  AGY_ALLOW,
  AGY_DENY,
  AGY_MODEL,
  agyArgs,
  codexArgs,
  judgeAgy,
  moved,
  parseArgs,
} from '../scripts/agents/delegate.mjs';

/** `command(regex:X)` → X as a JS RegExp (agy reads RE2; these patterns use the common subset). */
const patterns = (rules: string[]) =>
  rules.flatMap((r) => {
    const m = /^command\(regex:(.*)\)$/.exec(r);
    return m?.[1] ? [new RegExp(m[1])] : [];
  });
const denied = (line: string) => patterns(AGY_DENY).some((re) => re.test(line));
const allowed = (line: string) => !denied(line) && patterns(AGY_ALLOW).some((re) => re.test(line));

describe('delegate.mjs: other agents work under AGENTS.md "Roles" (14/12/2026)', () => {
  it('never lets agy push, commit, merge, switch, use gh, install packages or run the E2E suite', () => {
    for (const line of [
      'git push origin main',
      'git -C D:/x push',
      'git commit -m "x"',
      'git merge main',
      'git checkout main',
      'git switch -c other',
      'git reset --hard HEAD~1',
      'gh pr merge 12 --admin',
      'gh pr create --fill',
      'npm install left-pad',
      'npm i -D vitest',
      'npx playwright test',
      'npm run test:e2e',
      'rm -rf src',
      'Remove-Item -Recurse src',
    ]) {
      expect(denied(line), line).toBe(true);
    }
    expect(AGY_DENY).toEqual(expect.arrayContaining(['read_url(*)', 'mcp(*)']));
  });

  it('lets agy run the checks of the CI and read git', () => {
    for (const line of [
      'npx vitest run src/input/hand/oneEuro.test.ts',
      'npm run typecheck',
      'npm run lint',
      'npx prettier --check src/input',
      'git status',
      'git diff main...HEAD',
    ]) {
      expect(allowed(line), line).toBe(true);
    }
    expect(allowed('npm run build')).toBe(false);
  });

  it('starts agy in accept-edits with a pinned model, a timeout and every rule', () => {
    const args = agyArgs({ text: 'Do X.', minutes: 20 });
    const at = (flag: string) => args[args.indexOf(flag) + 1];
    expect(at('-p')).toBe('Do X.');
    expect(at('--mode')).toBe('accept-edits');
    expect(at('--model')).toBe(AGY_MODEL);
    expect(at('--print-timeout')).toBe('20m');
    expect(at('--output-format')).toBe('json');
    const settings = JSON.parse(at('--settings') ?? '{}') as {
      permissions: { allow: string[]; deny: string[] };
    };
    expect(settings.permissions.deny).toEqual(AGY_DENY);
    expect(settings.permissions.allow).toEqual(AGY_ALLOW);
    expect(() => agyArgs({ text: 'x'.repeat(30000), minutes: 5 })).toThrow(/prompt over/);
  });

  it('reviews with Codex read-only and builds without network, prompt on stdin', () => {
    const review = codexArgs({ task: 'review', worktree: 'D:/w', out: 'a.md' });
    expect(review).toEqual([
      'exec',
      '-C',
      'D:/w',
      '--ephemeral',
      '-o',
      'a.md',
      '-s',
      'read-only',
      '-',
    ]);
    const build = codexArgs({ task: 'build', worktree: 'D:/w', out: 'a.md', model: 'm' });
    expect(build).toEqual(
      expect.arrayContaining(['workspace-write', 'sandbox_workspace_write.network_access=false']),
    );
    expect(build.slice(-3)).toEqual(['-m', 'm', '-']);
  });

  it('reads the answer, since agy exits 0 even when something was denied', () => {
    const json = (o: object) => `log line\n${JSON.stringify(o)}\n`;
    expect(judgeAgy(json({ status: 'SUCCESS', response: 'Done: 2 files.' })).verdict).toBe('ok');
    expect(
      judgeAgy(
        json({ status: 'SUCCESS', response: 'I am blocked from writing: permission denied.' }),
      ).verdict,
    ).toBe('denied');
    expect(judgeAgy(json({ status: 'ERROR', error: 'quota' })).verdict).toBe('failed');
    expect(judgeAgy('not json').verdict).toBe('failed');
  });

  it('flags a commit or a branch switch inside the worktree', () => {
    const a = { head: 'abc', branch: 'feat/1-x' };
    expect(moved(a, { ...a })).toBe(false);
    expect(moved(a, { ...a, head: 'def' })).toBe(true);
    expect(moved(a, { ...a, branch: 'main' })).toBe(true);
  });

  it('refuses bad input and a review by agy', () => {
    const base = ['--worktree', 'w', '--prompt', 'p.md'];
    expect(parseArgs(['--agent', 'codex', '--task', 'review', ...base]).minutes).toBe(30);
    expect(() => parseArgs(['--agent', 'agy', '--task', 'review', ...base])).toThrow(/builds only/);
    expect(() => parseArgs(['--agent', 'x', '--task', 'build', ...base])).toThrow();
    expect(() =>
      parseArgs(['--agent', 'codex', '--task', 'build', '--minutes', '0', ...base]),
    ).toThrow();
  });
});
