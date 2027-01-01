import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { reactionById } from '../data/reactions';
import { reactionClock } from './clock';
import { reactionLibrary } from './modules';
import { ReactionBottom } from './ReactionBottom';
import { ReactionPanel } from './ReactionPanel';
import { lastPosition, selectReaction, useReactionStore } from './store';

const t = () => useReactionStore.getState().t;
const last = lastPosition('sn2-ch3br');

afterEach(() => {
  useReactionStore.setState({ stepPause: true });
  selectReaction('sn2-ch3br');
  reactionClock.reset();
});

describe('a mechanism on the time bar (#495)', () => {
  it('opens by going through its steps once, then stands at the reactants again as saved', () => {
    reactionClock.open();
    const seen: number[] = [];
    for (let i = 0; i < 60 * 60 && reactionClock.advance(1 / 60); i++) seen.push(t());
    expect(t()).toBe(last);
    expect(reactionClock.get()?.playing).toBe(false);
    // Every key frame is landed on exactly and held about 1.2 s.
    for (let k = 1; k < last; k++) {
      const held = seen.filter((x) => x === k).length / 60;
      expect(held, `frame ${k}`).toBeGreaterThan(1.1);
      expect(held, `frame ${k}`).toBeLessThan(1.3);
    }
  });

  it('without the pauses it takes only the moves; at ×2 half of them', () => {
    useReactionStore.setState({ stepPause: false });
    const seconds = () => {
      reactionClock.play(true);
      let n = 0;
      while (reactionClock.advance(1 / 60)) n++;
      return n / 60;
    };
    expect(seconds()).toBeCloseTo(last / 0.45, 0);
    reactionClock.speed.set(2);
    try {
      expect(seconds()).toBeCloseTo(last / 0.9, 0);
    } finally {
      reactionClock.speed.set(1);
    }
  });

  it('says the step, never a time; Step goes to the next key frame', () => {
    reactionClock.seek(0.5);
    expect(reactionClock.get()).toMatchObject({ kind: 'steps', at: 0.5 });
    expect(reactionClock.get()?.text.vi).toBe(`Bước 1 → 2 / ${last + 1}`);
    reactionClock.step();
    expect(t()).toBe(1);
    expect(reactionClock.get()?.text.vi).toBe(`Bước 2 / ${last + 1}`);
  });

  it('a file from before opens at the start of its reaction', () => {
    reactionLibrary.state?.set({ id: 'sn2-ch3br', arrows: false, stepPause: true, speed: 2 });
    expect(t()).toBe(0);
    expect(Object.keys(reactionLibrary.state?.get() ?? {})).toEqual([
      'id',
      'arrows',
      'labels',
      'stepPause',
    ]);
    useReactionStore.setState({ arrows: true });
  });

  it('stands still with reduced motion', () => {
    const restore = withReducedMotion();
    try {
      reactionClock.open();
      expect(reactionClock.get()?.playing).toBe(false);
      expect(t()).toBe(0);
    } finally {
      restore();
    }
  });
});

describe('an equation without a mechanism', () => {
  const cells = (container: HTMLElement) =>
    [...container.querySelectorAll('tbody tr')].map((row) =>
      [...row.children].map((c) => c.textContent),
    );

  it('counts its atoms substance by substance, and stands with all of them', () => {
    const r = reactionById('agcl');
    if (!r) throw new Error('no reaction');
    selectReaction('agcl');
    const { container } = render(<ReactionBottom />);
    const all = cells(container);
    for (const [, left, right] of all) expect(left).toBe(right);
    act(() => {
      reactionClock.seek(r.reactants.length);
    });
    for (const [el, left, right] of cells(container)) {
      expect(left).toBe(all.find((row) => row[0] === el)?.[1]);
      expect(right).toBe('0');
    }
    act(() => {
      reactionClock.seek(0);
    });
    for (const [, left, right] of cells(container)) expect([left, right]).toEqual(['0', '0']);
    expect(reactionClock.get()?.text.vi).toBe(
      `Đã đếm 0/${r.reactants.length + r.products.length} chất`,
    );
  });

  it('choosing it in the list plays the count once, to the end', () => {
    render(<ReactionPanel />);
    fireEvent.click(
      screen.getByRole('option', { name: new RegExp(reactionById('agcl')!.name.vi) }),
    );
    expect(reactionClock.get()).toMatchObject({ playing: true, at: 0 });
    act(() => {
      for (let i = 0; i < 600 && reactionClock.advance(1 / 60); i++);
    });
    expect(t()).toBe(lastPosition('agcl'));
  });
});
