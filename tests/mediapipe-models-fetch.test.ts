import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  DEST,
  MODELS,
  checkModel,
  fetchModels,
  isCurrent,
} from '../scripts/mediapipe/fetch-models.mjs';

function pinOf(bytes: Buffer) {
  return {
    file: 'x.task',
    url: 'https://example.test/x.task',
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
}

/** Runs `body` in a fresh folder that holds an older copy of x.task. */
async function withOldCopy(body: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'mediapipe-'));
  try {
    writeFileSync(join(dir, 'x.task'), 'older pin');
    await body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('pinned MediaPipe models for hand and arm control by webcam', () => {
  it("pins the hand and lite pose models, float16, from Google's model storage only", () => {
    expect(MODELS.map((m) => m.file)).toEqual([
      'hand_landmarker.task',
      'pose_landmarker_lite.task',
    ]);
    for (const m of MODELS) {
      // A numbered version, never "latest": the bytes behind the URL must not change.
      expect(m.url).toMatch(
        new RegExp(
          `^https://storage\\.googleapis\\.com/mediapipe-models/\\w+/\\w+/float16/1/${m.file}$`,
        ),
      );
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(MODELS.map((m) => m.size)).toEqual([7819105, 5777746]);
  });

  it('refuses a model of the wrong size or SHA-256', () => {
    const bytes = Buffer.from('not the model');
    const pin = {
      file: 'x.task',
      url: '',
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    expect(() => {
      checkModel(bytes, pin);
    }).not.toThrow();
    expect(() => {
      checkModel(Buffer.from('not the madel'), pin);
    }).toThrow(/SHA-256/);
    expect(() => {
      checkModel(bytes, MODELS[0]!);
    }).toThrow(/bytes, expected 7819105/);
  });

  it('counts a model as current only with its pinned bytes', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mediapipe-'));
    try {
      const bytes = Buffer.from('model bytes');
      const pin = {
        file: 'x.task',
        url: '',
        size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      };
      expect(isCurrent(dir, pin)).toBe(false);
      writeFileSync(join(dir, 'x.task'), 'model byte');
      expect(isCurrent(dir, pin)).toBe(false);
      writeFileSync(join(dir, 'x.task'), bytes);
      expect(isCurrent(dir, pin)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('writes a verified download under its name, and leaves a current one alone', async () => {
    const bytes = Buffer.from('model bytes');
    await withOldCopy(async (dir) => {
      const get = vi.fn(() => Promise.resolve(new Response(bytes)));
      await fetchModels(dir, [pinOf(bytes)], get);
      expect(readFileSync(join(dir, 'x.task'))).toEqual(bytes);
      expect(readdirSync(dir)).toEqual(['x.task']);
      await fetchModels(dir, [pinOf(bytes)], get);
      expect(get).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps the older copy, and writes nothing, on an HTTP error or a cut download', async () => {
    const bytes = Buffer.from('model bytes');
    await withOldCopy(async (dir) => {
      const failed = () => Promise.resolve(new Response('busy', { status: 503 }));
      await expect(fetchModels(dir, [pinOf(bytes)], failed)).rejects.toThrow(/HTTP 503/);
      const cut = () => Promise.resolve(new Response(bytes.subarray(0, 5)));
      await expect(fetchModels(dir, [pinOf(bytes)], cut)).rejects.toThrow(/5 bytes, expected 11/);
      expect(readFileSync(join(dir, 'x.task'), 'utf8')).toBe('older pin');
      expect(existsSync(join(dir, 'x.task.partial'))).toBe(false);
    });
  });

  it('writes into public/, which git ignores, beside the Apache-2.0 licence that ships with them', () => {
    expect(DEST.replaceAll('\\', '/')).toMatch(/\/public\/mediapipe$/);
    const ignore = readFileSync('.gitignore', 'utf8');
    expect(ignore).toContain('public/mediapipe/*');
    expect(ignore).toContain('!public/mediapipe/LICENSE-MediaPipe.txt');
    // The npm package has no LICENSE file of its own.
    const licence = readFileSync(join(DEST, 'LICENSE-MediaPipe.txt'), 'utf8');
    expect(licence).toContain('Apache License');
    expect(licence).toContain('Version 2.0, January 2004');
    for (const m of MODELS) expect(licence).toContain(m.file);
  });
});
