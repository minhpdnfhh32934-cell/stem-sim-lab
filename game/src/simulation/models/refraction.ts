import type { SimulationModel } from '../SimulationModel';

type Inputs = Readonly<Record<string, number>>;

const INCIDENCE = 0;
const INCIDENCE_DEG = 1;
const REFLECTION = 2;
const REFLECTION_DEG = 3;
const TIR = 4;
const REFLECTANCE = 5;
const LAST_INCIDENCE = 6;
const LAST_INCIDENCE_DEG = 7;
const REFRACTION = 8;
const REFRACTION_DEG = 9;
const SIN_BLOCK = 10;
const SIN_AIR = 11;
const REFRACTED_DIR = 12;
const REFLECTED_DIR = 13;
const DEG = Math.PI / 180;

/** The semicircular block's radius and the protractor disc's (m): where the angles are read. */
const BLOCK_R = 0.05;
const DISC_R = 0.13;

/** The indices on the incident side n₁ and the far side n₂: air (taken as 1) and the block. */
const leaving = (inputs: Inputs) => (inputs.direction ?? 0) >= 0.5;
const n1Of = (inputs: Inputs) => (leaving(inputs) ? (inputs.index ?? NaN) : 1);
const n2Of = (inputs: Inputs) => (leaving(inputs) ? 1 : (inputs.index ?? NaN));

/** The critical angle asin(n₂/n₁) (rad); Infinity when n₁ ≤ n₂, where every ray refracts. */
const criticalOf = (n1: number, n2: number) => (n1 > n2 ? Math.asin(n2 / n1) : Infinity);

/**
 * The Fresnel reflectance of unpolarised light, (Rs + Rp)/2, at incidence i and refraction t
 * (rad) from n₁ into n₂: Rs = ((n₁cos i − n₂cos t)/(n₁cos i + n₂cos t))²,
 * Rp = ((n₁cos t − n₂cos i)/(n₁cos t + n₂cos i))² (Hecht, Optics, 5th ed., §4.6).
 */
export function fresnelReflectance(n1: number, n2: number, i: number, t: number): number {
  const ci = Math.cos(i);
  const ct = Math.cos(t);
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  const rp = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci);
  return (rs * rs + rp * rp) / 2;
}

/** Refuses inputs the model cannot run, by name, never clamping them. */
function refuseInvalid(inputs: Inputs): void {
  const n = inputs.index;
  const angle = inputs.angle;
  const rate = inputs.sweepRate;
  const direction = inputs.direction;
  if (!(n !== undefined && n > 0 && n < Infinity)) {
    throw new Error(`Refraction input "index" must be finite and above 0, got ${n}`);
  }
  if (!(direction !== undefined && direction >= 0 && direction <= 1)) {
    throw new Error(`Refraction input "direction" must be from 0 to 1, got ${direction}`);
  }
  if (!(angle !== undefined && angle >= 0 && angle < 90)) {
    throw new Error(`Refraction input "angle" must be from 0 to below 90°, got ${angle}`);
  }
  if (!(rate !== undefined && rate > 0 && rate < Infinity)) {
    throw new Error(`Refraction input "sweepRate" must be finite and above 0 °/s, got ${rate}`);
  }
  // Phase N8d setup inputs (absent: as it should be).
  if ((inputs.rayAway ?? 0) >= 0.5) {
    throw new Error(
      'Refraction: the ray box faces away from the disc: its ray goes off the board and never ' +
        'meets the block; turn the ray box round',
    );
  }
  const e = inputs.rayOffset ?? 0;
  if (!(Math.abs(e) <= MAX_OFFSET)) {
    throw new Error(
      `Refraction input "rayOffset" must be within ±${MAX_OFFSET} m of the disc's centre, got ${e}`,
    );
  }
  // The furthest angle is the worst case: the ray's line only moves along the face outwards.
  if (e !== 0) trace(angle * DEG, e, n, leaving(inputs));
}

/** The farthest the ray box's line may stand from the disc's centre (m): the slide's reach is 10 mm. */
const MAX_OFFSET = 0.02;

/** What `trace` finds, written in place (no allocation per step): every angle signed, in rad. */
const traced = {
  /** The light does not leave through the flat face: it is totally reflected there. */
  tir: false,
  /** Where the reflected ray crosses the disc's rim, from the normal (the box's side's axis). */
  reflectedRead: 0,
  /** The refracted ray: where it meets the block's rim (entering) or the disc's (leaving). */
  refractedRead: 0,
  /** The direction of the refracted ray after the flat face, and of the reflected ray. */
  refractedDir: 0,
  reflectedDir: 0,
  /** The incidence at the flat face, inside the block when leaving. */
  flat: 0,
};

/**
 * Follows a ray whose line stands `e` m off the disc's centre (perpendicular to itself, + towards
 * the ray box's side), the ray box at the real angle `alpha` (rad), through the block of index `n`;
 * what a protractor reads is where each ray meets a rim, measured from the centre. Board axes: x
 * along the normal, the flat face on x = 0, y towards the box's side; entering, the box is at
 * x < 0 and the block at x > 0; leaving, the block is at x < 0 with its curved face to the box.
 * The ray is d = (cos α, −sin α), its line X = e·(sin α, cos α) + s·d.
 *
 * Entering, it meets the flat face at y = e/cos α: the reflected ray leaves that point at −d's
 * mirror, the refracted one at asin(sin α/n), and each is read where it meets a rim (the disc's
 * for the reflected, the block's for the refracted). Leaving, it first enters the curved face
 * (radius R) at incidence asin(e/R), is refracted there (vector form of Snell's law), crosses the
 * block, meets the flat face at the angle this leaves it and either leaves into the air (read at
 * the disc's rim) or is reflected back into the block and out through the curved face (also
 * refracted: read at the disc's rim). With e = 0 it is the radial ray of the closed forms.
 */
function trace(alpha: number, e: number, n: number, leave: boolean): void {
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);
  const R = BLOCK_R;
  if (!leave) {
    const yH = e / ca;
    if (!(Math.abs(yH) < R)) {
      throw new Error(
        `Refraction: the ray meets the block's flat face ${(yH * 1000).toFixed(1)} mm from its ` +
          `centre, beyond its ${R * 1000} mm half-width; slide the ray box back towards the centre`,
      );
    }
    // The reflected ray leaves H = (0, yH) along (−cos α, −sin α), up to the disc's rim.
    const hd = -yH * sa;
    const tr = -hd + Math.sqrt(hd * hd - yH * yH + DISC_R * DISC_R);
    traced.reflectedRead = Math.atan2(-(yH - tr * sa), tr * ca);
    // The refracted ray, in the block along (cos t, −sin t), up to the block's rim.
    const st = sa / n;
    const ct = Math.sqrt(1 - st * st);
    const tb = yH * st + Math.sqrt(R * R - yH * yH * ct * ct);
    traced.refractedRead = Math.atan2(tb * st - yH, tb * ct);
    traced.refractedDir = Math.asin(st);
    traced.reflectedDir = alpha;
    traced.flat = alpha;
    traced.tir = false;
    return;
  }
  if (!(Math.abs(e) < R)) {
    throw new Error(
      `Refraction: the ray misses the block: ${Math.abs(e) * 1000} mm off its centre`,
    );
  }
  // Into the curved face at Q, along d, the inward normal m = −Q/R.
  const s1 = -Math.sqrt(R * R - e * e);
  const qx = e * sa + s1 * ca;
  const qy = e * ca - s1 * sa;
  const mx = -qx / R;
  const my = -qy / R;
  const cosI = ca * mx - sa * my;
  const cosT = Math.sqrt(1 - (1 - cosI * cosI) / (n * n));
  const dx = (ca - cosI * mx) / n + cosT * mx;
  const dy = (-sa - cosI * my) / n + cosT * my;
  if (!(dx > 1e-6)) {
    throw new Error('Refraction: this ray, bent by the curved face, never reaches the flat face');
  }
  const hy = qy + (-qx / dx) * dy; // where it meets the flat face (x = 0)
  const inc = Math.atan2(-dy, dx);
  const sinOut = n * Math.sin(inc);
  traced.flat = inc;
  traced.tir = Math.abs(sinOut) >= 1;
  // Reflected: back into the block along (−dx, dy), out of the curved face at Q2.
  const hd2 = hy * dy;
  const sg = -hd2 + Math.sqrt(hd2 * hd2 - hy * hy + R * R);
  const q2x = -sg * dx;
  const q2y = hy + sg * dy;
  const nx = q2x / R;
  const ny = q2y / R;
  const cos2 = -dx * nx + dy * ny;
  const out2 = 1 - n * n * (1 - cos2 * cos2);
  if (!(out2 > 0)) {
    throw new Error(
      'Refraction: the reflected ray would be totally reflected again at the curved face',
    );
  }
  const k = Math.sqrt(out2);
  const fx = n * (-dx - cos2 * nx) + k * nx;
  const fy = n * (dy - cos2 * ny) + k * ny;
  const hd3 = q2x * fx + q2y * fy;
  const t3 = -hd3 + Math.sqrt(hd3 * hd3 - R * R + DISC_R * DISC_R);
  traced.reflectedRead = Math.atan2(-(q2y + t3 * fy), -(q2x + t3 * fx));
  traced.reflectedDir = Math.abs(inc);
  if (traced.tir) {
    traced.refractedRead = 0;
    traced.refractedDir = 0;
    return;
  }
  // Refracted into the air at the flat face along (cos u, −sin u), up to the disc's rim.
  const ex = Math.sqrt(1 - sinOut * sinOut);
  const hd4 = -hy * sinOut;
  const t4 = -hd4 + Math.sqrt(hd4 * hd4 - hy * hy + DISC_R * DISC_R);
  traced.refractedRead = Math.atan2(-(hy - t4 * sinOut), t4 * ex);
  traced.refractedDir = Math.asin(sinOut);
}

/** Whether light leaving the block (an offset ray) is totally reflected with the box at `alpha`. */
function tirAt(alpha: number, e: number, n: number): boolean {
  trace(alpha, e, n, true);
  return traced.tir;
}

/**
 * The ray box's angle (rad) beyond which the light is totally reflected at the flat face: asin(1/n)
 * leaving along a radius; for a ray off the centre, found by bisection (the largest angle that
 * still refracts). Infinity entering, or when no angle below 90° reflects totally.
 */
function criticalBox(inputs: Inputs): number {
  const n1 = n1Of(inputs);
  const n2 = n2Of(inputs);
  const e = inputs.rayOffset ?? 0;
  if (e === 0 || !leaving(inputs)) return criticalOf(n1, n2);
  const n = inputs.index ?? NaN;
  // The ray meets the flat face at α + δ (δ: what the curved face bends it by): keep that below 90°.
  const bent = Math.asin(e / BLOCK_R) - Math.asin(e / (n * BLOCK_R));
  const top = 89.9 * DEG - Math.max(bent, 0);
  if (!tirAt(top, e, n)) return Infinity;
  let [lo, hi] = [0, top];
  if (tirAt(lo, e, n)) return 0;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (tirAt(mid, e, n)) hi = mid;
    else lo = mid;
  }
  return lo;
}

/**
 * Everything that follows from the ray box's angle i. Under total internal reflection there is
 * no refracted ray: the `last…`, refraction and sine slots keep the last refracted ray's values.
 */
function derive(state: Float64Array, inputs: Inputs): void {
  const n1 = n1Of(inputs);
  const n2 = n2Of(inputs);
  const i = state[INCIDENCE] ?? 0;
  state[INCIDENCE_DEG] = i / DEG;
  if ((inputs.rayOffset ?? 0) !== 0) {
    deriveOffset(state, inputs, i);
    return;
  }
  state[REFLECTION] = i;
  state[REFLECTION_DEG] = i / DEG;
  state[REFLECTED_DIR] = i;
  const critical = criticalOf(n1, n2);
  const tir = i > critical;
  state[TIR] = tir ? 1 : 0;
  if (tir) {
    state[REFLECTANCE] = 1;
    return;
  }
  // At the critical angle n₁·sin i / n₂ is exactly 1, but rounds to either side of it for some n.
  const s = i >= critical ? 1 : Math.min(1, (n1 * Math.sin(i)) / n2);
  const t = Math.asin(s);
  state[REFLECTANCE] = fresnelReflectance(n1, n2, i, t);
  state[LAST_INCIDENCE] = i;
  state[LAST_INCIDENCE_DEG] = i / DEG;
  state[REFRACTION] = t;
  state[REFRACTION_DEG] = t / DEG;
  state[REFRACTED_DIR] = t;
  state[SIN_BLOCK] = leaving(inputs) ? Math.sin(i) : s;
  state[SIN_AIR] = leaving(inputs) ? s : Math.sin(i);
}

/**
 * `derive` for a ray off the disc's centre (`rayOffset` e ≠ 0, Phase N8d): the angles are what a
 * protractor reads — where each ray meets a rim, seen from the centre — and the rays are followed
 * (`trace`). The incidence i is the ray box's own angle, which is still what the student believes
 * the ray makes with the normal; the sines are of the angles read, so the slope of sin(air) against
 * sin(block) is no longer n. Under total internal reflection the last refracted ray's values are
 * kept, as ever.
 */
function deriveOffset(state: Float64Array, inputs: Inputs, i: number): void {
  const n = inputs.index ?? NaN;
  const leave = leaving(inputs);
  const e = inputs.rayOffset ?? 0;
  trace(i, e, n, leave);
  const reflected = Math.abs(traced.reflectedRead);
  state[REFLECTION] = reflected;
  state[REFLECTION_DEG] = reflected / DEG;
  state[REFLECTED_DIR] = traced.reflectedDir;
  state[TIR] = traced.tir ? 1 : 0;
  if (traced.tir) {
    state[REFLECTANCE] = 1;
    return;
  }
  const flat = Math.abs(traced.flat);
  const out = Math.abs(traced.refractedDir);
  state[REFLECTANCE] = leave
    ? fresnelReflectance(n, 1, flat, out)
    : fresnelReflectance(1, n, flat, out);
  const read = Math.abs(traced.refractedRead);
  state[LAST_INCIDENCE] = i;
  state[LAST_INCIDENCE_DEG] = i / DEG;
  state[REFRACTION] = read;
  state[REFRACTION_DEG] = read / DEG;
  state[REFRACTED_DIR] = out;
  state[SIN_BLOCK] = leave ? Math.sin(i) : Math.sin(read);
  state[SIN_AIR] = leave ? Math.sin(read) : Math.sin(i);
}

/**
 * Reflection and refraction of a narrow ray at the centre of the flat face of a semicircular
 * block on a ray-optics board — a simplified teaching model of geometrical optics, not a
 * lab-grade one. `direction` < 0.5: the ray comes from the air onto the flat face and enters
 * the block (n₁ = 1, n₂ = n); ≥ 0.5: it travels inside the block along a radius, crosses the
 * curved face undeviated and leaves through the flat face (n₁ = n, n₂ = 1), so beyond the
 * critical angle asin(1/n) it is totally reflected. At the flat face: reflection r′ = i; Snell's
 * law n₁·sin i = n₂·sin r; the fraction of the light reflected, the Fresnel reflectance of
 * unpolarised light (1 under total internal reflection). `index` n is the block's index
 * relative to air: air is taken as exactly 1 (it is 1.0003 at 589 nm, 15 °C, 101.3 kPa — a
 * 0.03 % effect), one wavelength (no dispersion), smooth, clear, isotropic, non-absorbing media,
 * an ideal ray (no beam width); the light reflected at the curved face is not counted.
 *
 * A run is the ray box turned at a steady `sweepRate` (°/s) from 0° to the set `angle` (°),
 * as a student turns the disc; the state depends only on the angle reached, so it is exact at
 * every step. A step is shortened to land exactly on the critical angle, so the last refracted
 * ray is the grazing one, and on the set angle, where the run ends.
 *
 * Setup inputs (Phase N8d, each optional — absent: as it should be): `rayOffset` e (m), the ray's
 * line standing that far off the disc's centre, perpendicular to itself, + towards the ray box's
 * side (the ray box slid on its mount): the ray is followed (`trace`) and the angles are those a
 * protractor reads at the rims, the refracted ray is no longer radial leaving the block, and the
 * values are no longer Snell's (the theory stays the law for a ray through the centre, so the
 * comparison shows how far off it stood); `rayAway` 1: the ray box faces away from the disc, the
 * run is refused.
 *
 * Variables: `incidence` i (rad) of the ray box, `reflection` (= i), each also in degrees;
 * `tir` 1 under total internal reflection, else 0; `reflectance` R (fraction, no unit); of the
 * last refracted ray (the current one unless totally reflected): `lastIncidence` (rad, and in
 * degrees), `refraction` r (rad, and in degrees), and the sines of its angles in the block
 * (`sinBlock`) and in air (`sinAir`), for which sin(air angle) = n·sin(block angle) both ways;
 * `refractedDir` and `reflectedDir` (rad), the real directions of the rays (for drawing them): the
 * angles read of a ray along a radius.
 */
export const refractionModel: SimulationModel = {
  id: 'optics.refraction',
  inputs: ['index', 'direction', 'angle', 'sweepRate'],
  variables: [
    'incidence',
    'incidenceDeg',
    'reflection',
    'reflectionDeg',
    'tir',
    'reflectance',
    'lastIncidence',
    'lastIncidenceDeg',
    'refraction',
    'refractionDeg',
    'sinBlock',
    'sinAir',
    'refractedDir',
    'reflectedDir',
  ],
  predictions: [
    'incidenceDeg',
    'reflectionDeg',
    'tir',
    'reflectance',
    'lastIncidenceDeg',
    'refraction',
    'refractionDeg',
    'sinBlock',
    'sinAir',
    'index',
    'criticalAngle',
    'criticalAngleDeg',
  ],

  init(inputs, state) {
    refuseInvalid(inputs);
    state.fill(0);
    derive(state, inputs);
  },

  step(state, dt, inputs) {
    const i = state[INCIDENCE] ?? 0;
    const target = (inputs.angle ?? 0) * DEG;
    if (i >= target) return 0;
    const rate = (inputs.sweepRate ?? 0) * DEG;
    const critical = criticalBox(inputs);
    const stop = i < critical && critical < target ? critical : target;
    let next = i + rate * dt;
    let h = dt;
    if (next >= stop) {
      next = stop;
      h = (stop - i) / rate;
    }
    state[INCIDENCE] = next;
    derive(state, inputs);
    return h;
  },

  isComplete: (state, inputs) => (state[INCIDENCE] ?? 0) >= (inputs.angle ?? 0) * DEG,

  /**
   * The theory at the set angle i, in closed form: r′ = i; for i up to the critical angle
   * r = asin(n₁·sin i / n₂) and R from the Fresnel equations; beyond it total internal
   * reflection, R = 1, and the last refracted ray is the grazing one at the critical angle
   * (r = 90°). The block's index n, the slope of sin(air angle) against sin(block angle). The
   * critical angle asin(1/n) only for a ray leaving the block: entering, there is none.
   */
  predict(inputs) {
    refuseInvalid(inputs);
    // The theory is the law for a ray through the centre, whatever the setup (Phase N8d: the
    // mistake is in where the ray stands, so what a protractor reads shows how far it is off).
    const n1 = n1Of(inputs);
    const n2 = n2Of(inputs);
    const i = (inputs.angle ?? 0) * DEG;
    const critical = criticalOf(n1, n2);
    const tir = i > critical;
    const last = tir ? critical : i;
    // At and past C the last refracted ray grazes: r = 90° exactly, as in derive().
    const t = i >= critical ? Math.PI / 2 : Math.asin(Math.min(1, (n1 * Math.sin(last)) / n2));
    const out = leaving(inputs);
    const theory: Record<string, number> = {
      incidenceDeg: i / DEG,
      reflectionDeg: i / DEG,
      tir: tir ? 1 : 0,
      reflectance: tir ? 1 : fresnelReflectance(n1, n2, i, t),
      lastIncidenceDeg: last / DEG,
      refraction: t,
      refractionDeg: t / DEG,
      sinBlock: Math.sin(out ? last : t),
      sinAir: Math.sin(out ? t : last),
      index: inputs.index ?? NaN,
    };
    if (critical < Infinity) {
      theory.criticalAngle = critical;
      theory.criticalAngleDeg = critical / DEG;
    }
    return theory;
  },
};
