import * as THREE from 'three';

/** City loads going on now, and whether three's cache was on before the first of them. */
let open = 0;
let wasOn = false;

/**
 * Runs `load` with three's loader cache on, so a file several of the city's models name is fetched
 * once: each model's loader fetched its pictures itself, at the same moment, and the street's decals
 * (1.06 MB) came twice, the brick's normal map three times (N11 study, 2026-12-13). After the last
 * load going on, the cache is turned off and emptied again if it was off: what was loaded is kept
 * by whoever loaded it, never by the cache.
 */
export async function withSharedFetches<T>(load: () => Promise<T>): Promise<T> {
  if (open++ === 0) {
    wasOn = THREE.Cache.enabled;
    THREE.Cache.enabled = true;
  }
  try {
    return await load();
  } finally {
    if (--open === 0 && !wasOn) {
      THREE.Cache.enabled = false;
      THREE.Cache.clear();
    }
  }
}
