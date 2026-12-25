import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INLINE_ID, rapierWasmFile, splitRapier } from './rapierWasmPlugin';

// 2026-12-13 (N11 weak-machine study): the build takes Rapier's WebAssembly out of the compat
// package's script (4.1 MB of base64) into a file of its own (rapierWasmPlugin.ts).

const dist = dirname(createRequire(import.meta.url).resolve('@dimforge/rapier3d-compat'));
const base64 = (length: number) => 'A'.repeat(length - 4) + 'AA==';

describe('Rapier’s WebAssembly as a file (rapierWasmPlugin.ts)', () => {
  it('finds the inlined WebAssembly in the installed package: the shipped .wasm, byte for byte', () => {
    const code = readFileSync(join(dist, 'rapier.mjs'), 'utf8');
    const split = splitRapier(code, 'FILE_URL');
    expect(split).not.toBeNull();
    const bytes = Buffer.from(split?.base64 ?? '', 'base64');
    expect([...bytes.subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]); // "\0asm"
    expect(bytes.equals(readFileSync(join(dist, 'rapier_wasm3d_bg.wasm')))).toBe(true);
    expect(split?.code.length).toBeLessThan(code.length / 10); // 4.3 MB → its bindings alone
    expect(split?.code).toContain(`__simlabWasmSource(FILE_URL, () => import("${INLINE_ID}"))`);
    expect(split?.code).not.toContain('.toByteArray("AGFzbQ');
  });

  it('hands the init a promise, not the bytes’ buffer, and imports the source helper', () => {
    const code = `x();function init(){return w({module_or_path:d.toByteArray("${base64(120_000)}").buffer})}`;
    const split = splitRapier(code, 'URL');
    expect(split?.code).toMatch(
      /^import \{ wasmSource as __simlabWasmSource \} from ".*rapierWasmSource\.ts";\n/,
    );
    expect(split?.code).toContain(
      `module_or_path:__simlabWasmSource(URL, () => import("${INLINE_ID}"))})}`,
    );
    expect(split?.base64).toHaveLength(120_000);
  });

  // #481: inside SimLab the game's files always come from the app beside it, never from a page on disk.
  it('leaves the base64 out of the copy inside SimLab: a clear error in its place', () => {
    const code = `d.toByteArray("${base64(120_000)}")`;
    const inlineChunk = (embedded: boolean): string => {
      const plugin = rapierWasmFile(embedded) as unknown as {
        transform(code: string, id: string): unknown;
        load(id: string): string;
        emitFile(): string;
      };
      plugin.emitFile = () => 'ref'; // Rollup's, on the same `this`
      plugin.transform(code, '/node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs');
      return plugin.load(`\0${INLINE_ID}`);
    };
    expect(inlineChunk(false)).toBe(`export default "${base64(120_000)}";`);
    expect(inlineChunk(true)).toMatch(/^throw new Error\("[^"]+"\);\nexport default '';$/);
  });

  it('leaves a script it does not recognise as it is (none, or more than one such string)', () => {
    expect(splitRapier('export const a = 1;', 'URL')).toBeNull();
    const twice = `d.toByteArray("${base64(120_000)}");d.toByteArray("${base64(120_000)}")`;
    expect(splitRapier(twice, 'URL')).toBeNull();
  });
});
