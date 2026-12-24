import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bundleLimits,
  signedMessage,
  signedMessageV2,
} from '../scripts/release/manifest-message.mjs';

// The same literal strings are asserted in Rust (`signed_messages_match_the_release_script`
// in src-tauri/src/webupdate.rs): a signature made by the release script must verify in the app.
const base = {
  webVersion: '0.3.2',
  minNative: '0.3.0',
  sha256: 'ab'.repeat(32),
  size: 1234,
  url: 'https://github.com/minhpdnfhh32934-cell/stem-sim-lab/releases/download/v0.3.2/web-bundle.zip',
};
const SHA = 'ab'.repeat(32);
const URL = base.url;

describe('web-update signed messages (release script ↔ app)', () => {
  it('v1 keeps the pre-0.3.0 format for main and adds the edition for pilot', () => {
    expect(signedMessage({ ...base, edition: 'main' })).toBe(
      `stemsim-web-update\n0.3.2\n0.3.0\n${SHA}\n1234\n${URL}`,
    );
    expect(signedMessage({ ...base, edition: 'pilot' })).toBe(
      `stemsim-web-update\n0.3.2\n0.3.0\n${SHA}\n1234\n${URL}\nedition:pilot`,
    );
  });

  it('v2 always names the edition and the mandatory floor', () => {
    expect(signedMessageV2({ ...base, edition: 'main', minRequired: '0.3.1' })).toBe(
      `stemsim-web-update-v2\n0.3.2\n0.3.0\n${SHA}\n1234\n${URL}\nedition:main\nrequired:0.3.1`,
    );
    expect(signedMessageV2({ ...base, edition: 'pilot', minRequired: '' })).toBe(
      `stemsim-web-update-v2\n0.3.2\n0.3.0\n${SHA}\n1234\n${URL}\nedition:pilot\nrequired:`,
    );
  });
});

// An app refuses a bundle above the limits compiled into it, and only a new installer can raise
// them: 0.12.x stopped at 64 MiB while the published bundle was already 85 MiB.
describe('size limits of a web update (webupdate.rs)', () => {
  const read = (file: string) => readFileSync(resolve(import.meta.dirname, '..', file), 'utf8');

  it('leave room above the last bundle recorded in the release notes', () => {
    const sizes = [
      ...read('release-notes/versions.json').matchAll(/web-bundle\.zip \((\d+) byte\)/g),
    ].map((m) => Number(m[1]));
    expect(sizes).toContain(89_294_478); // v0.12.4
    const { zip, unpacked } = bundleLimits(read('src-tauri/src/webupdate.rs'));
    expect(zip).toBeGreaterThanOrEqual(1.5 * Math.max(...sizes));
    expect(unpacked).toBeGreaterThanOrEqual(2 * zip);
  });

  it('are checked by the release script, so a bundle no app can install fails the release', () => {
    expect(() => bundleLimits('const OTHER: u64 = 1;')).toThrow('MAX_ZIP_BYTES');
    const script = read('scripts/release/web-bundle.mjs');
    expect(script).toContain('bundleLimits(');
    expect(script).toMatch(/zip\.length > limits\.zip/);
    expect(script).toMatch(/unpacked > limits\.unpacked/);
  });
});
