import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Eyes, StationLight } from './roomMood';
import { shadeRoomsOf } from './roomShade';
import { DARK_EXPOSURE, EXPOSURE } from './shellLook';

const DT = 1 / 60;
/** `step` called for `s` seconds; its last answer. */
function after<T>(s: number, step: () => T): T {
  let last = step();
  for (let k = 1; k < Math.round(s / DT); k++) last = step();
  return last;
}

describe('eyes that get used to the dark', () => {
  it('open slowly in a dark room and close fast in a lit one', () => {
    const eyes = new Eyes(false);
    expect(eyes.update(DT, false)).toBe(EXPOSURE);
    const half = after(0.8, () => eyes.update(DT, true));
    expect(half).toBeGreaterThan(EXPOSURE + 0.1);
    expect(half).toBeLessThan(DARK_EXPOSURE - 0.1);
    expect(after(0.9, () => eyes.update(DT, true))).toBeCloseTo(DARK_EXPOSURE);
    expect(after(0.65, () => eyes.update(DT, false))).toBeCloseTo(EXPOSURE);
  });

  it('start used to the room they open in, and step with less motion asked for', () => {
    expect(new Eyes(false).update(DT, true)).toBe(DARK_EXPOSURE);
    const still = new Eyes(true);
    still.update(DT, false);
    expect(still.update(DT, true)).toBe(DARK_EXPOSURE);
  });
});

describe('the light over the station in use', () => {
  const shader = {
    uniforms: {} as Record<string, { value: THREE.Vector3 }>,
    vertexShader: '',
    fragmentShader: '',
  };
  const renderer = {} as THREE.WebGLRenderer;
  shadeRoomsOf(renderer);
  new THREE.MeshStandardMaterial().onBeforeCompile(shader as never, renderer);
  const use = () => shader.uniforms.uRoomUse?.value ?? new THREE.Vector3();
  const none = { x: 0, z: 0, ageS: Infinity };
  const here = { x: 3, z: 4, distance: 1 };

  it('brightens near it, and fades before another one does', () => {
    const light = new StationLight(false);
    after(0.7, () => light.update(DT, { station: here, run: none }));
    expect(use().toArray()).toEqual([3, 4, 0.25]);
    const other = { x: 9, z: 4, distance: 1 };
    after(0.3, () => light.update(DT, { station: other, run: none }));
    expect(use().x).toBe(3);
    expect(use().z).toBeLessThan(0.15);
    after(1, () => light.update(DT, { station: other, run: none }));
    expect(use().toArray()).toEqual([9, 4, 0.25]);
    after(0.7, () => light.update(DT, { station: { ...other, distance: 3 }, run: none }));
    expect(use().z).toBe(0);
  });

  it('swells once after a run there, never with less motion asked for', () => {
    const run = { x: 3, z: 4, ageS: 0.7 };
    const light = new StationLight(false);
    light.update(DT, { station: null, run });
    expect(use().z).toBeCloseTo(0.35);
    light.update(DT, { station: null, run: { ...run, ageS: 1.5 } });
    expect(use().z).toBe(0);
    new StationLight(true).update(DT, { station: here, run });
    expect(use().toArray()).toEqual([3, 4, 0.25]);
  });
});
