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
export function agyArgs(o: { text: string; minutes: number; model?: string | undefined }): string[];
export function codexArgs(o: {
  task: 'build' | 'review';
  worktree: string;
  out: string;
  model?: string | undefined;
}): string[];
export function judgeAgy(stdout: string): { verdict: 'ok' | 'denied' | 'failed'; answer: string };
export function moved(
  a: { head: string; branch: string },
  b: { head: string; branch: string },
): boolean;
