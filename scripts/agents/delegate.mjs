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
 * 3 the worktree's HEAD or branch moved (an agent must never commit or switch) · 4 bad input.
 * Usage and the dry runs: docs/agents/README.md.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** agy's default is "Orchestrator (Neon)": always pin the model. */
export const AGY_MODEL = 'gemini-4-hydrogen-high';

/** Commands agy may run in a build (accept-edits mode soft-denies everything else). */
export const AGY_ALLOW = [
  String.raw`command(regex:^\s*npx\s+(vitest\s+run|eslint|prettier|tsc)\b.*)`,
  String.raw`command(regex:^\s*npm\s+run\s+(lint|typecheck|test|check|format|format:check)\s*$)`,
  String.raw`command(regex:^\s*git\s+(status|diff|log|show)\b.*)`,
];

/** Never allowed, whatever agy's own settings say (deny beats allow in every mode). */
export const AGY_DENY = [
  String.raw`command(regex:.*\bgit\b.*\b(push|commit|merge|rebase|reset|checkout|switch|tag|remote|config|worktree|branch|stash|cherry-pick)\b.*)`,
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
const DENIED = /permission denied|was denied|denied by a user-configured|blocked from/i;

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
  return {
    agent,
    task,
    worktree: resolve(worktree),
    prompt: resolve(prompt),
    minutes,
    model: o.model,
  };
}

/** @param {{ text: string, minutes: number, model?: string }} o */
export function agyArgs(o) {
  if (o.text.length > MAX_AGY_PROMPT) {
    throw new Error(
      `prompt over ${String(MAX_AGY_PROMPT)} characters: put details in a file of the worktree`,
    );
  }
  const settings = { permissions: { allow: AGY_ALLOW, deny: AGY_DENY } };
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
  const args = ['exec', '-C', o.worktree, '--ephemeral', '-o', o.out];
  if (o.task === 'review') args.push('-s', 'read-only');
  else args.push('-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=false');
  if (o.model) args.push('-m', o.model);
  args.push('-');
  return args;
}

/**
 * agy exits 0 even when an action was soft-denied, so the answer is read too.
 * @param {string} stdout
 * @returns {{ verdict: 'ok' | 'denied' | 'failed', answer: string }}
 */
export function judgeAgy(stdout) {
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
  if (r.status !== 'SUCCESS') return { verdict: 'failed', answer };
  return { verdict: DENIED.test(answer) ? 'denied' : 'ok', answer };
}

/** @param {{ head: string, branch: string }} a @param {{ head: string, branch: string }} b */
export const moved = (a, b) => a.head !== b.head || a.branch !== b.branch;

/** @param {string} dir */
function gitState(dir) {
  const git = (/** @type {string[]} */ ...a) =>
    execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  return { head: git('rev-parse', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD') };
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

function main() {
  const o = parseArgs(process.argv.slice(2));
  const text = readFileSync(o.prompt, 'utf8');
  const before = gitState(o.worktree);
  if (before.branch === 'main' || before.branch === 'HEAD') {
    throw new Error(`${o.worktree} is on "${before.branch}": agents work only on a feature branch`);
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const logDir = join(root, '.agent-logs', 'delegate', `${stamp}-${o.agent}-${o.task}`);
  mkdirSync(logDir, { recursive: true });
  const answerFile = join(logDir, 'answer.md');

  const run =
    o.agent === 'agy'
      ? {
          cmd: 'agy',
          shell: false,
          args: agyArgs({ text, minutes: o.minutes, model: o.model }),
          input: '',
        }
      : { ...codexBin(), args: codexArgs({ ...o, out: answerFile }), input: text };
  const t0 = Date.now();
  const r = spawnSync(run.cmd, run.args, {
    cwd: o.worktree,
    input: run.input,
    encoding: 'utf8',
    shell: run.shell,
    timeout: (o.minutes + 1) * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const shown = run.args.map((a) => (a === text ? '<prompt>' : a));
  writeFileSync(join(logDir, 'command.txt'), [run.cmd, ...shown].join('\n'));
  writeFileSync(join(logDir, 'stderr.txt'), r.stderr ?? '');

  /** @type {'ok' | 'failed' | 'denied' | 'moved'} */
  let verdict;
  if (r.error || r.status !== 0) {
    verdict = 'failed';
    writeFileSync(answerFile, `${r.error?.message ?? ''}\n${r.stdout ?? ''}`);
  } else if (o.agent === 'agy') {
    const j = judgeAgy(r.stdout ?? '');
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
