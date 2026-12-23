import { test } from 'vitest';
import { fileURLToPath } from 'node:url';
import { runGestureExport } from './run';

test('gestures: model export', async () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  process.stdout.write(`${JSON.stringify(await runGestureExport(root), null, 2)}\n`);
});
