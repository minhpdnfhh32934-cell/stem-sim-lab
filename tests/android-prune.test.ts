import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ANDROID_PRUNE, matches, prune } from '../scripts/android/prune-dist.mjs';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fakeDist(files: string[]): string {
  const dist = mkdtempSync(join(tmpdir(), 'prune-dist-'));
  made.push(dist);
  for (const file of files) {
    mkdirSync(join(dist, file, '..'), { recursive: true });
    writeFileSync(join(dist, file), '');
  }
  return dist;
}

describe('the Android APK leaves out what the phone does not use (#402)', () => {
  it('removes a folder, a file and a hashed name, and nothing else', () => {
    const dist = fakeDist([
      'index.html',
      'game/index.html',
      'game/video/trailer.mp4',
      'assets/run-AbC12.wasm',
      'assets/support-M_ujOium.js',
    ]);
    const removed = prune(dist, ['game/video', 'assets/run-*.wasm']);
    expect(removed).toHaveLength(2);
    expect(existsSync(join(dist, 'game/video'))).toBe(false);
    expect(readdirSync(join(dist, 'assets'))).toEqual(['support-M_ujOium.js']);
    expect(existsSync(join(dist, 'game/index.html'))).toBe(true);
  });

  it('fails, removing nothing, when a pattern matches nothing (a renamed file)', () => {
    const dist = fakeDist(['game/video/trailer.mp4']);
    expect(() => prune(dist, ['game/video', 'ort'])).toThrow(/ort/);
    expect(existsSync(join(dist, 'game/video/trailer.mp4'))).toBe(true);
    expect(matches(dist, 'assets/x-*.wasm')).toEqual([]);
  });

  it("removes Vite's ORT copy when present and builds without it (PR 5b drops it)", () => {
    const built = [
      'game/video/trailer.mp4',
      'ort/ort-wasm-simd-threaded.asyncify.wasm',
      'mediapipe/LICENSE-MediaPipe.txt',
    ];
    const withCopy = fakeDist([...built, 'assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm']);
    expect(prune(withCopy)).toHaveLength(4);
    expect(readdirSync(join(withCopy, 'assets'))).toEqual([]);
    expect(prune(fakeDist(built))).toHaveLength(3);
  });

  it('removes the MediaPipe models, their licence and the wasm (no webcam control on Android)', () => {
    const dist = fakeDist([
      'game/video/trailer.mp4',
      'ort/ort-wasm-simd-threaded.asyncify.wasm',
      'mediapipe/LICENSE-MediaPipe.txt',
      'mediapipe/hand_landmarker.task',
      'mediapipe/pose_landmarker_lite.task',
      'assets/vision_wasm_internal-B1x2.wasm',
      'assets/vision_wasm_internal-C3y4.js',
      'assets/vision_wasm_module_internal-D5z6.wasm',
      'assets/app-E7w8.js',
    ]);
    expect(prune(dist)).toHaveLength(6);
    expect(existsSync(join(dist, 'mediapipe'))).toBe(false);
    expect(readdirSync(join(dist, 'assets'))).toEqual(['app-E7w8.js']);
  });

  // A hashed name exists only after a build, which another PR can change unseen: only if present.
  it('requires only paths whose sources exist', () => {
    for (const pattern of ANDROID_PRUNE) {
      expect(existsSync(join('public', pattern)), pattern).toBe(true);
    }
  });
});
