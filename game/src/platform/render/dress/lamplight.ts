import * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import { type DressPart, footprint, type SizeOf } from './frame';

/** How much lighter a wall gets at most from one lamp, and the distance (m²) that halves it. */
const GLOW = 0.55;
const NEAR = 80;

type Lamp = { readonly id: string; readonly box: NonNullable<ReturnType<typeof footprint>> };

/** A room's ceiling lamps: every placement of the item its lights shine from. */
export function lampsOf(room: RoomDefinition, sizeOf: SizeOf): Lamp[] {
  const fixtures = new Set(room.lights.map((l) => l.fixture));
  const lamp = room.placements.find((p) => fixtures.has(p.id))?.item;
  return room.placements.flatMap((p) => {
    const box = p.item === lamp ? footprint(p, sizeOf) : null;
    return box ? [{ id: p.id, box }] : [];
  });
}

/**
 * A room's dressing with the light of its other lamps worked into the walls' paint: only a few lamps
 * of a room are lights, and beside the rest the walls stayed grey. No light of its own is drawn.
 */
export function lamplit(parts: DressPart[], room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const lights = new Set(room.lights.map((l) => l.fixture));
  const lamps = lampsOf(room, sizeOf).flatMap(({ id, box: [x0, y, z0, x1, , z1] }) =>
    lights.has(id) ? [] : [new THREE.Vector3((x0 + x1) / 2, y, (z0 + z1) / 2)],
  );
  const paint = parts.find((p) => p.finish === 'paint')?.geometry;
  if (!paint) return parts;
  const [position, normal, color] = ['position', 'normal', 'color'].map((name) =>
    paint.getAttribute(name),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
  const [p, n, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < color.count; i++) {
    n.fromBufferAttribute(normal, i);
    if (Math.abs(n.y) > 0.5) continue; // the floor's paint lies in sheets too long for it
    p.fromBufferAttribute(position, i);
    let k = 1;
    for (const lamp of lamps) {
      const far = way.subVectors(lamp, p).lengthSq();
      way.normalize();
      const seen = Math.max(0, n.dot(way)) * Math.max(0, way.y);
      k += (GLOW * seen) / (seen + far / NEAR);
    }
    color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k);
  }
  return parts;
}
