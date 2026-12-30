import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import { mirrorFloor, showMirror, wallMap } from './floorMirror';
import {
  drawSun,
  setRoomShade,
  setRoomShadeStrength,
  shadeMap,
  shadeRoomsOf,
  withoutRoomShade,
} from './roomShade';

const room = (id: string) => RoomDefinitionSchema.parse(rooms.find((r) => r.id === id));

/** The map's four values (0–255) at a place of the floor plan. */
function at(map: NonNullable<ReturnType<typeof shadeMap>>, x: number, z: number) {
  const [x0, z0, w, h] = map.box;
  const i = Math.floor((x - x0) * w * map.width);
  const j = Math.floor((z - z0) * h * map.height);
  const [floor = 0, tall = 0, walls = 0, bounce = 0] = map.data.subarray(
    (j * map.width + i) * 4,
    (j * map.width + i) * 4 + 4,
  );
  return { floor, tall, walls, bounce };
}

/** The map's alpha in a lit room with no pool of light there. */
const LIT = 128;

describe('the soft shade where things meet (#481)', () => {
  const kinematics = room('phys-kinematics');
  const { min, max } = kinematics.bounds;
  const middle = { x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2 };

  it('is deep in a corner, less along a wall, next to none in the middle, none outside', () => {
    const map = shadeMap([kinematics], []);
    if (!map) throw new Error('no map');
    const corner = at(map, min[0] + 0.15, min[2] + 0.15).floor;
    const wall = at(map, min[0] + 0.15, middle.z).floor;
    expect(corner).toBeGreaterThan(wall);
    expect(wall).toBeGreaterThan(60);
    expect(at(map, middle.x, middle.z).floor).toBeLessThan(5);
    expect(at(map, middle.x, middle.z).tall).toBeGreaterThan(0);
    expect(at(map, min[0] - 0.8, middle.z).tall).toBe(0);
  });

  it('a cabinet, turned as it stands, shades the floor round it but not the walls’ own', () => {
    const cabinet = { ...middle, hx: 1, hz: 0.2, yaw: Math.PI / 2 }; // its length along z
    const map = shadeMap([kinematics], [cabinet]);
    if (!map) throw new Error('no map');
    const beside = at(map, middle.x + 0.3, middle.z + 0.8);
    expect(beside.floor).toBeGreaterThan(80);
    expect(beside.walls).toBeLessThan(5);
    expect(at(map, middle.x + 0.8, middle.z).floor).toBeLessThan(30);
  });

  it('throws no light back in a darkroom', () => {
    const dark = shadeMap([{ ...kinematics, dark: true }], []);
    const lit = shadeMap([kinematics], []);
    if (!dark || !lit) throw new Error('no map');
    expect(at(dark, middle.x, middle.z).bounce).toBe(0);
    expect(at(lit, middle.x, middle.z).bounce).toBe(LIT);
  });

  it('lights a pool round an apparatus, fading over a metre, kept in its room', () => {
    const rig = { ...middle, hx: 0.6, hz: 0.3, yaw: 0 };
    const map = shadeMap([kinematics], [], [{ at: rig, room: kinematics }]);
    if (!map) throw new Error('no map');
    const beside = (d: number) => at(map, middle.x + rig.hx + d, middle.z).bounce;
    expect(beside(0.3)).toBe(255);
    expect(beside(1.1)).toBeGreaterThan(LIT);
    expect(beside(1.1)).toBeLessThan(255);
    expect(beside(1.8)).toBe(LIT);
    // At the foot of the west wall: nothing over the wall's middle, and two never add up.
    const wall = { ...rig, x: min[0] + 0.7 };
    const edge = shadeMap(
      [kinematics],
      [],
      [wall, wall].map((f) => ({ at: f, room: kinematics })),
    );
    if (!edge) throw new Error('no map');
    expect(at(edge, min[0] + 0.05, middle.z).bounce).toBe(255);
    expect(at(edge, min[0] - 0.25, middle.z).bounce).toBe(LIT);
    // The dark stays dark.
    const dark = { ...kinematics, dark: true };
    const none = shadeMap([dark], [], [{ at: rig, room: dark }]);
    if (!none) throw new Error('no map');
    expect(at(none, middle.x, middle.z).bounce).toBe(0);
  });

  it('a darkroom keeps its own to the wall, and so does the lit room beside it', () => {
    const all = rooms.map((r) => RoomDefinitionSchema.parse(r));
    const optics = all.find((r) => r.id.startsWith('phys') && r.dark);
    if (!optics) throw new Error('no darkroom');
    const lit = all.filter((r) => r.id.startsWith('phys') && !r.dark);
    const map = shadeMap([optics, ...lit], []);
    if (!map) throw new Error('no map');
    /** As the card reads it: between the four texels round the place. */
    const read = (x: number, z: number) => {
      const near = [-0.05, 0.05].flatMap((dx) => [-0.05, 0.05].map((dz) => [dx, dz] as const));
      return near.map(([dx, dz]) => at(map, x + dx, z + dz).bounce);
    };
    /** Just inside each wall of a room, at its middle. */
    const faces = ({ bounds: { min, max } }: typeof optics) =>
      [
        [min[0] + 0.01, (min[2] + max[2]) / 2],
        [max[0] - 0.01, (min[2] + max[2]) / 2],
        [(min[0] + max[0]) / 2, min[2] + 0.01],
        [(min[0] + max[0]) / 2, max[2] - 0.01],
      ] as const;
    for (const [x, z] of faces(optics)) expect(read(x, z)).toEqual([0, 0, 0, 0]);
    for (const r of lit) {
      for (const [x, z] of faces(r))
        expect(read(x, z), `${r.id} ${x} ${z}`).toEqual([LIT, LIT, LIT, LIT]);
    }
  });

  it('frees each map as the next comes or none is left, and is off for what stands in no room', () => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '',
      fragmentShader: '',
    };
    const renderer = {} as THREE.WebGLRenderer;
    shadeRoomsOf(renderer);
    new THREE.MeshStandardMaterial().onBeforeCompile(shader as never, renderer);
    const strength = () =>
      ['uRoomShade', 'uRoomBounce', 'uRoomPool'].map((name) => shader.uniforms[name]?.value);
    let freed = 0;
    for (let k = 0; k < 2; k++) {
      setRoomShade(shadeMap([kinematics], []));
      (shader.uniforms.tRoomShade?.value as THREE.Texture).addEventListener(
        'dispose',
        () => freed++,
      );
    }
    expect(freed).toBe(1);
    setRoomShade(null);
    expect(freed).toBe(2);
    setRoomShadeStrength(1, 0.9, 0.8);
    withoutRoomShade(() => {
      expect(strength()).toEqual([0, 0, 0]);
    });
    expect(strength()).toEqual([1, 0.9, 0.8]);
    setRoomShadeStrength(0, 0, 0);
  });

  it("follows the sun but in Low's programs, which are other ones", () => {
    const renderer = {} as THREE.WebGLRenderer;
    shadeRoomsOf(renderer);
    const material = new THREE.MeshPhysicalMaterial();
    const program = (sun: boolean) => {
      drawSun(sun);
      const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
      const shader = { uniforms: {}, vertexShader, fragmentShader };
      material.onBeforeCompile(shader as never, renderer);
      return { ...shader, key: material.customProgramCacheKey() };
    };
    const [low, medium] = [program(false), program(true)];
    drawSun(false);
    expect(low.fragmentShader).not.toMatch(/sun/i);
    expect(low.fragmentShader).toContain('irradiance += roomBounce');
    expect(medium.uniforms).toHaveProperty('uSunLight');
    expect(medium.fragmentShader).toContain('roomSun( vRoomAt )');
    expect(medium.key).not.toBe(low.key);
  });

  it('gives a floor the same uniforms whatever its program draws: three.js keeps the last ones', () => {
    const renderer = {} as THREE.WebGLRenderer;
    shadeRoomsOf(renderer);
    const floor = new THREE.MeshStandardMaterial();
    const walls = wallMap(kinematics, [], () => new THREE.Color());
    mirrorFloor(floor, kinematics, walls, [], { value: new THREE.Color() });
    const uniformsOf = (sun: boolean, mirror: boolean) => {
      drawSun(sun);
      showMirror(floor, mirror);
      const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      floor.onBeforeCompile(shader as never, renderer);
      return shader.uniforms;
    };
    const medium = uniformsOf(true, true);
    expect(medium).toHaveProperty('uSunAt');
    expect(medium).toHaveProperty('tMirrorWalls');
    for (const other of [uniformsOf(false, false), uniformsOf(true, false)]) {
      expect(Object.keys(other).sort()).toEqual(Object.keys(medium).sort());
    }
    drawSun(false);
    floor.dispose();
  });

  it('is nothing without a room', () => {
    expect(shadeMap([], [])).toBeNull();
  });
});
