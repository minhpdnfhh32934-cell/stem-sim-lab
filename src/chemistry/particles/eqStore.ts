import { create } from 'zustand';
import {
  SYSTEMS,
  equilibriumConstant,
  integrate,
  quotient,
  speciesOf,
  type EquilibriumSystem,
  type Kinetics,
} from './equilibrium';

export interface EqEvent {
  t: number;
  label: { vi: string; en: string };
}

interface Leg {
  t: number;
  c: Record<string, number>;
  T: number;
}

export interface EqState {
  systemId: string;
  kinetics: Kinetics;
  T: number;
  initial: Record<string, number>;
  /** Live concentrations and time. */
  c: Record<string, number>;
  t: number;
  /** Where the run starts and what every disturbance made of it: any moment follows from these. */
  legs: Leg[];
  /** The furthest moment of this run (s): the time bar's range does not shrink while it is dragged. */
  reached: number;
  history: { t: number[]; c: Record<string, number[]> };
  events: EqEvent[];
  version: number;
  /** The kinetics could not be computed (paused); cleared by Restart or Run. */
  stalled: boolean;
}

const DEFAULT_KINETICS: Kinetics = { kf0: 1, kr0: 0.25, eaf: 50e3, ear: 70e3, T0: 298.15 };

/** Input limits for the rate constants (at 298 K) and the activation energies. */
export const K_MAX = 1e6;
export const EA_MAX_KJ = 300;
/** Heating and cooling stay between these temperatures (K). */
export const T_MIN = 200;
export const T_MAX = 800;

/** Wall-clock budget of one animation tick; the numerical path stops early after it. */
const STEP_BUDGET_MS = 25;
/** Time between two samples of the chart (s), also across a jump of the time bar. */
const SAMPLE_S = 0.1;

export function systemOf(id: string): EquilibriumSystem {
  return SYSTEMS.find((s) => s.id === id) ?? (SYSTEMS[0] as EquilibriumSystem);
}

function initialFor(s: EquilibriumSystem): Record<string, number> {
  return Object.fromEntries(
    speciesOf(s).map((sp) => [sp, s.reactants.some((r) => r.species === sp) ? 1 : 0]),
  );
}

const emptyHistory = (s: EquilibriumSystem, c: Record<string, number>) => ({
  t: [0],
  c: Object.fromEntries(speciesOf(s).map((sp) => [sp, [c[sp] ?? 0]])),
});

export const useEqStore = create<EqState>()(() => {
  const s = systemOf('a+b-c');
  const init = initialFor(s);
  return {
    systemId: s.id,
    kinetics: DEFAULT_KINETICS,
    T: 298.15,
    initial: init,
    c: { ...init },
    t: 0,
    legs: [{ t: 0, c: init, T: 298.15 }],
    reached: 0,
    history: emptyHistory(s, init),
    events: [],
    version: 0,
    stalled: false,
  };
});

export function resetEq(
  patch: Partial<Pick<EqState, 'systemId' | 'kinetics' | 'T' | 'initial'>> = {},
) {
  const st = useEqStore.getState();
  const systemId = patch.systemId ?? st.systemId;
  const s = systemOf(systemId);
  const initial = patch.initial ?? (patch.systemId ? initialFor(s) : st.initial);
  useEqStore.setState({
    ...patch,
    systemId,
    initial,
    c: { ...initial },
    t: 0,
    legs: [{ t: 0, c: initial, T: patch.T ?? st.T }],
    reached: 0,
    history: emptyHistory(s, initial),
    events: [],
    version: st.version + 1,
    stalled: false,
  });
}

/**
 * Advances the kinetics by up to `dt` seconds of simulated time. Within the time budget the
 * full step is taken; a slow numerical step stops early (the animation slows down, accuracy is
 * kept). Throws IntegrationError when the kinetics cannot be computed.
 */
export function stepEq(dt: number): void {
  const st = useEqStore.getState();
  const s = systemOf(st.systemId);
  const r = integrate(s, st.kinetics, st.T, st.c, st.t, dt, Math.min(dt, SAMPLE_S), {
    deadline: performance.now() + STEP_BUDGET_MS,
  });
  const t = r.t[r.t.length - 1] ?? st.t;
  if (!(t > st.t)) return;
  const history = st.history;
  history.t.push(...r.t.slice(1));
  for (const sp of speciesOf(s))
    (history.c[sp] ??= []).push(...r.c.slice(1).map((c) => c[sp] ?? 0));
  if (history.t.length > 3000) {
    const old = history.t.length - 3000;
    history.t.splice(0, old);
    for (const arr of Object.values(history.c)) arr.splice(0, old);
  }
  useEqStore.setState({
    c: r.final,
    t,
    reached: Math.max(st.reached, t),
    version: st.version + 1,
  });
}

/** Moves the run to `time`: back to the last change before it, then on by the same kinetics. */
export function moveEq(time: number): void {
  const st = useEqStore.getState();
  if (time < st.t) {
    const leg = st.legs.findLast((x) => x.t <= time) ?? st.legs[0];
    if (!leg) return;
    const { history } = st;
    const later = history.t.findIndex((t) => t > leg.t);
    if (later >= 0) for (const list of [history.t, ...Object.values(history.c)]) list.splice(later);
    if (history.t.length === 0) arrive(leg);
    else useEqStore.setState({ c: { ...leg.c }, T: leg.T, t: leg.t, version: st.version + 1 });
  }
  for (;;) {
    const { t, legs } = useEqStore.getState();
    if (t >= time) return;
    const next = legs.find((x) => x.t > t && x.t <= time);
    const to = next?.t ?? time;
    stepEq(to - t);
    const now = useEqStore.getState();
    // The step ran out of its time budget: the run is as far as it could be computed.
    if (now.t < to - 1e-9) return;
    if (!next) return;
    arrive(next);
  }
}

/** The mixture as a disturbance leaves it, at its own moment: a jump on the chart. */
function arrive({ c, T, t }: Leg) {
  const { history, systemId, version } = useEqStore.getState();
  history.t.push(t);
  for (const sp of speciesOf(systemOf(systemId))) (history.c[sp] ??= []).push(c[sp] ?? 0);
  useEqStore.setState({ c: { ...c }, T, t, version: version + 1 });
}

/** Le Chatelier disturbances (applied instantly, recorded on the timeline). */
export function disturb(
  kind: 'add' | 'remove' | 'heat' | 'cool' | 'compress' | 'expand',
  species?: string,
) {
  const st = useEqStore.getState();
  const c = { ...st.c };
  let T = st.T;
  let label = { vi: '', en: '' };
  if (kind === 'add' && species) {
    c[species] = (c[species] ?? 0) + 0.5;
    label = { vi: `Thêm ${species}`, en: `Add ${species}` };
  } else if (kind === 'remove' && species) {
    c[species] = (c[species] ?? 0) * 0.5;
    label = { vi: `Lấy bớt ½ ${species}`, en: `Remove ½ of ${species}` };
  } else if (kind === 'heat' || kind === 'cool') {
    T = Math.min(T_MAX, Math.max(T_MIN, T + (kind === 'heat' ? 25 : -25)));
    label =
      kind === 'heat' ? { vi: 'Tăng nhiệt độ', en: 'Heat' } : { vi: 'Giảm nhiệt độ', en: 'Cool' };
  } else if (kind === 'compress' || kind === 'expand') {
    const f = kind === 'compress' ? 2 : 0.5;
    for (const k of Object.keys(c)) c[k] = (c[k] ?? 0) * f;
    label =
      kind === 'compress'
        ? { vi: 'Nén: thể tích ½ (áp suất ×2)', en: 'Compress: ½ volume (×2 pressure)' }
        : { vi: 'Giãn: thể tích ×2', en: 'Expand: ×2 volume' };
  }
  // Gone back to an earlier moment, the run takes another way from here.
  useEqStore.setState({
    legs: [...st.legs.filter((x) => x.t < st.t), { t: st.t, c, T }],
    events: [...st.events.filter((x) => x.t <= st.t), { t: st.t, label }],
    reached: st.t,
  });
  arrive({ c, T, t: st.t });
}

export function currentQK(): { Q: number; K: number } {
  const st = useEqStore.getState();
  const s = systemOf(st.systemId);
  return { Q: quotient(s, st.c), K: equilibriumConstant(st.kinetics, st.T) };
}
