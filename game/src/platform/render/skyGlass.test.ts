import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DAY_S } from '../../world/clock';
import { SkyGlass } from './skyGlass';

/** The sky's program as three.js would build it, and its uniforms. */
function compiled(sky: SkyGlass) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.basic;
  const shader = {
    uniforms: {} as Record<string, { value: THREE.Color & THREE.Vector3 }>,
    vertexShader,
    fragmentShader,
  };
  sky.material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
  const value = (name: string) => {
    const uniform = shader.uniforms[name];
    if (!uniform) throw new Error(name);
    return uniform.value;
  };
  return { ...shader, value };
}
const at = (hour: number) => (hour / 24) * DAY_S;
const bright = ({ r, g, b }: THREE.Color) => r + g + b;

describe('the sky through the windows', () => {
  it('finds every place of three.js’s program it hooks into, once', () => {
    const { vertexShader, fragmentShader } = compiled(new SkyGlass(false));
    expect(vertexShader.match(/vSkyAt/g)).toHaveLength(2);
    expect(fragmentShader.match(/diffuseColor\.rgb = outside\(\);/g)).toHaveLength(1);
    expect(fragmentShader).toContain('vec3 outside()');
    // Toned and written in the screen's colours like all else in the picture.
    expect(fragmentShader).toContain('#include <tonemapping_fragment>');
    expect(fragmentShader).toContain('#include <colorspace_fragment>');
    // Its grain is laid on the screen's own steps, after that.
    expect(fragmentShader.indexOf('float grain')).toBeGreaterThan(
      fragmentShader.indexOf('#include <colorspace_fragment>'),
    );
  });

  it('is blue at noon, warm low down at dusk, dark by night', () => {
    const sky = new SkyGlass(false);
    const { value } = compiled(sky);
    const low = value('uSkyLow') as THREE.Color;
    const high = value('uSkyHigh') as THREE.Color;
    sky.update(at(12), 0);
    expect(high.b).toBeGreaterThan(2 * high.r);
    const noon = bright(high);
    sky.update(at(18), 0);
    expect(low.r).toBeGreaterThan(low.b);
    sky.update(at(0), 0);
    expect(bright(high)).toBeLessThan(noon / 5);
    expect(value('uSkyHour').x).toBeLessThan(0.05);
  });

  it('its clouds drift, and stand with less motion asked for', () => {
    for (const still of [false, true]) {
      const sky = new SkyGlass(still);
      const { value } = compiled(sky);
      const before = value('uSkyHour').z;
      sky.update(at(12), 10);
      expect(value('uSkyHour').z - before).toBeCloseTo(still ? 0 : 0.04);
    }
  });
});
