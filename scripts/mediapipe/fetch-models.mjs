/**
 * Fetches the two pinned MediaPipe models for hand and arm control by webcam into public/mediapipe/
 * (git-ignored). Vite copies public/ into dist/, so the app serves them itself: the production CSP
 * stays as it is. The Android APK leaves them out (scripts/android/prune-dist.mjs).
 *
 *   npm run fetch-models     # download, check size and SHA-256, write
 *
 * A model already there with this pin is kept. Run it before `npm run build` / `npx tauri build`.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BASE = 'https://storage.googleapis.com/mediapipe-models';

export const MODELS = [
  {
    file: 'hand_landmarker.task',
    url: `${BASE}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
    size: 7819105,
    sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  },
  {
    file: 'pose_landmarker_lite.task',
    url: `${BASE}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
    size: 5777746,
    sha256: '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  },
];

export const DEST = join(
  resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'),
  'public',
  'mediapipe',
);

export function checkModel(bytes, model) {
  if (bytes.length !== model.size) {
    throw new Error(`${model.file}: ${String(bytes.length)} bytes, expected ${String(model.size)}`);
  }
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== model.sha256)
    throw new Error(`${model.file}: SHA-256 ${sha}, expected ${model.sha256}`);
}

/** True when `dir` holds this model with its pinned size and SHA-256. */
export function isCurrent(dir, model) {
  const path = join(dir, model.file);
  if (!existsSync(path)) return false;
  try {
    checkModel(readFileSync(path), model);
    return true;
  } catch {
    return false;
  }
}

/** Fetches every model of `models` that `dir` does not hold yet; `get` is `fetch` (tests pass their own). */
export async function fetchModels(dir = DEST, models = MODELS, get = fetch) {
  for (const model of models) {
    if (isCurrent(dir, model)) {
      console.log(`${model.file}: already in ${dir}`);
      continue;
    }
    const res = await get(model.url);
    if (!res.ok) throw new Error(`${model.url}: HTTP ${String(res.status)}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    // Checked before writing, renamed once written: a model file is never a partial download.
    checkModel(bytes, model);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, model.file);
    writeFileSync(`${path}.partial`, bytes);
    renameSync(`${path}.partial`, path);
    console.log(`${model.file}: ${String(bytes.length)} bytes in ${dir}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  fetchModels().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
