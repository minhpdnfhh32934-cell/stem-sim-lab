import { realpathSync } from 'node:fs';
import { lstat, readdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withGestureLock } from './lock.mjs';

async function checkDirectoryChain(root, parts, allowMissing) {
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    try {
      const entry = await lstat(current);
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error();
    } catch (error) {
      if (allowMissing && error?.code === 'ENOENT') return null;
      throw new Error('Gesture deletion refused because a path component is missing or linked.');
    }
  }
  return current;
}

export async function forgetParticipant(repoRoot, participant) {
  if (typeof participant !== 'string' || !/^P[1-9]$/.test(participant)) {
    throw new Error('Provide exactly one participant code matching P1 through P9.');
  }
  let gitEntry;
  try {
    gitEntry = await lstat(join(repoRoot, '.git'));
  } catch {
    throw new Error('Gesture deletion requires a main checkout.');
  }
  if (!gitEntry.isDirectory() || gitEntry.isSymbolicLink()) {
    throw new Error('Gesture deletion requires a main checkout.');
  }
  const prefix = ['scripts', 'data', 'gesture_training'];
  const dataFolder = await checkDirectoryChain(repoRoot, prefix, true);
  if (!dataFolder) return false;
  return withGestureLock(dataFolder, async () => {
    const raw = await checkDirectoryChain(repoRoot, [...prefix, 'raw', participant], true);
    const derived = await checkDirectoryChain(repoRoot, [...prefix, 'derived'], true);
    try {
      const found = raw !== null && (await readdir(raw)).length > 0;
      if (raw) await rm(raw, { recursive: true, force: true });
      if (derived) await rm(derived, { recursive: true, force: true });
      return found;
    } catch {
      throw new Error('Unable to delete the requested gesture data.');
    }
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1)
    throw new Error('Provide exactly one participant code matching P1 through P9.');
  const found = await forgetParticipant(
    resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
    args[0],
  );
  process.stdout.write(
    `${found ? 'Recordings under that code deleted.' : 'NO recordings found under that code: check the code.'} All derived files deleted.
Not touched, delete by hand if they come from this person:
- scripts/data/gesture_training/pilot/
- docs/GESTURE_EVAL.md, docs/gesture-eval/run-*.md and data/gesture_model.json, before the next
  gestures:eval (it keeps a copy of the old report)
`,
  );
}

// The real path: through a junction the two differ, and the script would do nothing and say nothing.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : 'Gesture deletion failed.'}\n`,
    );
    process.exitCode = 1;
  });
}
