import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleClock } from '@/modules/clock';
import { withReducedMotion } from '@/ui/three/testing';
import { centralDogmaClock, goToPhase, pointMutationClock } from './central/clock';
import { stepMoments } from './central/dogma3d/binding';
import { currentCoding, dogma3dFor, useDogma3D } from './central/dogma3d/store';
import { mutationAt, mutationModel3d, mutationSteps } from './central/mutation3d/binding';
import { stepCaption, stepName } from './central/mutation3d/facts';
import { useMutation3D } from './central/mutation3d/store';
import { useDogmaStore } from './central/state';
import { lvClock } from './ecology/clock';
import { LV_SAMPLES } from './ecology/data';
import { lotkaVolterra } from './ecology/ecology';
import { sampleAt } from './ecology/lv3d/binding';
import { useLv3D } from './ecology/lv3d/store';
import { useLv } from './ecology/store';
import { enzymeClock } from './enzyme/clock';
import { apparent } from './enzyme/enzyme';
import { paramsOf, sTopOf } from './enzyme/data';
import { enzymeModel3d, formsOf, frameAt } from './enzyme/enzyme3d/binding';
import { selectionCard } from './enzyme/enzyme3d/facts';
import { useEnzyme3D } from './enzyme/enzyme3d/store';
import { useEnzyme } from './enzyme/store';
import { mendelClock } from './genetics/clock';
import { MENDEL_TOTAL, stepEnd } from './genetics/mendel3d/binding';
import { useMendel3D } from './genetics/mendel3d/store';
import { useMendel } from './genetics/store';
import { centralDogma, diffusionOsmosis, mendel, michaelisMenten, pointMutation } from './modules';
import { transportClock } from './transport/clock';
import { osmosisOf } from './transport/osmosisData';
import { useTransport } from './transport/store';
import { fickTimeEnd } from './transport/transport';
import { osmosisModel3d, sampleIndex } from './transport/transport3d/osmosis';
import { useTransport3D } from './transport/transport3d/store';

const stores = [useDogmaStore, useEnzyme, useMendel, useTransport, useLv] as const;
const start = stores.map((s) => s.getState());
const places = [
  useDogma3D,
  useMutation3D,
  useEnzyme3D,
  useMendel3D,
  useTransport3D,
  useLv3D,
] as const;
const placed = places.map((s) => s.getState());
const clocks = [centralDogmaClock, pointMutationClock, mendelClock, enzymeClock, transportClock];

afterEach(() => {
  for (const clock of clocks) clock.play(false);
  stores.forEach((s, i) => {
    (s.setState as (v: unknown) => void)(start[i]);
  });
  places.forEach((s, i) => {
    (s.setState as (v: unknown) => void)(placed[i]);
  });
});

/** Plays to the end (at most two minutes) and gives the seconds it took. */
const playOut = (clock: ModuleClock) => {
  let s = 0;
  while (s < 120 && clock.advance(1 / 60)) s += 1 / 60;
  return s;
};

describe('biology lessons on the time bar (#495)', () => {
  it('DNA → mRNA → protein: transcription, then codon by codon, to the end', () => {
    const run = dogma3dFor(currentCoding()!);
    centralDogmaClock.open();
    expect(centralDogmaClock.get()).toMatchObject({ playing: true, kind: 'steps', at: 0 });
    expect(centralDogmaClock.get()?.text.vi).toBe(`Phiên mã 0/${run.clock.n}`);
    expect(playOut(centralDogmaClock)).toBeCloseTo(run.clock.total, 0);
    expect(useDogma3D.getState().t).toBe(run.clock.total);
    expect(centralDogmaClock.get()?.text.vi).toBe(`Dịch mã ${run.clock.steps}/${run.clock.steps}`);
    centralDogmaClock.reset();
    for (const t of [...stepMoments(run.clock).slice(1), run.clock.total]) {
      centralDogmaClock.step();
      expect(Math.abs(useDogma3D.getState().t - t)).toBeLessThan(0.0021);
    }
    goToPhase(run.clock.tlStart);
    expect(centralDogmaClock.get()?.text.vi).toBe(`Dịch mã 1/${run.clock.steps}`);
  });

  it('another sequence stops the run and is read from its start', () => {
    centralDogmaClock.play(true);
    centralDogmaClock.advance(2);
    useDogmaStore.setState({ input: 'ATG AAA TAA' });
    expect(centralDogmaClock.advance(0.1)).toBe(false);
    expect(useDogma3D.getState().t).toBe(0);
    useDogmaStore.setState({ input: 'ATGZ' });
    expect(centralDogmaClock.get()).toBeNull();
    expect(pointMutationClock.get()).toBeNull();
  });

  it('a point mutation: the DNA changes, then every codon from there on is read again', () => {
    useDogmaStore.setState({ input: 'TAC ATGGCTTTCAAAGGCTGGTAA GC', kind: 'deletion', pos: 10 });
    const m = mutationModel3d('TACATGGCTTTCAAAGGCTGGTAAGC', { kind: 'deletion', pos: 9, count: 1 });
    const steps = mutationSteps(m);
    // What the learner has just set shows what it did.
    expect(pointMutationClock.get()).toMatchObject({ at: steps, to: steps, playing: false });
    expect(mutationAt(m, steps)).toBe(m);
    pointMutationClock.open();
    expect(pointMutationClock.get()).toMatchObject({ playing: true, kind: 'steps', at: 0 });
    expect(pointMutationClock.get()?.text.vi).toBe('DNA bình thường');
    expect(mutationAt(m, 0).mutated).toBe(m.normal);
    playOut(pointMutationClock);
    expect(useMutation3D.getState().t).toBe(steps);
    pointMutationClock.seek(1);
    expect(pointMutationClock.get()?.text.vi).toBe('DNA thay đổi');
    // The codons before the change are read already; each step reads one more of the model's own.
    const before = mutationAt(m, 1).mutated.t.codons.length;
    expect(m.mutated.t.codons.slice(0, before)).toEqual(m.normal.t.codons.slice(0, before));
    for (let k = 2; k < steps; k++) {
      pointMutationClock.step();
      const read = mutationAt(m, k).mutated.t.codons;
      expect(read).toEqual(m.mutated.t.codons.slice(0, before + k - 1));
      expect(pointMutationClock.get()?.text.vi).toBe(
        `Bộ ba ${read.length}/${m.mutated.t.codons.length}`,
      );
    }
    // Another mutation while it plays: the run gives way.
    pointMutationClock.play(true);
    pointMutationClock.advance(0.1);
    useDogmaStore.setState({ pos: 12 });
    expect(pointMutationClock.advance(0.1)).toBe(false);
    expect(pointMutationClock.get()?.at).toBe(pointMutationClock.get()?.to);
  });

  it('Mendel: parents to offspring in four steps, Step by whole steps', () => {
    mendelClock.open();
    expect(mendelClock.get()).toMatchObject({ playing: true, kind: 'steps', at: 0 });
    expect(mendelClock.get()?.text.vi).toBe('Giảm phân · 1/4');
    expect(playOut(mendelClock)).toBeCloseTo(MENDEL_TOTAL, 0);
    expect(mendelClock.get()?.text.vi).toBe('Con lai · 4/4');
    mendelClock.reset();
    for (const k of [0, 1, 2, 3]) {
      mendelClock.step();
      expect(useMendel3D.getState().t).toBe(stepEnd(k));
    }
    useMendel.setState({ p1: 'AaBb', loci: 1 });
    expect(mendelClock.get()).toBeNull();
  });

  it('enzyme: [S] is turned up from 0 to the lesson’s own, which goes on following Km', () => {
    const km = apparent(paramsOf(useEnzyme.getState())).km;
    enzymeClock.open();
    expect(enzymeClock.get()).toMatchObject({ playing: true, kind: 'sweep', at: 0 });
    playOut(enzymeClock);
    expect(enzymeClock.get()?.at).toBe(km);
    expect(useEnzyme3D.getState().s).toBeNull();
    useEnzyme.setState({ km: 4 });
    expect(enzymeClock.get()?.at).toBe(apparent(paramsOf(useEnzyme.getState())).km);
    enzymeClock.play(true);
    playOut(enzymeClock);
    expect(useEnzyme3D.getState().s).toBe(sTopOf(useEnzyme.getState()));
    enzymeClock.seek(3);
    expect(enzymeClock.get()?.text).toEqual({ vi: '[S] = 3 mM', en: '[S] = 3 mM' });
  });

  it('enzyme: the time course runs in minutes to its end', () => {
    useEnzyme.setState({ view: 'time' });
    enzymeClock.open();
    expect(enzymeClock.get()).toMatchObject({ playing: true, kind: 'time', at: 0 });
    playOut(enzymeClock);
    expect(enzymeClock.get()).toMatchObject({ playing: false, at: enzymeClock.get()?.to });
    expect(enzymeClock.get()?.text.vi).toMatch(/^t = [\d,]+ phút$/);
    // The [S] of the other plot was not touched.
    expect(useEnzyme3D.getState().s).toBeNull();
  });

  it('diffusion runs on, span after span; osmosis starts at t = 0 in seconds', () => {
    const { v1, v2, pa } = useTransport.getState();
    const span = fickTimeEnd(v1, v2, pa);
    transportClock.open();
    for (let i = 0; i < 18 * 60; i++) transportClock.advance(1 / 60);
    expect(useTransport3D.getState().page).toBe(1);
    expect(useTransport3D.getState().t / span).toBeCloseTo(0.5, 1);
    expect(transportClock.get()?.playing).toBe(true);
    useTransport.setState({ mode: 'osmosis' });
    expect(transportClock.get()).toMatchObject({ playing: false, at: 0 });
    expect(useTransport3D.getState().page).toBe(0);
    expect(transportClock.get()?.to).toBe(osmosisOf(useTransport.getState()).tEnd);
    expect(transportClock.get()?.text.vi).toBe('t = 0 s (minh họa)');
  });

  it('files keep the inputs only, and one from before opens', () => {
    for (const [view, old] of [
      [centralDogma, { input: 'ATGAAATAA', strand: 'coding', view3d: true }],
      [pointMutation, { input: 'ATGAAATAA', kind: 'deletion', pos: 4, count: 1 }],
      [mendel, { loci: 1, p1: 'Aa', p2: 'aa' }],
      [michaelisMenten, { vmax: 5, km: 1, kind: 'none', view: 'time' }],
      [diffusionOsmosis, { mode: 'osmosis', c0: 2 }],
    ] as const) {
      view.state?.set(old);
      const kept = view.state?.get() ?? {};
      expect(kept).toMatchObject(old);
      expect(kept).not.toHaveProperty('t');
      expect(kept).not.toHaveProperty('step');
      expect(view.clock?.get()).toMatchObject({ playing: false });
    }
  });

  it('nothing starts by itself with reduced motion', () => {
    const restore = withReducedMotion();
    try {
      for (const clock of clocks) {
        const at = clock.get()?.at;
        clock.open();
        expect(clock.get()).toMatchObject({ playing: false, at });
      }
    } finally {
      restore();
    }
  });
});

describe('one moment on the bar, the picture and the chart', () => {
  it('predator–prey: every stop of the bar is a computed sample', () => {
    useLv.setState({ tEnd: 100 });
    const { alpha, beta, delta, gamma, x0, y0, tEnd } = useLv.getState();
    const traj = lotkaVolterra({ alpha, beta, delta, gamma }, x0, y0, tEnd, LV_SAMPLES);
    lvClock.reset();
    for (let i = 0; i < 5; i++) {
      lvClock.step();
      const { t } = useLv3D.getState();
      expect(traj.t[sampleAt(traj, t)]).toBeCloseTo(t, 9);
      expect(t).toBeGreaterThan(0);
    }
    lvClock.seek(41.337);
    const { t } = useLv3D.getState();
    expect(traj.t[sampleAt(traj, t)]).toBeCloseTo(t, 9);
  });

  it('osmosis: every stop of the bar is a computed sample', () => {
    useTransport.setState({ mode: 'osmosis' });
    const m = osmosisModel3d(osmosisOf(useTransport.getState()));
    transportClock.reset();
    for (let i = 0; i < 20; i++) {
      transportClock.step();
      const { t } = useTransport3D.getState();
      expect(m.traj.t[sampleIndex(m, t)]).toBeCloseTo(t, 9);
      expect(t).toBeGreaterThan(0);
    }
  });

  it('osmosis: another solution keeps the time, on a sample of the new run', () => {
    useTransport.setState({ mode: 'osmosis', i: 1 });
    transportClock.reset();
    transportClock.step();
    const before = useTransport3D.getState().t;
    useTransport.setState({ i: 2 });
    const m = osmosisModel3d(osmosisOf(useTransport.getState()));
    const { t } = useTransport3D.getState();
    expect(m.traj.t[sampleIndex(m, t)]).toBeCloseTo(t, 9);
    expect(Math.abs(t - before)).toBeLessThanOrEqual(m.tEnd / 240);
  });
});

describe('point mutation: the words of the first step', () => {
  const say = (v: number) => String(v);
  it('the same base again is no change', () => {
    const run = mutationModel3d('ATGGCTTGCAAATAA', {
      kind: 'substitution',
      pos: 3,
      base: 'G',
    });
    expect(run.effect).toBe('unchanged');
    expect(stepName(run, 1).vi).toBe('DNA không đổi');
    expect(stepCaption(run, 1, say).en).toContain('unchanged');
  });

  it('a start codon lost: the DNA changes, no codon is counted', () => {
    useDogmaStore.setState({ input: 'ATGGCTTGCAAATAA', kind: 'substitution', pos: 1, bases: 'C' });
    expect(pointMutationClock.get()?.text.vi).toBe('DNA thay đổi');
  });
});

it('an enzyme card’s numbers round to the count drawn, at any [S]', () => {
  const m = enzymeModel3d({ ...useEnzyme.getState(), view: 'rate' });
  const fmt = { sig: (v: number, d: number) => v.toPrecision(d), int: String } as never;
  let seen = 0;
  for (let s = 0.05; s < 20; s += 0.05) {
    const frame = frameAt(m, s);
    const forms = formsOf(frame.counts);
    const index = forms.indexOf('ES');
    if (index < 0) continue;
    const line = selectionCard(m, frame, forms, { kind: 'enzyme', index }, fmt)
      ?.lines.map((l) => /round\((\d+) × ([\d.e+-]+)\/([\d.e+-]+)\) = (\d+)/.exec(l.en))
      .find(Boolean);
    if (!line) continue;
    seen++;
    expect(Math.round((Number(line[1]) * Number(line[2])) / Number(line[3])), line[0]).toBe(
      Number(line[4]),
    );
  }
  expect(seen).toBeGreaterThan(100);
});
