/** GPU renderer classification helpers shared by the UI and workers. */

export type GpuClass = 'software' | 'integrated' | 'discrete' | 'unknown';

const SOFTWARE = /swiftshader|llvmpipe|softpipe|lavapipe|basic render|microsoft basic|software/i;
/** Intel Arc discrete cards carry a model number (A770, B580); the Arc iGPU does not. */
const INTEL_DISCRETE = /\barc\b(\(tm\))?\s*(pro\s*)?[ab]\d{3}/i;
/** AMD APUs: "Radeon(TM) Graphics", "Radeon 780M", "Radeon Vega 8 Graphics". */
const AMD_INTEGRATED = /radeon(\(tm\))?\s*(graphics|\d{3}m\b|vega\s*\d+\s*graphics)/i;
const MOBILE_OR_APPLE = /apple|mali|adreno|powervr|videocore/i;
const DISCRETE = /nvidia|geforce|quadro|rtx|gtx|radeon\s*(\(tm\)\s*)?(rx|pro|r9|r7|vii)|firepro/i;
const NAMED_NVIDIA_DISCRETE =
  /\bnvidia\b(?=.*\b(?:geforce\s+(?:(?:rtx|gtx)\s*)?\d{3,4}|(?:rtx|gtx)\s*(?:a\d{3,4}|\d{3,4})|quadro\s+(?:rtx\s*)?[a-z]?\d{3,4})\b)/i;
const NAMED_AMD_DISCRETE =
  /\bamd\b(?=.*\bradeon(?:\s*\(tm\))?(?:\s+rx\s+[5-9]\d{3}(?:[ms])?|\s+pro\s+wx?\s*\d{3,4})\b)/i;
const NAMED_INTEL_ARC_DISCRETE =
  /\bintel\b(?=.*\barc(?:\s*\(tm\))?\s+(?:a(?:310|350|370|380|530|550|570|580|730|750|770)m?|b(?:570|580))\b)/i;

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

/**
 * Strict positive identification for the hand worker's GPU delegate. Unlike `gpuClass`, this
 * accepts only renderer strings naming a model in a supported discrete-card family.
 */
export function knownDiscrete(renderer: string | null | undefined): boolean {
  const s = (renderer ?? '').trim();
  if (!s || SOFTWARE.test(s)) return false;
  return (
    NAMED_NVIDIA_DISCRETE.test(s) || NAMED_AMD_DISCRETE.test(s) || NAMED_INTEL_ARC_DISCRETE.test(s)
  );
}

/** Renderer string of a WebGL context (unmasked when the browser allows it). */
export function rendererString(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const unmasked = ext ? (gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) as unknown) : null;
  if (typeof unmasked === 'string' && unmasked) return unmasked;
  const plain = gl.getParameter(gl.RENDERER) as unknown;
  return typeof plain === 'string' ? plain : '';
}
