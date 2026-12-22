import { type Quat, rotate, type Vec3 } from '../../core/math';
import type { ExperimentDefinition, SetupStep } from '../../simulation/experiment';
import type { ItemDefinition } from '../item';

/**
 * Assembly by hand (Phase N, `docs/phase-n2-design.md` §2.1), pure: where a piece on a mount is,
 * which mount takes a piece, whether an adjustment is within its tolerance, and which readings a
 * station offers with the instruments assembled (Q1). The StationSystem owns the state (entity
 * states `mount`, `slide`, `turn`) and decides; views only read what it derives from these.
 */

export type Mount = NonNullable<ItemDefinition['mounts']>[number];

/** A piece's entity state: where it is fitted, "<holder id>/<mount id>"; '' or absent: nowhere. */
export const MOUNT_KEY = 'mount';

/**
 * Interchangeable pieces (Phase N3): a fitted piece serves the station whose mount it is fitted on,
 * whatever station its placement names. These entity states say which while it serves another
 * station than its own: that station's entity id, the workspace piece it is there and its material
 * ('' each at its own station, or not fitted). Saved as every entity state is, so an assembly comes
 * back serving where it was fitted.
 */
export const SERVES_KEY = 'serves';
export const SERVES_PIECE_KEY = 'serves.piece';
export const SERVES_MATERIAL_KEY = 'serves.material';

const DEG = Math.PI / 180;

/** a·b into `out` (Hamilton product; `out` may be `a` or `b`). */
function multiply(a: Readonly<Quat>, b: Readonly<Quat>, out: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  out[0] = aw * bx + ax * bw + ay * bz - az * by;
  out[1] = aw * by - ax * bz + ay * bw + az * bx;
  out[2] = aw * bz + ax * by - ay * bx + az * bw;
  out[3] = aw * bw - ax * bx - ay * by - az * bz;
  return out;
}

const turnQuat: Quat = [0, 0, 0, 1];
const hinged: Quat = [0, 0, 0, 1];
const socketTurn: Quat = [0, 0, 0, 1];
const local: Vec3 = [0, 0, 0];
const lever: Vec3 = [0, 0, 0];

/** The unit quaternion of `degrees` about the unit `axis`, into `out`. */
function aboutAxis(axis: Readonly<Vec3>, degrees: number, out: Quat): Quat {
  const half = (degrees * DEG) / 2;
  const s = Math.sin(half);
  out[0] = axis[0] * s;
  out[1] = axis[1] * s;
  out[2] = axis[2] * s;
  out[3] = Math.cos(half);
  return out;
}

/**
 * Where a point `local` of a mount's frame is in its holder's frame with the mount's hinge turned
 * `hinge` degrees (Phase N3: a ramp raised), in place; the hinge's turn into `outTurn` (identity
 * without one).
 */
function throughHinge(mount: Mount, hinge: number, point: Vec3, outTurn: Quat): void {
  const h = mount.hinge;
  if (!h || hinge === 0) {
    outTurn[0] = 0;
    outTurn[1] = 0;
    outTurn[2] = 0;
    outTurn[3] = 1;
    return;
  }
  if (h.rides !== undefined) {
    outTurn[0] = 0;
    outTurn[1] = 0;
    outTurn[2] = 0;
    outTurn[3] = 1;
    point[1] += (h.rides - h.at[0]) * Math.tan(hinge * DEG) * h.axis[2];
    return;
  }
  aboutAxis(h.axis, hinge, outTurn);
  for (let i = 0; i < 3; i++) lever[i] = (point[i] ?? 0) - (h.at[i] ?? 0);
  rotate(outTurn, lever, point);
  for (let i = 0; i < 3; i++) point[i] = (point[i] ?? 0) + (h.at[i] ?? 0);
}

/**
 * The pose of a piece on `mount` of a holder standing at `position`, `rotation` (its centre):
 * `slide` along the mount's slide axis from `at` (`per` m a unit), turned `turn` degrees about its
 * turn axis, carried round the mount's hinge by `hinge` degrees (Phase N3), and turned as the
 * holder is. Written into `outPosition`, `outRotation` (no allocation).
 */
export function mountedPose(
  position: Readonly<Vec3>,
  rotation: Readonly<Quat>,
  mount: Mount,
  slide: number,
  turn: number,
  outPosition: Vec3,
  outRotation: Quat,
  hinge = 0,
): void {
  const axis = mount.slide?.axis;
  const along = slide * (mount.slide?.per ?? 1);
  for (let i = 0; i < 3; i++) local[i] = (mount.at[i] ?? 0) + (axis ? (axis[i] ?? 0) * along : 0);
  throughHinge(mount, hinge, local, hinged);
  rotate(rotation, local, outPosition);
  for (let i = 0; i < 3; i++) outPosition[i] = (outPosition[i] ?? 0) + (position[i] ?? 0);
  multiply(rotation, hinged, outRotation);
  const t = mount.turn;
  if (t && turn !== 0) multiply(outRotation, aboutAxis(t.axis, turn, turnQuat), outRotation);
  // Fixed (Phase N3): a rule lying in its cabinet stands upright on its mount.
  const tilt = mount.tilt;
  if (tilt && tilt.degrees !== 0) turned(outRotation, tilt.axis, tilt.degrees * DEG, outRotation);
}

/**
 * A mount's slide line in the world (Phase N3), in place: `origin` the mount's `at` and `axis` its
 * slide axis scaled by `per` (a value's unit along it), both carried round its hinge by `hinge`
 * degrees and turned as the holder at `position`, `rotation` is.
 */
export function mountLine(
  position: Readonly<Vec3>,
  rotation: Readonly<Quat>,
  mount: Mount,
  hinge: number,
  fallbackAxis: Readonly<Vec3>,
  origin: Vec3,
  axis: Vec3,
): void {
  for (let i = 0; i < 3; i++) local[i] = mount.at[i] ?? 0;
  throughHinge(mount, hinge, local, hinged);
  rotate(rotation, local, origin);
  for (let i = 0; i < 3; i++) origin[i] = (origin[i] ?? 0) + (position[i] ?? 0);
  const per = mount.slide?.per ?? 1;
  const a = mount.slide?.axis ?? fallbackAxis;
  for (let i = 0; i < 3; i++) lever[i] = (a[i] ?? 0) * per;
  rotate(hinged, lever, local);
  rotate(rotation, local, axis);
}

/** `rotation` turned further by `radians` about the unit `axis` of its own frame, into `out`. */
export function turned(
  rotation: Readonly<Quat>,
  axis: Readonly<Vec3>,
  radians: number,
  out: Quat,
): Quat {
  const s = Math.sin(radians / 2);
  turnQuat[0] = axis[0] * s;
  turnQuat[1] = axis[1] * s;
  turnQuat[2] = axis[2] * s;
  turnQuat[3] = Math.cos(radians / 2);
  return multiply(rotation, turnQuat, out);
}

/** The mount of `item` that takes a piece with `tags` (the one named, if `id`), or undefined. */
export function mountFor(
  item: ItemDefinition,
  tags: readonly string[],
  id?: string,
): Mount | undefined {
  return item.mounts?.find(
    (m) => (id === undefined || m.id === id) && m.accepts.some((t) => tags.includes(t)),
  );
}

/**
 * Phase N8b: where a piece fitted on `mount` sits at first, in its holder's frame — the mount's
 * point moved along its slide to the slide's `start` (×`per`), carried round the mount's hinge by `hinge`
 * degrees (N8d: a rail tilted by its block carries its sockets) — into `out`. A socket is aimed at
 * and outlined there (a gate on a rail stands at its scale's start, not at the rail's 0).
 */
export function socketCentre(
  mount: Mount,
  out: [number, number, number],
  hinge = 0,
): [number, number, number] {
  const s = mount.slide;
  // In metres: the start is in the slide's unit (`per` m each: a decay tube's mm, a balance's N).
  const along = (s?.start ?? 0) * (s?.per ?? 1);
  for (let i = 0; i < 3; i++) out[i] = (mount.at[i] ?? 0) + (s ? (s.axis[i] ?? 0) * along : 0);
  return hingedPoint(mount, hinge, out);
}

/** A point `local` of `mount`'s frame carried round its hinge by `hinge` degrees, in place. */
export function hingedPoint(mount: Mount, hinge: number, local: Vec3): Vec3 {
  throughHinge(mount, hinge, local, socketTurn);
  return local;
}

/** Where a piece starts on a mount: its slide's and turn's `start` (0 without them). */
export const startOf = (mount: Mount) => ({
  slide: mount.slide?.start ?? 0,
  turn: mount.turn?.start ?? 0,
});

/** Whether an adjustment step's value (its piece's slide or turn) is within its tolerance. */
export function adjusted(step: SetupStep, value: number): boolean {
  const adjust = step.adjust;
  // A float a hand stepped to: the tolerance itself counts as within it.
  return !adjust || Math.abs(value) <= adjust.tolerance + 1e-9;
}

/** The readings and graphs a station offers now (a reading needs its instrument, Q1). */
export interface Offered {
  readonly measurements: ReadonlySet<string>;
  readonly results: ReadonlySet<string>;
  readonly graphs: ReadonlySet<string>;
}

/**
 * What a station offers with the pieces assembled now (`assembled(piece)`): a measurement or a
 * result whose instrument piece is assembled (or that names none), a graph whose own instrument
 * and every series' are. Time needs no instrument. Without a workspace, everything.
 */
export function offered(
  definition: ExperimentDefinition,
  assembled: (piece: string) => boolean,
): Offered {
  const ok = (instrument: string | undefined) => instrument === undefined || assembled(instrument);
  const measurements = new Set(
    definition.measurements.filter((m) => ok(m.instrument)).map((m) => m.id),
  );
  const results = new Set(definition.results.filter((r) => ok(r.instrument)).map((r) => r.id));
  const graphs = new Set(
    definition.graphs
      .filter(
        (g) =>
          ok(g.instrument) && [g.x, ...g.y].every((id) => id === 'time' || measurements.has(id)),
      )
      .map((g) => g.id),
  );
  return { measurements, results, graphs };
}

/**
 * The instrument pieces to fit before a graph can be drawn (its own, then its series'), in order,
 * without repeats; empty when it is offered. "Fit the rotary sensor to log θ(t)".
 */
export function missingFor(
  definition: ExperimentDefinition,
  graphId: string,
  assembled: (piece: string) => boolean,
): string[] {
  const graph = definition.graphs.find((g) => g.id === graphId);
  if (!graph) return [];
  const pieces = [
    graph.instrument,
    ...[graph.x, ...graph.y].map(
      (id) => definition.measurements.find((m) => m.id === id)?.instrument,
    ),
  ];
  const out: string[] = [];
  for (const piece of pieces) {
    if (piece !== undefined && !assembled(piece) && !out.includes(piece)) out.push(piece);
  }
  return out;
}
