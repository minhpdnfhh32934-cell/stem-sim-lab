/**
 * The nine biology lessons told on the shared time bar (#495): each plays from its start to its
 * end and stops, a scrub shows what the lesson's own model gives there, the learner's own change
 * ends the run, an older file opens and reduced motion starts nothing.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleView } from '@/modules/types';
import { withReducedMotion } from '@/ui/three/testing';
import { chromosomeClock } from './chromosome/clock';
import { STRUCTURES, structureChange } from './chromosome/model';
import { LOWEST, lowerRow } from './chromosome/rows';
import { restoreChromosome } from './chromosome/store';
import { pyramidClock, toleranceClock } from './ecology12/clock';
import { PyramidStage, ToleranceStage } from './ecology12/Ecology12Views';
import { PYRAMIDS, efficiencies, zoneAt } from './ecology12/model';
import { restorePyramid, restoreTolerance, useTolerance } from './ecology12/store';
import { evolutionClock } from './evolution/clock';
import { EvolutionStage } from './evolution/EvolutionViews';
import { OLDEST_FIRST, restoreEvolution, useEvolution } from './evolution/store';
import { linkageClock } from './linkage/clock';
import { LinkageStage } from './linkage/LinkageViews';
import { gameteShares } from './linkage/model';
import { restoreLinkage } from './linkage/store';
import { cellToDna } from './modules';
import { operonClock } from './operon/clock';
import { OperonStage } from './operon/OperonViews';
import { restoreOperon } from './operon/store';
import { crossClock } from './sexlinked/clock';
import { SexLinkedStage } from './sexlinked/SexLinkedViews';
import { restoreSexLinked } from './sexlinked/store';
import { virusStructure } from './sh10Modules';
import * as sh12 from './sh12Modules';

type Row = readonly [string, ModuleView, prepare: () => void, change: () => void];
const LESSONS: readonly Row[] = [
  [
    'lacOperon',
    sh12.lacOperon,
    () => {
      restoreOperon({ lactose: true, lacI: 'normal', operator: 'normal' });
    },
    () => {
      restoreOperon({ lactose: false });
    },
  ],
  [
    'chromosomeMutation',
    sh12.chromosomeMutation,
    () => {
      restoreChromosome({ tab: 'structure', structure: 'deletion' });
    },
    () => {
      restoreChromosome({ structure: 'inversion' });
    },
  ],
  [
    'geneLinkage',
    sh12.geneLinkage,
    () => {
      restoreLinkage({ tab: 'testcross', parent: 'female', cells: 0.34 });
    },
    () => {
      restoreLinkage({ cells: 0.2 });
    },
  ],
  [
    'sexLinkage',
    sh12.sexLinkage,
    () => {
      restoreSexLinked({ mother: 'AA', father: 'a' });
    },
    () => {
      restoreSexLinked({ mother: 'aa' });
    },
  ],
  [
    'ecosystemEnergy',
    sh12.ecosystemEnergy,
    () => {
      restorePyramid({ pyramid: 'springs' });
    },
    () => {
      restorePyramid({ pyramid: 'springs' });
    },
  ],
  [
    'ecologicalFactors',
    sh12.ecologicalFactors,
    () => {
      restoreTolerance({ t: 50 });
    },
    () => {
      restoreTolerance({ t: 41 });
    },
  ],
  [
    'evolutionEvidence',
    sh12.evolutionEvidence,
    () => {
      restoreEvolution({ tab: 'timescale', period: OLDEST_FIRST[0]?.id });
    },
    () => {
      restoreEvolution({ period: 'jurassic' });
    },
  ],
  [
    'cellToDna',
    cellToDna,
    () => {
      cellToDna.state?.set({ level: 0 });
    },
    () => {
      cellToDna.state?.set({ level: 3 });
    },
  ],
  [
    'virusStructure',
    virusStructure,
    () => {
      virusStructure.state?.set({ enveloped: true, stage: 0 });
    },
    () => {
      virusStructure.state?.set({ stage: 2 });
    },
  ],
];
const clockOf = (m: ModuleView) => {
  if (!m.clock) throw new Error('no clock');
  return m.clock;
};

afterEach(() => {
  cleanup();
  for (const [, m, prepare] of LESSONS) {
    clockOf(m).play(false);
    prepare();
  }
});

describe.each(LESSONS)('%s on the time bar', (_id, module, prepare, change) => {
  const clock = clockOf(module);

  it('runs from its start to its end and stops; the saved inputs keep their fields', () => {
    prepare();
    const keys = Object.keys(module.state?.get() ?? {});
    clock.reset();
    clock.play(true);
    const { from, to } = clock.get() ?? { from: NaN, to: NaN };
    expect(clock.get()?.at).toBe(from);
    let last = from;
    let frames = 0;
    while (clock.advance(1 / 60)) {
      const at = clock.get()?.at ?? NaN;
      expect(at).toBeGreaterThanOrEqual(last);
      last = at;
      frames++;
    }
    expect(clock.get()).toMatchObject({ at: to, playing: false });
    // Long enough to follow, short enough to watch whole.
    expect(frames / 60).toBeGreaterThan(6);
    expect(frames / 60).toBeLessThan(30);
    expect(Object.keys(module.state?.get() ?? {})).toEqual(keys);
    expect(JSON.stringify(module.state?.get())).not.toMatch(/course|gone/);
  });

  it('the learner’s own change ends the run where they put it', () => {
    prepare();
    clock.reset();
    clock.play(true);
    clock.advance(1);
    change();
    const chosen = clock.get()?.at;
    const inputs = module.state?.get();
    expect(clock.advance(1 / 60)).toBe(false);
    expect(clock.get()).toMatchObject({ at: chosen, playing: false });
    expect(module.state?.get()).toEqual(inputs);
  });

  it('opens an older file, which knows no place on the bar, and a damaged place', () => {
    prepare();
    const saved = module.state?.get() ?? {};
    const rest = clock.get()?.at;
    clock.seek((clock.get()?.to ?? 0) / 2);
    module.state?.set(saved);
    expect(clock.get()?.at).toBe(rest);
    module.state?.set({ ...saved, course: 'x', gone: NaN });
    expect(clock.get()?.at).toBe(rest);
  });

  it('starts by itself, but not with reduced motion', () => {
    prepare();
    // A sweep stays at its first value when the learner chose it.
    if (clock.get()?.kind === 'sweep') change();
    const restore = withReducedMotion();
    clock.open();
    restore();
    expect(clock.get()?.playing).toBe(false);
    clock.open();
    expect(clock.get()?.playing).toBe(true);
  });
});

const seen = (el: Element | null) => (el ? getComputedStyle(el).visibility !== 'hidden' : false);

describe('a scrub shows what the lesson’s model gives there', () => {
  it('lac operon: transcribed only once RNA polymerase has got past O', () => {
    restoreOperon({ lactose: true });
    operonClock.seek(0);
    const { container } = render(<OperonStage />);
    const verdict = () => container.querySelector('.operon__verdict')?.textContent;
    const enzymes = () => [...container.querySelectorAll('.operon__enzymes li')].filter(seen);
    const reason = () => container.querySelector('.operon__reason')?.textContent;
    // The outcome and its reason agree from the first moment on.
    expect(verdict()).toBe('Kết quả: các gene cấu trúc được phiên mã');
    expect(reason()).toMatch(/phiên mã các gene cấu trúc/);
    expect(container.querySelectorAll('.operon__gene--on')).toHaveLength(0);
    expect(enzymes()).toHaveLength(0);
    cleanup();
    operonClock.seek(3);
    const after = render(<OperonStage />).container;
    expect(after.querySelector('.operon__verdict')?.textContent).toBe(
      'Kết quả: các gene cấu trúc được phiên mã',
    );
    expect(after.querySelectorAll('.operon__gene--on')).toHaveLength(3);
    // Without lactose they never are, wherever the bar stands.
    restoreOperon({ lactose: false });
    for (const at of [0, 0.5, 1, 1.5, 2]) {
      cleanup();
      operonClock.seek(at);
      const off = render(<OperonStage />).container;
      expect(off.querySelector('.operon__verdict')?.textContent).toMatch(/không được/);
      expect(off.querySelector('.operon__mrna')).toBeNull();
    }
  });

  it('gene linkage in 2D: the four gametes are kinds of eggs, not four eggs of one cell', () => {
    restoreLinkage({ tab: 'testcross', parent: 'female', cells: 0.34 });
    const { container } = render(<LinkageStage />);
    expect(container).toHaveTextContent('ruồi cái chỉ cho một trứng');
    expect(container).toHaveTextContent('tế bào không trao đổi chéo chỉ cho BV hoặc bv');
    act(() => {
      restoreLinkage({ parent: 'male' });
    });
    expect(container).not.toHaveTextContent('chỉ cho một trứng');
    expect(container).not.toHaveTextContent('Hình vẽ một tế bào có trao đổi chéo');
  });

  it('chromosome mutations: from the chromosome before to the model’s chromosome after', () => {
    const row = (s: (typeof STRUCTURES)[number], at: number | null) =>
      lowerRow(s, at)
        .filter((p) => p.gene !== null && (p.role !== 'lost' || p.at.fade === 0))
        .sort((a, b) => a.at.x - b.at.x)
        .map((p) => p.gene)
        .join('');
    for (const s of STRUCTURES) {
      const { before, after } = structureChange(s);
      expect([...new Set(row(s, 0))].join('')).toBe(before.join(''));
      expect(row(s, null)).toBe(after.join(''));
      // A lost piece stays in sight, faded and clearly off the shortened chromosome.
      const end = lowerRow(s, null);
      const near = end
        .filter((p) => p.role === 'lost')
        .flatMap((p) =>
          end
            .filter((q) => q.role !== 'lost')
            .map((q) => Math.hypot(p.at.x - q.at.x, p.at.y - q.at.y)),
        );
      expect(Math.min(...near)).toBeGreaterThan(1);
      // Nothing on the move leaves the picture.
      for (let at = 0; at < 4; at += 0.05)
        for (const p of lowerRow(s, at)) expect(p.at.y + 0.5).toBeLessThan(LOWEST);
      restoreChromosome({ tab: 'structure', structure: s });
      expect(chromosomeClock.get()?.to).toBe(4);
    }
    restoreChromosome({ tab: 'down' });
    expect(chromosomeClock.get()).toBeNull();
  });

  it('gene linkage: shares of the model, in words only once they are there', () => {
    restoreLinkage({ tab: 'testcross', parent: 'female', cells: 0.34 });
    linkageClock.seek(2);
    const { container } = render(<LinkageStage />);
    expect(container.textContent).not.toContain('41,5 %');
    cleanup();
    linkageClock.seek(4);
    const end = render(<LinkageStage />).container;
    const shares = gameteShares(0.17);
    expect([...end.querySelectorAll('.bar-list__value')].map((v) => v.textContent)).toEqual(
      [shares.BV, shares.bv, shares.Bv, shares.bV].map(
        (x) => `${String(Math.round(1e4 * x) / 100).replace('.', ',')} %`,
      ),
    );
    expect(linkageClock.get()?.text.vi).toBe('Đời con Fa');
    linkageClock.seek(2);
    expect(linkageClock.get()?.text.vi).toBe('Trao đổi chéo');
    restoreLinkage({ parent: 'male' });
    linkageClock.seek(2);
    expect(linkageClock.get()?.text.vi).toBe('Không trao đổi chéo');
    restoreLinkage({ tab: 'counts' });
    expect(linkageClock.get()).toBeNull();
  });

  it('sex linkage: a class is listed once all its cells of the cross are there', () => {
    restoreSexLinked({ mother: 'Aa', father: 'A' });
    const listed = (at: number) => {
      cleanup();
      crossClock.seek(at);
      const { container } = render(<SexLinkedStage />);
      return [...container.querySelectorAll('.heredity__result li')].filter(seen).length;
    };
    expect(listed(0)).toBe(0);
    expect(listed(2)).toBe(0);
    const all = listed(4);
    expect(all).toBeGreaterThan(2);
    const middle = [3.2, 3.4, 3.6, 3.8].map(listed);
    expect(middle).toEqual([...middle].sort((a, b) => a - b));
    expect(middle[0]).toBeLessThan(all);
  });

  it('energy: each transfer is the data’s, and only an energy pyramid has one', () => {
    const springs = PYRAMIDS.find((p) => p.id === 'springs');
    if (!springs) throw new Error('no springs');
    restorePyramid({ pyramid: 'springs' });
    for (let at = 0; at <= springs.levels.length; at++) {
      cleanup();
      pyramidClock.seek(at);
      const { container } = render(<PyramidStage />);
      const rows = [...container.querySelectorAll('.eco-pyramid__label')].filter(seen);
      expect(rows).toHaveLength(at);
      const lines = [...container.querySelectorAll('.eco-efficiency li')].filter(seen);
      expect(lines).toHaveLength(Math.max(0, at - 1));
    }
    const text = document.querySelector('.eco-efficiency')?.textContent ?? '';
    // 20810 − 3368: the lesson's own two numbers.
    expect(text.replace(/\D/g, '')).toContain('17442');
    expect(efficiencies(springs)[0]).toBeCloseTo(3368 / 20810, 12);
    for (const p of PYRAMIDS) {
      restorePyramid({ pyramid: p.id });
      expect(pyramidClock.get() === null).toBe(p.kind !== 'energy');
    }
  });

  it('tolerance: every zone of the model comes by, with its own sentence', () => {
    const zones = new Set<string>();
    for (let t = -10; t <= 50; t += 5) {
      cleanup();
      toleranceClock.seek(t);
      expect(useTolerance.getState().t).toBe(t);
      const { container } = render(<ToleranceStage />);
      expect(container.querySelector(`.eco-plant--${zoneAt(t)}`)).not.toBeNull();
      zones.add(zoneAt(t));
    }
    expect(zones.size).toBe(5);
    toleranceClock.seek(22.5);
    expect(toleranceClock.get()?.text.vi).toBe('t° = 22,5 °C');
  });

  it('geological time: the oldest period first, and the period picked is the one shown', () => {
    restoreEvolution({ tab: 'timescale', period: 'cretaceous' });
    const names = OLDEST_FIRST.map((_, i) => {
      evolutionClock.seek(i + 0.5);
      return useEvolution.getState().period;
    });
    expect(names).toEqual(OLDEST_FIRST.map((p) => p.id));
    expect(names[0]).toBe('archean');
    evolutionClock.seek(2.5);
    render(<EvolutionStage />);
    expect(screen.getByRole('button', { pressed: true }).textContent).toBe('Cambrian');
    expect(document.querySelectorAll('.evo-strip__band--past')).toHaveLength(2);
    // An opening run ends at the learner's period, which stays the saved one all along.
    restoreEvolution({ period: 'jurassic' });
    evolutionClock.open();
    evolutionClock.advance(1);
    expect(useEvolution.getState().period).toBe('archean');
    expect(evolutionClock.settled(sh12.evolutionEvidence.state?.get() ?? {})).toMatchObject({
      period: 'jurassic',
    });
    evolutionClock.rest();
    expect(useEvolution.getState().period).toBe('jurassic');
    // The other part is a table: nothing moves there, and the run is over.
    restoreEvolution({ tab: 'molecular' });
    expect(evolutionClock.get()).toBeNull();
  });
});
