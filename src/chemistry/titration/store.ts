import { create } from 'zustand';
import { formatNumber, type Locale } from '@/app/i18n';
import { decimalsFor } from '@/ui/fieldText';
import {
  INDICATORS,
  PKW,
  equivalenceVolume,
  indicatorAt,
  type Indicator,
  type Titration,
} from './titration';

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
const volumeDecimals = (vMax: number) =>
  Math.max(0, Math.ceil(-Math.log10(vMax / VOLUME_STEPS) - 1e-9));

/**
 * The added volume the views use: a stored V_b beyond the current burette range shows its end, and
 * one that is V_eq but for round-off (V_eq is always on the grid; the time bar's places have 12
 * digits) is V_eq.
 */
export function addedVolume(s: TitrationState): number {
  const veq = equivalenceVolume(s);
  const vb = Math.min(s.vb, maxVolume(s));
  return Math.abs(vb - veq) <= 1e-11 * veq ? veq : vb;
}

export const atEquivalence = (s: TitrationState): boolean =>
  addedVolume(s) === equivalenceVolume(s);

/** The decimals of the volumes: as many as tell V_b and V_eq apart, unless they are the same. */
export function volumePlaces(s: TitrationState): number {
  const [vb, veq] = [addedVolume(s), equivalenceVolume(s)];
  let d = volumeDecimals(maxVolume(s));
  while (!atEquivalence(s) && d < 15 && vb.toFixed(d) === veq.toFixed(d)) d++;
  return d;
}

/** A pH stays on its own side of the indicator's limits and of the pH at equivalence. */
export function pHPlaces(ind: Indicator, value: number): number {
  const there = Math.abs(value - PKW / 2) <= 1e-9;
  return decimalsFor(value, 2, (v) => {
    const { from, to } = indicatorAt(ind, v);
    return `${String(from)} ${String(to)} ${there ? '' : String(Math.sign(v - PKW / 2))}`;
  });
}

/** `d` decimals. 'negative': a pH of −4·10⁻¹⁵ (1 mol/L HCl) prints "0,00", not "-0,00". */
export const fixedText = (locale: Locale, v: number, d: number) =>
  formatNumber(locale, Number(v.toFixed(d)), {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
    signDisplay: 'negative',
  });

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
