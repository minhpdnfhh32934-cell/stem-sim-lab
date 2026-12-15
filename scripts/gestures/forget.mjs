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

const USAGE =
  'Provide exactly one participant code matching P1 through P9, or "pilot" for every trial recording.';

/** A person's recordings, real and trial, and all derived files; or, for "pilot", the trials only. */
export async function forgetParticipant(repoRoot, participant) {
  if (typeof participant !== 'string' || !/^(P[1-9]|pilot)$/.test(participant)) {
    throw new Error(USAGE);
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
    const recordings =
      participant === 'pilot' ? [['pilot']] : ['raw', 'pilot'].map((place) => [place, participant]);
    const folders = [];
    for (const parts of recordings) {
      const path = await checkDirectoryChain(repoRoot, [...prefix, ...parts], true);
      if (path) folders.push(path);
    }
    const derived =
      participant !== 'pilot' &&
      (await checkDirectoryChain(repoRoot, [...prefix, 'derived'], true));
    try {
      let found = false;
      for (const path of folders) {
        found ||= (await readdir(path)).length > 0;
        await rm(path, { recursive: true, force: true });
      }
      if (derived) await rm(derived, { recursive: true, force: true });
      return found;
    } catch {
      throw new Error('Unable to delete the requested gesture data.');
    }
  });
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) throw new Error(USAGE);
  const found = await forgetParticipant(
    resolve(dirname(fileURLToPath(import.meta.url)), '../..'),
    args[0],
  );
  if (args[0] === 'pilot') {
    process.stdout.write(
      found ? 'Trial recordings deleted.\n' : 'There were no trial recordings.\n',
    );
    return;
  }
  process.stdout.write(
    `${found ? 'Recordings under that code deleted.' : 'NO recordings found under that code: check the code.'} All derived files deleted.
Close an open recording page of this person. Not touched, delete by hand if they come from this person:
- a trial recorded under another code: node scripts/gestures/forget.mjs pilot
- docs/GESTURE_EVAL.md, docs/gesture-eval/run-*.md and data/gesture_model.json, before the next
  gestures:eval (it keeps a copy of the old report)
- commits with that report or model that are not pushed yet: a later push would publish them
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
