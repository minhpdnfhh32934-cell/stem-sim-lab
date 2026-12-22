/**
 * What kind of GPU draws the 3D views (pure classification + one cached probe). Only the High
 * tier's post-processing depends on it: an integrated or software GPU never gets heavier than
 * before (the owner's laptop draws the app on its Radeon 780M iGPU). It never changes the
 * quality tier, the benchmark or anything a learner reads — only how much the picture is polished.
 */

import { gpuClass, rendererString, type GpuClass } from './gpuInfo.shared';

export { gpuClass, rendererString } from './gpuInfo.shared';
export type { GpuClass } from './gpuInfo.shared';

/** Development builds only: `stemsim.debug.postfx` = on | off forces the post-processing. */
export const POSTFX_OVERRIDE_KEY = 'stemsim.debug.postfx';

/** The development override in force ('on' | 'off'), or null (always null in production). */
export function postFxOverride(): 'on' | 'off' | null {
  if (!import.meta.env.DEV) return null;
  try {
    const v = localStorage.getItem(POSTFX_OVERRIDE_KEY);
    return v === 'on' || v === 'off' ? v : null;
  } catch {
    // Storage blocked: no override.
    return null;
  }
}

function devOverride(): GpuClass | null {
  // 'on': probe the art pipeline (e.g. under SwiftShader); 'off': the integrated-GPU look.
  const v = postFxOverride();
  return v === 'on' ? 'discrete' : v === 'off' ? 'integrated' : null;
}

interface Probe {
  cls: GpuClass;
  /** The renderer string the class came from ('' when there is none). */
  renderer: string;
  /** WebGL2 texture limit from the same one-time context probe (0 when unavailable). */
  maxTextureSize: number;
}

let cached: Probe | null = null;

/**
 * The GPU the 3D views will use, probed once with the views' own context settings (low-power
 * preference, so a laptop reports the GPU it really draws on). jsdom and browsers without WebGL 2
 * give 'unknown'.
 */
function probe(): Probe {
  const none: Probe = { cls: 'unknown', renderer: '', maxTextureSize: 0 };
  if (typeof document === 'undefined' || typeof navigator === 'undefined') return none;
  // jsdom has no WebGL (and reports every canvas context as "not implemented").
  if (/jsdom/i.test(navigator.userAgent)) return none;
  let gl: WebGL2RenderingContext | null = null;
  try {
    const canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2', { powerPreference: 'low-power' });
    if (!gl) return none;
    const renderer = rendererString(gl);
    const rawMaxTextureSize: unknown = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const maxTextureSize = typeof rawMaxTextureSize === 'number' ? rawMaxTextureSize : 0;
    return { cls: gpuClass(renderer), renderer, maxTextureSize };
  } catch {
    return none;
  } finally {
    try {
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // A failed probe still attempts cleanup, but cleanup failure does not change the result.
    }
  }
}

/** What `studio.worker.ts` read, with the same context settings: the page need not probe. */
export function rememberGpu(renderer: string, maxTextureSize: number): void {
  cached ??= { cls: gpuClass(renderer), renderer, maxTextureSize };
}

/** The GPU class the quality table uses (dev override first, then the cached probe). */
export function detectGpuClass(): GpuClass {
  const forced = devOverride();
  if (forced) return forced;
  cached ??= probe();
  return cached.cls;
}

/** The renderer string of the same cached probe ('' when there is none), for "Thông tin máy". */
export function detectGpuRenderer(): string {
  cached ??= probe();
  return cached.renderer;
}

/** Maximum WebGL2 texture dimension from the cached GPU probe (0 when WebGL2 is unavailable). */
export function detectMaxTextureSize(): number {
  cached ??= probe();
  return cached.maxTextureSize;
}

/** For tests: forget the cached probe. */
export function resetGpuClassCache(): void {
  cached = null;
}
