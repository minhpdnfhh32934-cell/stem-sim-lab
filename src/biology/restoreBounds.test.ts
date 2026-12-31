import { beforeEach, describe, expect, it } from 'vitest';
import { useDogmaStore } from './central/state';
import { LV_START_MAX, phaseClickStart, useLogistic, useLv } from './ecology/store';
import { useEnzyme } from './enzyme/store';
import { hwModel3d, LEGIBLE_BEADS, LEGIBLE_FIGURES } from './genetics/hw3d/binding';
import { useHw3D } from './genetics/hw3d/store';
import { restoreHardyWeinberg } from './restoreBounds';
import { useDrift, useHw, useMendel } from './genetics/store';
import type { ModuleView } from '@/modules/types';
import {
  centralDogma,
  diffusionOsmosis,
  geneticDrift,
  hardyWeinberg,
  logisticGrowth,
  lotkaVolterra,
  mendel,
  michaelisMenten,
} from './modules';
import { useTransport } from './transport/store';

function restore(module: ModuleView, state: Record<string, unknown>): void {
  if (!module.state) throw new Error('Expected this biology module to expose state');
  module.state.set(state);
}

beforeEach(() => {
  useDogmaStore.setState(useDogmaStore.getInitialState(), true);
  useDrift.setState(useDrift.getInitialState(), true);
  useEnzyme.setState(useEnzyme.getInitialState(), true);
  useHw.setState(useHw.getInitialState(), true);
  useLogistic.setState(useLogistic.getInitialState(), true);
  useLv.setState(useLv.getInitialState(), true);
  useMendel.setState(useMendel.getInitialState(), true);
  useTransport.setState(useTransport.getInitialState(), true);
});

describe('biology project restore bounds', () => {
  it('drops an out-of-range Mendel value', () => {
    const before = useMendel.getState().loci;
    restore(mendel, { loci: 3 });
    expect(useMendel.getState().loci).toBe(before);
  });

  it('drops unsupported Mendel choices', () => {
    const before = useMendel.getState();
    restore(mendel, { dominance: ['incomplete', 'unknown'], p1: 'AX', view3d: 'true' });
    expect(useMendel.getState().dominance).toEqual(before.dominance);
    expect(useMendel.getState().p1).toBe(before.p1);
    expect(useMendel.getState().view3d).toBe(before.view3d);
  });

  it('restores a valid Mendel choice', () => {
    restore(mendel, { n: 100, view3d: false });
    expect(useMendel.getState().n).toBe(100);
    expect(useMendel.getState().view3d).toBe(false);
  });

  it('drops a negative Hardy–Weinberg count', () => {
    const before = useHw.getState().AA;
    restore(hardyWeinberg, { AA: -1 });
    expect(useHw.getState().AA).toBe(before);
  });

  it('drops a fractional Hardy–Weinberg count that the input rounds', () => {
    const before = useHw.getState().AA;
    restore(hardyWeinberg, { AA: 12.5 });
    expect(useHw.getState().AA).toBe(before);
  });

  it('restores valid Hardy–Weinberg counts', () => {
    restore(hardyWeinberg, { AA: 400, N: 20000 });
    expect(useHw.getState().AA).toBe(400);
    expect(useHw.getState().N).toBe(20000);
  });

  it('reopens a population larger than the boxes now take, and it can be drawn', () => {
    // An older version had no largest count: all three come back, or the population is another one.
    useHw.setState({ AA: 5 });
    const saved = { AA: 2_000_000, Aa: 900_000, aa: 100_000 };
    restore(hardyWeinberg, saved);
    expect(useHw.getState()).toMatchObject(saved);
    const most = Number.MAX_SAFE_INTEGER;
    for (const counts of [saved, { AA: most, Aa: most, aa: most }]) {
      restore(hardyWeinberg, counts);
      const model = hwModel3d(useHw.getState(), LEGIBLE_FIGURES, LEGIBLE_BEADS);
      expect(model.slots).toBeLessThanOrEqual(LEGIBLE_FIGURES);
      expect(model.beadSlots).toBeLessThanOrEqual(LEGIBLE_BEADS);
      expect(model.generations[0]?.pValue).toBeGreaterThanOrEqual(0);
    }
  });

  it('drops Hardy–Weinberg counts above the 3D display limit', () => {
    const before = useHw.getState().AA;
    restore(hardyWeinberg, { AA: 1e22 });
    expect(useHw.getState().AA).toBe(before);
  });

  it('drops both required out-of-range genetic drift values', () => {
    const before = useDrift.getState();
    restore(geneticDrift, { N: 1e9, p0: 1.5 });
    expect(useDrift.getState().N).toBe(before.N);
    expect(useDrift.getState().p0).toBe(before.p0);
  });

  it('drops a genetic drift seed the store cannot produce', () => {
    const before = useDrift.getState().seed;
    restore(geneticDrift, { seed: 1.5 });
    expect(useDrift.getState().seed).toBe(before);
  });

  it('restores valid genetic drift values', () => {
    restore(geneticDrift, { N: 250, p0: 0.7, seed: 2 });
    expect(useDrift.getState().N).toBe(250);
    expect(useDrift.getState().p0).toBe(0.7);
    expect(useDrift.getState().seed).toBe(2);
  });

  it('drops fractional drift counts and run lengths', () => {
    const before = useDrift.getState();
    restore(geneticDrift, { N: 7.2, generations: 150.5, runs: 2.5 });
    expect(useDrift.getState()).toMatchObject({
      N: before.N,
      generations: before.generations,
      runs: before.runs,
    });
  });

  it('drops an out-of-range logistic growth value', () => {
    const before = useLogistic.getState().N0;
    restore(logisticGrowth, { N0: 1501 });
    expect(useLogistic.getState().N0).toBe(before);
  });

  it('restores a valid logistic growth value', () => {
    restore(logisticGrowth, { K: 1500 });
    expect(useLogistic.getState().K).toBe(1500);
  });

  it('drops an out-of-range Lotka–Volterra value', () => {
    const before = useLv.getState().alpha;
    restore(lotkaVolterra, { alpha: 3.1 });
    expect(useLv.getState().alpha).toBe(before);
  });

  it('restores a valid Lotka–Volterra value', () => {
    restore(lotkaVolterra, { gamma: 2.5 });
    expect(useLv.getState().gamma).toBe(2.5);
  });

  it('keeps a start chosen by a click on the phase plane, below the sliders', () => {
    restore(lotkaVolterra, { x0: 0.349, y0: 0.32 });
    expect(useLv.getState()).toMatchObject({ x0: 0.349, y0: 0.32 });
    restore(lotkaVolterra, { x0: 0, y0: 2e4 });
    expect(useLv.getState()).toMatchObject({ x0: 0.349, y0: 0.32 });
  });

  it('a click far out on a wide phase plane sets a start that reopens', () => {
    // Extreme sliders and three clicks at 90 % of the plot reach (25 400, 12 900) (Codex, #459).
    const start = phaseClickStart(25400, 12900);
    expect(start).toEqual({ x0: LV_START_MAX, y0: LV_START_MAX });
    restore(lotkaVolterra, { x0: 1, y0: 1 });
    restore(lotkaVolterra, start);
    expect(useLv.getState()).toMatchObject(start);
    expect(phaseClickStart(0.34912, 12.345)).toEqual({ x0: 0.349, y0: 12.3 });
  });

  it('drops an out-of-range enzyme value', () => {
    const before = useEnzyme.getState().vmax;
    restore(michaelisMenten, { vmax: 51 });
    expect(useEnzyme.getState().vmax).toBe(before);
  });

  it('drops unsupported enzyme choices', () => {
    const before = useEnzyme.getState();
    restore(michaelisMenten, { kind: 'mixed', view: 'substrate', view3d: 'yes' });
    expect(useEnzyme.getState().kind).toBe(before.kind);
    expect(useEnzyme.getState().view).toBe(before.view);
    expect(useEnzyme.getState().view3d).toBe(before.view3d);
  });

  it('restores valid enzyme values and choices', () => {
    restore(michaelisMenten, {
      vmax: 20,
      kind: 'noncompetitive',
      view: 'time',
      view3d: false,
    });
    expect(useEnzyme.getState().vmax).toBe(20);
    expect(useEnzyme.getState().kind).toBe('noncompetitive');
    expect(useEnzyme.getState().view).toBe('time');
    expect(useEnzyme.getState().view3d).toBe(false);
  });

  it('drops an out-of-range transport value', () => {
    const before = useTransport.getState().tC;
    restore(diffusionOsmosis, { tC: 41 });
    expect(useTransport.getState().tC).toBe(before);
  });

  it('drops unsupported transport choices', () => {
    const before = useTransport.getState();
    restore(diffusionOsmosis, { mode: 'active', i: 4, view3d: 'yes' });
    expect(useTransport.getState().mode).toBe(before.mode);
    expect(useTransport.getState().i).toBe(before.i);
    expect(useTransport.getState().view3d).toBe(before.view3d);
  });

  it('restores valid transport values and choices', () => {
    restore(diffusionOsmosis, { mode: 'osmosis', i: 3, tC: 30, view3d: false });
    expect(useTransport.getState().mode).toBe('osmosis');
    expect(useTransport.getState().i).toBe(3);
    expect(useTransport.getState().tC).toBe(30);
    expect(useTransport.getState().view3d).toBe(false);
  });

  it('drops an out-of-range dogma mutation count', () => {
    const before = useDogmaStore.getState().count;
    restore(centralDogma, { count: 7 });
    expect(useDogmaStore.getState().count).toBe(before);
  });

  it('drops fractional dogma positions and deletion counts', () => {
    const before = useDogmaStore.getState();
    restore(centralDogma, { pos: 3.5, count: 3.5 });
    expect(useDogmaStore.getState().pos).toBe(before.pos);
    expect(useDogmaStore.getState().count).toBe(before.count);
  });

  it('drops unsupported dogma choices and overlong bases', () => {
    const before = useDogmaStore.getState();
    restore(centralDogma, {
      strand: 'sense',
      kind: 'frameshift',
      bases: 'ATGCATG',
      view3d: 'yes',
    });
    expect(useDogmaStore.getState().strand).toBe(before.strand);
    expect(useDogmaStore.getState().kind).toBe(before.kind);
    expect(useDogmaStore.getState().bases).toBe(before.bases);
    expect(useDogmaStore.getState().view3d).toBe(before.view3d);
  });

  it('reopens what the app saved after a shortened sequence or a switched kind', () => {
    // pos 7 (not the store's default 13): a dropped pos would show.
    restore(centralDogma, { input: 'ATG', pos: 7, kind: 'substitution', bases: 'T' });
    expect(useDogmaStore.getState()).toMatchObject({ input: 'ATG', pos: 7, bases: 'T' });
    restore(centralDogma, { kind: 'substitution', bases: 'ATG', pos: 13 });
    expect(useDogmaStore.getState()).toMatchObject({ kind: 'substitution', bases: 'ATG' });
  });

  it('restores valid dogma mutation values', () => {
    restore(centralDogma, {
      kind: 'insertion',
      bases: 'ATG',
      pos: 4,
      count: 3,
      view3d: false,
    });
    expect(useDogmaStore.getState().kind).toBe('insertion');
    expect(useDogmaStore.getState().bases).toBe('ATG');
    expect(useDogmaStore.getState().pos).toBe(4);
    expect(useDogmaStore.getState().count).toBe(3);
    expect(useDogmaStore.getState().view3d).toBe(false);
  });
});

it('a saved population opens on the counts it holds, not on a generation bred from them', () => {
  useHw3D.setState({ t: 10 });
  useHw.setState({ sample: { AA: 1, Aa: 2, aa: 3 } });
  restoreHardyWeinberg({ AA: 100, Aa: 0, aa: 0, N: 1000 });
  expect(useHw3D.getState()).toMatchObject({ t: 0, page: 0 });
  expect(useHw.getState()).toMatchObject({ AA: 100, Aa: 0, aa: 0, sample: null });
});
