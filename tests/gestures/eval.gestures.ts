import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runGestureEval } from './run';

test('gestures: evaluation', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  process.stdout.write(`${JSON.stringify(await runGestureEval(root), null, 2)}\n`);
});
