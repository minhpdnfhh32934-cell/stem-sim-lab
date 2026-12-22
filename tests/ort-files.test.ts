import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import copyScript from '../scripts/copy-ort-wasm.mjs?raw';
import viteConfig from '../vite.config.ts?raw';
import { ortPaths } from '@/ai/webGemma';

describe('onnxruntime files shipped with the app', () => {
  it('copies exactly the two files the Gemma worker loads (no unused builds in bundles)', () => {
    const listed = [...copyScript.matchAll(/'(ort-wasm[^']+)'/g)].map((m) => m[1]).sort();
    const used = Object.values(ortPaths())
      .map((url) => url.split('/').pop())
      .sort();
    expect(listed).toEqual(used);
    expect(used).toEqual([
      'ort-wasm-simd-threaded.asyncify.mjs',
      'ort-wasm-simd-threaded.asyncify.wasm',
    ]);
  });

  it('bundles the ONNX Runtime build that leaves its .wasm to public/ort (no 27 MB copy in assets/)', () => {
    const condition = 'onnxruntime-web-use-extern-wasm';
    expect(viteConfig).toContain(`'${condition}'`);
    const ort = JSON.parse(readFileSync('node_modules/onnxruntime-web/package.json', 'utf8')) as {
      exports: Record<string, { import: Record<string, string> }>;
    };
    const entry = ort.exports['./webgpu']?.import[condition];
    expect(entry).toBeDefined();
    // Vite copies every `new URL('<file>', import.meta.url)` it finds into assets/.
    const code = readFileSync(`node_modules/onnxruntime-web/${entry}`, 'utf8');
    expect(code).not.toMatch(/new URL\(\s*["'`][^"'`]+\.wasm["'`]\s*,\s*import\.meta\.url/);
  });
});
