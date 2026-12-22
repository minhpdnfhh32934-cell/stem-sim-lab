import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { withSharedFetches } from './sharedFetches';

// 2026-12-13 (N11 weak-machine study): the city's models fetched the pictures they share once each
// (the street decals' 1.06 MB twice); three's loader cache is on while they load, off again after.
describe('the city’s shared fetches (sharedFetches.ts)', () => {
  afterEach(() => {
    THREE.Cache.enabled = false;
    THREE.Cache.clear();
  });

  it('turns three’s cache on while the city loads, then off and empty, as it was', async () => {
    expect(THREE.Cache.enabled).toBe(false);
    const seen = await withSharedFetches(() => {
      THREE.Cache.add('hub-city/T_Street_Decals.png', 'picture');
      return Promise.resolve(THREE.Cache.enabled);
    });
    expect(seen).toBe(true);
    expect(THREE.Cache.enabled).toBe(false);
    expect(THREE.Cache.get('hub-city/T_Street_Decals.png')).toBeUndefined();
  });

  it('keeps it on until the last of two loads ends, and after a failed one too', async () => {
    let finishFirst = () => {};
    const first = withSharedFetches(() => new Promise<void>((done) => (finishFirst = done)));
    await expect(withSharedFetches(() => Promise.reject(new Error('404')))).rejects.toThrow('404');
    expect(THREE.Cache.enabled).toBe(true); // the first still loading
    finishFirst();
    await first;
    expect(THREE.Cache.enabled).toBe(false);
  });

  it('leaves a cache the game turned on itself as it is', async () => {
    THREE.Cache.enabled = true;
    THREE.Cache.add('kept', 'value');
    await withSharedFetches(() => Promise.resolve());
    expect(THREE.Cache.enabled).toBe(true);
    expect(THREE.Cache.get('kept')).toBe('value');
  });
});
