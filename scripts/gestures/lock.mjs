import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * One gesture command at a time: a training that read a person's recordings before they were
 * deleted would otherwise write files made from them afterwards. A command that was killed leaves
 * the lock, and a person removes it: two commands clearing an old lock at once could both start.
 */
export async function withGestureLock(dataFolder, work) {
  const file = join(dataFolder, 'running.lock');
  try {
    writeFileSync(file, '', { flag: 'wx' });
  } catch {
    throw new RangeError(
      'Another gesture command is running. If none is, delete scripts/data/gesture_training/running.lock.',
    );
  }
  try {
    return await work();
  } finally {
    rmSync(file, { force: true });
  }
}
