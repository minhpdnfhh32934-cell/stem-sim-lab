import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { depthOnlyShadows } from './depthOnlyShadows';

// 2026-12-13 (N11 weak-machine study): three r186 gave each PCF shadow map an RGBA8 colour texture
// nothing reads (64 MB at Medium, 256 MB at High); after three makes a map's framebuffer
// its colour texture is detached and shrunk to a texel (depthOnlyShadows.ts).

const GL = {
  FRAMEBUFFER: 0x8d40,
  COLOR_ATTACHMENT0: 0x8ce0,
  TEXTURE_2D: 0x0de1,
  NONE: 0,
  RGBA8: 0x8058,
  RGBA: 0x1908,
  UNSIGNED_BYTE: 0x1401,
};

/** A stand-in for the WebGL renderer: three's properties, its state cache and the GL calls made. */
function fakeRenderer() {
  const calls: string[] = [];
  const props = new WeakMap<object, Record<string, unknown>>();
  let target: THREE.WebGLRenderTarget | null = null;
  const gl = {
    ...GL,
    framebufferTexture2D: (_t: number, a: number, _tt: number, tex: unknown) =>
      calls.push(`detach ${a === GL.COLOR_ATTACHMENT0 ? 'colour' : a} ${String(tex)}`),
    drawBuffers: (b: number[]) => calls.push(`drawBuffers ${b.join(',')}`),
    texImage2D: (_t: number, _l: number, f: number, w: number, h: number) =>
      calls.push(`texImage2D ${f === GL.RGBA8 ? 'RGBA8' : f} ${w}x${h}`),
  };
  const renderer = {
    calls,
    made: (map: THREE.RenderTarget, framebuffer: object, colour: object) => {
      props.set(map, { __webglFramebuffer: framebuffer });
      props.set(map.texture, { __webglTexture: colour });
    },
    shadowMap: {
      type: THREE.PCFShadowMap as THREE.ShadowMapType,
      render: (_lights: THREE.Light[]) => calls.push('three shadow pass'),
    },
    properties: {
      get: (o: object) => {
        if (!props.has(o)) props.set(o, {});
        return props.get(o);
      },
    },
    getContext: () => gl,
    state: {
      bindFramebuffer: (_t: number, fb: { name?: string } | null) =>
        calls.push(`bind ${fb?.name ?? 'screen'}`),
      bindTexture: (_t: number, tex: { name?: string }) => calls.push(`bindTexture ${tex.name}`),
      unbindTexture: () => calls.push('unbindTexture'),
    },
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
      target = t;
      calls.push(`setRenderTarget ${t ? 'target' : 'screen'}`);
    },
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
  };
  return renderer;
}

/** A key light with its shadow map made (as three makes it on the light's first shadow pass). */
function keyLight(size = 2048) {
  const light = new THREE.SpotLight();
  light.castShadow = true;
  light.shadow.map = new THREE.WebGLRenderTarget(size, size);
  return light;
}

describe('depth-only shadow maps (depthOnlyShadows.ts)', () => {
  it('detaches a new map’s colour texture and shrinks it to a texel, once, after three’s pass', () => {
    const r = fakeRenderer();
    depthOnlyShadows(r as unknown as THREE.WebGLRenderer);
    const light = keyLight();
    r.made(light.shadow.map!, { name: 'fb1' }, { name: 'colour1' });
    r.shadowMap.render([light]);
    expect(r.calls).toEqual([
      'three shadow pass',
      'bind fb1',
      'detach colour null',
      'drawBuffers 0',
      'bindTexture colour1',
      'texImage2D RGBA8 1x1',
      'unbindTexture',
      'setRenderTarget screen', // what three had bound, through three
    ]);
    r.calls.length = 0;
    r.shadowMap.render([light]); // drawn again: nothing more to do
    expect(r.calls).toEqual(['three shadow pass']);
  });

  it('strips the new framebuffer three makes when a map is resized (a preset’s map size)', () => {
    const r = fakeRenderer();
    depthOnlyShadows(r as unknown as THREE.WebGLRenderer);
    const light = keyLight();
    r.made(light.shadow.map!, { name: 'fb1' }, { name: 'colour1' });
    r.shadowMap.render([light]);
    r.made(light.shadow.map!, { name: 'fb2' }, { name: 'colour2' }); // setSize: made anew
    r.calls.length = 0;
    r.shadowMap.render([light]);
    expect(r.calls).toContain('bind fb2');
    expect(r.calls).toContain('bindTexture colour2');
  });

  it('leaves VSM maps (their colour is read), cube maps, lights without a map, and the uninstalled', () => {
    const r = fakeRenderer();
    const uninstall = depthOnlyShadows(r as unknown as THREE.WebGLRenderer);
    const light = keyLight();
    r.made(light.shadow.map!, { name: 'fb1' }, { name: 'colour1' });
    const point = new THREE.PointLight();
    point.shadow.map = new THREE.WebGLCubeRenderTarget(512);
    r.made(point.shadow.map, { name: 'cube' }, { name: 'cubeColour' });
    const unmapped = new THREE.SpotLight();
    r.shadowMap.type = THREE.VSMShadowMap;
    r.shadowMap.render([light]);
    expect(r.calls).toEqual(['three shadow pass']);
    r.shadowMap.type = THREE.PCFShadowMap;
    r.calls.length = 0;
    r.shadowMap.render([point, unmapped]);
    expect(r.calls).toEqual(['three shadow pass']);
    uninstall();
    r.calls.length = 0;
    r.shadowMap.render([light]);
    expect(r.calls).toEqual(['three shadow pass']);
  });

  it('gives back a render target three had bound (a post chain’s), not the screen', () => {
    const r = fakeRenderer();
    depthOnlyShadows(r as unknown as THREE.WebGLRenderer);
    const chain = new THREE.WebGLRenderTarget(64, 64);
    r.setRenderTarget(chain);
    const light = keyLight();
    r.made(light.shadow.map!, { name: 'fb1' }, { name: 'colour1' });
    r.calls.length = 0;
    r.shadowMap.render([light]);
    expect(r.calls.at(-1)).toBe('setRenderTarget target');
    expect(r.getRenderTarget()).toBe(chain);
  });
});
