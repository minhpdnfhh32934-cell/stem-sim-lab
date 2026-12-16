// The gesture recording page, its save route and the hand test room exist on the dev server only.
// A build that holds a marker would ship a page that records people's hand coordinates, or a
// physics engine that no lesson uses: fail it. It is part of
// `npm run build`, so the Tauri, Android and CI builds all run it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

export const MARKERS = ['simlab-gesture-recorder', '/__simlab/gestures', 'simlab-hand-room'];

/**
 * @param {string} dir
 * @returns {string[]} "file: marker" for every hit; throws when `dir` holds no file.
 */
export function findDevPages(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) =>
    e.isFile(),
  );
  if (files.length === 0) throw new Error(`${dir} is empty: run the build first`);
  return files.flatMap((e) => {
    const file = join(e.parentPath, e.name);
    const data = readFileSync(file);
    return MARKERS.filter((m) => data.includes(m)).map((m) => `${file}: ${m}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = findDevPages(process.argv[2] ?? 'dist');
  if (found.length > 0) {
    console.error(`Dev-only page found in the build:\n${found.join('\n')}`);
    process.exit(1);
  }
  console.log('No dev-only page in the build.');
}
