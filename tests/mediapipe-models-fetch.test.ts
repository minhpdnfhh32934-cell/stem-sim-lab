import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEST, MODELS, checkModel, isCurrent } from '../scripts/mediapipe/fetch-models.mjs';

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
