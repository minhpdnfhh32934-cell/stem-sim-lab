import { quadRoots } from '@/core/math/quadratic';

export interface Stage {
  /** Finite duration in seconds; omitted only for the last, unbounded stage. */
  T?: number;
  a: number;
  /** Velocity set at the start of the stage; omitted means continuous. */
  v?: number;
}

export interface Track {
  x0: number;
  v0: number;
  stages: readonly Stage[];
}

export interface StageState {
  x: number;
  v: number;
  a: number;
  s: number;
  stageIndex: number;
}

export interface StageNode extends StageState {
  t: number;
}

const nearZero = (value: number, scale: number) =>
  Math.abs(value) <= 32 * Number.EPSILON * Math.max(1, scale);

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

/** Creates a validated track; malformed stage lists cannot reach an engine or scene. */
export function createTrack(x0: number, v0: number, stages: readonly Stage[]): Track {
  assertFinite(x0, 'x0');
  assertFinite(v0, 'v0');
  if (stages.length < 1 || stages.length > 4) throw new RangeError('A track needs 1 to 4 stages');
  stages.forEach((stage, index) => {
    const last = index === stages.length - 1;
    assertFinite(stage.a, `stage ${index + 1} acceleration`);
    if (stage.v !== undefined) assertFinite(stage.v, `stage ${index + 1} velocity`);
    if (last) {
      if (stage.T !== undefined || stage.a !== 0)
        throw new RangeError('The last stage must be unbounded with zero acceleration');
    } else if (stage.T === undefined || !Number.isFinite(stage.T) || stage.T < 0) {
      throw new RangeError('Every stage before the last needs a finite nonnegative duration');
    }
  });
  return { x0, v0, stages: stages.map((stage) => ({ ...stage })) };
}

function pathIn(v: number, a: number, time: number): number {
  const turn = a === 0 ? Infinity : -v / a;
  if (turn > 0 && turn < time)
    return Math.abs((v * turn) / 2) + (Math.abs(a) * (time - turn) ** 2) / 2;
  return Math.abs(v * time + (a * time * time) / 2);
}

/** Start-of-stage states, including zero-duration stages that pass their velocity onward. */
export function trackNodes(track: Track): StageNode[] {
  const nodes: StageNode[] = [];
  let t = 0;
  let x = track.x0;
  let v = track.v0;
  let s = 0;
  track.stages.forEach((stage, stageIndex) => {
    if (stage.v !== undefined) v = stage.v;
    nodes.push({ t, x, v, a: stage.a, s, stageIndex });
    if (stage.T !== undefined) {
      x += v * stage.T + (stage.a * stage.T * stage.T) / 2;
      s += pathIn(v, stage.a, stage.T);
      v += stage.a * stage.T;
      t += stage.T;
      // Out and back by the same distance ends at the start, not at 9e-16 m.
      if (nearZero(x, s)) x = 0;
    }
  });
  return nodes;
}

/** Exact piecewise state; negative time is treated as zero and boundaries are right-continuous. */
export function stateAt(track: Track, time: number): StageState {
  const t = Math.max(0, time);
  const nodes = trackNodes(track);
  let selected = nodes[nodes.length - 1];
  for (const node of nodes) {
    const stage = track.stages[node.stageIndex];
    if (!stage) continue;
    if (stage.T === undefined || (stage.T > 0 && t < node.t + stage.T)) {
      selected = node;
      break;
    }
  }
  if (!selected) throw new Error('A validated track has no stages');
  const stage = track.stages[selected.stageIndex];
  if (!stage) throw new Error('A validated stage index is missing');
  const elapsed = Math.max(0, t - selected.t);
  const v = selected.v + stage.a * elapsed;
  return {
    x: selected.x + selected.v * elapsed + (stage.a * elapsed * elapsed) / 2,
    v,
    a: stage.a,
    s: selected.s + pathIn(selected.v, stage.a, elapsed),
    stageIndex: selected.stageIndex,
  };
}

/** First time the track reaches x, including its initial position; null means never. */
export function timeAt(track: Track, x: number): number | null {
  assertFinite(x, 'x');
  const nodes = trackNodes(track);
  for (const node of nodes) {
    const stage = track.stages[node.stageIndex];
    if (!stage) continue;
    const c0 = node.x - x;
    const scale = Math.max(1, Math.abs(node.x), Math.abs(x));
    if (nearZero(c0, scale)) return node.t;
    const duration = stage.T;
    const roots = quadRoots(c0, node.v, stage.a / 2)
      .filter((root) => root >= 0 && (duration === undefined || root <= duration + 1e-12))
      .sort((a, b) => a - b);
    const first = roots[0];
    if (first !== undefined) return node.t + Math.min(first, duration ?? first);
  }
  return null;
}

function validateLimit(tMax: number): void {
  if (!Number.isFinite(tMax) || tMax < 0)
    throw new RangeError('tMax must be finite and nonnegative');
}

function intervalBounds(a: Track, b: Track, tMax: number): number[] {
  const times = new Set<number>([0, tMax]);
  for (const track of [a, b])
    for (const node of trackNodes(track)) if (node.t > 0 && node.t < tMax) times.add(node.t);
  return [...times].sort((x, y) => x - y);
}

/** First return to the same position after the tracks have separated; an initial overlap is ignored. */
export function meet(a: Track, b: Track, tMax: number): number | null {
  validateLimit(tMax);
  if (tMax === 0) return null;
  const bounds = intervalBounds(a, b, tMax);
  let separated = false;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const start = bounds[i] ?? 0;
    const end = bounds[i + 1] ?? tMax;
    const duration = end - start;
    if (duration <= 0) continue;
    const sa = stateAt(a, start);
    const sb = stateAt(b, start);
    const dx = sa.x - sb.x;
    const dv = sa.v - sb.v;
    const da = sa.a - sb.a;
    const scale = Math.max(1, Math.abs(sa.x), Math.abs(sb.x));
    const startsTogether = nearZero(dx, scale);
    if (separated && startsTogether) return start;
    if (!startsTogether) separated = true;

    let roots: number[];
    if (startsTogether) {
      if (da === 0) roots = [];
      else roots = [(-2 * dv) / da];
      if (dv !== 0 || da !== 0) separated = true;
    } else {
      roots = quadRoots(dx, dv, da / 2);
    }
    const tolerance = 1e-12 * Math.max(1, duration);
    const returnAt = roots
      .filter((root) => root > tolerance && root <= duration + tolerance)
      .sort((x, y) => x - y)[0];
    if (returnAt !== undefined && separated) return Math.min(end, start + returnAt);
  }
  return null;
}

export interface GapMaximum {
  /** First time the maximum B-minus-A gap occurs. */
  t: number;
  gap: number;
}

/** Maximum signed gap xB - xA; equal maxima retain the earliest time. */
export function maxGap(a: Track, b: Track, tMax: number): GapMaximum {
  validateLimit(tMax);
  const bounds = intervalBounds(a, b, tMax);
  let best: GapMaximum = { t: 0, gap: stateAt(b, 0).x - stateAt(a, 0).x };
  const consider = (t: number) => {
    const gap = stateAt(b, t).x - stateAt(a, t).x;
    // Round-off is no larger gap: after the speeds match it stays the same to the end.
    if (gap > best.gap + 1e-12 * Math.max(1, Math.abs(best.gap))) best = { t, gap };
  };
  for (let i = 0; i + 1 < bounds.length; i++) {
    const start = bounds[i] ?? 0;
    const end = bounds[i + 1] ?? tMax;
    const sa = stateAt(a, start);
    const sb = stateAt(b, start);
    consider(start);
    consider(end);
    const da = sb.a - sa.a;
    const dv = sb.v - sa.v;
    if (da !== 0) {
      const turn = -dv / da;
      if (turn > 0 && turn < end - start) consider(start + turn);
    }
  }
  return best;
}
