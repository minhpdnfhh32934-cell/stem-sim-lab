// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { findDevPages } from '../../scripts/ci/check-dev-pages.mjs';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'simlab-dist-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

it('finds the recording page or its route anywhere in a build', () => {
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<html></html>');
  expect(findDevPages(dir)).toEqual([]);
  writeFileSync(join(dir, 'assets', 'a.js'), 'x("simlab-gesture-recorder")');
  writeFileSync(join(dir, 'assets', 'b.js'), 'fetch("/__simlab/gestures")');
  expect(findDevPages(dir)).toHaveLength(2);
});

it("finds the game's heavy picture folders, not its ordinary ones", () => {
  for (const name of ['assets', 'ultra', 'max', 'models']) {
    mkdirSync(join(dir, 'game', name), { recursive: true });
    writeFileSync(join(dir, 'game', name, 'a.bin'), 'x');
  }
  expect(findDevPages(dir)).toHaveLength(3);
});

it('does not pass on an empty build', () => {
  expect(() => findDevPages(dir)).toThrow();
});
