import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const python = process.env.SIMLAB_GESTURE_PY
  ? resolve(process.env.SIMLAB_GESTURE_PY)
  : join(
      dirname(
        execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
          cwd: root,
          encoding: 'utf8',
        }).trim(),
      ),
      '..',
      'simlab-gesture-env',
      'Scripts',
      'python.exe',
    );

if (!existsSync(python)) {
  console.error(
    'Gesture Python was not found. Set SIMLAB_GESTURE_PY to the Python executable in the gesture venv.',
  );
  process.exit(1);
}

const child = spawn(python, process.argv.slice(2), {
  cwd: root,
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
  shell: false,
  stdio: 'inherit',
});

child.once('error', () => {
  console.error(
    'Gesture Python could not be started. Check SIMLAB_GESTURE_PY and the gesture venv permissions.',
  );
  process.exitCode = 1;
});
child.once('exit', (code) => {
  process.exitCode = code ?? 1;
});
