import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { inputsOf } from '@/modules/binding';
import type { ModuleView } from '@/modules/types';
import { withReducedMotion } from '@/ui/three/testing';
import { phOf, strongSolutionH } from './aqueous/model';
import { aqueousEquilibrium } from './aqueous/modules';
import { setAqueous, setFromH, useAqueousStore } from './aqueous/store';
import { AqueousPanel } from './aqueous/views';
import { ConfigStage } from './atom/ConfigStage';
import { electronConfiguration } from './atom/modules';
import { configString, elementByZ, energyOrder } from './data/elements';
import { isotopesOf } from './data/isotopes';
import { CompositionPanel, CompositionStage } from './nuclide/CompositionViews';
import { atomComposition } from './nuclide/modules';
import { setComposition, shownAtom, useCompositionStore } from './nuclide/store';
import periodicTable from './periodic/module';
import { selectElement, usePeriodicStore } from './periodic/store';
import { periodTrends } from './periodTrends/modules';
import { selectPeriod3Element, usePeriodTrendStore } from './periodTrends/store';
import { EnthalpyPanel, EnthalpyStage } from './thermo/EnthalpyViews';
import { reactionEnthalpy } from './thermo/modules';
import { setReacted, useEnthalpyStore } from './thermo/store';
import { acidBaseTitration } from './titration/modules';
import { setTitration, useTitrationStore } from './titration/store';
import { pH as titrationPH } from './titration/titration';
import { TitrationStage } from './titration/TitrationViews';

const clockOf = (view: ModuleView) => {
  if (!view.clock) throw new Error('no clock');
  return view.clock;
};
const run = (view: ModuleView, seconds: number) => {
  act(() => {
    for (let i = 0; i < seconds * 60; i++) clockOf(view).advance(1 / 60);
  });
};
const frame = (view: ModuleView) => {
  const f = clockOf(view).get();
  if (!f) throw new Error('nothing moves');
  return f;
};

/** Each lesson, a change the learner makes while it runs, and what must be left of it. */
const LESSONS: [string, ModuleView, change: () => void, kept: Record<string, unknown>][] = [
  [
    'periodicTable',
    periodicTable,
    () => {
      selectElement(26);
    },
    { selected: 26 },
  ],
  [
    'electronConfiguration',
    electronConfiguration,
    () => {
      selectElement(24);
    },
    { selected: 24 },
  ],
  [
    'atomComposition',
    atomComposition,
    () => {
      setComposition({ z: 17, n: 20, electrons: 18 });
    },
    { z: 17, n: 20, electrons: 18 },
  ],
  [
    'periodTrends',
    periodTrends,
    () => {
      selectPeriod3Element(16);
    },
    { z: 16 },
  ],
  [
    'reactionEnthalpy',
    reactionEnthalpy,
    () => {
      setReacted({ reacted: 0.7 });
    },
    { id: 'ch4-combustion' },
  ],
  [
    'acidBaseTitration',
    acidBaseTitration,
    () => {
      setTitration({ vb: 7 });
    },
    { vb: 7 },
  ],
  [
    'aqueousEquilibrium',
    aqueousEquilibrium,
    () => {
      setAqueous({ c: 0.035 });
    },
    { c: 0.035 },
  ],
];

const starts = [
  [usePeriodicStore, usePeriodicStore.getInitialState()],
  [useCompositionStore, useCompositionStore.getInitialState()],
  [usePeriodTrendStore, usePeriodTrendStore.getInitialState()],
  [useEnthalpyStore, useEnthalpyStore.getInitialState()],
  [useTitrationStore, useTitrationStore.getInitialState()],
  [useAqueousStore, useAqueousStore.getInitialState()],
] as const;
beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi', uiMode: 'basic' });
  for (const [store, s] of starts) (store as { setState(s: object): void }).setState(s);
});
afterEach(() => {
  for (const [, view] of LESSONS) clockOf(view).play(false);
});

describe.each(LESSONS)('%s on the time bar (#495)', (_, view, change, kept) => {
  it('opens running from its start, ends where it stood and stops; its inputs are unchanged', () => {
    const before = view.state?.get();
    clockOf(view).open();
    expect(frame(view)).toMatchObject({ kind: 'sweep', playing: true, at: frame(view).from });
    run(view, 1);
    expect(frame(view).at).toBeGreaterThan(frame(view).from);
    // What undo, the history and a saved file take meanwhile is the learner's own.
    expect(inputsOf(view)).toEqual(before);
    run(view, 15);
    expect(frame(view).playing).toBe(false);
    expect(view.state?.get()).toEqual(before);
  });

  it('Play goes on to the end of the bar and stops there', () => {
    clockOf(view).reset();
    clockOf(view).play(true);
    run(view, 41);
    expect(frame(view)).toMatchObject({ playing: false, at: frame(view).to });
  });

  it('the learner’s own change stops the run and stays', () => {
    clockOf(view).open();
    run(view, 1);
    act(change);
    const at = frame(view).at;
    run(view, 5);
    expect(frame(view)).toMatchObject({ playing: false, at });
    expect(view.state?.get()).toMatchObject(kept);
  });

  it('does not start by itself with reduced motion', () => {
    const restore = withReducedMotion();
    const { at } = frame(view);
    clockOf(view).open();
    expect(frame(view)).toMatchObject({ playing: false, at });
    restore();
  });
});

describe('every position is the lesson’s own model', () => {
  it('electron configuration: the data table’s row for every Z, the exceptions of Cr and Cu too', () => {
    render(<ConfigStage />);
    for (const z of [1, 18, 24, 29, 118]) {
      act(() => {
        clockOf(electronConfiguration).seek(z);
      });
      const e = elementByZ(z);
      expect(e?.z).toBe(z);
      expect(
        screen.getAllByText(configString(energyOrder(e?.configuration ?? []))),
      ).not.toHaveLength(0);
      expect(screen.queryAllByText(/Ngoại lệ/)).toHaveLength(z === 24 || z === 29 ? 1 : 0);
    }
    expect(frame(electronConfiguration).text.vi).toBe('Z = 118 · Og');
  });

  it('one clock for the periodic table and the configurations: a cut opening run loses no element', () => {
    selectElement(26);
    clockOf(periodicTable).open();
    run(periodicTable, 1);
    clockOf(electronConfiguration).open();
    run(electronConfiguration, 20);
    expect(usePeriodicStore.getState().selected).toBe(26);
  });

  it('atom: on its way the neutral atom of each element’s most abundant isotope, then the learner’s', () => {
    setComposition({ z: 36, n: 50, electrons: 36 });
    for (let z = 1; z < 36; z++) {
      clockOf(atomComposition).seek(z + 0.4);
      const shown = shownAtom(useCompositionStore.getState());
      const isotopes = isotopesOf(z)?.isotopes ?? [];
      const top = Math.max(...isotopes.map((i) => i.abundance_pct));
      expect(isotopes.find((i) => i.a === z + shown.n)?.abundance_pct, String(z)).toBe(top);
      expect(shown).toMatchObject({ z, electrons: z });
    }
    clockOf(atomComposition).seek(36);
    expect(shownAtom(useCompositionStore.getState())).toEqual({ z: 36, n: 50, electrons: 36 });
  });

  it('atom: the picture and the sliders show the passing atom, and a slider changes that one', () => {
    render(
      <>
        <CompositionStage />
        <CompositionPanel />
      </>,
    );
    act(() => {
      clockOf(atomComposition).seek(3);
    });
    expect(
      screen.getByRole('img', { name: /3 proton, 4 neutron, 3 electron/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Số neutron N' })).toHaveValue('4');
    act(() => {
      setComposition({ electrons: 2 });
    });
    expect(useCompositionStore.getState()).toEqual({ z: 3, n: 4, electrons: 2, at: 36 });
    // Hydrogen has nothing before it.
    act(() => {
      setComposition({ z: 1 });
    });
    expect(clockOf(atomComposition).get()).toBeNull();
  });

  it('enthalpy: the heat is the share that reacted times ΔrH, all of it at the end', () => {
    render(<EnthalpyStage />);
    const heat = (at: number) => {
      act(() => {
        clockOf(reactionEnthalpy).seek(at);
      });
      return screen.getByRole('img').getAttribute('aria-label');
    };
    expect(heat(0)).toMatch(/Nhiệt tỏa ra: 0,0 kJ$/);
    expect(heat(0.4)).toMatch(/ΔrH°298 = −890,2 kJ\. Nhiệt tỏa ra: 356,1 kJ$/);
    expect(frame(reactionEnthalpy).text).toEqual({ vi: 'Đã phản ứng: 40 %', en: 'Reacted: 40 %' });
    expect(heat(1)).toMatch(/Nhiệt tỏa ra: 890,2 kJ$/);
  });

  it('enthalpy: another reaction starts from nothing reacted; the share is not saved', () => {
    render(
      <>
        <EnthalpyPanel />
        <EnthalpyStage />
      </>,
    );
    clockOf(reactionEnthalpy).seek(0.4);
    const select = screen.getByRole<HTMLSelectElement>('combobox');
    act(() => {
      select.value = 'caco3-decomp';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(frame(reactionEnthalpy)).toMatchObject({ playing: true, at: 0 });
    run(reactionEnthalpy, 6);
    expect(screen.getByRole('img')).toHaveAccessibleName(/Nhiệt thu vào: 178,3 kJ$/);
    expect(reactionEnthalpy.state?.get()).toEqual({ id: 'caco3-decomp' });
  });

  it('titration: pH of the model at every volume; Step reaches the equivalence point exactly', () => {
    setTitration({ ca: 0.09, va: 10, cb: 0.07 });
    clockOf(acidBaseTitration).reset();
    for (let i = 0; i < 20; i++) clockOf(acidBaseTitration).step();
    render(<TitrationStage />);
    expect(screen.getByText(/Tại điểm tương đương/)).toBeInTheDocument();
    act(() => {
      clockOf(acidBaseTitration).seek(5);
    });
    const s = useTitrationStore.getState();
    expect(s.vb).toBeCloseTo(5, 1);
    expect(
      screen.getByText(titrationPH(s, s.vb).toFixed(2).replace('.', ','), { exact: true }),
    ).toBeInTheDocument();
    expect(frame(acidBaseTitration).text.vi).toMatch(/^V\(NaOH\) = [45],\d+ mL$/);
  });

  it('dilution: the model’s pH at every concentration, towards 7 from either side, never past it', () => {
    for (const solute of ['HCl', 'NaOH'] as const) {
      setAqueous({ given: 'solution', solute, c: 1 });
      let gap = 7;
      for (let at = 1; at <= 8; at++) {
        clockOf(aqueousEquilibrium).step();
        const s = useAqueousStore.getState();
        expect(s.c).toBe(Number(`1e-${String(at)}`));
        expect(s.pH).toBe(phOf(strongSolutionH(solute, s.c)));
        const now = solute === 'HCl' ? 7 - s.pH : s.pH - 7;
        expect(now).toBeGreaterThan(0);
        expect(now).toBeLessThan(gap);
        gap = now;
      }
      expect(gap).toBeLessThan(0.03);
    }
    expect(frame(aqueousEquilibrium).text.vi).toBe('C(NaOH) = 10⁻⁸ mol/L');
  });

  it('dilution: a typed concentration comes back to its last digit; a given pH stands still', () => {
    render(<AqueousPanel />);
    act(() => {
      setAqueous({ c: 0.01234 });
    });
    act(() => {
      screen.getByRole('radio', { name: 'HCl' }).click();
    });
    expect(frame(aqueousEquilibrium)).toMatchObject({ playing: true, at: 0 });
    run(aqueousEquilibrium, 3);
    expect(useAqueousStore.getState()).toMatchObject({ solute: 'HCl', c: 0.01234 });
    act(() => {
      screen.getByRole('radio', { name: 'Cho pH' }).click();
      setFromH(1e-3);
    });
    expect(clockOf(aqueousEquilibrium).get()).toBeNull();
  });

  it('dilution: changing solute during the opening run keeps the learner’s final concentration', () => {
    setAqueous({ given: 'solution', solute: 'NaOH', c: 1e-8 });
    render(<AqueousPanel />);
    act(() => {
      clockOf(aqueousEquilibrium).open();
    });
    run(aqueousEquilibrium, 1);
    fireEvent.click(screen.getByRole('radio', { name: 'HCl' }));
    run(aqueousEquilibrium, 9);
    expect(useAqueousStore.getState().c).toBe(1e-8);
    expect(useAqueousStore.getState().pH).toBe(phOf(strongSolutionH('HCl', 1e-8)));
    expect(frame(aqueousEquilibrium).playing).toBe(false);
  });
});

describe('files saved before the time bar', () => {
  it.each([
    [periodicTable, { selected: 26, colorBy: 'radius' }],
    [electronConfiguration, { selected: 29 }],
    [atomComposition, { z: 6, n: 8, electrons: 6 }],
    [periodTrends, { z: 11 }],
    [reactionEnthalpy, { id: 'thermite' }],
    [acidBaseTitration, { ca: 0.2, va: 25, cb: 0.1, vb: 0, indicator: 'methylRed' }],
    [aqueousEquilibrium, { given: 'pH', pH: 7, solute: 'HCl', c: 0.1 }],
  ] as [ModuleView, Record<string, unknown>][])('open as they were (%#)', (view, state) => {
    // As opening a file does: the lesson opens, its run ends, the file's inputs go in.
    clockOf(view).open();
    run(view, 1);
    clockOf(view).rest();
    view.state?.set(state);
    run(view, 5);
    expect(view.state?.get()).toMatchObject(state);
  });
});
