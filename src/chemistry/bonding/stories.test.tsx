import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleClock } from '@/modules/clock';
import { moleculeById } from '../data/molecules';
import { covalentClock, covalentStory, ionicClock, octetClock } from './clock';
import { COVALENT_MOLECULES } from './covalent';
import { CovalentStage } from './CovalentViews';
import { ANIONS, CATIONS, ionicCompound, rowOf } from './ionic';
import { IonicStage } from './IonicViews';
import { covalentBond } from './modules';
import { octetCounts, OCTET_MOLECULES, valenceTotal } from './octet';
import { OctetStage } from './OctetViews';
import { applyBonding, useBondingStore } from './store';

const opened = useBondingStore.getState();
afterEach(() => {
  act(() => {
    for (const c of [octetClock, ionicClock, covalentClock]) c.play(false);
    useBondingStore.setState(opened, true);
  });
});

const seek = (clock: ModuleClock, at: number) => {
  act(() => {
    clock.seek(at);
  });
};
const PLACES = [0, 0.4, 1, 1.5, 2, 2.3, 3, 3.6, 4];

/** Dots, and two electrons for every line. */
const electrons = (root: Element) =>
  root.querySelectorAll('.lewis__dot').length + 2 * root.querySelectorAll('.lewis__bond').length;

describe('the stories of Bài 10–12 (#495)', () => {
  it('no electron is lost or made on the way to a molecule', () => {
    const octet = render(<OctetStage />);
    for (const id of OCTET_MOLECULES) {
      act(() => {
        applyBonding({ octet: id });
      });
      const m = moleculeById(id);
      if (!m) throw new Error(id);
      const total = valenceTotal(octetCounts(m));
      expect(electrons(octet.container), id).toBe(total);
      for (const at of PLACES.filter((x) => x <= 3)) {
        seek(octetClock, at);
        expect(electrons(octet.container), `${id} at ${String(at)}`).toBe(total);
      }
    }
  });

  it('σ is counted when it is drawn, then π; the end has them all', () => {
    const { container } = render(<CovalentStage />);
    act(() => {
      applyBonding({ covalent: 'n2' });
    });
    const chip = () => container.querySelector('.chem-chip--qual')?.textContent;
    const seen = [1, 1.9, 2, 3, 4].map((at) => {
      seek(covalentClock, at);
      return chip();
    });
    expect(seen).toEqual([
      'Liên kết σ: 0 · liên kết π: 0',
      'Liên kết σ: 0 · liên kết π: 0',
      'Liên kết σ: 1 · liên kết π: 0',
      'Liên kết σ: 1 · liên kết π: 1',
      'Liên kết σ: 1 · liên kết π: 2',
    ]);
    expect(useBondingStore.getState().covalentCourse).toBeNull();
    for (const id of COVALENT_MOLECULES) {
      const orders = moleculeById(id)?.bonds.map((b) => b.order) ?? [];
      expect(covalentStory(id), id).toHaveLength(1 + Math.max(...orders));
    }
  });

  it('every metal with every non-metal: the same electrons at every place, each ion its own', () => {
    const { container } = render(<IonicStage />);
    for (const c of CATIONS)
      for (const a of ANIONS) {
        act(() => {
          applyBonding({ metal: c.element, nonmetal: a.element });
        });
        const k = ionicCompound(c.element, a.element);
        const total = k.cations * k.metal.z + k.anions * k.nonmetal.z;
        expect(rowOf(k.cations, k.anions)).toHaveLength(k.cations + k.anions);
        for (const at of [0, 0.5, 1, 2]) {
          seek(ionicClock, at);
          const where = `${k.formula} at ${String(at)}`;
          expect(container.querySelectorAll('.shells__e').length, where).toBe(total);
          expect(container.querySelectorAll('.shells__e--moving').length, where).toBe(k.electrons);
        }
      }
  });

  it('opens by itself, ends finished, and the learner’s own choice leaves the story', () => {
    act(() => {
      octetClock.open();
      octetClock.advance(3);
    });
    expect(useBondingStore.getState().octetCourse).toBeGreaterThan(0.5);
    act(() => {
      applyBonding({ octet: 'bf3' });
      octetClock.advance(0.1);
    });
    expect(useBondingStore.getState()).toMatchObject({ octet: 'bf3', octetCourse: null });
    expect(octetClock.get()).toMatchObject({ playing: false, at: 3, kind: 'steps' });
    act(() => {
      ionicClock.open();
      for (let i = 0; i < 80; i++) ionicClock.advance(0.1);
    });
    expect(ionicClock.get()).toMatchObject({ playing: false, at: 2 });
    expect(useBondingStore.getState().ionicCourse).toBeNull();
  });

  it('a verdict told before its count is called the outcome; the count names each atom', () => {
    const { container } = render(<OctetStage />);
    seek(octetClock, 0.5);
    expect(container).toHaveTextContent('Kết quả: Mọi nguyên tử đạt octet');
    expect(container).toHaveTextContent('Chuyển tiếp minh họa');
    seek(octetClock, 2.1);
    expect(container).toHaveTextContent('8 electron (đạt)');
    expect(container.querySelectorAll('.lewis__ring')).toHaveLength(1);
    seek(octetClock, 3);
    expect(container).not.toHaveTextContent('Kết quả');
    expect(container.querySelectorAll('.lewis__ring')).toHaveLength(0);
  });

  it('the place in the story is not a saved input; a file opens on the finished molecule', () => {
    seek(covalentClock, 1.5);
    expect(covalentBond.state?.get()).toEqual({ covalent: 'c2h4' });
    act(() => {
      covalentBond.state?.set({ covalent: 'n2' });
    });
    expect(useBondingStore.getState()).toMatchObject({ covalent: 'n2', covalentCourse: null });
  });
});
