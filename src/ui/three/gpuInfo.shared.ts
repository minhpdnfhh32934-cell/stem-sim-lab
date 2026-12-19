/** GPU renderer classification helpers shared by the UI and workers. */

export type GpuClass = 'software' | 'integrated' | 'discrete' | 'unknown';

const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|basic render|microsoft basic|software/i;
/** Intel Arc discrete cards carry a model number (A770, B580); the Arc iGPU does not. */
const INTEL_DISCRETE = /\barc\b(\(tm\))?\s*(pro\s*)?[ab]\d{3}/i;
/** AMD APUs: "Radeon(TM) Graphics", "Radeon 780M", "Radeon Vega 8 Graphics". */
const AMD_INTEGRATED = /radeon(\(tm\))?\s*(graphics|\d{3}m\b|vega\s*\d+\s*graphics)/i;
const MOBILE_OR_APPLE = /apple|mali|adreno|powervr|videocore/i;
const DISCRETE = /nvidia|geforce|quadro|rtx|gtx|radeon\s*(\(tm\)\s*)?(rx|pro|r9|r7|vii)|firepro/i;

/**
 * Class of a WebGL renderer string (`UNMASKED_RENDERER_WEBGL`, or `RENDERER` when that is
 * hidden), e.g. "ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Laptop GPU …)". Unknown strings are
 * 'unknown' (treated like an integrated GPU).
 */
export function gpuClass(renderer: string | null | undefined): GpuClass {
  const s = (renderer ?? '').trim();
  if (!s) return 'unknown';
  if (SOFTWARE.test(s)) return 'software';
  if (/intel/i.test(s)) return INTEL_DISCRETE.test(s) ? 'discrete' : 'integrated';
  if (AMD_INTEGRATED.test(s)) return 'integrated';
  if (MOBILE_OR_APPLE.test(s)) return 'integrated';
  if (DISCRETE.test(s)) return 'discrete';
  return 'unknown';
}

/** Renderer string of a WebGL context (unmasked when the browser allows it). */
export function rendererString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const unmasked = ext ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as unknown) : null;
  if (typeof unmasked === 'string' && unmasked) return unmasked;
  const plain = gl.getParameter(gl.RENDERER) as unknown;
  return typeof plain === 'string' ? plain : '';
}
