import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StudioMessage, StudioPixels } from './studio';
import { studioFromPixels } from './studioLight';

/** Two levels of six faces: 2 × 2 and 1 × 1. */
const levels: StudioPixels = [2, 1].map((side) =>
  Array.from({ length: 6 }, (_, face) => new Uint16Array(side * side * 4).fill(face)),
);

class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((e: { data: StudioMessage }) => void) | null = null;
  onerror: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
}
const worker = () => FakeWorker.made[0]!;

let studio: typeof import('./studio');
let gpu: typeof import('./gpuInfo');
beforeEach(async () => {
  vi.resetModules();
  FakeWorker.made = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('OffscreenCanvas', vi.fn());
  studio = await import('./studio');
  gpu = await import('./gpuInfo');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the studio light made off the page’s thread (#481)', () => {
  it('is asked for once, and brings the card’s name with it', async () => {
    const ready = studio.prepareStudio();
    expect(studio.prepareStudio()).toBe(ready);
    expect(FakeWorker.made).toHaveLength(1);
    const renderer = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Laptop GPU, D3D11)';
    worker().onmessage?.({ data: { kind: 'card', renderer, maxTextureSize: 16384 } });
    expect(gpu.detectGpuClass()).toBe('discrete');
    expect(gpu.detectMaxTextureSize()).toBe(16384);
    worker().onmessage?.({ data: { kind: 'light', levels } });
    await ready;
    expect(studio.studioPixels()).toBe(levels);
    expect(worker().terminate).toHaveBeenCalled();
  });

  it('settles without it when no worker may start', async () => {
    vi.stubGlobal(
      'Worker',
      vi.fn(function () {
        throw new DOMException('refused', 'SecurityError');
      }),
    );
    await expect(studio.prepareStudio()).resolves.toBeUndefined();
    expect(studio.studioPixels()).toBeNull();
  });

  it('settles without it when the worker fails or says nothing: the page makes its own', async () => {
    vi.useFakeTimers();
    const ready = studio.prepareStudio();
    vi.advanceTimersByTime(3_000);
    await ready;
    expect(studio.studioPixels()).toBeNull();
    expect(worker().terminate).toHaveBeenCalled();
  });

  it('settles at once where there are no workers', async () => {
    vi.stubGlobal('Worker', undefined);
    await studio.prepareStudio();
    expect(studio.studioPixels()).toBeNull();
  });

  it('fills the target three.js would have made, level by level and face by face', () => {
    const texSubImage2D = vi.fn();
    const texture = {};
    const renderer = {
      initRenderTarget: vi.fn(),
      resetState: vi.fn(),
      properties: { get: () => ({ __webglTexture: texture }) },
      getContext: () => ({ bindTexture: vi.fn(), texSubImage2D, TEXTURE_CUBE_MAP_POSITIVE_X: 100 }),
    } as unknown as THREE.WebGLRenderer;
    const target = studioFromPixels(renderer, levels);
    expect(target.width).toBe(2);
    // What the shaders are built from: the full size and every level, the first one included.
    expect(target.texture.mipmaps).toEqual([
      { width: 2, height: 2 },
      { width: 1, height: 1 },
    ]);
    expect(target.texture.isPMREMTexture).toBe(true);
    expect(texSubImage2D.mock.calls.map(([face, level]) => [level, face - 100] as const)).toEqual(
      [0, 1].flatMap((level) => [0, 1, 2, 3, 4, 5].map((face) => [level, face])),
    );
  });
});
