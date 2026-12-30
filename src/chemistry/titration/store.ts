import { create } from 'zustand';
import { INDICATORS, equivalenceVolume, type Titration } from './titration';

export interface TitrationState extends Titration {
  /** NaOH added from the burette (mL). */
  vb: number;
  indicator: string;
}

/** Input limits: dilute solutions (the model ignores activity), a flask and burette scale. */
export const LIMITS = {
  c: { min: 0.001, max: 1 },
  va: { min: 1, max: 100 },
} as const;

/** V_b: the burette's end, where the opening run goes from 0. */
const DEFAULTS: TitrationState = { ca: 0.1, va: 10, cb: 0.1, vb: 20, indicator: 'phenolphthalein' };

export const useTitrationStore = create<TitrationState>()(() => ({ ...DEFAULTS }));

/** The burette runs to twice the equivalence volume, so both sides of the jump are visible. */
export function maxVolume(t: Titration): number {
  return 2 * equivalenceVolume(t);
}

/** The burette is read to a 2000th of its range (V_eq is on that grid)… */
export const VOLUME_STEPS = 2000;
/** … so its volumes are written with these decimals: 6 at V_eq = 0.001 mL, none at 10⁵ mL. */
export const volumeDecimals = (vMax: number) =>
  Math.max(0, Math.ceil(-Math.log10(vMax / VOLUME_STEPS) - 1e-9));

/** The added volume the views use: a stored V_b beyond the current burette range shows its end. */
export function addedVolume(s: TitrationState): number {
  return Math.min(s.vb, maxVolume(s));
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Applies (and validates) an input change. V_b is clamped only when the patch sets it (slider,
 * buttons, a restored file), so typing a concentration digit by digit keeps the NaOH added.
 */
export function setTitration(patch: Partial<TitrationState>): void {
  const next = { ...useTitrationStore.getState(), ...patch };
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const ca = ok(next.ca) ? clamp(next.ca, LIMITS.c.min, LIMITS.c.max) : DEFAULTS.ca;
  const cb = ok(next.cb) ? clamp(next.cb, LIMITS.c.min, LIMITS.c.max) : DEFAULTS.cb;
  const va = ok(next.va) ? clamp(next.va, LIMITS.va.min, LIMITS.va.max) : DEFAULTS.va;
  const vbMax = 'vb' in patch ? maxVolume({ ca, va, cb }) : Infinity;
  const vb = ok(next.vb) ? clamp(next.vb, 0, vbMax) : 0;
  const indicator = INDICATORS.some((i) => i.id === next.indicator)
    ? next.indicator
    : DEFAULTS.indicator;
  useTitrationStore.setState({ ca, cb, va, vb, indicator });
}
