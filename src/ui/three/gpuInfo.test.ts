import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  POSTFX_OVERRIDE_KEY,
  detectGpuClass,
  detectGpuRenderer,
  detectMaxTextureSize,
  gpuClass,
  resetGpuClassCache,
  type GpuClass,
} from './gpuInfo';
import { knownDiscrete } from './gpuInfo.shared';
import { shouldUse8kSky } from '@/physics/view3d/place';

describe('gpuClass', () => {
  const cases: [string, GpuClass][] = [
    // Software rasterisers (CI, remote desktops, the E2E runs).
    [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'software',
    ],
    ['llvmpipe (LLVM 15.0.7, 256 bits)', 'software'],
    [
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'software',
    ],
    // Integrated GPUs: Intel, AMD APUs (the owner's Radeon 780M), Apple, phones.
    [
      'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'integrated',
    ],
    [
      'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'integrated',
    ],
    [
      'ANGLE (Intel, Intel(R) Arc(TM) Graphics (0x00007D55) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'integrated',
    ],
    [
      'ANGLE (AMD, AMD Radeon(TM) 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'integrated',
    ],
    [
      'ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001681) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'integrated',
    ],
    ['AMD Radeon 760M', 'integrated'],
    ['Apple GPU', 'integrated'],
    ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)', 'integrated'],
    ['Mali-G78', 'integrated'],
    // Discrete GPUs.
    [
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Laptop GPU (0x00002D19) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'discrete',
    ],
    ['ANGLE (AMD, AMD Radeon RX 7800 XT (0x0000747E) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete'],
    [
      'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'discrete',
    ],
    ['NVIDIA Quadro P2000/PCIe/SSE2', 'discrete'],
    // Hidden or unknown: treated like an integrated GPU by the quality table.
    ['WebKit WebGL', 'unknown'],
    ['', 'unknown'],
  ];
  for (const [s, want] of cases) {
    it(`${want}: ${s || '(empty)'}`, () => {
      expect(gpuClass(s)).toBe(want);
    });
  }
  it('null and undefined are unknown', () => {
    expect(gpuClass(null)).toBe('unknown');
    expect(gpuClass(undefined)).toBe('unknown');
  });
});

describe('knownDiscrete', () => {
  it.each([
    'ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Laptop GPU (0x00002D19) Direct3D11)',
    'NVIDIA GeForce GTX 1060 6GB/PCIe/SSE2',
    'NVIDIA GeForce RTX 4090',
    'NVIDIA GeForce GTX 1080 Ti',
    'NVIDIA RTX A2000 12GB',
    'NVIDIA RTX 4000 Ada Generation',
    'NVIDIA Quadro P2000/PCIe/SSE2',
    'NVIDIA Quadro RTX 5000',
    'ANGLE (AMD, AMD Radeon(TM) RX 7800 XT (0x0000747E) Direct3D11)',
    'AMD Radeon RX 5700 XT',
    'AMD Radeon RX 6600M',
    'AMD Radeon RX 7900S',
    'AMD Radeon RX 7600M XT',
    'AMD Radeon RX 9070 XT',
    'AMD Radeon Pro W6800',
    'AMD Radeon Pro WX 9100',
    'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11)',
    'Intel Arc A370M',
    'Intel Arc A530M',
    'Intel Arc B570 Graphics',
    'Intel Arc B580',
  ])('accepts named discrete model: %s', (renderer) => {
    expect(knownDiscrete(renderer)).toBe(true);
  });

  it.each([
    '',
    'NVIDIA',
    'ANGLE (NVIDIA, Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (WebKit, WebGL)',
    'WebKit WebGL',
    'SwiftShader',
    'ANGLE (Google, Vulkan 1.3 (SwiftShader Device), NVIDIA GeForce RTX 5060)',
    'AMD Radeon RX Vega 11',
    'AMD Radeon R7 Graphics',
    'AMD Radeon(TM) 780M Graphics',
    'AMD Radeon 760M',
    'AMD Radeon Graphics',
    'AMD Radeon RX 480',
    'AMD Radeon Pro Graphics',
    'Intel(R) Arc(TM) Graphics',
    'Intel(R) Arc(TM) B390 Graphics',
    'Intel Arc 140V',
    'Intel UHD Graphics 770',
    'Intel Arc B380',
    'NVIDIA GeForce RTX',
    // Motherboard GPUs (integrated) carry a bare GeForce number; so do some old discrete ones,
    // which stay on the CPU too.
    'NVIDIA GeForce 8200',
    'NVIDIA GeForce 8300',
    'NVIDIA GeForce 9300',
    'NVIDIA GeForce 9400',
    'NVIDIA GeForce 7025 / nForce 630a',
    'NVIDIA GeForce 6150SE nForce 430',
    'ANGLE (NVIDIA, NVIDIA GeForce 9400 Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'NVIDIA GeForce GT 1030',
  ])('rejects unknown, integrated or masked renderer: %s', (renderer) => {
    expect(knownDiscrete(renderer)).toBe(false);
  });

  it('rejects null and undefined', () => {
    expect(knownDiscrete(null)).toBe(false);
    expect(knownDiscrete(undefined)).toBe(false);
  });
});

describe('detectGpuClass', () => {
  afterEach(() => {
    resetGpuClassCache();
    vi.unstubAllGlobals();
  });

  it('jsdom has no WebGL: unknown, without touching a canvas', () => {
    expect(detectGpuClass()).toBe('unknown');
  });

  it('the development override forces the post-processing on or off', () => {
    localStorage.setItem(POSTFX_OVERRIDE_KEY, 'on');
    expect(detectGpuClass()).toBe('discrete');
    localStorage.setItem(POSTFX_OVERRIDE_KEY, 'off');
    expect(detectGpuClass()).toBe('integrated');
    localStorage.setItem(POSTFX_OVERRIDE_KEY, 'something else');
    expect(detectGpuClass()).toBe('unknown');
  });

  it('reads the texture limit from the same cached WebGL2 probe', () => {
    const loseContext = vi.fn();
    const getParameter = vi.fn((parameter: number) =>
      parameter === 0x0d33 ? 16384 : 'NVIDIA GeForce RTX 4090',
    );
    const gl = {
      MAX_TEXTURE_SIZE: 0x0d33,
      RENDERER: 0x1f01,
      getExtension: vi.fn((name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext } : null,
      ),
      getParameter,
    } as unknown as WebGL2RenderingContext;
    const getContext = vi.fn(() => gl);
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
    vi.stubGlobal('document', { createElement: () => ({ getContext }) });

    expect(detectGpuClass()).toBe('discrete');
    expect(detectMaxTextureSize()).toBe(16384);
    expect(detectMaxTextureSize()).toBe(16384);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getParameter).toHaveBeenCalledWith(gl.MAX_TEXTURE_SIZE);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('releases the probe context in finally when a parameter query throws', () => {
    const loseContext = vi.fn();
    const gl = {
      MAX_TEXTURE_SIZE: 0x0d33,
      RENDERER: 0x1f01,
      getExtension: vi.fn((name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext } : null,
      ),
      getParameter: vi.fn((parameter: number) => {
        if (parameter === 0x0d33) throw new Error('parameter unavailable');
        return 'SwiftShader';
      }),
    } as unknown as WebGL2RenderingContext;
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => gl }) });

    expect(detectGpuClass()).toBe('unknown');
    expect(detectMaxTextureSize()).toBe(0);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('does not let the post-processing dev override qualify an integrated or software renderer for 8K', () => {
    const loseContext = vi.fn();
    const gl = {
      MAX_TEXTURE_SIZE: 0x0d33,
      RENDERER: 0x1f01,
      getExtension: vi.fn((name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext } : null,
      ),
      getParameter: vi.fn((parameter: number) =>
        parameter === 0x0d33 ? 16384 : 'ANGLE (Google, SwiftShader Device)',
      ),
    } as unknown as WebGL2RenderingContext;
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0' });
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => gl }) });
    localStorage.setItem(POSTFX_OVERRIDE_KEY, 'on');

    expect(detectGpuClass()).toBe('discrete');
    expect(detectGpuRenderer()).toContain('SwiftShader');
    expect(shouldUse8kSky('high', detectGpuRenderer(), 16384)).toBe(false);
  });
});
