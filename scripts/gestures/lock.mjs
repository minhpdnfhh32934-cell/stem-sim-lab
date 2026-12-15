import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code !== 'ESRCH';
  }
}

/**
 * One gesture command at a time: a training that read a person's recordings before they were
 * deleted would otherwise write files made from them afterwards. The file holds the process id,
 * so the lock of a command that was killed does not stay.
 */
export async function withGestureLock(dataFolder, work) {
  const file = join(dataFolder, 'running.lock');
  const take = () => writeFileSync(file, String(process.pid), { flag: 'wx' });
  try {
    try {
      take();
    } catch (error) {
      if (isRunning(Number(readFileSync(file, 'utf8')))) throw error;
      rmSync(file);
      take();
    }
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
