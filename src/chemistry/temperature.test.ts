import { afterEach, describe, expect, it } from 'vitest';
import type { ModuleClock } from '@/modules/clock';
import { loadModule } from '@/modules/registry';
import type { ModuleView } from '@/modules/types';
import { withReducedMotion } from '@/ui/three/testing';
import { HALOGENS } from './data/halogens';
import { HYDRIDES } from './data/hydrides';
import { MEMBERS } from './hydrocarbons/model';
import { checkedTemperature, stateAt, sweepRange } from './temperature';

describe('state at t° from the recorded points', () => {
  it('each substance changes at its own points, and at them', () => {
    const br = { mp_C: -7.3, bp_C: 59.2 };
    expect([-8, -7.3, 59, 59.2].map((t) => stateAt(t, br))).toEqual([
      'solid',
      'liquid',
      'liquid',
      'gas',
    ]);
  });

  it('a boiling point alone only tells whether it has boiled; without one nothing is told', () => {
    expect([19, 19.5].map((t) => stateAt(t, { bp_C: 19.5 }))).toEqual(['notBoiled', 'boiled']);
    expect(stateAt(500, {})).toBe('unknown');
    expect(stateAt(500, { mp_C: 10, bp_C: null })).toBe('unknown');
    expect(HYDRIDES.filter((h) => !h.boiling_point).map((h) => h.id)).toEqual(['snh4', 'h2te']);
  });

  it('ethyne, printed to boil below its melting point, is never called a liquid', () => {
    const odd = MEMBERS.filter((m) => m.bp_C < m.mp_C);
    expect(odd.map((m) => m.formula)).toEqual(['C2H2']);
    const states = [-84, -82, -81].map((t) => stateAt(t, odd[0] ?? {}));
    expect(states).toEqual(['solid', 'unknown', 'gas']);
  });

  it('at rest the halogens are in the states the book prints for ordinary conditions', () => {
    const { rest } = sweepRange(HALOGENS.flatMap((h) => [h.melting_c, h.boiling_c]));
    for (const h of HALOGENS)
      expect(stateAt(rest, { mp_C: h.melting_c, bp_C: h.boiling_c }), h.symbol).toBe(h.state);
  });
});

it('a range lies beyond its points, also when one is a whole fifty; a value off it is its rest', () => {
  expect(sweepRange([1100, 2467])).toEqual({ from: 1050, to: 2500, rest: 1775 });
  expect(sweepRange([-161.58, 100])).toEqual({ from: -200, to: 150, rest: 25 });
  expect(checkedTemperature([1100, 2467], 25, 25)).toBe(1775);
  expect(checkedTemperature([1100, 2467], 'hot', 1200)).toBe(1200);
  expect(checkedTemperature([], 25, 40), 'no chart of temperatures here').toBe(25);
});

/** Lesson, the part whose chart is heated, where its temperature is saved, its range and rest. */
const LESSONS: [string, Record<string, unknown>, string, [number, number, number]][] = [
  ['groupIA', { prop: 'mp' }, 'temperatureC', [0, 200, 100]],
  ['groupIA', { prop: 'bp' }, 'temperatureC', [650, 1350, 1000]],
  ['groupIIA', { tab: 'trends', prop: 'mp' }, 'temperatureC', [650, 1300, 975]],
  ['groupIIA', { tab: 'trends', prop: 'bp' }, 'temperatureC', [1050, 2500, 1775]],
  ['halogens', {}, 'temperatureC', [-250, 200, 25]],
  ['hydrogenHalides', {}, 'hxTemperatureC', [-100, 50, -25]],
  ['hydrocarbons', { cls: 'alkane' }, 'temperatureC', [-200, 200, 25]],
  ['hydrocarbons', { cls: 'arene' }, 'temperatureC', [-100, 150, 25]],
  ['halideAlcoholPhenol', { tab: 'compare' }, 'temperatureC', [-50, 100, 25]],
  ['halideAlcoholPhenol', { tab: 'alcohols' }, 'temperatureC', [50, 300, 175]],
  ['amine', { tab: 'properties' }, 'temperatureC', [-50, 200, 25]],
  ['intermolecularForces', {}, 'temperatureC', [-200, 150, 25]],
];

describe.each(LESSONS)('%s %o on the time bar', (id, part, key, [from, to, rest]) => {
  let restore: (() => void) | undefined;
  afterEach(() => {
    restore?.();
    restore = undefined;
  });
  const open = async () => {
    const { clock, state } = await loadModule(id);
    if (!clock || !state) throw new Error('no clock');
    // A file from before the lesson had a temperature: it opens, at the part's own rest.
    state.set({ [key]: -1e6 });
    state.set(part);
    return { clock, state, t: () => state.get()[key] };
  };
  const run = (clock: ModuleClock, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) clock.advance(1 / 60);
  };
  const playing = (clock: ModuleClock) => clock.get()?.playing;

  it('opens from below the points up to its rest, then plays to the end and stops', async () => {
    const { clock, t } = await open();
    expect(clock.get()).toMatchObject({ kind: 'sweep', at: rest, from, to });
    clock.open();
    expect([t(), playing(clock)]).toEqual([from, true]);
    run(clock, 11);
    expect([t(), playing(clock)]).toEqual([rest, false]);
    clock.play(true);
    run(clock, 11);
    expect([t(), playing(clock)]).toEqual([to, false]);
  });

  it('a scrub is that very temperature, saved; a temperature set meanwhile stops the run', async () => {
    const { clock, state, t } = await open();
    clock.seek(from + 37);
    expect(t()).toBe(from + 37);
    expect(clock.get()?.text.en).toBe(
      `t° = ${(from + 37).toLocaleString('en')} °C`.replace('-', '−'),
    );
    const saved = state.get();
    clock.play(true);
    run(clock, 1);
    state.set(saved);
    run(clock, 1);
    expect([t(), playing(clock)]).toEqual([from + 37, false]);
  });

  it('reduced motion: it opens at rest, standing still', async () => {
    const { clock, t } = await open();
    restore = withReducedMotion();
    clock.open();
    expect([t(), playing(clock)]).toEqual([rest, false]);
  });
});

it('the parts without a temperature stand still, and keep their old files', async () => {
  const still: [string, Record<string, unknown>][] = [
    ['groupIA', { prop: 'radius' }],
    ['groupIIA', { tab: 'thermal', prop: 'mp' }],
    ['halideAlcoholPhenol', { tab: 'zaitsev' }],
    ['amine', { tab: 'names' }],
  ];
  for (const [id, part] of still) {
    const view: ModuleView = await loadModule(id);
    view.state?.set(part);
    expect(view.clock?.get(), id).toBeNull();
    expect(view.state?.get(), id).toMatchObject(part);
  }
});

it('the hydrides are read in kelvin where the chart is', async () => {
  const { clock, state } = await loadModule('intermolecularForces');
  state?.set({ unit: 'K', temperatureC: 25 });
  expect(clock?.get()?.text.vi).toBe('T = 298 K');
  state?.set({ unit: 'C' });
  expect(clock?.get()?.text.vi).toBe('t° = 25 °C');
});
