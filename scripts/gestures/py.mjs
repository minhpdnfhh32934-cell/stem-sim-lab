import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

// Runs the gesture Python in the folder npm was started in: `node scripts/gestures/py.mjs <arguments>`.
// Never this file's own folder: through a linked `scripts` that would be another checkout.
const python =
  process.env.SIMLAB_GESTURE_PY ??
  join(
    dirname(
      execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
        encoding: 'utf8',
      }).trim(),
    ),
    '../simlab-gesture-env/Scripts/python.exe',
  );

if (!existsSync(python)) {
  console.error(
    'Gesture Python was not found. Set SIMLAB_GESTURE_PY to the python.exe of the gesture venv.',
  );
  process.exit(1);
}

// Python gets the same Ctrl+C and removes its lock; if this process ended first, Windows would end
// Python with it.
process.on('SIGINT', () => {});

spawn(python, process.argv.slice(2), {
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' },
  stdio: 'inherit',
})
  .once('error', () => {
    console.error('Gesture Python could not be started.');
    process.exitCode = 1;
  })
  .once('exit', (code) => {
    process.exitCode = code ?? 1;
  });
