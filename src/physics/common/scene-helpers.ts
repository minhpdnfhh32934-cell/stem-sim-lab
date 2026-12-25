import { DIM, toSI } from '@/core/units';
import type { LocalizedText } from '@/core/data/dataset';
import type { Locale } from '@/app/i18n/types';
import type { GraphDef, ParamDef, Params } from '../types';
import { fmtQty } from './tex';

export const L = (vi: string, en: string): LocalizedText => ({ vi, en });

/** Dash (px) for a curve that can lie exactly on another one (Eₓ on E); y₁ on the wave stage. */
export const DASH = [7, 5];
/** Dots (px): y₂ on the wave stage and graph alike, so the two patterns read the same in both. */
export const DOT = [3, 4];

/**
 * Gravity parameter shared by every scene that uses g (default comes from Settings).
 * Changing it restarts the run: most engines cannot apply a new g mid-run.
 */
export const gravityParam: ParamDef = {
  key: 'g',
  label: L('Gia tốc trọng trường', 'Gravitational acceleration'),
  symbol: 'g',
  kind: 'number',
  dim: DIM.acceleration,
  unit: 'm/s^2',
  min: 1,
  max: 25,
  step: 0.01,
};

/**
 * Gravity that can be changed while the simulation runs. Only for scenes whose engine
 * applies `setParam('g')` (and reports it as an intervention): the projectile engine.
 */
export const liveGravityParam: ParamDef = { ...gravityParam, live: true };

export const massParam = (key = 'm', max = 20, symbol = 'm'): ParamDef => ({
  key,
  label: L('Khối lượng', 'Mass'),
  symbol,
  kind: 'number',
  dim: DIM.mass,
  unit: 'kg',
  min: 0.01,
  max,
  step: 0.01,
});

/**
 * The first parameter outside its slider or its choices, as an error message: the controls keep to
 * them, a hand-edited project file may not.
 */
export function rangeErrors(defs: readonly ParamDef[], p: Params): LocalizedText[] {
  for (const { key, label, unit = '1', min = -Infinity, max = Infinity, choices } of defs) {
    const value = p[key] ?? NaN;
    const [lo, hi] = [toSI(min, unit), toSI(max, unit)];
    if (choices ? choices.some((c) => c.value === value) : value >= lo && value <= hi) continue;
    const allowed = (l: Locale) =>
      choices
        ? choices.map((c) => c.label[l]).join(' · ')
        : `${fmtQty(l, lo, unit)} – ${fmtQty(l, hi, unit)}`;
    return [
      choices
        ? L(
            `${label.vi} phải là một trong các giá trị: ${allowed('vi')}.`,
            `${label.en} must be one of: ${allowed('en')}.`,
          )
        : L(
            `${label.vi} phải nằm trong khoảng ${allowed('vi')}.`,
            `${label.en} must be within ${allowed('en')}.`,
          ),
    ];
  }
  return [];
}

/**
 * `rangeErrors` for slopes and for strings at an angle to the vertical. A problem may pass the
 * slider; from 90° on it is no slope, and the formulas still give a number there (a tension < 0).
 */
export const slantErrors = (defs: readonly ParamDef[], p: Params, ...keys: string[]) =>
  rangeErrors(
    defs.filter((d) => keys.includes(d.key)).map((d) => ({ ...d, min: 0, max: 89.9 })),
    p,
  );

/**
 * The first shown quantity with a sign the scene cannot take: `positive` ones must be above 0,
 * `notNegative` ones not below it. Only the scene knows which: a slider that starts at 0 may still
 * leave room for a negative value (a push downwards), and values past a slider's end stay usable,
 * as real problems have them (120 km between two cars).
 */
export function signErrors(
  defs: readonly ParamDef[],
  p: Params,
  positive: readonly string[],
  notNegative: readonly string[] = [],
): LocalizedText[] {
  for (const { key, label, when } of defs) {
    const value = p[key];
    if (value === undefined || when?.(p) === false) continue;
    if (positive.includes(key) && !(value > 0))
      return [L(`${label.vi} phải lớn hơn 0.`, `${label.en} must be greater than 0.`)];
    if (notNegative.includes(key) && !(value >= 0))
      return [L(`${label.vi} không được âm.`, `${label.en} must not be negative.`)];
  }
  return [];
}

/** Standard kinematics graphs for a point mass with x, y, vx, vy, ax, ay in the state. */
export function pointMassGraphs(
  idx: { x: number; y: number; vx: number; vy: number; ax: number; ay: number },
  energy?: {
    mass: (p: Record<string, number>) => number;
    g: (p: Record<string, number>) => number;
  },
): GraphDef[] {
  const graphs: GraphDef[] = [
    {
      id: 'position',
      title: L('Tọa độ theo thời gian', 'Position vs time'),
      yLabel: L('Tọa độ (m)', 'Position (m)'),
      series: [
        { id: 'x', label: L('x', 'x'), value: (s) => s[idx.x] ?? 0 },
        { id: 'y', label: L('y', 'y'), value: (s) => s[idx.y] ?? 0 },
      ],
    },
    {
      id: 'velocity',
      title: L('Vận tốc theo thời gian', 'Velocity vs time'),
      yLabel: L('Vận tốc (m/s)', 'Velocity (m/s)'),
      series: [
        { id: 'vx', label: L('vₓ', 'vₓ'), value: (s) => s[idx.vx] ?? 0 },
        { id: 'vy', label: L('v_y', 'v_y'), value: (s) => s[idx.vy] ?? 0 },
        {
          id: 'v',
          label: L('|v|', '|v|'),
          value: (s) => Math.hypot(s[idx.vx] ?? 0, s[idx.vy] ?? 0),
        },
      ],
    },
    {
      id: 'acceleration',
      title: L('Gia tốc theo thời gian', 'Acceleration vs time'),
      yLabel: L('Gia tốc (m/s²)', 'Acceleration (m/s²)'),
      series: [
        { id: 'ax', label: L('aₓ', 'aₓ'), value: (s) => s[idx.ax] ?? 0 },
        { id: 'ay', label: L('a_y', 'a_y'), value: (s) => s[idx.ay] ?? 0 },
      ],
    },
  ];
  if (energy) {
    graphs.push({
      id: 'energy',
      title: L('Năng lượng', 'Energy'),
      yLabel: L('Năng lượng (J)', 'Energy (J)'),
      series: [
        {
          id: 'K',
          label: L('Động năng W_đ', 'Kinetic K'),
          value: (s, p) => 0.5 * energy.mass(p) * ((s[idx.vx] ?? 0) ** 2 + (s[idx.vy] ?? 0) ** 2),
        },
        {
          id: 'U',
          label: L('Thế năng W_t', 'Potential U'),
          value: (s, p) => energy.mass(p) * energy.g(p) * (s[idx.y] ?? 0),
        },
        {
          id: 'E',
          label: L('Cơ năng W', 'Mechanical E'),
          value: (s, p) =>
            0.5 * energy.mass(p) * ((s[idx.vx] ?? 0) ** 2 + (s[idx.vy] ?? 0) ** 2) +
            energy.mass(p) * energy.g(p) * (s[idx.y] ?? 0),
        },
      ],
    });
  }
  return graphs;
}

/** Relative difference, used to report analytic-vs-numeric agreement. */
export function relDiff(a: number, b: number): number {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-12);
  return Math.abs(a - b) / scale;
}

/**
 * When a problem gives only one friction coefficient ("hệ số ma sát là 0,2"), use it for
 * both static and kinetic friction instead of mixing it with an unrelated default.
 */
export function pairFriction(
  p: Record<string, number>,
  sources: Record<string, 'problem' | 'default' | 'user'>,
): Record<string, number> {
  const out = { ...p };
  const sDef = sources.muS === 'default';
  const kDef = sources.muK === 'default';
  if (sDef && !kDef && p.muK !== undefined) out.muS = p.muK;
  if (kDef && !sDef && p.muS !== undefined) out.muK = p.muS;
  return out;
}
