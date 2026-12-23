import { describe, expect, it, vi } from 'vitest';
import { decodeBase64, wasmSource } from './rapierWasmSource';

// 2026-12-13 (N11 weak-machine study): Rapier's WebAssembly as a file of its own in production
// builds, streamed where it is served as such, the inline base64 only where the file cannot be had.

/** The smallest valid WebAssembly module: its magic and version. */
const EMPTY_MODULE = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const BASE64 = Buffer.from(EMPTY_MODULE).toString('base64');

describe('where Rapier’s WebAssembly comes from (rapierWasmSource.ts)', () => {
  it('streams the file when it is served as WebAssembly, never fetching the inline copy', async () => {
    const response = new Response(EMPTY_MODULE, {
      headers: { 'Content-Type': 'application/wasm' },
    });
    const inline = vi.fn(() => Promise.resolve({ default: BASE64 }));
    expect(await wasmSource('/assets/rapier.wasm', inline, () => Promise.resolve(response))).toBe(
      response,
    );
    expect(inline).not.toHaveBeenCalled();
  });

  it('takes the file whole, checked, from a server that names it otherwise', async () => {
    const response = new Response(EMPTY_MODULE, { headers: { 'Content-Type': 'text/plain' } });
    const inline = vi.fn(() => Promise.resolve({ default: BASE64 }));
    const source = await wasmSource('/assets/rapier.wasm', inline, () => Promise.resolve(response));
    expect(source).toEqual(EMPTY_MODULE);
    expect(inline).not.toHaveBeenCalled();
  });

  it('falls back to the inline copy for a page from disk, a missing file or a page instead', async () => {
    const inline = () => Promise.resolve({ default: BASE64 });
    const refused = () => Promise.reject(new TypeError('Failed to fetch'));
    const missing = () => Promise.resolve(new Response('Not found', { status: 404 }));
    const page = () =>
      Promise.resolve(
        new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }),
      );
    for (const fetchFile of [refused, missing, page]) {
      expect(await wasmSource('/assets/rapier.wasm', inline, fetchFile)).toEqual(EMPTY_MODULE);
    }
  });

  it('decodes base64 to bytes', () => {
    expect(decodeBase64(BASE64)).toEqual(EMPTY_MODULE);
    expect(decodeBase64('')).toEqual(new Uint8Array(0));
  });
});
