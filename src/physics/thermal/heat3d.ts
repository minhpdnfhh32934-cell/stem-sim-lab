/**
 * How much solid and liquid stand in the vessel of the 3D heating bench, and how high (pure, no
 * three.js; tested): the volumes drawn follow the shares melted and boiled of the lesson's model
 * exactly. Lengths in metres. Where a piece lies and which one melts first are illustrations.
 */
import { stateAt, type Stage } from './model';
import { shareDone } from './thermal3d';

/** Layers of pieces and pieces in each (one in the middle, six around it). */
const LAYERS = 4;
const PER_LAYER = 7;
export const PIECES = LAYERS * PER_LAYER;
/** The edge of a whole piece and the radius of the ring of six, as shares of the vessel's radius. */
const EDGE = 0.545;
const RING = 0.606;
/** Room between two layers, as a share of a piece's edge. */
const PITCH = 1.06;
/** Ice is 0.917 times as dense as water: that share of it is under water (DATA_REVIEW R3D-heat-1). */
export const ICE = 0.917;

export interface Contents {
  /** Height of the liquid's surface above the vessel's floor (m). */
  level: number;
  /** Edge and height of the centre of each piece (m). */
  edges: Float32Array;
  ys: Float32Array;
  /** Fixed places of the pieces across the vessel. */
  xs: Float32Array;
  zs: Float32Array;
}

/** Volume of all pieces before any melted. */
export const solidVolume = (r: number) => PIECES * (EDGE * r) ** 3;
/** Height of the liquid once everything has melted, and before any boils. */
export const fullLevel = (r: number, floats: boolean) =>
  ((floats ? ICE : 1) * solidVolume(r)) / (Math.PI * r * r);

/** How long each piece lasts: the lower layers melt first, the ones on top last. */
const LASTS = Float32Array.from({ length: PIECES }, (_, i) => {
  const layer = Math.floor(i / PER_LAYER);
  return 0.45 + (0.5 * layer) / (LAYERS - 1) + 0.05 * (((i * 5) % PER_LAYER) / PER_LAYER);
});

export function emptyContents(r: number): Contents {
  const xs = new Float32Array(PIECES);
  const zs = new Float32Array(PIECES);
  for (let i = 0; i < PIECES; i++) {
    const k = i % PER_LAYER;
    if (k === 0) continue;
    const a = (Math.PI / 3) * k + 0.55 * Math.floor(i / PER_LAYER);
    xs[i] = RING * r * Math.cos(a);
    zs[i] = RING * r * Math.sin(a);
  }
  return { level: 0, edges: new Float32Array(PIECES), ys: new Float32Array(PIECES), xs, zs };
}

/**
 * Fills `out` for `melted` (share turned liquid, 0–1) and `boiled` (share of the liquid gone, 0–1).
 * `floats`: ice, which floats and gives less water than its own volume; a metal's pieces stay on
 * the floor and its small change of volume is left out. No allocation.
 */
export function fillVessel(
  out: Contents,
  r: number,
  floats: boolean,
  melted: number,
  boiled: number,
): void {
  const area = Math.PI * r * r;
  if (melted >= 1) {
    out.edges.fill(0);
    out.ys.fill(0);
    out.level = fullLevel(r, floats) * (1 - boiled);
    return;
  }
  // The share left of piece i is 1 − x / LASTS[i]; x is found so that the shares add up.
  const left = PIECES * (1 - melted);
  let lo = 0;
  let hi = 1.01;
  for (let n = 0; n < 40; n++) {
    const x = (lo + hi) / 2;
    let sum = 0;
    for (const lasts of LASTS) sum += Math.max(0, 1 - x / lasts);
    if (sum > left) lo = x;
    else hi = x;
  }
  let height = 0;
  for (let layer = 0; layer < LAYERS; layer++) {
    let tallest = 0;
    for (let i = layer * PER_LAYER; i < (layer + 1) * PER_LAYER; i++) {
      const edge = EDGE * r * Math.cbrt(Math.max(0, 1 - lo / (LASTS[i] ?? 1)));
      out.edges[i] = edge;
      tallest = Math.max(tallest, edge);
    }
    const pitch = PITCH * tallest;
    for (let i = layer * PER_LAYER; i < (layer + 1) * PER_LAYER; i++)
      out.ys[i] = height + pitch / 2;
    height += pitch;
  }
  // The surface where the liquid fills the room the pieces leave below it.
  const liquid = (floats ? ICE : 1) * solidVolume(r) * melted;
  let up = 0;
  if (floats) {
    // It floats as deep as ICE of its volume lies under water. The water then stands as high as with
    // all of it melted: the heap pushes aside its own weight of water.
    lo = 0;
    hi = height;
    for (let n = 0; n < 40; n++) {
      const h = (lo + hi) / 2;
      if (submerged(out, h) > ICE * solidVolume(r) * (1 - melted)) hi = h;
      else lo = h;
    }
    up = Math.max(0, fullLevel(r, true) - lo);
    out.level = fullLevel(r, true);
  }
  // Metal, or ice with too little water to float in: the heap stands on the floor.
  if (up === 0) {
    lo = 0;
    hi = 3 * r;
    for (let n = 0; n < 40; n++) {
      const h = (lo + hi) / 2;
      if (area * h - submerged(out, h) > liquid) hi = h;
      else lo = h;
    }
    out.level = lo;
  }
  for (let i = 0; i < PIECES; i++) out.ys[i] = (out.ys[i] ?? 0) + up;
}

/** Volume of the pieces below the height h, when the whole heap is lifted by `up`. */
export function submerged(c: Contents, h: number, up = 0): number {
  let v = 0;
  for (let i = 0; i < PIECES; i++) {
    const e = c.edges[i] ?? 0;
    const floor = (c.ys[i] ?? 0) + up - e / 2;
    v += e * e * Math.min(e, Math.max(0, h - floor));
  }
  return v;
}

/** What the bench shows at τ: the shares melted and boiled, the heater, the boiling (model). */
export function benchAt(stages: readonly Stage[], tau: number) {
  const now = stateAt(stages, tau);
  const last = stages[stages.length - 1];
  const end = last ? last.start + last.dt : 0;
  const { kind } = now.stage;
  const done = shareDone(now.done);
  return {
    t: now.t,
    melted: kind === 'heatSolid' ? 0 : kind === 'melt' ? done : 1,
    boiled: kind === 'boil' ? done : 0,
    /** The heater is on from the start to the end of the plan. */
    heating: tau > 0 && tau < end,
    boiling: kind === 'boil' && done > 0 && done < 1,
  };
}
