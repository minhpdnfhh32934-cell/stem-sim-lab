import { describe, expect, test } from 'vitest';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runGesturePilot } from './run';

describe('gesture pilot runner', () => {
  test('prints aggregate pilot checks', async () => {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    try {
      process.stdout.write(`${JSON.stringify(await runGesturePilot(root), null, 2)}\n`);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'Gesture runners require a main checkout.')
        throw error;
      expect(error.message).toBe('Gesture runners require a main checkout.');
      process.stdout.write('Gesture pilot refused: linked worktree.\n');
    }
  });
});
