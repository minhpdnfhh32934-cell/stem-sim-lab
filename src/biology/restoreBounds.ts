import { useDogmaStore, type DogmaState } from './central/state';
import {
  LETTERS,
  useDrift,
  useHw,
  useMendel,
  type DriftState,
  type HwState,
  type MendelState,
} from './genetics/store';
import { useLogistic, useLv, type LogisticState, type LvState } from './ecology/store';
import { useEnzyme, type EnzymeState } from './enzyme/store';
import { useTransport, type TransportState } from './transport/store';

function dropUnless<S extends object>(
  patch: Partial<S>,
  key: keyof S,
  allowed: (value: unknown) => boolean,
): void {
  const value: unknown = patch[key];
  if (value !== undefined && !allowed(value)) Reflect.deleteProperty(patch, key);
}

function inRange(min: number, max: number): (value: unknown) => boolean {
  return (value) =>
    typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function atLeast(min: number, integer: boolean): (value: unknown) => boolean {
  return (value) =>
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    (!integer || Number.isInteger(value));
}

function oneOf(value: unknown, choices: readonly (string | number)[]): boolean {
  return choices.some((choice) => choice === value);
}

function isBoolean(value: unknown): boolean {
  return typeof value === 'boolean';
}

function isDominancePair(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const pair = value as unknown[];
  return pair.every((item) => item === 'complete' || item === 'incomplete');
}

function mendelGenotypes(loci: 1 | 2): string[] {
  let options = [''];
  for (const letter of LETTERS.slice(0, loci)) {
    const lower = letter.toLowerCase();
    options = options.flatMap((genotype) => [
      genotype + letter + letter,
      genotype + letter + lower,
      genotype + lower + lower,
    ]);
  }
  return options;
}

export function restoreMendel(patch: Partial<MendelState>): void {
  const clean = { ...patch };
  // GeneticsViews.tsx: the loci radio group offers exactly 1 or 2.
  dropUnless(clean, 'loci', (value) => oneOf(value, [1, 2]));
  // GeneticsViews.tsx: each dominance select offers complete or incomplete.
  dropUnless(clean, 'dominance', isDominancePair);
  const loci = clean.loci ?? useMendel.getState().loci;
  const genotypes = mendelGenotypes(loci);
  // GeneticsViews.tsx: p1 and p2 selects use genotypeOptions for the selected loci.
  dropUnless(clean, 'p1', (value) => typeof value === 'string' && genotypes.includes(value));
  dropUnless(clean, 'p2', (value) => typeof value === 'string' && genotypes.includes(value));
  // GeneticsViews.tsx: offspring select offers exactly these values.
  dropUnless(clean, 'n', (value) => oneOf(value, [16, 100, 1000, 10000]));
  dropUnless(clean, 'view3d', isBoolean);
  useMendel.setState(clean);
}

export function restoreHardyWeinberg(patch: Partial<HwState>): void {
  const clean = { ...patch };
  // GeneticsViews.tsx: AA, Aa and aa inputs use min={0}; their onChange rounds to an integer.
  for (const key of ['AA', 'Aa', 'aa'] as const) dropUnless(clean, key, atLeast(0, true));
  // GeneticsViews.tsx: N input uses min={10}, max={100000}, and its onChange rounds to an integer.
  dropUnless(clean, 'N', (value) => inRange(10, 100000)(value) && Number.isInteger(value));
  useHw.setState(clean);
}

export function restoreDrift(patch: Partial<DriftState>): void {
  const clean = { ...patch };
  // GeneticsViews.tsx: N slider has min={5} and max={500}.
  dropUnless(clean, 'N', inRange(5, 500));
  // GeneticsViews.tsx: p0 slider has min={0.05} and max={0.95}.
  dropUnless(clean, 'p0', inRange(0.05, 0.95));
  // GeneticsViews.tsx: generations slider has min={20} and max={500}.
  dropUnless(clean, 'generations', inRange(20, 500));
  // GeneticsViews.tsx: runs slider has min={1} and max={30}.
  dropUnless(clean, 'runs', inRange(1, 30));
  // genetics/store.ts starts at 1; driftChips.ts increments the seed by 1.
  dropUnless(clean, 'seed', atLeast(1, true));
  useDrift.setState(clean);
}

export function restoreLogistic(patch: Partial<LogisticState>): void {
  const clean = { ...patch };
  // EcologyViews.tsx: N0 slider has min={1} and max={1500}.
  dropUnless(clean, 'N0', inRange(1, 1500));
  // EcologyViews.tsx: r slider has min={0.05} and max={2}.
  dropUnless(clean, 'r', inRange(0.05, 2));
  // EcologyViews.tsx: K slider has min={50} and max={2000}.
  dropUnless(clean, 'K', inRange(50, 2000));
  // EcologyViews.tsx: tEnd slider has min={5} and max={100}.
  dropUnless(clean, 'tEnd', inRange(5, 100));
  useLogistic.setState(clean);
}

export function restoreLotkaVolterra(patch: Partial<LvState>): void {
  const clean = { ...patch };
  // EcologyViews.tsx: alpha slider has min={0.1} and max={3}.
  dropUnless(clean, 'alpha', inRange(0.1, 3));
  // EcologyViews.tsx: beta slider has min={0.01} and max={0.5}.
  dropUnless(clean, 'beta', inRange(0.01, 0.5));
  // EcologyViews.tsx: delta slider has min={0.005} and max={0.3}.
  dropUnless(clean, 'delta', inRange(0.005, 0.3));
  // EcologyViews.tsx: gamma slider has min={0.1} and max={3}.
  dropUnless(clean, 'gamma', inRange(0.1, 3));
  // EcologyViews.tsx: the sliders give 1–100 and 1–50, but a click on the phase plane sets any
  // positive start inside the plot (x0 0.349 is a saved project of the app itself). The plot
  // reaches 1.1 × the run's largest value, and each click can widen it a little.
  // shortcut: a fixed cap of 10⁴ (the equilibrium is at most γ/δ = 600, α/β = 300), raise it if a
  // learner's own clicks ever reach it.
  dropUnless(clean, 'x0', (value) => inRange(0, 1e4)(value) && value !== 0);
  dropUnless(clean, 'y0', (value) => inRange(0, 1e4)(value) && value !== 0);
  // EcologyViews.tsx: tEnd slider has min={5} and max={100}.
  dropUnless(clean, 'tEnd', inRange(5, 100));
  useLv.setState(clean);
}

export function restoreEnzyme(patch: Partial<EnzymeState>): void {
  const clean = { ...patch };
  // EnzymeViews.tsx: vmax slider has min={1} and max={50}.
  dropUnless(clean, 'vmax', inRange(1, 50));
  // EnzymeViews.tsx: km slider has min={0.1} and max={20}.
  dropUnless(clean, 'km', inRange(0.1, 20));
  // EnzymeViews.tsx: kind select uses the Inhibition choices.
  dropUnless(clean, 'kind', (value) =>
    oneOf(value, ['none', 'competitive', 'noncompetitive', 'uncompetitive']),
  );
  // EnzymeViews.tsx: inhibitor slider has min={0} and max={20}.
  dropUnless(clean, 'inhibitor', inRange(0, 20));
  // EnzymeViews.tsx: ki slider has min={0.1} and max={20}.
  dropUnless(clean, 'ki', inRange(0.1, 20));
  // EnzymeViews.tsx: s0 slider has min={0.5} and max={100}.
  dropUnless(clean, 's0', inRange(0.5, 100));
  // EnzymeViews.tsx: view tabs use rate or time.
  dropUnless(clean, 'view', (value) => oneOf(value, ['rate', 'time']));
  dropUnless(clean, 'view3d', isBoolean);
  useEnzyme.setState(clean);
}

export function restoreTransport(patch: Partial<TransportState>): void {
  const clean = { ...patch };
  // TransportViews.tsx: mode selector branches between diffusion and osmosis.
  dropUnless(clean, 'mode', (value) => oneOf(value, ['diffusion', 'osmosis']));
  // TransportViews.tsx: pores slider has min={0} and max={8}.
  dropUnless(clean, 'pores', inRange(0, 8));
  // TransportViews.tsx: particles slider has min={20} and max={400}.
  dropUnless(clean, 'particles', inRange(20, 400));
  // TransportViews.tsx: c1 and c2 sliders have min={0} and max={20}.
  dropUnless(clean, 'c1', inRange(0, 20));
  dropUnless(clean, 'c2', inRange(0, 20));
  // TransportViews.tsx: v1 and v2 sliders have min={0.5} and max={5}.
  dropUnless(clean, 'v1', inRange(0.5, 5));
  dropUnless(clean, 'v2', inRange(0.5, 5));
  // TransportViews.tsx: pa slider has min={0.02} and max={1}.
  dropUnless(clean, 'pa', inRange(0.02, 1));
  // TransportViews.tsx: c0 slider has min={0.1} and max={5}.
  dropUnless(clean, 'c0', inRange(0.1, 5));
  // TransportViews.tsx: i select offers exactly 1, 2 or 3.
  dropUnless(clean, 'i', (value) => oneOf(value, [1, 2, 3]));
  // TransportViews.tsx: temperature slider has min={0} and max={40}.
  dropUnless(clean, 'tC', inRange(0, 40));
  // TransportViews.tsx: h0 slider has min={0.05} and max={0.5}.
  dropUnless(clean, 'h0', inRange(0.05, 0.5));
  dropUnless(clean, 'view3d', isBoolean);
  useTransport.setState(clean);
}

export function restoreDogma(patch: Partial<DogmaState>): void {
  const clean = { ...patch };
  // DogmaViews.tsx: strand selector offers coding or template.
  dropUnless(clean, 'strand', (value) => oneOf(value, ['coding', 'template']));
  // DogmaViews.tsx: kind select offers substitution, insertion or deletion.
  dropUnless(clean, 'kind', (value) => oneOf(value, ['substitution', 'insertion', 'deletion']));
  // DogmaViews.tsx: the sequence textarea has no maxLength, so input remains type-only.
  // DogmaViews.tsx: pos is clamped to the sequence when typed, but a sequence shortened later
  // keeps it (pos 13 with "ATG" is a saved project of the app itself): mutationOf clamps it.
  dropUnless(clean, 'pos', inRange(1, Number.MAX_SAFE_INTEGER));
  // DogmaViews.tsx: bases has maxLength 6 for an insertion, and stays when the kind is switched
  // to substitution afterwards (mutationOf then gives no mutation).
  dropUnless(clean, 'bases', (value) => typeof value === 'string' && value.length <= 6);
  // DogmaViews.tsx: deletion count uses min={1}, max={6}, and clamps in onChange.
  dropUnless(clean, 'count', inRange(1, 6));
  dropUnless(clean, 'view3d', isBoolean);
  useDogmaStore.setState(clean);
}
