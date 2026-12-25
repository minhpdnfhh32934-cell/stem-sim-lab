import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

/** The compat package's one script: the bindings with the WebAssembly inlined as base64. */
const RAPIER = /[\\/]@dimforge[\\/]rapier3d-compat[\\/]dist[\\/]rapier\.mjs$/;
/**
 * Its init's `<decoder>.toByteArray("<base64>").buffer`: the WebAssembly (the only string that long),
 * handed to the bindings' init as bytes, which also takes a Response or a promise of either.
 */
const INLINED = /([A-Za-z_$][\w$]*)\.toByteArray\("([A-Za-z0-9+/]{100000,}={0,2})"\)(\.buffer)?/;
/** The base64 again, in a module of its own: only fetched where the file cannot be had. */
export const INLINE_ID = 'virtual:simlab-rapier-inline';
const SOURCE = fileURLToPath(new URL('./rapierWasmSource.ts', import.meta.url)).replaceAll(
  '\\',
  '/',
);

/**
 * The compat script with its init reading the WebAssembly from `fileUrl` (an expression) through
 * wasmSource, and the base64 it held; null when the script is not as expected (the package
 * changed): then it is left as it is, inlined.
 */
export function splitRapier(
  code: string,
  fileUrl: string,
): { code: string; base64: string } | null {
  const found = INLINED.exec(code);
  if (!found || INLINED.exec(code.slice(found.index + found[0].length))) return null;
  const call = `__simlabWasmSource(${fileUrl}, () => import(${JSON.stringify(INLINE_ID)}))`;
  return {
    code:
      `import { wasmSource as __simlabWasmSource } from ${JSON.stringify(SOURCE)};\n` +
      code.slice(0, found.index) +
      call +
      code.slice(found.index + found[0].length),
    base64: found[2] ?? '',
  };
}

/**
 * Production builds only (N11, 2026-12-13): Rapier's WebAssembly as a file of its own beside the
 * scripts (`assets/rapier_wasm3d_bg-<hash>.wasm`), not 4.1 MB of base64 in its chunk (rapierWasmSource.ts).
 * The dev server and the unit tests keep the package as it is.
 * `embedded`: the copy inside SimLab, always served its files by the app (no page opened from disk),
 * leaves out the base64, 4.1 MB nothing there could fetch when the file cannot be (#481): an error
 * instead, and the next world entry tries the file again.
 */
export function rapierWasmFile(embedded = false): Plugin {
  let base64 = '';
  return {
    name: 'simlab:rapier-wasm-file',
    apply: 'build',
    resolveId: (id) => (id === INLINE_ID ? `\0${INLINE_ID}` : null),
    load: (id) => {
      if (id !== `\0${INLINE_ID}`) return null;
      return embedded
        ? `throw new Error("rapier_wasm3d_bg.wasm could not be read");\nexport default '';`
        : `export default ${JSON.stringify(base64)};`;
    },
    transform(code, id) {
      if (!RAPIER.test(id.split('?')[0] ?? '')) return null;
      const probe = INLINED.exec(code);
      if (!probe) {
        this.warn('Rapier: no inlined WebAssembly found; the compat script is kept as it is');
        return null;
      }
      const ref = this.emitFile({
        type: 'asset',
        name: 'rapier_wasm3d_bg.wasm',
        source: Buffer.from(probe[2] ?? '', 'base64'),
      });
      const split = splitRapier(code, `import.meta.ROLLUP_FILE_URL_${ref}`);
      if (!split) {
        this.warn('Rapier: the inlined WebAssembly is not where expected; kept inlined');
        return null;
      }
      base64 = split.base64;
      return { code: split.code, map: null };
    },
  };
}
