import { lstat, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const raw = await checkDirectoryChain(repoRoot, [...prefix, 'raw', participant], true);
  const derived = await checkDirectoryChain(repoRoot, [...prefix, 'derived'], true);
  try {
    if (raw) await rm(raw, { recursive: true, force: true });
    if (derived) await rm(derived, { recursive: true, force: true });
  } catch {
    throw new Error('Unable to delete the requested gesture data.');
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1)
    throw new Error('Provide exactly one participant code matching P1 through P9.');
  await forgetParticipant(resolve(dirname(fileURLToPath(import.meta.url)), '../..'), args[0]);
  process.stdout.write('Participant data and derived gesture files deleted.\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : 'Gesture deletion failed.'}\n`,
    );
    process.exitCode = 1;
  });
}
