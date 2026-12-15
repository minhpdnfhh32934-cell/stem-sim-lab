import { describe, expect, test } from 'vitest';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGestureEval } from './run';

describe('gesture eval runner', () => {
  test('prints aggregate evaluation results', async () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    try {
      process.stdout.write(`${JSON.stringify(await runGestureEval(root), null, 2)}\n`);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'Gesture runners require a main checkout.')
        throw error;
      expect(error.message).toBe('Gesture runners require a main checkout.');
      process.stdout.write('Gesture eval refused: linked worktree.\n');
    }
  });
});
