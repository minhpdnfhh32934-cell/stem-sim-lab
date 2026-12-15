import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runGesturePilot } from './run';

test('gestures: pilot checks', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  process.stdout.write(`${JSON.stringify(await runGesturePilot(root), null, 2)}\n`);
});
