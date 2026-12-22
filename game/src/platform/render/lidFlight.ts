/**
 * The flight of a burst capacitor's vent top (gap N9: the can's ejection), pure and deterministic:
 * no three.js, DOM or randomness, so a test can follow it to the millimetre.
 *
 * What is thrown, and why: a radial electrolytic capacitor vents at its top, through the cross
 * scored into the can's end. When the gas comes faster than the score can let it out, the end
 * tears round its crimped rim and the scored disc is blown off whole, while the can itself stays
 * seated on its rubber bung and leads (a bottom-vent part would throw the bung instead; this one
 * does not have one). What stays — the can torn open in petals, the winding pushed up — is the
 * circuit view's (`capacitorRemains`).
 *
 * The disc's flight is a plain ballistic arc (a 3 cm aluminium disc at a few m/s: its drag is a few
 * per cent of its weight over the flight, neglected), tumbling at a steady rate; it lands on the
 * board when it comes down over it, else on the bench under the board; it bounces once, losing most
 * of its speed, then lies flat (whichever face up its tumble left), and after a while fades away.
 * With reduced motion it does not fly: it lies by the can from the first frame, and fades the same.
 */

const GRAVITY = 9.81;
/** The share of its downward speed a bounce gives back up, and of its speed along the bench. */
export const LID_RESTITUTION = 0.3;
const LID_SLIDE = 0.5;
/** Below this upward speed (m/s) after landing it does not bounce: it lies there. */
const NO_BOUNCE = 0.35;
/** Its tumble after the bounce, as a share of before. */
const SPIN_KEPT = 0.4;
/** How long (s) it takes to fall flat once down, and how long it then lies and fades over. */
const SETTLE_S = 0.16;
export const LID_LIE_S = 8;
export const LID_FADE_S = 1.2;
/** Where it lies with reduced motion: this far (m) from the vent, the way it would have flown. */
const BESIDE = 0.035;

/** A lid's throw, relative to the vent at the instant of the burst (m, m/s, rad/s). */
export interface LidLaunch {
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
  /** Its tumble about a level axis square to its flight (rad/s; the sign: which way). */
  readonly spin: number;
  /** Its turn about the vertical while it flies (rad/s). */
  readonly yawRate: number;
  /** The board's top under the vent, and the bench's under the board: their heights (m, < 0). */
  readonly boardDy: number;
  readonly benchDy: number;
  /** The board's extent (x0, z0, x1, z1), relative to the vent. */
  readonly board: readonly [number, number, number, number];
  /** Reduced motion: no flight, it lies by the can at once. */
  readonly reduced: boolean;
}

/** Where a lid is at a moment (relative to the vent at the burst), and how it is turned. */
export interface LidPose {
  x: number;
  y: number;
  z: number;
  /** Its tumble (rad) about its level axis, and its turn about the vertical (rad). */
  tumble: number;
  yaw: number;
  /** 1 seen whole … 0 faded away. */
  fade: number;
  /** In the air, down (bounced or lying), or gone. */
  phase: 'flying' | 'down' | 'gone';
}

/** The legs of a lid's flight, worked out once per throw (`lidPath`): landings and their times. */
export interface LidPath {
  /** First landing: time (s) and place; the bounce's speed (0: it stayed). */
  t1: number;
  x1: number;
  y1: number;
  z1: number;
  bvx: number;
  bvy: number;
  bvz: number;
  /** Second landing (where it lies): time and place. */
  t2: number;
  x2: number;
  y2: number;
  z2: number;
  /** Its tumble where it lies (flat: a whole number of half turns). */
  rest: number;
}

/** The time (s) a body at height `y0` rising at `vy` comes down to height `floor` (≤ y0 or above). */
function fallTime(y0: number, vy: number, floor: number): number {
  const d = vy * vy + 2 * GRAVITY * (y0 - floor);
  return d <= 0 ? 0 : (vy + Math.sqrt(d)) / GRAVITY;
}

const onBoard = (b: LidLaunch['board'], x: number, z: number): boolean =>
  x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];

/** Where a leg from (x0, y0, z0) at (vx, vy, vz) comes down: on the board over it, else the bench. */
function land(
  l: LidLaunch,
  x0: number,
  y0: number,
  z0: number,
  vx: number,
  vy: number,
  vz: number,
): [number, number, number, number] {
  let t = fallTime(y0, vy, l.boardDy);
  if (onBoard(l.board, x0 + vx * t, z0 + vz * t) && y0 >= l.boardDy) {
    return [t, x0 + vx * t, l.boardDy, z0 + vz * t];
  }
  t = fallTime(y0, vy, l.benchDy);
  return [t, x0 + vx * t, l.benchDy, z0 + vz * t];
}

/** A throw's legs (into `out`, reused): its first landing, its bounce, where it comes to lie. */
export function lidPath(l: LidLaunch, out: LidPath): LidPath {
  if (l.reduced) {
    const h = Math.hypot(l.vx, l.vz);
    const ux = h > 1e-9 ? l.vx / h : 1;
    const uz = h > 1e-9 ? l.vz / h : 0;
    const x = ux * BESIDE;
    const z = uz * BESIDE;
    const y = onBoard(l.board, x, z) ? l.boardDy : l.benchDy;
    out.t1 = out.t2 = 0;
    out.x1 = out.x2 = x;
    out.y1 = out.y2 = y;
    out.z1 = out.z2 = z;
    out.bvx = out.bvy = out.bvz = 0;
    out.rest = 0;
    return out;
  }
  const [t1, x1, y1, z1] = land(l, 0, 0, 0, l.vx, l.vy, l.vz);
  out.t1 = t1;
  out.x1 = x1;
  out.y1 = y1;
  out.z1 = z1;
  const up = -(l.vy - GRAVITY * t1) * LID_RESTITUTION;
  if (up < NO_BOUNCE) {
    out.bvx = out.bvy = out.bvz = 0;
    out.t2 = t1;
    out.x2 = x1;
    out.y2 = y1;
    out.z2 = z1;
  } else {
    out.bvx = l.vx * LID_SLIDE;
    out.bvy = up;
    out.bvz = l.vz * LID_SLIDE;
    // Off the board's edge it drops to the bench; once on the bench it stays there.
    const [dt, x2, y2, z2] =
      y1 === l.boardDy
        ? land(l, x1, y1, z1, out.bvx, out.bvy, out.bvz)
        : (() => {
            const t = fallTime(y1, up, l.benchDy);
            return [t, x1 + out.bvx * t, l.benchDy, z1 + out.bvz * t] as const;
          })();
    out.t2 = t1 + dt;
    out.x2 = x2;
    out.y2 = y2;
    out.z2 = z2;
  }
  const landed = tumbleAt(l, out, out.t2);
  out.rest = Math.round(landed / Math.PI) * Math.PI;
  return out;
}

/** Its tumble at `t` while still in the air (rad). */
function tumbleAt(l: LidLaunch, p: LidPath, t: number): number {
  return t <= p.t1 ? l.spin * t : l.spin * p.t1 + l.spin * SPIN_KEPT * (t - p.t1);
}

/** How long (s) a throw is seen in all: its flight, lying, fading. */
export const lidLife = (p: LidPath): number => p.t2 + SETTLE_S + LID_LIE_S + LID_FADE_S;

/** The lid of throw `l` (its legs `p`, from `lidPath`) `t` s after the burst, into `out`. */
export function lidPose(l: LidLaunch, p: LidPath, t: number, out: LidPose): LidPose {
  const life = lidLife(p);
  if (t >= life) {
    out.phase = 'gone';
    out.fade = 0;
  } else {
    out.fade = Math.min(1, (life - t) / LID_FADE_S);
    out.phase = t < p.t2 ? 'flying' : 'down';
  }
  const s = Math.max(0, t);
  if (s < p.t1) {
    out.x = l.vx * s;
    out.y = l.vy * s - 0.5 * GRAVITY * s * s;
    out.z = l.vz * s;
  } else if (s < p.t2) {
    const u = s - p.t1;
    out.x = p.x1 + p.bvx * u;
    out.y = p.y1 + p.bvy * u - 0.5 * GRAVITY * u * u;
    out.z = p.z1 + p.bvz * u;
  } else {
    out.x = p.x2;
    out.y = p.y2;
    out.z = p.z2;
  }
  out.yaw = l.yawRate * Math.min(s, p.t2);
  if (s < p.t2) out.tumble = tumbleAt(l, p, s);
  else {
    // Down: it falls flat, eased, from the tumble it landed with.
    const landed = tumbleAt(l, p, p.t2);
    const k = Math.min(1, (s - p.t2) / SETTLE_S);
    const e = k * k * (3 - 2 * k);
    out.tumble = landed + (p.rest - landed) * e;
  }
  return out;
}
