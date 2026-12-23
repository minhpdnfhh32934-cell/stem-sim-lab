import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runGesturePrepare } from './run';

test('gestures: prepare the folds', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  process.stdout.write(`${JSON.stringify(await runGesturePrepare(root), null, 2)}\n`);
});
