import type { Vec3 } from '../../core/math';
import type { WorldEntity } from '../../world/World';

// A bench's work positions (Phase N7, the free bench): places on its top, data on its item
// (`workPositions`, x and z from its centre in its own frame), where a portable apparatus is set to
// work. Physics snaps a set-down to the nearest one; StationSystem says which are taken and which
// one an apparatus stands at. Pure: no allocation but the point written into.

/** A portable apparatus's entity state: true while it stands at a work position of a bench. */
export const AT_WORK_KEY = 'atWork';

/** How far (m) an apparatus's centre may be from a work position and still stand at it. */
export const AT_WORK_TOLERANCE_M = 0.05;

/** How near (m) a bench's top is to an apparatus's base for the apparatus to stand on it. */
export const ON_TOP_TOLERANCE_M = 0.03;

/** The top (world y) of a bench entity's box. */
export const topOf = (bench: WorldEntity) => bench.pose.position[1] + bench.item.visual.size[1] / 2;

/** The base (world y) of an apparatus entity's box. */
export const baseOf = (entity: WorldEntity) =>
  entity.pose.position[1] - entity.item.visual.size[1] / 2;

/**
 * Where work position `at` (x, z in the bench's frame) of `bench` is in the world (x, z; y is its
 * top), written into `out`.
 */
export function workPoint(bench: WorldEntity, at: readonly [number, number], out: Vec3): Vec3 {
  // (x, 0, z) turned by the bench's rotation, written out (v + 2w(q×v) + 2q×(q×v)): no allocation.
  const [qx, qy, qz, qw] = bench.pose.rotation;
  const [x, z] = at;
  const tx = 2 * (qy * z);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * -(qy * x);
  out[0] = bench.pose.position[0] + x + qw * tx + (qy * tz - qz * ty);
  out[1] = topOf(bench);
  out[2] = bench.pose.position[2] + z + qw * tz + (qx * ty - qy * tx);
  return out;
}

/**
 * The work position (`<bench entity id>#<position id>`) `apparatus` stands at among `benches`, or
 * null: on a bench's top, its centre within AT_WORK_TOLERANCE_M of one.
 */
export function workPositionOf(
  apparatus: WorldEntity,
  benches: Iterable<WorldEntity>,
  scratch: Vec3,
): string | null {
  const base = baseOf(apparatus);
  const [x, , z] = apparatus.pose.position;
  for (const bench of benches) {
    const positions = bench.item.workPositions;
    if (!positions || bench.roomId !== apparatus.roomId) continue;
    if (Math.abs(topOf(bench) - base) > ON_TOP_TOLERANCE_M) continue;
    for (const p of positions) {
      workPoint(bench, p.at, scratch);
      if (Math.hypot(scratch[0] - x, scratch[2] - z) <= AT_WORK_TOLERANCE_M) {
        return `${bench.id}#${p.id}`;
      }
    }
  }
  return null;
}
