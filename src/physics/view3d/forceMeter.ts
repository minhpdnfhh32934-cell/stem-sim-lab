/**
 * A tube force meter (spring balance) lying in the plane z = `at[2]`, for the statics lessons
 * (#477): a metal tube with a scale and a pointer in front of it, and a hook at each end. It is drawn
 * as the force of one moment leaves it; with `slide` its rod goes into a group of its own, which the
 * lesson moves along the tube as the force changes.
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
    /**
     * A meter whose force changes: the group its tube is in (`parts` draws into it) and the one of
     * its rod, pointer and pulling hook. The rod then reaches its pointer inside the tube.
     */
    slide?: { tube: THREE.Object3D; rod: THREE.Object3D; parts: Parts };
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
  const pulled = o.slide?.parts ?? parts;
  parts.rod(o.steel, radius, length, along(length / 2), lengthwise);
  const from = o.slide ? o.pointer : length;
  const rod = length + out - from;
  if (rod > 0) pulled.rod(o.steel, 0.004, rod, along(from + rod / 2), lengthwise);
  const { z, pointer, mark } = o.bars;
  pulled.rod(o.ink, ...pointer, along(o.pointer, z), across);
  for (const d of o.marks) parts.rod(o.ink, ...mark, along(d, z), across);
  const wire = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.42 });
  const [r, tube] = o.hook;
  [along(0), along(length + out)].forEach((at, i) => {
    const ring = kit.mesh(
      kit.geometry(new THREE.TorusGeometry(r, tube, 8, 20)),
      wire,
      (i === 0 ? o.slide?.tube : o.slide?.rod) ?? kit.scene,
    );
    ring.name = o.hookNames[i] ?? '';
    ring.position.set(...at);
  });
}
