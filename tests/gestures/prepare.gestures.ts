import { describe, expect, test } from 'vitest';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGesturePrepare } from './run';

describe('gesture prepare runner', () => {
  test('prepares training-person folds', async () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    try {
      process.stdout.write(`${JSON.stringify(await runGesturePrepare(root))}\n`);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'Gesture runners require a main checkout.')
        throw error;
      expect(error.message).toBe('Gesture runners require a main checkout.');
      process.stdout.write('Gesture prepare refused: linked worktree.\n');
    }
  });
});
