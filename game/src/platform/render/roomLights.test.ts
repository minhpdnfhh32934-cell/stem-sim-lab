import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { RoomLight } from '../../world/lighting';
import { RoomLightPool } from './roomLights';

const light = (roomId: string, role: RoomLight['role'], x: number): RoomLight => ({
  roomId,
  role,
  position: [x, 3, 0],
  target: [x, 0, 0],
  color: '#ffffff',
  intensity: 10,
  angle: 1,
  penumbra: 0.5,
  range: 8,
});

describe('the room light pool', () => {
  it('keeps a light in its slot while rooms wake and sleep around it (no map moved)', () => {
    const pool = new RoomLightPool(new THREE.Scene());
    const lab = [light('lab', 'key', 0), light('lab', 'fill', 1)];
    const bay = [light('bay', 'key', 10), light('bay', 'fill', 11)];
    const slotOf = (l: RoomLight) =>
      pool.slots.findIndex((s) => s.intensity > 0 && s.position.x === l.position[0]);
    pool.assign([...lab, ...bay]);
    const before = [...lab, ...bay].map(slotOf);
    expect(before.every((i) => i >= 0)).toBe(true);
    // The bay goes to sleep: the lab's lights stay where they were; the bay's slots go dark.
    pool.assign(lab);
    expect(lab.map(slotOf)).toEqual(before.slice(0, 2));
    expect(bay.map(slotOf)).toEqual([-1, -1]);
    // It wakes, listed first this time: still the same slots for the lab.
    pool.assign([...bay, ...lab]);
    expect(lab.map(slotOf)).toEqual(before.slice(0, 2));
    expect(pool.slots.filter((s) => s.intensity > 0)).toHaveLength(4);
    expect(pool.dropped).toBe(0);
  });

  it('more lights than slots: assigned in order, the first ones lit, the rest left out', () => {
    const pool = new RoomLightPool(new THREE.Scene());
    const keys = Array.from({ length: 6 }, (_, i) => light(`room-${i}`, 'key', i));
    pool.assign(keys);
    expect(pool.dropped).toBe(2);
    const lit = pool.slots.filter((s) => s.castShadow && s.intensity > 0).map((s) => s.position.x);
    expect(lit.sort()).toEqual([0, 1, 2, 3]);
  });
});

// 2026-12-13 (N11 Tier 2, item B): a lite budget on processor graphics at Medium (quality.ts
// LITE_LIGHTS) draws fewer slots; the shaders leave the hidden ones out.
describe('the room light pool under a budget', () => {
  const LITE = { key: 2, shadowed: 1, other: 6 };
  const drawn = (pool: RoomLightPool) => pool.slots.filter((s) => s.visible);

  it('draws and casts only the slots the budget gives, and gives them back', () => {
    const pool = new RoomLightPool(new THREE.Scene());
    pool.visible = true;
    pool.shadows = true;
    expect(drawn(pool)).toHaveLength(12);
    pool.budget = LITE;
    expect(drawn(pool)).toHaveLength(8);
    expect(pool.slots.filter((s) => s.castShadow)).toHaveLength(1);
    pool.shadows = false; // Medium without shadows: none casts, still 8 drawn
    expect(pool.slots.filter((s) => s.castShadow)).toHaveLength(0);
    expect(drawn(pool)).toHaveLength(8);
    pool.shadows = true;
    pool.budget = { key: 4, shadowed: 4, other: 8 };
    expect(drawn(pool)).toHaveLength(12);
    expect(pool.slots.filter((s) => s.castShadow)).toHaveLength(4);
    pool.visible = false; // a basic scene: none
    expect(drawn(pool)).toHaveLength(0);
  });

  it('puts the first key (the player’s room’s) in the casting slot, every assignment', () => {
    const pool = new RoomLightPool(new THREE.Scene());
    pool.visible = true;
    pool.shadows = true;
    pool.budget = LITE;
    const lab = [light('lab', 'key', 0), light('lab', 'fill', 1)];
    const bay = [light('bay', 'key', 10), light('bay', 'fill', 11)];
    const casting = () => pool.slots.find((s) => s.castShadow && s.intensity > 0)?.position.x;
    pool.assign([...lab, ...bay]);
    expect(casting()).toBe(0);
    pool.assign([...bay, ...lab]); // walked into the bay
    expect(casting()).toBe(10);
    // Both rooms lit, nothing left out: two keys, two fills.
    expect(pool.slots.filter((s) => s.visible && s.intensity > 0)).toHaveLength(4);
    expect(pool.dropped).toBe(0);
  });

  it('leaves out the lights past the budget: the last listed (a neighbour’s fills)', () => {
    const pool = new RoomLightPool(new THREE.Scene());
    pool.visible = true;
    pool.budget = LITE;
    // A lab's key and six fills (Chemistry), and a neighbour's key and two fills seen through a door.
    const chem = [
      light('chem', 'key', 0),
      ...[1, 2, 3, 4, 5, 6].map((x) => light('chem', 'fill', x)),
    ];
    const hub = [light('hub', 'key', 20), light('hub', 'fill', 21), light('hub', 'fill', 22)];
    pool.assign([...chem, ...hub]);
    expect(pool.dropped).toBe(2);
    const lit = pool.slots.filter((s) => s.visible && s.intensity > 0).map((s) => s.position.x);
    expect(lit.sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 20]);
    // No hidden slot holds a light.
    expect(pool.slots.filter((s) => !s.visible && s.intensity > 0)).toHaveLength(0);
  });
});
