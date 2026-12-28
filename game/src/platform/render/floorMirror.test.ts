import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import rooms from '../../content/rooms.json';
import { RoomDefinitionSchema } from '../../world/definitions';
import type { DressPart } from './dress';
import { painted } from './dress/paint';
import { addFloorMirror, mirrorFloor, showMirror, wallMap } from './floorMirror';

const room = RoomDefinitionSchema.parse(rooms.find((r) => r.id === 'phys-kinematics'));
const { min, max } = room.bounds;
const wide = max[0] - min[0];
const tall = max[1] - min[1];
/** A sheet over the whole north wall (its left half, if `half`), facing into the room. */
const sheet = (half: boolean) => {
  const w = half ? wide / 2 : wide;
  return new THREE.PlaneGeometry(w, tall).translate(min[0] + w / 2, tall / 2, min[2] + 0.01);
};
/** A texel of the map: wall 0–3 (north, south, west, east), along and up it as shares. */
const at = (map: Uint8Array, wall: number, along: number, up: number) => {
  const i = ((wall * 16 + Math.floor(up * 16)) * 64 + Math.floor(along * 64)) * 4;
  return [...map.subarray(i, i + 4)];
};
const grey = () => new THREE.Color('#808080');
const hex = (color: string) => {
  const c = new THREE.Color(color).convertLinearToSRGB();
  return [c.r, c.g, c.b].map((v) => Math.round(255 * v));
};

describe("the floor's sheen", () => {
  it('reads what hangs on each wall off the dressing, bare wall and doors where there is none', () => {
    const dress: DressPart[] = [
      { finish: 'paint', geometry: painted(sheet(false), '#366879') },
      { finish: 'outside-sky', geometry: sheet(true) },
    ];
    const map = wallMap(room, dress, grey);
    // Behind the window's half: its share of sky; the other half as painted.
    expect(at(map, 0, 0.25, 0.5)[3]).toBe(255);
    expect(at(map, 0, 0.75, 0.5)[3]).toBe(0);
    const field = hex('#366879');
    at(map, 0, 0.75, 0.5)
      .slice(0, 3)
      .forEach((v, i) => expect(Math.abs(v - (field[i] ?? 0))).toBeLessThan(3));
    // The west wall has nothing on it.
    expect(at(map, 2, 0.5, 0.5)).toEqual([...hex(room.wallColor), 0]);
    // The room's door stands in its wall, up to its height.
    const door = room.openings[0];
    if (!door) throw new Error('no door');
    const wall = ['north', 'south', 'west', 'east'].indexOf(door.wall);
    const [from, to] = wall < 2 ? [min[0], max[0]] : [min[2], max[2]];
    const along = (door.center - from) / (to - from);
    expect(at(map, wall, along, 0.05)).toEqual([...hex('#aeb6be'), 0]);
    expect(at(map, wall, along, 0.95)).toEqual([...hex(room.wallColor), 0]);
  });

  it('keeps paint lighter than white (the sky on it) white', () => {
    const bright = painted(sheet(false), '#ffffff');
    const color = bright.getAttribute('color');
    for (let i = 0; i < color.count; i++) color.setXYZ(i, 1.3, 1.3, 1.3);
    const map = wallMap(room, [{ finish: 'paint', geometry: bright }], grey);
    expect(at(map, 0, 0.5, 0.5)).toEqual([255, 255, 255, 0]);
  });

  it('is laid by its floor alone, on a copy of it when asked, off on Low, and freed with it', () => {
    const floor = new THREE.MeshStandardMaterial();
    const sky = { value: new THREE.Color() };
    mirrorFloor(floor, room, wallMap(room, [], grey), [[0, 0, 1.5, 0.3]], sky);
    const shader = () => ({
      uniforms: {} as Record<string, { value: unknown }>,
      fragmentShader: 'void main() {\n#include <opaque_fragment>\n}',
    });
    const [mine, copy, other, late, low] = [shader(), shader(), shader(), shader(), shader()];
    addFloorMirror(floor, mine);
    // A copy has three.js's own `defines`: the same program as any other material's, so no sheen.
    const twin = floor.clone();
    addFloorMirror(twin, copy);
    expect(copy.fragmentShader).toBe(shader().fragmentShader);
    showMirror(twin, true);
    addFloorMirror(twin, copy);
    addFloorMirror(new THREE.MeshStandardMaterial(), other);
    expect(mine.uniforms.uMirrorLamps?.value).toBe(1);
    expect(copy.uniforms.tMirrorWalls).toBe(mine.uniforms.tMirrorWalls);
    expect(copy.fragmentShader).toBe(mine.fragmentShader);
    expect(other.fragmentShader).toBe(shader().fragmentShader);
    const { version } = floor;
    showMirror(floor, false);
    addFloorMirror(floor, low);
    expect(low.fragmentShader).toBe(shader().fragmentShader);
    expect(floor.version).toBe(version + 1); // its program is made anew
    showMirror(floor, true);
    showMirror(floor, true);
    expect(floor.version).toBe(version + 2);
    let freed = false;
    (mine.uniforms.tMirrorWalls?.value as THREE.Texture).addEventListener('dispose', () => {
      freed = true;
    });
    floor.dispose();
    addFloorMirror(floor, late);
    expect(freed).toBe(true);
    expect(late.uniforms).toEqual({});
  });
});
