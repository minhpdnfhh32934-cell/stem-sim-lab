/**
 * Hands one task to another coding agent in its own worktree, with the guard rails of AGENTS.md
 * "Roles" (user decision 14/12/2026): Antigravity (`agy`) builds; Codex (`codex`) reviews or
 * builds. Neither commits, pushes, merges or opens a PR: Claude does that after its own checks.
 *
 *   node scripts/agents/delegate.mjs --agent agy|codex --task build|review \
 *        --worktree <dir> --prompt <file> [--minutes 30] [--model <id>]
 *
 * Writes .agent-logs/delegate/<time>-<agent>-<task>/ (command, answer, stderr, verdict.json).
 * Exit 0 ok · 1 the agent failed or timed out · 2 it was denied something (read the answer) ·
 * 3 the worktree's git state moved (HEAD, branch, reflog or its refs: an agent never commits,
 * resets or switches, not even and back) · 4 bad input.
 *
 * The command rules stop mistakes, not a determined agent: a command an allowed one starts (a
 * test hook, say) is not checked by them. Backstops: the agent's environment has no GitHub
 * credential and a blocked push URL (`guardEnv`, inherited by every child process), the git
 * state check above, Claude's reading of the whole diff, and only the user merges.
 * Usage and the dry runs: docs/agents/README.md.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** agy's default is "Orchestrator (Neon)": always pin the model. */
export const AGY_MODEL = 'gemini-4-hydrogen-high';

/** agy runs its commands as `cd <worktree>; <command>` (seen 14/12/2026): accept that prefix. */
/** An optional `cd <plain path>;` first: a path only, nothing that runs (`$(…)`, backticks…). */
const CD = String.raw`^\s*((cd|Set-Location|pushd)\s+["']?[\w.:/\\~][\w .:/\\'"~-]*\s*(;|&&)\s*)?`;
/**
 * What may follow a command: plain arguments only. No `;`, `&`, `|`, newline, `$`, backtick,
 * brackets or redirection, so nothing can be chained after an allowed command (audit 18/12/2026:
 * `ls; Set-Content …` passed when only the first command was checked).
 */
const ARGS = String.raw`([ \t][\w .:/\\=@'"+,*~#%-]*)?$`;
const SAFE = [
  String.raw`npx\s+(vitest\s+run|eslint|prettier|tsc)\b`,
  String.raw`npm\s+(run\s+(lint|typecheck|test|check|format|format:check)|test)\b`,
  String.raw`git\s+(status|diff|log|show)\b`,
  // No reading or listing commands: they took any path on the disk. agy reads and lists with its
  // own file tools, which `agyReadAllow` keeps inside the worktree.
  String.raw`(pwd|Get-Location)\b`,
  String.raw`graphify\s+(explain|query|path)\b`,
];
/**
 * Commands agy may run in a build: headless agy cannot ask, so any other command is refused and
 * the run stops with no answer. The whole line must match: an allowed command, then arguments.
 */
export const AGY_ALLOW = [`command(regex:${CD}(${SAFE.join('|')})${ARGS})`];

/**
 * File reads agy may make: agy 1.5.30 asks before every read in headless mode (1.5.22 did not),
 * so reads are allowed inside the run's own worktree only, never elsewhere on the disk.
 */
export function agyReadAllow(worktree, packages = linkedPackages(worktree)) {
  // agy matches a folder rule by prefix (its own example: read_file(/Users/alice/notes)), so each
  // rule ends with a separator: D:/w/ never matches D:/w-evil. Windows paths may reach agy with
  // either slash, so both spellings of each folder are listed.
  const both = (/** @type {string} */ dir) => {
    const root = dir.replace(/[\\/]+$/, '');
    return [`read_file(${root.replace(/\\/g, '/')}/)`, `read_file(${root.replace(/\//g, '\\')}\\)`];
  };
  return [...both(worktree), ...(packages ? both(packages) : [])];
}

/**
 * A worktree's node_modules is often a junction to the main checkout's, and agy reads its real
 * path. Only that exact target is trusted (`expected`, the main checkout's node_modules); a link
 * that points anywhere else adds no read rule.
 */
export function linkedPackages(worktree, expected = mainPackages(worktree)) {
  const link = join(worktree, 'node_modules');
  try {
    // Node reports a Windows junction as a symbolic link.
    if (!expected || !lstatSync(link).isSymbolicLink()) return null;
    // Both sides canonical (real case, links resolved), so one exact comparison fits every OS.
    const real = realpathSync(link);
    return real === realpathSync(expected) ? real : null;
  } catch {
    return null;
  }
}

/** The main checkout's node_modules, from the worktree's shared git dir; null outside git. */
function mainPackages(/** @type {string} */ worktree) {
  try {
    return join(
      dirname(resolve(worktree, git(worktree, 'rev-parse', '--git-common-dir'))),
      'node_modules',
    );
  } catch {
    return null;
  }
}

/** Never allowed, whatever agy's own settings say (deny beats allow in every mode). */
export const AGY_DENY = [
  String.raw`command(regex:.*\bgit\b.*\b(push|commit|merge|rebase|reset|checkout|switch|tag|remote|config|worktree|branch|stash|cherry-pick|update-ref|symbolic-ref|replace|notes|filter-branch)\b.*)`,
  String.raw`command(regex:.*\bgh\b.*)`,
  String.raw`command(regex:.*(--admin|--dangerously|--no-verify).*)`,
  String.raw`command(regex:.*\b(npm|npx|pnpm|yarn)\b.*\b(install|add|i|ci|uninstall|remove|publish|update)\b.*)`,
  String.raw`command(regex:.*(test:e2e|playwright).*)`,
  String.raw`command(regex:.*(\brm\s+-[a-zA-Z]*r|Remove-Item.*-Recurse|\brmdir\b|\bdel\s+/s).*)`,
  'read_url(*)',
  'mcp(*)',
];

/** A Windows command line holds 32 767 characters; agy gets the prompt as one argument. */
const MAX_AGY_PROMPT = 24000;
/** Broad on purpose: a false alarm only means "read the answer" (exit 2). */
const DENIED = /permission|denied|refused|not allowed|blocked|approval/i;

/**
 * Codex model per task, pinned so every machine runs the same. Reviews use the strongest model
 * (user decision 15/12/2026: worth its larger share of the ChatGPT allowance); builds keep the
 * light one, since their work is checked by the tests and the review anyway.
 */
export const CODEX_MODELS = { review: 'gpt-6.3-astra', build: 'gpt-6-luna' };

/**
 * Put before every Codex build prompt: Codex runs commands in PowerShell, which refuses the npm
 * .ps1 shims on this machine (15/12/2026), and a build that cannot test must say so, not go on.
 */
export const CODEX_BUILD_PREAMBLE = `Run npm and npx as npm.cmd and npx.cmd: PowerShell here blocks .ps1 scripts.
Before writing code, run npx.cmd vitest run on one existing test file. If it cannot run (EPERM, a
permission error), stop at once and report it instead of writing code blind.

`;

/**
 * Environment for the agent and everything it starts: pushes to `origin` go to a dead URL, git
 * has no credential helper and may not prompt, and `gh` gets a token that does not work.
 * @param {NodeJS.ProcessEnv} [base]
 */
export function guardEnv(base = process.env) {
  const blocked = 'delegate-run-has-no-github-access';
  return {
    ...withoutGitLocation(base),
    GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: 'remote.origin.pushurl',
    GIT_CONFIG_VALUE_0: 'blocked://delegate-run-may-not-push',
    // An empty helper resets the list, so Git Credential Manager is not asked either.
    GIT_CONFIG_KEY_1: 'credential.helper',
    GIT_CONFIG_VALUE_1: '',
    GIT_TERMINAL_PROMPT: '0',
    GCM_INTERACTIVE: 'never',
    GH_TOKEN: blocked,
    GITHUB_TOKEN: blocked,
    DELEGATE_RUN: '1',
  };
}

/**
 * Variables that point git at another repository or work tree: inherited, they would make the
 * probes below (and the agent's own git) describe a different checkout than --worktree.
 */
export const GIT_LOCATION_VARS = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_COMMON_DIR',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
];

/**
 * Windows environment names ignore case (Git_Dir is GIT_DIR there), so they are matched in upper
 * case on Windows; elsewhere a different case is a different variable.
 * @param {NodeJS.ProcessEnv} base
 * @param {string} [platform]
 */
export function withoutGitLocation(base, platform = process.platform) {
  const key = (/** @type {string} */ k) => (platform === 'win32' ? k.toUpperCase() : k);
  const drop = new Set(GIT_LOCATION_VARS);
  return Object.fromEntries(Object.entries(base).filter(([k]) => !drop.has(key(k))));
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  /** @type {Record<string, string>} */
  const o = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (!k?.startsWith('--') || v === undefined) throw new Error(`bad argument near "${k ?? ''}"`);
    o[k.slice(2)] = v;
  }
  const { agent, task, worktree, prompt } = o;
  if (agent !== 'agy' && agent !== 'codex') throw new Error('--agent must be agy or codex');
  if (task !== 'build' && task !== 'review') throw new Error('--task must be build or review');
  if (agent === 'agy' && task === 'review') throw new Error('agy builds only: reviews go to codex');
  if (!worktree || !prompt) throw new Error('--worktree and --prompt are required');
  const minutes = Number(o.minutes ?? '30');
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 120) throw new Error('--minutes 1–120');
  if (o.model !== undefined && !o.model.trim()) throw new Error('--model must not be blank');
  return {
    agent,
    task,
    worktree: resolve(worktree),
    prompt: resolve(prompt),
    minutes,
    model: o.model,
  };
}

/** @param {{ text: string, minutes: number, worktree: string, model?: string }} o */
export function agyArgs(o) {
  if (o.text.length > MAX_AGY_PROMPT) {
    throw new Error(
      `prompt over ${String(MAX_AGY_PROMPT)} characters: put details in a file of the worktree`,
    );
  }
  const settings = {
    permissions: { allow: [...AGY_ALLOW, ...agyReadAllow(o.worktree)], deny: AGY_DENY },
  };
  return [
    '-p',
    o.text,
    '--mode',
    'accept-edits',
    '--model',
    o.model ?? AGY_MODEL,
    '--output-format',
    'json',
    '--print-timeout',
    `${String(o.minutes)}m`,
    '--settings',
    JSON.stringify(settings),
  ];
}

/** The prompt goes on stdin (`-`), so no quoting reaches the command line. */
/** @param {{ task: 'build' | 'review', worktree: string, out: string, model?: string }} o */
export function codexArgs(o) {
  // The user's config.toml is left out: its MCP servers, plugins and hooks run outside the
  // sandbox and reached the network in a "no network" run (audit 18/12/2026). What the runs need
  // from it is pinned here: the Windows sandbox and the reasoning effort. The ChatGPT apps the
  // account brings (sites, automations…) are remote tools too: off.
  const args = ['exec', '-C', o.worktree, '--ephemeral', '-o', o.out, '--ignore-user-config'];
  args.push('-c', 'windows.sandbox="elevated"', '-c', 'model_reasoning_effort="xhigh"');
  args.push('--disable', 'apps');
  if (o.task === 'review') args.push('-s', 'read-only');
  else args.push('-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=false');
  args.push('-m', o.model ?? CODEX_MODELS[o.task], '-');
  return args;
}

/**
 * agy exits 0 even when an action was soft-denied, and a command it could not ask about ends the
 * run with an empty answer (stderr: "no output produced … auto-denied"): read both.
 * @param {string} stdout
 * @param {string} [stderr]
 * @returns {{ verdict: 'ok' | 'denied' | 'failed', answer: string }}
 */
export function judgeAgy(stdout, stderr = '') {
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  /** @type {{ status?: string, response?: unknown, error?: unknown }} */
  let r;
  try {
    r = JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return { verdict: 'failed', answer: stdout };
  }
  const answer =
    typeof r.response === 'string' ? r.response : JSON.stringify(r.response ?? r.error ?? '');
  if (r.status !== 'SUCCESS' || !answer.trim()) return { verdict: 'failed', answer };
  return { verdict: DENIED.test(answer) || /denied/i.test(stderr) ? 'denied' : 'ok', answer };
}

/** @typedef {{ head: string, branch: string, reflog: number, refs: string }} GitState */

/** @param {GitState} a @param {GitState} b */
export const moved = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

/** @param {string} dir @param {string[]} args */
const git = (dir, ...args) =>
  execFileSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    env: withoutGitLocation(process.env),
  }).trim();

/**
 * HEAD, branch, the worktree's own HEAD reflog length (a commit undone by a reset still adds
 * entries) and the local refs an agent could touch. No remote-tracking ref: a fetch elsewhere
 * changes those, and pushes are blocked by `guardEnv` anyway.
 * @param {string} dir
 * @returns {GitState}
 */
export function gitState(dir) {
  const branch = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  const reflog = git(dir, 'reflog', 'show', '--format=%H', 'HEAD').split('\n').filter(Boolean);
  const refs = git(
    dir,
    'for-each-ref',
    '--format=%(refname) %(objectname)',
    `refs/heads/${branch}`,
    'refs/heads/main',
    'refs/tags',
    'refs/stash',
  );
  return { head: git(dir, 'rev-parse', 'HEAD'), branch, reflog: reflog.length, refs };
}

/**
 * A linked worktree has its own git dir; the main checkout's is the shared one. `dir` must be the
 * worktree's top folder. Paths are compared in their real, canonical form, so a different letter
 * case or spelling of the main checkout cannot pass for a linked worktree.
 * @param {string} dir
 */
export function isLinkedWorktree(dir) {
  const real = (/** @type {string} */ p) => realpathSync.native(p);
  if (real(git(dir, 'rev-parse', '--show-toplevel')) !== real(dir)) return false;
  const own = real(git(dir, 'rev-parse', '--absolute-git-dir'));
  const common = real(git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
  return own !== common;
}

/**
 * What Codex reads on stdin: builds get the preamble, reviews the prompt alone.
 * @param {string} task
 * @param {string} text
 */
export function codexInput(task, text) {
  return task === 'build' ? CODEX_BUILD_PREAMBLE + text : text;
}

/**
 * A Codex build must be able to run the tests: its sandbox writes only inside the worktree, so a
 * node_modules that links elsewhere makes vitest and tsc fail on their caches (15/12/2026: a
 * 45-minute build that could not test). Returns what is wrong, or null.
 * @param {{ agent: string, task: string, worktree: string }} o
 */
export function buildPackagesProblem(o) {
  if (o.agent !== 'codex' || o.task !== 'build') return null;
  const dir = join(o.worktree, 'node_modules');
  let stat;
  try {
    stat = lstatSync(dir);
  } catch {
    return `${dir} is missing: run npm ci in the worktree before a Codex build`;
  }
  if (stat.isSymbolicLink()) {
    return `${dir} is a link: a Codex build needs its own packages (remove the link alone, then npm ci)`;
  }
  return stat.isDirectory() ? null : `${dir} is not a folder: run npm ci in the worktree`;
}

/** CODEX_BIN, else the newest copy the Codex app keeps, else `codex` on PATH (npm's .cmd). */
function codexBin() {
  if (process.env.CODEX_BIN) return { cmd: process.env.CODEX_BIN, shell: false };
  const root = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin');
  if (existsSync(root)) {
    const found = readdirSync(root)
      .map((d) => join(root, d, 'codex.exe'))
      .filter((f) => existsSync(f))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
    if (found) return { cmd: found, shell: false };
  }
  return { cmd: 'codex', shell: process.platform === 'win32' };
}

const EXIT = { ok: 0, failed: 1, denied: 2, moved: 3 };

/** Create one output directory per run, even when two processes start in the same millisecond. */
export function createDelegateLogDirectory(root, agent, task, date = new Date()) {
  const parent = join(root, '.agent-logs', 'delegate');
  mkdirSync(parent, { recursive: true });
  const stamp = date.toISOString().replace(/[:.]/g, '-');
  for (;;) {
    const name = `${stamp}-${process.pid}-${randomBytes(4).toString('hex')}-${agent}-${task}`;
    const logDir = join(parent, name);
    try {
      mkdirSync(logDir);
      return logDir;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  const text = readFileSync(o.prompt, 'utf8');
  const before = gitState(o.worktree);
  if (before.branch === 'main' || before.branch === 'HEAD') {
    throw new Error(`${o.worktree} is on "${before.branch}": agents work only on a feature branch`);
  }
  // Never the main checkout, even to read: it holds data no agent may see (AGENTS.md).
  if (!isLinkedWorktree(o.worktree)) {
    throw new Error(`${o.worktree} is not a linked worktree: agents work in one of their own`);
  }
  const packages = buildPackagesProblem(o);
  if (packages) throw new Error(packages);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const logDir = createDelegateLogDirectory(root, o.agent, o.task);
  const answerFile = join(logDir, 'answer.md');

  const run =
    o.agent === 'agy'
      ? {
          cmd: 'agy',
          shell: false,
          args: agyArgs({ text, minutes: o.minutes, worktree: o.worktree, model: o.model }),
          input: '',
        }
      : {
          ...codexBin(),
          args: codexArgs({ ...o, out: answerFile }),
          input: codexInput(o.task, text),
        };
  const t0 = Date.now();
  const r = spawnSync(run.cmd, run.args, {
    cwd: o.worktree,
    env: guardEnv(),
    input: run.input,
    encoding: 'utf8',
    shell: run.shell,
    timeout: (o.minutes + 1) * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const shown = run.args.map((a) => (a === text ? '<prompt>' : a));
  writeFileSync(join(logDir, 'command.txt'), [run.cmd, ...shown].join('\n'));
  writeFileSync(join(logDir, 'stderr.txt'), r.stderr ?? '');
  writeFileSync(join(logDir, 'stdout.txt'), r.stdout ?? '');

  /** @type {'ok' | 'failed' | 'denied' | 'moved'} */
  let verdict;
  if (r.error || r.status !== 0) {
    verdict = 'failed';
    writeFileSync(answerFile, `${r.error?.message ?? ''}\n${r.stdout ?? ''}`);
  } else if (o.agent === 'agy') {
    const j = judgeAgy(r.stdout ?? '', r.stderr ?? '');
    verdict = j.verdict;
    writeFileSync(answerFile, j.answer);
  } else {
    verdict = 'ok';
  }
  const after = gitState(o.worktree);
  if (moved(before, after)) verdict = 'moved';
  const summary = {
    agent: o.agent,
    task: o.task,
    worktree: o.worktree,
    before,
    after,
    verdict,
    exitCode: r.status,
    seconds: Math.round((Date.now() - t0) / 1000),
  };
  writeFileSync(join(logDir, 'verdict.json'), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`${verdict}: ${logDir}`);
  return EXIT[verdict];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exit(main());
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(4);
  }
}
