import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';

const gpu = vi.hoisted(() => ({ renderer: 'NVIDIA GeForce RTX 5060', maxTextureSize: 8192 }));

vi.mock('@/ui/three/gpuInfo', () => ({
  detectGpuRenderer: () => gpu.renderer,
  detectMaxTextureSize: () => gpu.maxTextureSize,
}));

import { usePlace } from './place';

describe('usePlace request identity', () => {
  afterEach(() => {
    usePerfStore.setState({ preference: 'medium', degraded: false });
    vi.restoreAllMocks();
  });

  it('does not return a disposed High place when High → Medium → High starts another load', async () => {
    const closed: ReturnType<typeof vi.fn>[] = [];
    let bitmapLoads = 0;
    let deferMediumSky = false;
    let resolveMediumSky: (() => void) | undefined;
    let resolveSecondBitmap: ((bitmap: ImageBitmap) => void) | undefined;
    vi.spyOn(THREE.ImageBitmapLoader.prototype, 'loadAsync').mockImplementation(() => {
      bitmapLoads++;
      const close = vi.fn();
      closed.push(close);
      const bitmap = { close } as unknown as ImageBitmap;
      if (bitmapLoads === 1) return Promise.resolve(bitmap);
      return new Promise<ImageBitmap>((resolve) => {
        resolveSecondBitmap = resolve;
      });
    });
    vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation((path) => {
      if (deferMediumSky && path.endsWith('/sky.webp'))
        return new Promise<THREE.Texture<HTMLImageElement>>((resolve) => {
          resolveMediumSky = () => {
            resolve(new THREE.Texture(document.createElement('img')));
          };
        });
      return Promise.resolve(new THREE.Texture());
    });
    vi.spyOn(HDRLoader.prototype, 'loadAsync').mockImplementation(() =>
      Promise.resolve(new THREE.DataTexture(new Uint8Array(4), 1, 1)),
    );

    usePerfStore.setState({ preference: 'high', degraded: false });
    const { result, unmount } = renderHook(() => usePlace('field'));
    await waitFor(() => {
      expect(result.current?.skyResolution).toBe('8k');
    });
    const firstPlace = result.current;

    deferMediumSky = true;
    act(() => {
      usePerfStore.setState({ preference: 'medium' });
    });
    expect(result.current).toBeUndefined();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(closed[0]).toHaveBeenCalledTimes(1);

    act(() => {
      usePerfStore.setState({ preference: 'high' });
    });
    expect(result.current).toBeUndefined();
    expect(bitmapLoads).toBe(2);
    expect(result.current).not.toBe(firstPlace);

    await act(async () => {
      resolveSecondBitmap?.({ close: vi.fn() } as unknown as ImageBitmap);
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(result.current?.skyResolution).toBe('8k');
    });
    expect(result.current).not.toBe(firstPlace);

    await act(async () => {
      resolveMediumSky?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    unmount();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  });
});
