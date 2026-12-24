/**
 * Where Rapier's WebAssembly comes from in a production build (N11, 2026-12-13; rapierWasmPlugin.ts,
 * docs/phase-n11-perf.md). The build takes it out of the compat package's script, where it is 4.1 MB
 * of base64 decoded at every world entry, into a file of its own (3.0 MB, compiled while it
 * downloads). Here: that file — streamed where the server names it `application/wasm` (Vite's dev
 * and preview servers, the desktop app's), whole otherwise once checked — or, where it cannot be
 * had (a page opened from disk, a server answering with something else), the base64 after all, in a
 * chunk of its own fetched only then (inside SimLab an error: rapierWasmPlugin.ts `embedded`).
 */
export async function wasmSource(
  url: string,
  inline: () => Promise<{ default: string }>,
  fetchFile: (url: string) => Promise<Response> = (u) => fetch(u),
): Promise<Response | Uint8Array> {
  try {
    const response = await fetchFile(url);
    if (response.ok) {
      const type = response.headers.get('Content-Type')?.split(';')[0]?.trim();
      if (type === 'application/wasm') return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (WebAssembly.validate(bytes)) return bytes;
    }
  } catch {
    // unreachable from here: the inline copy
  }
  const { default: base64 } = await inline();
  return decodeBase64(base64);
}

/** Bytes from base64 text. */
export function decodeBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
