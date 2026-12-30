import { beforeEach, describe, expect, it } from 'vitest';
import { withReducedMotion } from '@/ui/three/testing';
import { meiosis, mitosis } from '../../modules';
import { DIVISION, meiosisClock, mitosisClock } from '../clock';
import { STAGES } from '../division';
import { useMeiosis3D } from '../meiosis3d/store';
import { useDivisionStore } from '../state';
import { timelineFor, useMitosis3D } from './store';
import { STAGES_3D } from './timeline';

const index = (kind: 'mitosis' | 'meiosis') => DIVISION[kind].store.getState().index;

beforeEach(() => {
  mitosisClock.reset();
  meiosisClock.reset();
  useDivisionStore.setState({ pairs: 2, cellType: 'animal', view3d: true, crossover: true });
});

describe('mitosis module state (files, history, undo)', () => {
  it('saves and restores the 3D inputs', () => {
    useDivisionStore.setState({ pairs: 3, cellType: 'plant', view3d: false });
    const saved = mitosis.state!.get();
    expect(saved).toMatchObject({ pairs: 3, cellType: 'plant', view3d: false });
    useDivisionStore.setState({ pairs: 1, cellType: 'animal', view3d: true });
    mitosis.state!.set(saved);
    expect(useDivisionStore.getState()).toMatchObject({
      pairs: 3,
      cellType: 'plant',
      view3d: false,
    });
  });

  it('ignores unknown cell types; a file from before, with its own speed, opens', () => {
    mitosis.state!.set({ cellType: 'fungus', speed: 2, view3d: 'yes', index: 3 });
    expect(useDivisionStore.getState()).toMatchObject({ cellType: 'animal', view3d: true });
    expect(useDivisionStore.getState()).not.toHaveProperty('speed');
    expect(index('mitosis')).toBe(3);
  });

  it('drops 2n outside the selector and stage indexes outside the stage list', () => {
    mitosis.state!.set({ pairs: 2, index: 1 });
    for (const pairs of [0, 5, 2.5, -1, 1e9])
      for (const i of [-1, 1.5, STAGES.mitosis.length, 99]) {
        mitosis.state!.set({ pairs, index: i });
        expect(DIVISION.mitosis.store.getState()).toMatchObject({ pairs: 2, index: 1 });
      }
    // Meiosis has more stages: its last index is valid there, not one past it.
    const last = STAGES.meiosis.length - 1;
    meiosis.state!.set({ index: last, pairs: 4 });
    expect(DIVISION.meiosis.store.getState()).toMatchObject({ pairs: 4, index: last });
    meiosis.state!.set({ index: last + 1, pairs: 0 });
    expect(DIVISION.meiosis.store.getState()).toMatchObject({ pairs: 4, index: last });
    // Each division has its own place.
    expect(index('mitosis')).toBe(1);
  });

  it('a saved stage puts the bar where the 3D view shows it; its own stage moves nothing', () => {
    mitosis.state!.set({ index: STAGES.mitosis.indexOf('telophase') });
    const tl = timelineFor(2, 'animal');
    // Two daughter cells: the end of cytokinesis.
    expect(useMitosis3D.getState().t).toBe(tl.keyTime('cytokinesis'));
    mitosisClock.seek(tl.keyTime('metaphase') + 0.4);
    const { t } = useMitosis3D.getState();
    mitosis.state!.set(mitosis.state!.get());
    expect(useMitosis3D.getState().t).toBe(t);
  });
});

describe('cell division on the time bar (#495)', () => {
  it('opens by dividing once, then stops at the daughter cells; no time is written', () => {
    for (const [clock, place, end] of [
      [mitosisClock, useMitosis3D, 'Chia tế bào chất'],
      [meiosisClock, useMeiosis3D, 'Chia tế bào chất II'],
    ] as const) {
      clock.open();
      expect(clock.get()).toMatchObject({ playing: true, kind: 'steps' });
      expect(clock.get()?.text.vi).toBe('Trung gian G1');
      let s = 0;
      while (clock.advance(1 / 60)) s += 1 / 60;
      expect(s).toBeCloseTo(clock.get()?.to ?? NaN, 0);
      expect(place.getState().t).toBe(clock.get()?.to);
      expect(clock.get()?.text.vi).toBe(end);
    }
  });

  it('Step goes from stage to stage, each at the moment that shows it', () => {
    const tl = timelineFor(2, 'animal');
    for (const id of STAGES_3D) {
      mitosisClock.step();
      expect(useMitosis3D.getState().t).toBeCloseTo(tl.keyTime(id), 3);
    }
  });

  it('a stage chosen while it plays stops it there', () => {
    mitosisClock.play(true);
    mitosisClock.advance(0.1);
    DIVISION.mitosis.goTo(3);
    expect(mitosisClock.advance(0.1)).toBe(false);
    expect(index('mitosis')).toBe(3);
  });

  it('stands still with reduced motion', () => {
    const restore = withReducedMotion();
    try {
      mitosisClock.open();
      expect(mitosisClock.get()).toMatchObject({ playing: false, at: 0 });
    } finally {
      restore();
    }
  });
});
