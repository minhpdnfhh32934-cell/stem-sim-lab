// Removes from dist/ what the Android APK leaves out (#402, user decisions 09/12/2026). Runs after
// `npm run build` in the Android build only (src-tauri/tauri.android.conf.json); the desktop build
// rebuilds dist/ from scratch, so it never sees this. A pattern that matches nothing fails the
// build: a renamed file must not slip into the APK unnoticed. A `*` stands for any part of one
// file name (hashed names); everything else is a path under dist/, file or folder.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ANDROID_PRUNE = [
  // The SimLab 3D trailer (59 MB, two thirds of the APK): the game hides its button there.
  'game/video',
  // ONNX Runtime, which only Gemma and the MMS voice use: neither runs on a phone (#402).
  'ort',
  // Hand and arm control by webcam is not on Android (user decision 14/12/2026): its models
  // (fetched in desktop builds only) and their licence.
  'mediapipe',
];

// Removed when present, never a failure when absent: Vite's own copy of the same runtime, which
// step 38 of #402 (PR 5b) stops emitting in every build. The APK check in android.yml still fails
// on any `/assets/ort-wasm` file that reaches the APK, renamed or not.
// The MediaPipe wasm runtime Vite emits for `?url` imports, once the hand recogniser imports it.
export const ANDROID_PRUNE_IF_PRESENT = [
  'assets/ort-wasm-simd-threaded.asyncify-*.wasm',
  'assets/vision_wasm_*',
];

/** What `pattern` names under `dist`, as full paths (none when nothing matches). */
export function matches(dist, pattern) {
  const dir = join(dist, dirname(pattern));
  const name = basename(pattern);
  if (!name.includes('*')) return existsSync(join(dir, name)) ? [join(dir, name)] : [];
  if (!existsSync(dir)) return [];
  const escaped = name.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`^${escaped.join('.*')}$`);
  return readdirSync(dir)
    .filter((file) => re.test(file))
    .map((file) => join(dir, file));
}

/** Removes every match; throws, removing nothing, when a pattern of `patterns` matches nothing. */
export function prune(dist, patterns = ANDROID_PRUNE, ifPresent = ANDROID_PRUNE_IF_PRESENT) {
  const found = patterns.map((pattern) => ({ pattern, paths: matches(dist, pattern) }));
  const missing = found.filter((f) => f.paths.length === 0).map((f) => f.pattern);
  if (missing.length > 0) {
    throw new Error(`[prune-dist] nothing in ${dist} matches: ${missing.join(', ')}`);
  }
  const optional = ifPresent.flatMap((pattern) => matches(dist, pattern));
  const removed = [...found.flatMap((f) => f.paths), ...optional];
  for (const path of removed) rmSync(path, { recursive: true });
  return removed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
  try {
    const removed = prune(dist);
    console.log(`[prune-dist] removed ${removed.length} path(s) from ${dist} for Android`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
