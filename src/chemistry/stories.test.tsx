import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleClock } from '@/modules/clock';
import { balance, conservationMatrix, parseEquation } from './balance';
import { REACTIONS } from './data/reactions';
import { electrochemClock, electrochemStory, metalClock, metalStory } from './electrochem/clock';
import { exchange, marksAt, type Plate } from './electrochem/exchange';
import { setMetal, useMetalStore } from './electrochem/metalStore';
import { cell, couple, ELECTRODES, metalWith, REAGENTS, TEST_METALS } from './electrochem/model';
import { electrodePotential, metalProperties } from './electrochem/modules';
import { setElectrochem, useElectrochemStore } from './electrochem/store';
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
import { NsStage } from './nitrogenSulfur/views';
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
};
afterEach(() => {
  act(() => {
    useRedoxStore.setState(first.redox, true);
    useReactionStore.setState(first.reaction, true);
    useNsStore.setState(first.ns, true);
    useTmStore.setState(first.tm, true);
    useElectrochemStore.setState(first.ec, true);
    useMetalStore.setState(first.metal, true);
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
    expect(screen.getByText(/đã nhường 0\/5 electron/)).toBeInTheDocument();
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
    expect(screen.getByText('Fe⁺: [Ar]3d⁶4s¹')).toBeInTheDocument();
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
    }
  });

  it('a metal that does not react has no story, nor a pair of the same electrodes', () => {
    act(() => {
      setMetal({ metal: 'Cu', reagent: 'acid' });
    });
    expect(metalStory(useMetalStore.getState())).toBeNull();
    expect(metalClock.get()).toBeNull();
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
