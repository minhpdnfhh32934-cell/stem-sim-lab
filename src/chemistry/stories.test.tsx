import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleClock } from '@/modules/clock';
import { aminoAcidClock } from './amine/clock';
import { glycineMigration, glycinePlace } from './amine/model';
import { AminoAcidPanel } from './amine/aminoAcidViews';
import { setAminoAcid, useAminoAcidStore } from './amine/store';
import { balance, conservationMatrix, parseEquation } from './balance';
import { complexReactions } from './complexes/modules';
import { complex, complexText, coordination, SUBSTITUTIONS } from './complexes/model';
import { setComplexReaction, useComplexReactionStore } from './complexes/store';
import { complexAt, complexReactionClock, CU_STEPS, ligandsAt } from './complexes/story';
import { ReactionsStage } from './complexes/views';
import { REACTIONS } from './data/reactions';
import { ISOTOPE_ELEMENTS, isotopesOf } from './data/isotopes';
import { carbonylAcidClock } from './derivatives/clock';
import { weakAcid } from './derivatives/model';
import { caMarks, setCa, useCaStore } from './derivatives/store';
import { electrochemClock, electrochemStory, metalClock, metalStory } from './electrochem/clock';
import { exchange, marksAt, type Plate } from './electrochem/exchange';
import { setMetal, useMetalStore } from './electrochem/metalStore';
import { cell, couple, ELECTRODES, metalWith, REAGENTS, TEST_METALS } from './electrochem/model';
import { electrodePotential, metalProperties } from './electrochem/modules';
import { setElectrochem, useElectrochemStore } from './electrochem/store';
import { ACYLS, ALKYLS, ester, hydrolysis } from './ester/model';
import { esterLipid } from './ester/modules';
import { setEster, useEsterStore } from './ester/store';
import { boxesAt, esterClock, esterStory, groupsOf, RUNS } from './ester/story';
import { parseFormula } from './formula';
import { ionStory, lostFrom, transitionClock } from './groups/clock';
import { inSubshell, ionConfiguration, TRANSITION } from './groups/model';
import { transitionMetals } from './groups/modules';
import { setTm, useTmStore } from './groups/store';
import { TmStage } from './groups/transitionViews';
import { nsClock, nsStory } from './nitrogenSulfur/clock';
import { changesOf, MOVING } from './nitrogenSulfur/model';
import { nitrogenSulfur } from './nitrogenSulfur/modules';
import { setNs, useNsStore } from './nitrogenSulfur/store';
import { NsBottom, NsStage } from './nitrogenSulfur/views';
import { averageMass } from './nuclide/average';
import { isotopeClock, isotopeStory } from './nuclide/clock';
import { IsotopeStage } from './nuclide/IsotopeViews';
import { isotopes } from './nuclide/modules';
import { DRAWN, drawnAt, SAMPLE, sampleOf, tally } from './nuclide/sample';
import { selectIsotopeElement, useIsotopeStore } from './nuclide/store';
import { BalanceStage } from './reaction/BalanceStage';
import { balanceClock, balanceRun, coefficientsAt } from './reaction/balanceStory';
import { equationBalancing } from './reaction/modules';
import { useReactionStore, writeEquation } from './reaction/store';
import { redoxClock, redoxStory } from './redox/clock';
import { redox } from './redox/modules';
import { analyzeRedox } from './redox/redox';
import { RedoxStage } from './redox/RedoxViews';
import { selectRedoxReaction, useRedoxStore } from './redox/store';
import { transferAt } from './redox/transfer';

const first = {
  redox: useRedoxStore.getState(),
  reaction: useReactionStore.getState(),
  ns: useNsStore.getState(),
  tm: useTmStore.getState(),
  ec: useElectrochemStore.getState(),
  metal: useMetalStore.getState(),
  complex: useComplexReactionStore.getState(),
  ester: useEsterStore.getState(),
  isotope: useIsotopeStore.getState(),
  ca: useCaStore.getState(),
  aa: useAminoAcidStore.getState(),
};
afterEach(() => {
  act(() => {
    useRedoxStore.setState(first.redox, true);
    useReactionStore.setState(first.reaction, true);
    useNsStore.setState(first.ns, true);
    useTmStore.setState(first.tm, true);
    useElectrochemStore.setState(first.ec, true);
    useMetalStore.setState(first.metal, true);
    useComplexReactionStore.setState(first.complex, true);
    useEsterStore.setState(first.ester, true);
    useIsotopeStore.setState(first.isotope, true);
    useCaStore.setState(first.ca, true);
    useAminoAcidStore.setState(first.aa, true);
  });
});

const runToEnd = (clock: ModuleClock) => {
  clock.seek(0);
  clock.play(true);
  for (let i = 0; i < 400; i++) clock.advance(0.1);
  return clock.get();
};
const PLACES = Array.from({ length: 41 }, (_, i) => i / 40);

describe('redox: the electrons of the equation (#495)', () => {
  it('every electron given is taken or on its way, and each atom ends at its new number', () => {
    let seen = 0;
    for (const r of REACTIONS) {
      const a = analyzeRedox(r);
      if (a.kind !== 'redox') {
        expect(redoxStory(r.id), r.id).toBeNull();
        continue;
      }
      seen++;
      for (const u of PLACES) {
        const t = transferAt(a, u);
        const start = transferAt(a, 0);
        const sum = (l: { now: number }[]) => l.reduce((s, x) => s + x.now, 0);
        const flying = t.electrons.filter((e) => e.at > 0 && e.at < 1).length;
        const given = sum(t.givers) - sum(start.givers);
        const taken = sum(start.takers) - sum(t.takers);
        expect(given - taken, `${r.id} ${String(u)}`).toBe(flying);
        expect(t.electrons).toHaveLength(a.electrons);
      }
      const end = transferAt(a, 1);
      const want = (l: typeof a.oxidised) =>
        l.flatMap((c) => Array.from({ length: c.atoms }, () => c.to));
      expect(end.givers.map((x) => x.now)).toEqual(want(a.oxidised));
      expect(end.takers.map((x) => x.now)).toEqual(want(a.reduced));
    }
    expect(seen).toBeGreaterThan(10);
  });

  it('runs to its end; another reaction leaves the story; a file has no course', () => {
    expect(runToEnd(redoxClock)).toMatchObject({ playing: false, at: 1, kind: 'steps' });
    act(() => {
      redoxClock.seek(0);
    });
    render(<RedoxStage />);
    expect(screen.getByRole('img')).toHaveAccessibleName('C +2, C +2, C +2 → Fe +3, Fe +3');
    expect(screen.getByText(/Đã nhận 0\/6 electron/)).toBeInTheDocument();
    act(() => {
      selectRedoxReaction('zn-hcl');
    });
    expect(screen.getByRole('img')).toHaveAccessibleName('Zn +2 → H 0, H 0');
    expect(redox.state?.get()).toEqual({ id: 'zn-hcl', equation: '' });
  });
});

describe('balancing: added one at a time (#495)', () => {
  it.each([
    'Fe + O2 -> Fe2O3',
    'C3H8 + O2 -> CO2 + H2O',
    'KMnO4 + HCl -> KCl + MnCl2 + Cl2 + H2O',
    'MnO4^- + Fe^2+ + H^+ -> Mn^2+ + Fe^3+ + H2O',
  ])('%s: from one of each to the balancer’s answer, agreeing first at the end', (text) => {
    const eq = parseEquation(text);
    const result = balance(eq);
    if (result.kind !== 'balanced') throw new Error(text);
    const run = balanceRun(text);
    const { rows } = conservationMatrix(eq);
    const agrees = (n: readonly number[]) =>
      rows.every((row) => row.reduce((s, a, i) => s + a * (n[i] ?? 0), 0) === 0);
    const n = run?.order.length ?? 0;
    expect(n).toBe(result.coefficients.reduce((s, x) => s + x - 1, 0));
    for (let k = 0; k < n; k++) {
      const { whole, growing } = coefficientsAt(result.coefficients, run, k);
      expect(whole).toEqual(growing);
      expect(whole.reduce((s, x) => s + x, 0)).toBe(result.coefficients.length + k);
      expect(agrees(whole), `${text} ${String(k)}`).toBe(false);
    }
    expect(coefficientsAt(result.coefficients, run, n - 1e-9).whole).toEqual(result.coefficients);
  });

  it('no story for what is balanced, cannot be, or is not an equation; typing leaves it', () => {
    for (const text of ['Zn + CuSO4 -> ZnSO4 + Cu', 'H2 -> O2', 'H2 +', ''])
      expect(balanceRun(text), text).toBeNull();
    act(() => {
      balanceClock.seek(0);
    });
    const { container } = render(<BalanceStage />);
    const line = () => container.querySelector('.rx-eq')?.textContent;
    expect(line()).toBe('Fe + O₂ → Fe₂O₃');
    expect(container.querySelectorAll('.rx-bars__not')).toHaveLength(2);
    act(() => {
      writeEquation('H2 + O2 -> H2O');
    });
    expect(line()).toBe('2H₂ + O₂ → 2H₂O');
    expect(container.querySelectorAll('.rx-bars__not')).toHaveLength(0);
    expect(equationBalancing.state?.get()).toEqual({ equation: 'H2 + O2 -> H2O' });
    expect(runToEnd(balanceClock)).toMatchObject({ playing: false, at: 2 });
  });
});

describe('nitrogen and sulfur: along the axis (#495)', () => {
  it('each reaction that changes the element has a step for each way it goes', () => {
    expect(MOVING.length).toBeGreaterThan(8);
    for (const r of MOVING) {
      const story = nsStory(r.id);
      expect(story, r.id).toHaveLength(changesOf(r).length);
      expect(story?.[0]?.text.vi).toMatch(/^[NS]: [+−]?\d → [+−]?\d$/);
    }
    // SO₂ + H₂S: sulfur comes to 0 from both sides.
    expect(nsStory('so2-h2s')).toHaveLength(2);
    expect(nsStory('nh3-hcl')).toBeNull();
  });

  it('the words count whole electrons; another element takes its own reaction; an old file opens', () => {
    act(() => {
      setNs({ reaction: 'ostwald' });
      nsClock.seek(0);
    });
    render(<NsStage />);
    expect(screen.getByText(/đã nhường 0\/5 electron/)).toHaveTextContent('N (NH₃): mỗi nguyên tử');
    act(() => {
      nsClock.seek(1);
    });
    expect(screen.getByText(/đã nhường 5\/5 electron/)).toBeInTheDocument();
    act(() => {
      setNs({ element: 'S', reaction: 'ostwald' });
    });
    expect(useNsStore.getState()).toMatchObject({ reaction: 'h2-s', course: null });
    act(() => {
      nitrogenSulfur.state?.set({ element: 'N', selected: 'n2', extraN: [], extraS: [] });
    });
    expect(useNsStore.getState()).toMatchObject({ element: 'N', reaction: 'haber' });
  });

  it('SO₂ + 2H₂S: which S atoms, and that both changes happen at once', () => {
    act(() => {
      setNs({ element: 'S', reaction: 'so2-h2s' });
      nsClock.seek(0.5);
    });
    render(<NsStage />);
    expect(screen.getByText(/2 S \(H₂S\): mỗi nguyên tử đã nhường/)).toBeInTheDocument();
    expect(screen.getByText(/xảy ra cùng lúc/)).toBeInTheDocument();
    act(() => {
      nsClock.seek(1.5);
    });
    expect(screen.getByText(/1 S \(SO₂\): mỗi nguyên tử đã nhận/)).toBeInTheDocument();
  });

  it('"Xem" plays the reaction, but not with reduced motion', () => {
    render(<NsStage />);
    const { container } = render(<NsBottom />);
    const watch = () => {
      const b = within(container).getAllByRole('button', { name: 'Xem' })[1];
      if (b) fireEvent.click(b);
      return nsClock.get()?.playing;
    };
    expect(watch()).toBe(true);
    document.documentElement.dataset.motion = 'reduce';
    expect(watch()).toBe(false);
    expect(useNsStore.getState().course).toBeNull();
    delete document.documentElement.dataset.motion;
  });
});

describe('transition metals: 4s before 3d (#495)', () => {
  it('one electron a step, each configuration the table’s', () => {
    for (const m of TRANSITION) {
      for (const charge of [2, 3]) {
        const story = ionStory({ tab: 'ions', metal: m.id, charge });
        const end = ionConfiguration(m.configuration, charge);
        expect(story === null, m.id).toBe(end === null);
        story?.forEach((s, k) => {
          const from = lostFrom(m.configuration, k);
          expect(s.text.vi).toBe(`Nhường 1 electron ${from}`);
          const of = (n: number) => inSubshell(ionConfiguration(m.configuration, n) ?? '', from);
          expect(of(k) - of(k + 1), `${m.id} ${String(k)}`).toBe(1);
        });
      }
    }
  });

  it('the ion on screen has lost what has left; the other parts have no story', () => {
    expect(transitionClock.get()).toBeNull();
    act(() => {
      setTm({ tab: 'ions', charge: 3 });
      transitionClock.seek(1.4);
    });
    render(<TmStage />);
    // The configuration named is the finished ion's; Fe⁺ is never given one.
    expect(screen.getByText('Fe³⁺: [Ar]3d⁵')).toBeInTheDocument();
    expect(screen.queryByText(/Fe⁺:/)).toBeNull();
    expect(screen.getByText(/^Đã nhường 1\/3 electron/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '4s: 1 electron' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '3d: 6 electron' })).toBeInTheDocument();
    act(() => {
      setTm({ charge: 2 });
    });
    expect(screen.getByText('Fe²⁺: [Ar]3d⁶')).toBeInTheDocument();
    expect(transitionMetals.state?.get()).not.toHaveProperty('course');
    expect(runToEnd(transitionClock)).toMatchObject({ playing: false, at: 2 });
  });
});

describe('electrodes and metals: one round of the ionic equation (#495)', () => {
  const plate: Plate = { x: 0, top: 0, liquid: 10, row: 20, out: -1 };
  /** Atoms of each element and the charge of everything drawn (an electron: −1). */
  const total = (marks: ReturnType<typeof marksAt>) => {
    const sum = new Map<string, number>();
    const add = (k: string, n: number) => sum.set(k, (sum.get(k) ?? 0) + n);
    for (const m of marks) {
      if (m.kind === 'electron') {
        add('charge', -1);
        continue;
      }
      const f = parseFormula(m.text);
      add('charge', f.charge);
      for (const [el, n] of f.counts) add(el, n);
    }
    return [...sum].filter(([, n]) => n !== 0).sort(([a], [b]) => a.localeCompare(b));
  };

  it('atoms and charge are the same at every place, for every metal and every cell', () => {
    const reactions = [
      ...TEST_METALS.flatMap((m) => REAGENTS.map((r) => metalWith(m, r, couple('Cu'))?.reaction)),
      ...ELECTRODES.flatMap((a) => ELECTRODES.map((b) => cell(a, b)?.reaction)),
    ].flatMap((r) => (r ? [r] : []));
    expect(reactions.length).toBeGreaterThan(40);
    for (const r of reactions) {
      const x = exchange(r);
      const at = (leave: number, wire: number, take: number) =>
        total(marksAt(x, { leave, wire, take }, plate, { ...plate, out: 1 }));
      const start = at(0, 0, 0);
      for (const u of PLACES)
        for (const now of [at(u, 0, 0), at(1, u, 0), at(1, 1, u)])
          expect(now, `${x.atom} ${String(u)}`).toEqual(start);
      // At the end no particle hides another: three H₂ are seen as three.
      const end = marksAt(x, { leave: 1, wire: 1, take: 1 }, plate, { ...plate, out: 1 });
      expect(new Set(end.map((m) => `${String(m.x)} ${String(m.y)}`)).size, x.atom).toBe(
        end.length,
      );
      // Nor on the way up.
      for (const take of PLACES) {
        const h2 = marksAt(x, { leave: 1, wire: 1, take }, plate, { ...plate, out: 1 }).filter(
          (m) => m.text === 'H2',
        );
        h2.forEach((a, k) => {
          for (const b of h2.slice(k + 1))
            expect(Math.hypot(a.x - b.x, a.y - b.y), `${x.atom} ${String(take)}`).toBeGreaterThan(
              18,
            );
        });
      }
    }
  });

  it('a metal that does not react has no story, nor a pair of the same electrodes', () => {
    act(() => {
      setMetal({ metal: 'Cu', reagent: 'acid' });
    });
    expect(metalStory(useMetalStore.getState())).toBeNull();
    expect(metalClock.get()).toBeNull();
    // Al in water: the rule says it may, the page says almost nothing is seen; so nothing moves.
    act(() => {
      setMetal({ metal: 'Al', reagent: 'water' });
    });
    expect(metalStory(useMetalStore.getState())).toBeNull();
    act(() => {
      setMetal({ metal: 'Fe', reagent: 'salt', salt: 'Cu' });
    });
    expect(metalStory(useMetalStore.getState())?.[1]?.text.vi).toBe('Kim loại mới bám vào');
    expect(electrochemStory({ tab: 'cell', a: 'Cu', b: 'Ag', x: 'Zn', y: 'Zn' })).toBeNull();
  });

  it('run to their ends; another choice leaves the story; files have no course', () => {
    expect(runToEnd(electrochemClock)).toMatchObject({ playing: false, at: 1 });
    act(() => {
      setElectrochem({ tab: 'cell' });
    });
    expect(runToEnd(electrochemClock)).toMatchObject({ playing: false, at: 3 });
    act(() => {
      electrochemClock.seek(1.5);
      setElectrochem({ y: 'Ag' });
    });
    expect(useElectrochemStore.getState()).toMatchObject({ y: 'Ag', course: null });
    expect(runToEnd(metalClock)).toMatchObject({ playing: false, at: 2 });
    for (const m of [electrodePotential, metalProperties])
      expect(m.state?.get()).not.toHaveProperty('course');
  });
});

describe('ligands change places (#495)', () => {
  const tally = (list: readonly string[]) => {
    const n: Record<string, number> = {};
    for (const l of list) n[l] = (n[l] ?? 0) + 1;
    return n;
  };
  const bound = (row: Parameters<typeof ligandsAt>[0], course: number | null, on: boolean) =>
    tally(ligandsAt(row, course).flatMap((l) => (l.bound === on ? [l.ligand] : [])));
  const own = (id: string) =>
    Object.fromEntries(complex(id).ligands.map((l) => [l.ligand, l.count]));

  it('each substitution begins and ends as the book’s equation, with its counts outside', () => {
    for (const s of SUBSTITUTIONS) {
      const row = [complex(s.before), complex(s.after)];
      expect(bound(row, 0, true), s.id).toEqual(own(s.before));
      expect(bound(row, 0, false), s.id).toEqual({ [s.entering]: s.entering_count });
      expect(bound(row, null, true), s.id).toEqual(own(s.after));
      expect(bound(row, null, false), s.id).toEqual({ [s.leaving]: s.leaving_count });
      for (const u of PLACES)
        expect(Object.values(bound(row, u, true)).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(
          Math.max(...row.map(coordination)),
        );
    }
  });

  it('the Cu²⁺ experiments: every complex on the way, a ligand both have stays in its place', () => {
    const row = CU_STEPS.map((s) => complex(s.id));
    CU_STEPS.forEach((s, k) => {
      expect(bound(row, k === 2 ? null : k, true)).toEqual(own(s.id));
    });
    expect([0, 0.4, 0.6, 1.4, 1.6, null].map((c) => complexAt(c, 3))).toEqual([
      0,
      null,
      null,
      null,
      null,
      2,
    ]);
    expect([0, 0.2, 0.8, 1.2, 1.8].map((c) => complexAt(c, 3))).toEqual([0, 0, 1, 1, 2]);
    const still = (c: number) =>
      ligandsAt(row, c)
        .filter((l) => l.bound && l.ligand === 'H2O')
        .map((l) => `${l.x.toFixed(3)} ${l.y.toFixed(3)}`)
        .sort();
    expect(still(0.999)).toEqual(still(1));
  });

  it('runs to its end, names the complex on screen; another part leaves the story', () => {
    act(() => {
      complexReactionClock.seek(0.2);
    });
    render(<ReactionsStage />);
    const name = (id: string) => screen.getByRole('img', { name: complexText(complex(id)) });
    expect(name('cu_h2o_6')).toBeInTheDocument();
    act(() => {
      setComplexReaction({ tab: 'substitution' });
    });
    expect(useComplexReactionStore.getState().course).toBeNull();
    expect(name('cucl4')).toBeInTheDocument();
    act(() => {
      expect(runToEnd(complexReactionClock)).toMatchObject({ playing: false, at: 1 });
    });
    expect(complexReactions.state?.get()).not.toHaveProperty('course');
  });
});

describe('esters: groups of atoms change partners (#495)', () => {
  const atoms = (formulas: readonly string[]) => {
    const n: Record<string, number> = {};
    for (const f of formulas)
      for (const [el, k] of parseFormula(f.replace(/=/g, '')).counts) n[el] = (n[el] ?? 0) + k;
    return n;
  };

  it('the groups of each side make the equation’s own substances, for every ester', () => {
    for (const a of ACYLS)
      for (const r of ALKYLS) {
        const e = ester(a.id, r.id);
        const acid = hydrolysis(e, 'acid');
        const sides = {
          acid,
          base: hydrolysis(e, 'base'),
          esterification: { left: acid.right, right: acid.left },
        };
        for (const run of RUNS) {
          const g = groupsOf(e, run);
          const of = (side: typeof g.before) =>
            side.map((s) => atoms(s.map((i) => g.pieces[i] ?? '')));
          expect(of(g.before), `${e.condensed} ${run}`).toEqual(
            sides[run].left.map((f) => atoms([f])),
          );
          expect(of(g.after), `${e.condensed} ${run}`).toEqual(
            sides[run].right.map((f) => atoms([f])),
          );
        }
      }
  });

  it('stays inside its row and never two groups in one place at rest', () => {
    for (const a of ACYLS)
      for (const r of ALKYLS)
        for (const run of RUNS) {
          const g = groupsOf(ester(a.id, r.id), run);
          for (const u of [0, 1]) {
            const row = boxesAt(g, u).sort((p, q) => p.x - q.x);
            row.forEach((b, i) => {
              expect(b.x + b.width).toBeLessThanOrEqual((row[i + 1]?.x ?? 400) + 1e-9);
            });
          }
        }
  });

  it('only the reactions move; run to their end; files have no course', () => {
    expect(esterStory({ tab: 'names' })).toBeNull();
    act(() => {
      setEster({ tab: 'reactions' });
    });
    expect(runToEnd(esterClock)).toMatchObject({ playing: false, at: 3 });
    act(() => {
      esterClock.seek(1.5);
      setEster({ alkyl: 'methyl' });
    });
    expect(useEsterStore.getState()).toMatchObject({ alkyl: 'methyl', course: null });
    expect(esterLipid.state?.get()).not.toHaveProperty('course');
  });
});

describe('isotopes: atoms drawn by the table’s percentages (#495)', () => {
  it('the mean of the whole sample comes to Ā, for every element (5 standard errors)', () => {
    for (const { z } of ISOTOPE_ELEMENTS) {
      const list = isotopesOf(z)?.isotopes ?? [];
      const { value } = averageMass(list, 'massNumber');
      const total = list.reduce((s, i) => s + i.abundance_pct, 0);
      const spread = Math.sqrt(
        list.reduce((s, i) => s + (i.abundance_pct / total) * (i.a - value) ** 2, 0),
      );
      const { counts, mean } = tally(list, sampleOf(list, z), SAMPLE);
      expect(counts.reduce((a, b) => a + b, 0)).toBe(SAMPLE);
      expect(Math.abs((mean ?? NaN) - value), String(z)).toBeLessThanOrEqual(
        (5 * spread) / Math.sqrt(SAMPLE) + 1e-9,
      );
    }
  });

  it('draws the hundred on the picture first, then the rest; the same sample again', () => {
    expect([0, 1, 2, null].map(drawnAt)).toEqual([0, DRAWN, SAMPLE, SAMPLE]);
    PLACES.reduce((before, u) => {
      const n = drawnAt(2 * u);
      expect(n).toBeGreaterThanOrEqual(before);
      return n;
    }, 0);
    const cl = isotopesOf(17)?.isotopes ?? [];
    expect(sampleOf(cl, 17)).toEqual(sampleOf(cl, 17));
    expect(tally(cl, sampleOf(cl, 17), 0).mean).toBeNull();
  });

  it('one natural isotope: nothing to draw; another element leaves the story; no course in files', () => {
    act(() => {
      selectIsotopeElement(9);
    });
    expect(isotopeStory({ z: 9 })).toBeNull();
    const { unmount } = render(<IsotopeStage />);
    expect(screen.queryByText(/Máy rút ngẫu nhiên/)).toBeNull();
    unmount();
    act(() => {
      selectIsotopeElement(17);
      isotopeClock.seek(1);
    });
    render(<IsotopeStage />);
    expect(screen.getByText(/Máy rút ngẫu nhiên 100 nguyên tử/)).toBeInTheDocument();
    act(() => {
      expect(runToEnd(isotopeClock)).toMatchObject({ playing: false, at: 2 });
      isotopeClock.seek(0.5);
      selectIsotopeElement(29);
    });
    expect(useIsotopeStore.getState()).toMatchObject({ z: 29, course: null });
    expect(isotopes.state?.get()).not.toHaveProperty('course');
  });
});

describe('carboxylic acids and amino acids: a parameter turned by itself (#495)', () => {
  it('the acid is diluted from 1 M to 10⁻³ M, and dissociates more all the way', () => {
    act(() => {
      setCa({ tab: 'acid', C: 0.1 });
    });
    expect(carbonylAcidClock.get()).toMatchObject({ kind: 'sweep', at: 1, from: 0, to: 3 });
    let alpha = 0;
    for (const u of PLACES) {
      carbonylAcidClock.seek(3 * u);
      const { C } = useCaStore.getState();
      expect(Math.abs(-Math.log10(C) - 3 * u)).toBeLessThan(0.02);
      const now = weakAcid(1.75e-5, C).alpha;
      expect(now).toBeGreaterThanOrEqual(alpha);
      alpha = now;
    }
    expect(useCaStore.getState().C).toBe(1e-3);
    expect(runToEnd(carbonylAcidClock)).toMatchObject({ playing: false, at: 3 });
    // A concentration typed with four digits is the same after an opening run.
    act(() => {
      setCa({ C: 0.1234 });
    });
    carbonylAcidClock.open();
    for (let i = 0; i < 400; i++) carbonylAcidClock.advance(0.1);
    expect(carbonylAcidClock.get()?.playing).toBe(false);
    expect(useCaStore.getState().C).toBe(0.1234);
    expect(carbonylAcidClock.get()?.text.vi).toBe('C = 0,1234 mol/L');
  });

  it('the boiling-point charts of Chương 6 are heated past every compound they show', () => {
    for (const tab of ['compare', 'series'] as const) {
      act(() => {
        setCa({ tab });
      });
      const bar = carbonylAcidClock.get();
      const marks = caMarks({ tab });
      expect(marks.length).toBeGreaterThan(3);
      expect(bar?.from).toBeLessThan(Math.min(...marks));
      expect(bar?.to).toBeGreaterThan(Math.max(...marks));
    }
  });

  it('glycine is drawn on the side the book gives at every pH; a peptide stands still', () => {
    for (const u of PLACES) {
      const pH = 14 * u;
      const place = glycinePlace(pH);
      const way = glycineMigration(pH);
      if (way === 'none') expect(place).toBeCloseTo(0, 12);
      if (Math.abs(pH - 6) >= 1) expect(place).toBe(way === 'cathode' ? -1 : 1);
    }
    expect(runToEnd(aminoAcidClock)).toMatchObject({ playing: false, at: 14 });
    act(() => {
      setAminoAcid({ tab: 'peptide' });
    });
    expect(aminoAcidClock.get()).toBeNull();
  });

  it('the learner’s own value stops the run, even the one it is just passing', () => {
    aminoAcidClock.seek(0);
    aminoAcidClock.play(true);
    render(<AminoAcidPanel />);
    const field = screen.getByLabelText(/^pH của môi trường/);
    fireEvent.change(field, { target: { value: '3' } });
    expect(aminoAcidClock.get()).toMatchObject({ playing: false, at: 3 });
  });
});
