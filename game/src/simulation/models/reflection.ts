import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

const RAY_BOX = 0;
const RAY_BOX_DEG = 1;
const INCIDENCE = 2;
const INCIDENCE_DEG = 3;
const REFLECTION = 4;
const REFLECTION_DEG = 5;
const REFLECTED = 6;
const REFLECTED_DEG = 7;
const BETWEEN_DEG = 8;
const REFLECTED_DIR = 9;
const EXIT_X = 10;
const EXIT_Y = 11;
const REACH_IN = 12;
const DEG = Math.PI / 180;

/** The disc's radius, where the reflected ray is read (m). */
const DISC_R = 0.13;
/** The mirror's half-width (m): it is 10 cm wide. */
const MIRROR_HALF = 0.05;
/** Crown glass (n), the plate of a mirror silvered on its back. */
const GLASS_N = 1.52;
/** The farthest the mirror's face may stand off the disc's line, and the glass in front of the silver (m). */
const MAX_OFFSET = 0.02;

/**
 * What the model accepts, as [input, accepts, rule]; anything else is refused with its reason,
 * never clamped (each check fails for NaN and ±∞).
 */
const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['rayAngle', (a) => a >= 0 && a < 90, 'from 0 to below 90°'],
  ['mirrorTurn', (a) => a >= 0 && a < 90, 'from 0 to below 90°'],
  ['sweepRate', (w) => w > 0 && w < Infinity, 'finite and above 0 °/s'],
];

/** Refuses inputs the model cannot run, with the reason, before anything is computed from them. */
function refuseInvalid(inputs: Inputs): void {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Reflection input "${id}" is missing`);
    if (!accepts(value)) throw new Error(`Reflection input "${id}" must be ${rule}, got ${value}`);
  }
  const reach = (inputs.rayAngle ?? NaN) + (inputs.mirrorTurn ?? NaN);
  if (!(reach < 90)) {
    throw new Error(
      `Reflection: the ray would meet the mirror ${reach}° from its normal, grazing it or ` +
        `striking its back; keep θ + α below 90°`,
    );
  }
  // Phase N8d setup inputs (absent: as it should be).
  if ((inputs.rayAway ?? 0) >= 0.5) {
    throw new Error(
      'Reflection: the ray box faces away from the disc: its ray goes off the board and never ' +
        'meets the mirror; turn the ray box round',
    );
  }
  const d = inputs.mirrorOffset ?? 0;
  const glass = inputs.mirrorGlass ?? 0;
  if (!(Math.abs(d) <= MAX_OFFSET)) {
    throw new Error(
      `Reflection input "mirrorOffset" must be within ±${MAX_OFFSET} m of the disc's line, got ${d}`,
    );
  }
  if (!(glass >= 0 && glass <= MAX_OFFSET)) {
    throw new Error(
      `Reflection input "mirrorGlass" must be from 0 to ${MAX_OFFSET} m, got ${glass}`,
    );
  }
  if (d !== 0 || glass !== 0) {
    // Where the ray meets the face, and where it leaves it (the silver is `glass` behind the face),
    // must be on the mirror: the ray at the angle `reach` is the worst case.
    const i = reach * DEG;
    const sinG = Math.sin(i) / GLASS_N;
    const hit = -d * Math.tan(i);
    const out = hit + (2 * glass * sinG) / Math.sqrt(1 - sinG * sinG);
    if (!(Math.abs(hit) <= MIRROR_HALF && Math.abs(out) <= MIRROR_HALF)) {
      throw new Error(
        `Reflection: the ray would meet the mirror ${(Math.max(Math.abs(hit), Math.abs(out)) * 1000).toFixed(0)} ` +
          `mm from its centre, past its ${MIRROR_HALF * 1000} mm half-width; slide the mirror back to the line`,
      );
    }
  }
}

/**
 * Everything that follows from where the ray box stands. Board axes: x along the disc's 0° line
 * (away from the mirror's face when it is square), y towards the ray box's side. The light comes
 * in along d = −u (u: from the centre to the ray box), the mirror's front normal n is turned by α
 * away from the box, and the reflected ray is r = d − 2(d·n)·n. Its angles are then measured from
 * n, as a protractor measures them, not assigned from i.
 */
function derive(state: Float64Array, inputs: Inputs): void {
  const box = state[RAY_BOX] ?? 0;
  const turn = (inputs.mirrorTurn ?? NaN) * DEG;
  const ux = Math.cos(box);
  const uy = Math.sin(box);
  const nx = Math.cos(turn);
  const ny = -Math.sin(turn);
  const dn = -(ux * nx + uy * ny);
  const rx = -ux - 2 * dn * nx;
  const ry = -uy - 2 * dn * ny;
  const i = Math.atan2(Math.abs(ux * ny - uy * nx), ux * nx + uy * ny);
  const reflection = Math.atan2(Math.abs(rx * ny - ry * nx), rx * nx + ry * ny);
  state[RAY_BOX_DEG] = box / DEG;
  state[INCIDENCE] = i;
  state[INCIDENCE_DEG] = i / DEG;
  const d = inputs.mirrorOffset ?? 0;
  const glass = inputs.mirrorGlass ?? 0;
  if (d === 0 && glass === 0) {
    const reflected = 0 - Math.atan2(ry, rx); // 0 − x: never −0
    state[REFLECTION] = reflection;
    state[REFLECTION_DEG] = reflection / DEG;
    state[REFLECTED] = reflected;
    state[REFLECTED_DEG] = reflected / DEG;
    state[BETWEEN_DEG] = Math.atan2(Math.abs(ux * ry - uy * rx), ux * rx + uy * ry) / DEG;
    state[REFLECTED_DIR] = reflected;
    return;
  }
  // The reflecting face (or silver) is off the centre: the reflected ray leaves the point
  // Q = d·n + q·τ (τ along the face, the way the light travels along it) in the direction r, and
  // the protractor reads where it meets the disc's rim, seen from the centre.
  let tx = -ny;
  let ty = nx;
  if (-(ux * tx + uy * ty) < 0) {
    tx = -tx;
    ty = -ty;
  }
  const sinG = Math.sin(i) / GLASS_N;
  const q = -d * Math.tan(i) + (2 * glass * sinG) / Math.sqrt(1 - sinG * sinG);
  const qx = d * nx + q * tx;
  const qy = d * ny + q * ty;
  const b = qx * rx + qy * ry;
  const along = -b + Math.sqrt(b * b - (qx * qx + qy * qy) + DISC_R * DISC_R);
  const px = qx + along * rx;
  const py = qy + along * ry;
  const read = Math.atan2(Math.abs(px * ny - py * nx), px * nx + py * ny);
  const seen = 0 - Math.atan2(py, px);
  state[REFLECTION] = read;
  state[REFLECTION_DEG] = read / DEG;
  state[REFLECTED] = seen;
  state[REFLECTED_DEG] = seen / DEG;
  state[BETWEEN_DEG] = Math.atan2(Math.abs(ux * py - uy * px), ux * px + uy * py) / DEG;
  // For drawing: the ray's real direction and where it leaves the mirror, and how far from the
  // centre the incident ray meets the face (d/cos i, towards the ray box).
  state[REFLECTED_DIR] = 0 - Math.atan2(ry, rx);
  state[EXIT_X] = qx;
  state[EXIT_Y] = qy;
  state[REACH_IN] = d / Math.cos(i);
}

/**
 * Reflection of a narrow ray by a plane mirror at the centre of a protractor disc on a ray-optics
 * board: a simplified teaching model of geometrical optics, not a lab-grade one. The mirror is an
 * ideal front-surface plane mirror whose face passes through the disc's centre, where the ray is
 * aimed; the ray has no width. The reflected ray follows the law of reflection in vector form
 * (r = d − 2(d·n)·n: in the plane of incidence, on the other side of the normal, at the same
 * angle); the model computes its direction and measures the angles from the normal.
 *
 * Angles on the disc are counted from its 0° line, the mirror's normal when it is square: the
 * ray box at θ_box on one side (`rayBox`); the mirror's normal turned by α (`mirrorTurn`, away from
 * the ray box, on its turntable) and the reflected ray at φ (`reflected`) on the other. So
 * i = θ_box + α and φ = θ_box + 2α: with the ray box fixed, turning the mirror by α turns the
 * reflected ray by 2α (the optical lever). α ≥ 0 and θ + α < 90° keep the ray on the mirror's
 * front; anything else is refused with its reason.
 *
 * A run is the ray box turned at a steady `sweepRate` (°/s, a presentation pace) from the disc's
 * 0° mark to the set `rayAngle` θ, the mirror standing at α throughout; the state depends only on
 * the angle reached, so it is exact at every step, and the step that reaches θ is shortened to
 * land on it, where the run ends.
 *
 * Setup inputs (Phase N8d, each optional — absent: as it should be): `mirrorOffset` d (m), the
 * mirror's face standing d from the disc's line along its normal, + towards the ray box (the
 * mirror slid on its mount): the reflected ray leaves 2d·sin i beside the centre, parallel to the
 * law's, so the angle a protractor reads at the rim is off; `mirrorGlass` t (m), the mirror turned
 * back to front, its silver t behind a plate of glass (n = 1.52): the ray refracts in, reflects
 * and refracts out, leaving 2t·tan r further along the face (sin r = sin i/1.52); `rayAway` 1: the
 * ray box faces away from the disc, the run is refused. The theory stays the law for a mirror on
 * the line, so the comparison shows how far off it stood. The faint second reflection at the
 * glass's front face is not modelled.
 *
 * Variables: `rayBox` θ_box (rad, and in degrees); `incidence` i and `reflection` i′ (rad, and in
 * degrees), each measured from the mirror's normal; `reflected` φ, the reflected ray's angle on the
 * disc on the side away from the ray box (rad, and in degrees); `betweenDeg`, the angle between
 * the incident and reflected rays (°, = i + i′ = 2i); for drawing, the reflected ray's real
 * direction `reflectedDir` (rad, as `reflected`), the point it leaves the mirror `exitX`, `exitY`
 * (m, board axes) and how far from the centre the incident ray meets the face, `reachIn` (m). With
 * a setup input the angles `reflection`, `reflected` and `betweenDeg` are those read at the rim.
 */
export const reflectionModel: SimulationModel = {
  id: 'optics.reflection',
  inputs: ['rayAngle', 'mirrorTurn', 'sweepRate'],
  variables: [
    'rayBox',
    'rayBoxDeg',
    'incidence',
    'incidenceDeg',
    'reflection',
    'reflectionDeg',
    'reflected',
    'reflectedDeg',
    'betweenDeg',
    'reflectedDir',
    'exitX',
    'exitY',
    'reachIn',
  ],
  predictions: [
    'rayBoxDeg',
    'incidenceDeg',
    'reflectionDeg',
    'reflectedDeg',
    'betweenDeg',
    'lawSlope',
    'leverSlope',
    'leverIntercept',
  ],

  init(inputs, state) {
    refuseInvalid(inputs);
    state.fill(0);
    derive(state, inputs);
  },

  step(state, dt, inputs) {
    const box = state[RAY_BOX] ?? 0;
    const target = (inputs.rayAngle ?? 0) * DEG;
    if (box >= target) return 0;
    const rate = (inputs.sweepRate ?? 0) * DEG;
    let next = box + rate * dt;
    let h = dt;
    if (next >= target) {
      next = target;
      h = (target - box) / rate;
    }
    state[RAY_BOX] = next;
    derive(state, inputs);
    return h;
  },

  isComplete: (state, inputs) => (state[RAY_BOX] ?? 0) >= (inputs.rayAngle ?? 0) * DEG,

  /**
   * The theory at the end of the run, in closed form (degrees): i = i′ = θ + α; the angle between
   * the rays 2i; the reflected ray on the disc φ = θ + 2α. Over runs: i′ against i is a line of
   * slope 1 through the origin (`lawSlope`); φ against α, at one θ, a line of slope 2
   * (`leverSlope`) and intercept θ (`leverIntercept`), where the square mirror sends the ray.
   */
  predict(inputs) {
    refuseInvalid(inputs);
    const theta = inputs.rayAngle ?? NaN;
    const alpha = inputs.mirrorTurn ?? NaN;
    const i = theta + alpha;
    return {
      rayBoxDeg: theta,
      incidenceDeg: i,
      reflectionDeg: i,
      reflectedDeg: theta + 2 * alpha,
      betweenDeg: 2 * i,
      lawSlope: 1,
      leverSlope: 2,
      leverIntercept: theta,
    };
  },
};
