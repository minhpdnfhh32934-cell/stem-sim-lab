export const AGY_MODEL: string;
export const AGY_ALLOW: string[];
export const AGY_DENY: string[];
export function parseArgs(argv: string[]): {
  agent: 'agy' | 'codex';
  task: 'build' | 'review';
  worktree: string;
  prompt: string;
  minutes: number;
  model: string | undefined;
};
export function agyReadAllow(worktree: string, packages?: string | null): string[];
export function linkedPackages(worktree: string, expected?: string | null): string | null;
export function agyArgs(o: {
  text: string;
  minutes: number;
  worktree: string;
  model?: string | undefined;
}): string[];
export function codexArgs(o: {
  task: 'build' | 'review';
  worktree: string;
  out: string;
  model?: string | undefined;
}): string[];
export function judgeAgy(
  stdout: string,
  stderr?: string,
): { verdict: 'ok' | 'denied' | 'failed'; answer: string };
export interface GitState {
  head: string;
  branch: string;
  reflog: number;
  refs: string;
}
export function moved(a: GitState, b: GitState): boolean;
export function gitState(dir: string): GitState;
export function isLinkedWorktree(dir: string): boolean;
export const CODEX_MODELS: { review: string; build: string };
export const CODEX_BUILD_PREAMBLE: string;
export function codexInput(task: string, text: string): string;
export const GIT_LOCATION_VARS: string[];
export function withoutGitLocation(base: NodeJS.ProcessEnv, platform?: string): NodeJS.ProcessEnv;
export function buildPackagesProblem(o: {
  agent: string;
  task: string;
  worktree: string;
}): string | null;
export function guardEnv(base?: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
/** One output folder per run, timestamp first, even for runs started in the same millisecond. */
export function createDelegateLogDirectory(
  root: string,
  agent: string,
  task: string,
  date?: Date,
): string;
