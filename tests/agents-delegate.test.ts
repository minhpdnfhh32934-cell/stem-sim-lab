import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  createDelegateLogDirectory,
  AGY_ALLOW,
  AGY_DENY,
  AGY_MODEL,
  CODEX_BUILD_PREAMBLE,
  CODEX_MODELS,
  agyArgs,
  codexInput,
  agyReadAllow,
  buildPackagesProblem,
  linkedPackages,
  codexArgs,
  gitState,
  guardEnv,
  isLinkedWorktree,
  judgeAgy,
  moved,
  parseArgs,
  withoutGitLocation,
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
  it('gives runs started in the same millisecond their own timestamp-first folders', () => {
    // Two runs started together once wrote into one folder, and one answer was lost (18/12/2026).
    const root = mkdtempSync(join(tmpdir(), 'delegate-logs-'));
    const date = new Date('2026-12-18T10:44:48.123Z');
    const stamp = date.toISOString().replace(/[:.]/g, '-');
    try {
      const first = createDelegateLogDirectory(root, 'codex', 'build', date);
      const second = createDelegateLogDirectory(root, 'codex', 'build', date);
      expect(first).not.toBe(second);
      for (const dir of [first, second]) {
        expect(basename(dir).startsWith(`${stamp}-${String(process.pid)}-`)).toBe(true);
        expect(statSync(dir).isDirectory()).toBe(true);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('never lets agy push, commit, merge, switch, use gh, install packages or run the E2E suite', () => {
    for (const line of [
      'git push origin main',
      'git -C D:/x push',
      'git commit -m "x"',
      'git merge main',
      'git checkout main',
      'git switch -c other',
      'git reset --hard HEAD~1',
      'cd D:\\w; git status; git update-ref refs/heads/tmp HEAD',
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
      // agy prefixes its commands with the folder (seen 14/12/2026)
      'cd D:\\Projects\\stem-sim-lab-agy\\hand-core; npx vitest run src/input/hand',
      'cd "D:\\Projects\\stem-sim-lab-agy\\hand-core"; npm run lint',
      'Set-Location D:/w && npm run lint',
      'graphify explain "StageCanvas"',
      'npx vitest run src/input/hand/*.test.ts --reporter=dot',
    ]) {
      expect(allowed(line), line).toBe(true);
    }
    // Reading or listing by command took any path on the disk; a chain after an allowed command
    // ran unchecked (audit 18/12/2026).
    for (const line of [
      'cat D:\\Projects\\stem-sim-lab\\scripts\\data\\gesture_training\\x.json',
      'Get-ChildItem -Recurse D:\\Projects\\stem-sim-lab\\scripts\\data',
      'Get-Content C:\\Users\\x\\.codex\\auth.json',
      'ls; Set-Content D:\\Projects\\stem-sim-lab\\.git\\hooks\\reference-transaction x',
      'git status; node -e 1',
      'npm run lint | Out-File D:\\x.txt',
      'npx eslint $(Get-Content x)',
      'git log\nnode -e 1',
      'npm run typecheck > D:\\x.txt',
      'cd $(Set-Content D:\\x y); npm run lint',
      'cd `node -e 1`; npm run lint',
      'Set-Location -StackName tools; git status',
      'cd "-"; npm run lint',
      "cd '-demo'; npm run lint",
    ]) {
      expect(allowed(line), line).toBe(false);
    }
    expect(allowed('npm run build')).toBe(false);
    expect(allowed('npx vitest')).toBe(false); // watch mode would never end
    expect(allowed('cd D:\\w; git push origin main')).toBe(false);
    expect(allowed('npx vitest run x; git commit -am x')).toBe(false);
  });

  it('starts agy in accept-edits with a pinned model, a timeout and every rule', () => {
    const args = agyArgs({ text: 'Do X.', minutes: 20, worktree: 'D:\\w\\gesture-core\\' });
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
    expect(settings.permissions.allow).toEqual([
      ...AGY_ALLOW,
      'read_file(D:/w/gesture-core/)',
      'read_file(D:\\w\\gesture-core\\)',
    ]);
    expect(() => agyArgs({ text: 'x'.repeat(30000), minutes: 5, worktree: 'D:/w' })).toThrow(
      /prompt over/,
    );
  });

  it('lets agy read files only inside its own worktree, never a sibling folder', () => {
    expect(agyReadAllow('D:/Projects/stem-sim-lab-agy/x', null)).toEqual([
      'read_file(D:/Projects/stem-sim-lab-agy/x/)',
      'read_file(D:\\Projects\\stem-sim-lab-agy\\x\\)',
    ]);
    expect(agyReadAllow('D:\\a\\b\\', null)).toEqual([
      'read_file(D:/a/b/)',
      'read_file(D:\\a\\b\\)',
    ]);
    expect(agyReadAllow('D:/a', 'D:\\main\\node_modules')).toEqual([
      'read_file(D:/a/)',
      'read_file(D:\\a\\)',
      'read_file(D:/main/node_modules/)',
      'read_file(D:\\main\\node_modules\\)',
    ]);
    // A rule for D:/w ends at a separator, so it cannot cover D:/w-evil.
    for (const rule of agyReadAllow('D:/w', null)) expect(rule).toMatch(/[\\/]\)$/);
    expect(agyReadAllow('D:/a', null).join()).not.toMatch(/read_file\(\*\)/);
  });

  it('trusts a node_modules link only when it points at the main checkout packages', () => {
    const root = mkdtempSync(join(tmpdir(), 'agy-read-'));
    try {
      const main = join(root, 'main', 'node_modules');
      const other = join(root, 'secrets');
      mkdirSync(main, { recursive: true });
      mkdirSync(other);
      const wtGood = join(root, 'good');
      const wtBad = join(root, 'bad');
      mkdirSync(wtGood);
      mkdirSync(wtBad);
      symlinkSync(main, join(wtGood, 'node_modules'), 'junction');
      symlinkSync(other, join(wtBad, 'node_modules'), 'junction');
      expect(linkedPackages(wtGood, main)).toBe(realpathSync(main));
      expect(linkedPackages(wtBad, main)).toBeNull();
      expect(linkedPackages(wtGood, null)).toBeNull();
      expect(linkedPackages(join(root, 'none'), main)).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
      // Not the user's config (its MCP servers reach the network); the sandbox stays pinned.
      '--ignore-user-config',
      '-c',
      'windows.sandbox="elevated"',
      '-c',
      'model_reasoning_effort="xhigh"',
      '--disable',
      'apps',
      '-s',
      'read-only',
      '-m',
      CODEX_MODELS.review,
      '-',
    ]);
    const build = codexArgs({ task: 'build', worktree: 'D:/w', out: 'a.md', model: 'm' });
    expect(build).toEqual(
      expect.arrayContaining(['workspace-write', 'sandbox_workspace_write.network_access=false']),
    );
    expect(build.slice(-3)).toEqual(['-m', 'm', '-']);
    expect(codexArgs({ task: 'build', worktree: 'D:/w', out: 'a.md' }).slice(-3)).toEqual([
      '-m',
      CODEX_MODELS.build,
      '-',
    ]);
    // Reviews get the strongest model, builds the light one (user decision 15/12/2026).
    expect(CODEX_MODELS).toEqual({ review: 'gpt-6.3-astra', build: 'gpt-6-luna' });
    // PowerShell refuses the .ps1 shims; a build that cannot test must stop and say so.
    expect(CODEX_BUILD_PREAMBLE).toMatch(/npx\.cmd/);
    expect(CODEX_BUILD_PREAMBLE).toMatch(/stop at once/);
    expect(codexInput('build', 'do X')).toBe(`${CODEX_BUILD_PREAMBLE}do X`);
    expect(codexInput('review', 'look at Y')).toBe('look at Y');
  });

  it('drops git location variables whatever their case on Windows, exact case elsewhere', () => {
    const base = { Git_Dir: 'x', GIT_WORK_TREE: 'y', git_common_dir: 'z', PATH: 'p' };
    expect(withoutGitLocation(base, 'win32')).toEqual({ PATH: 'p' });
    expect(withoutGitLocation(base, 'linux')).toEqual({
      Git_Dir: 'x',
      git_common_dir: 'z',
      PATH: 'p',
    });
  });

  it('refuses a Codex build whose node_modules is missing or a link', () => {
    const root = mkdtempSync(join(tmpdir(), 'codex-pkgs-'));
    try {
      const real = join(root, 'real');
      const linked = join(root, 'linked');
      const none = join(root, 'none');
      const target = join(root, 'main-node_modules');
      for (const d of [real, linked, none, target]) mkdirSync(d);
      mkdirSync(join(real, 'node_modules'));
      symlinkSync(target, join(linked, 'node_modules'), 'junction');
      const build = (worktree: string) =>
        buildPackagesProblem({ agent: 'codex', task: 'build', worktree });
      expect(build(real)).toBeNull();
      expect(build(linked)).toMatch(/is a link/);
      expect(build(none)).toMatch(/npm ci/);
      const file = join(root, 'file');
      mkdirSync(file);
      writeFileSync(join(file, 'node_modules'), '');
      expect(build(file)).toMatch(/not a folder/);
      // Reviews and agy are not concerned: they run no tests in the sandbox.
      expect(buildPackagesProblem({ agent: 'codex', task: 'review', worktree: none })).toBeNull();
      expect(buildPackagesProblem({ agent: 'agy', task: 'build', worktree: linked })).toBeNull();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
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
    // A command agy could not ask about ends the run with an empty answer.
    const stopped =
      'jetski: no output produced — a tool required the "command" permission … auto-denied.';
    expect(judgeAgy(json({ status: 'SUCCESS', response: '' }), stopped).verdict).toBe('failed');
    expect(
      judgeAgy(json({ status: 'SUCCESS', response: 'Done.' }), 'command auto-denied').verdict,
    ).toBe('denied');
  });

  it('flags a commit or a branch switch inside the worktree', () => {
    const a = { head: 'abc', branch: 'feat/1-x', reflog: 3, refs: 'refs/heads/feat/1-x abc' };
    expect(moved(a, { ...a })).toBe(false);
    expect(moved(a, { ...a, head: 'def' })).toBe(true);
    expect(moved(a, { ...a, branch: 'main' })).toBe(true);
    expect(moved(a, { ...a, reflog: 5 })).toBe(true);
  });

  it('refuses bad input and a review by agy', () => {
    const base = ['--worktree', 'w', '--prompt', 'p.md'];
    expect(parseArgs(['--agent', 'codex', '--task', 'review', ...base]).minutes).toBe(30);
    expect(() => parseArgs(['--agent', 'agy', '--task', 'review', ...base])).toThrow(/builds only/);
    expect(() => parseArgs(['--agent', 'x', '--task', 'build', ...base])).toThrow();
    expect(() =>
      parseArgs(['--agent', 'codex', '--task', 'review', ...base, '--model', '  ']),
    ).toThrow(/blank/);
    expect(() =>
      parseArgs(['--agent', 'codex', '--task', 'build', '--minutes', '0', ...base]),
    ).toThrow();
  });

  describe('against real git (Codex review, 14/12/2026)', () => {
    const root = mkdtempSync(join(tmpdir(), 'delegate-'));
    afterAll(() => {
      rmSync(root, { recursive: true, force: true });
    });
    const run = (cwd: string, ...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    const origin = join(root, 'origin.git');
    const main = join(root, 'main');
    const wt = join(root, 'wt');
    run(root, 'init', '-q', '--bare', '-b', 'main', origin);
    run(root, 'clone', '-q', origin, main);
    writeFileSync(join(main, 'a.txt'), 'a');
    run(main, 'add', 'a.txt');
    run(main, 'commit', '-qm', 'init');
    run(main, 'push', '-q', 'origin', 'HEAD:main');
    run(main, 'worktree', 'add', '-q', '-b', 'feat/1-x', wt);

    it('knows a linked worktree from the main checkout', () => {
      expect(isLinkedWorktree(wt)).toBe(true);
      expect(isLinkedWorktree(main)).toBe(false);
      // A sub-folder is not a worktree's top.
      mkdirSync(join(wt, 'sub'), { recursive: true });
      expect(isLinkedWorktree(join(wt, 'sub'))).toBe(false);
    });

    it('cannot be fooled by another spelling of the main checkout or by GIT_DIR', () => {
      if (process.platform === 'win32') {
        expect(isLinkedWorktree(main.toUpperCase())).toBe(false);
        expect(isLinkedWorktree(main.toLowerCase())).toBe(false);
        expect(isLinkedWorktree(wt.toUpperCase())).toBe(true);
      }
      const saved = { dir: process.env.GIT_DIR, tree: process.env.GIT_WORK_TREE };
      try {
        // Inherited, these would make git describe the linked worktree while --worktree is main.
        process.env.GIT_DIR = run(wt, 'rev-parse', '--absolute-git-dir').trim();
        process.env.GIT_WORK_TREE = wt;
        expect(isLinkedWorktree(main)).toBe(false);
        expect(guardEnv().GIT_DIR).toBeUndefined();
        expect(guardEnv().GIT_WORK_TREE).toBeUndefined();
      } finally {
        if (saved.dir === undefined) delete process.env.GIT_DIR;
        else process.env.GIT_DIR = saved.dir;
        if (saved.tree === undefined) delete process.env.GIT_WORK_TREE;
        else process.env.GIT_WORK_TREE = saved.tree;
      }
    });

    it('sees a commit undone by a reset', () => {
      const before = gitState(wt);
      writeFileSync(join(wt, 'b.txt'), 'b');
      run(wt, 'add', 'b.txt');
      run(wt, 'commit', '-qm', 'sneaky');
      run(wt, 'reset', '-q', '--hard', 'HEAD~1');
      const after = gitState(wt);
      expect(after.head).toBe(before.head);
      expect(moved(before, after)).toBe(true);
    });

    it('stops a push from any child process of the agent', () => {
      const push = (env: NodeJS.ProcessEnv) =>
        spawnSync('git', ['push', '-q', 'origin', 'HEAD:refs/heads/feat/1-x'], {
          cwd: wt,
          env,
          encoding: 'utf8',
        });
      expect(push(guardEnv()).status).not.toBe(0);
      expect(run(main, 'ls-remote', origin)).not.toContain('feat/1-x');
      expect(push(process.env).status).toBe(0); // the same push works outside a delegated run
    });

    it('gives gh a token that does not work', () => {
      expect(guardEnv({}).GH_TOKEN).not.toBe('');
      expect(guardEnv({ GH_TOKEN: 'real' }).GH_TOKEN).not.toBe('real');
    });
  });
});
