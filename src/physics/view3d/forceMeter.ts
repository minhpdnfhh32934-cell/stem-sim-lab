/**
 * A tube force meter (spring balance) lying in the plane z = `at[2]`, for the statics lessons
 * (#477): a metal tube with a scale and a pointer in front of it, and a hook at each end. The
 * lessons build their picture again for every change of a force, so nothing here moves by itself.
 */
import * as THREE from 'three';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import type { Parts } from './props';

/** Its tube (m): 5.2 cm across, 35 cm long. */
export const FORCE_METER = { radius: 0.026, length: 0.35 } as const;

export function addForceMeter(
  kit: SceneKit,
  /** Where its still pieces go: the caller's list, so that they share its draw calls. */
  parts: Parts,
  o: {
    /** The end it is held by. */
    at: Vec3;
    /** Direction of the pull, from that end (rad, from +x towards +y). */
    angle: number;
    /** The pointer and the marks of the scale: distances from the held end (m). */
    pointer: number;
    marks: readonly number[];
    /** Their bars across the tube, `z` in front of its axis: radius and length (m). */
    bars: { z: number; pointer: readonly [number, number]; mark: readonly [number, number] };
    /** How far the rod with the pulling hook stands out of the tube (m); 0: the hook is on the tube. */
    out?: number;
    steel: THREE.Material;
    ink: THREE.Material;
    /** The hooks: radius of the ring and of its wire (m), and their names (held end, pulling end). */
    hook: readonly [number, number];
    hookNames: readonly [string, string];
  },
): void {
  const { radius, length } = FORCE_METER;
  const along = (d: number, z = 0): Vec3 => [
    o.at[0] + d * Math.cos(o.angle),
    o.at[1] + d * Math.sin(o.angle),
    o.at[2] + z,
  ];
  const lengthwise: Vec3 = [0, 0, o.angle - Math.PI / 2];
  const across: Vec3 = [0, 0, o.angle];
  const out = o.out ?? 0;
  parts.rod(o.steel, radius, length, along(length / 2), lengthwise);
  if (out > 0) parts.rod(o.steel, 0.004, out, along(length + out / 2), lengthwise);
  const { z, pointer, mark } = o.bars;
  parts.rod(o.ink, ...pointer, along(o.pointer, z), across);
  for (const d of o.marks) parts.rod(o.ink, ...mark, along(d, z), across);
  const wire = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.42 });
  const [r, tube] = o.hook;
  [along(0), along(length + out)].forEach((at, i) => {
    const ring = kit.mesh(kit.geometry(new THREE.TorusGeometry(r, tube, 8, 20)), wire);
    ring.name = o.hookNames[i] ?? '';
    ring.position.set(...at);
  });
}
