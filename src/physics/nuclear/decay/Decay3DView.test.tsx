import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { SceneKit } from '@/biology/view3d/kit';
import { testKit } from '@/biology/view3d/testing';
import { randomRun, SAMPLE, stepAt, stepsTo } from '../nuclear3d';
import { Decay3DView } from './Decay3DView';
import type { DecayScene } from './scene3d';
import { useDecayStore } from './store';

let build: ((kit: SceneKit) => DecayScene) | null = null;
vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ scene }: { scene: { build: (kit: SceneKit) => DecayScene } }) => {
    build = scene.build;
    return null;
  },
}));
vi.mock('../../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  cleanup();
  useDecayStore.setState(useDecayStore.getInitialState());
});

function at(tab: 'law' | 'random', T: number, t: number) {
  useDecayStore.setState({ T, t });
  render(<Decay3DView top={null} tab={tab} />);
  cleanup();
  const { kit } = testKit();
  const scene = build?.(kit);
  scene?.setTime?.(t);
  const state = scene?.state();
  kit.dispose();
  return state;
}

it('the counter shows the law’s H/H₀, also when no whole nucleus of the 200 is left', () => {
  const late = at('law', 55, 495);
  expect(late?.left).toBe(0);
  expect(late?.needle).toBeCloseTo(1 / 512, 12);
  const early = at('law', 55, 10);
  expect(early?.needle).toBeCloseTo(2 ** (-10 / 55), 12);
  expect(early?.left).toBe(Math.round(SAMPLE * 2 ** (-10 / 55)));
});

it('of a random run it shows the share of the nuclei that are left', () => {
  const [T, t] = [55, 71.5];
  const run = randomRun(T, useDecayStore.getState().seed, stepsTo(t, T));
  const now = at('random', T, t);
  expect(now?.left).toBe(run[stepAt(t, T)]);
  expect(now?.needle).toBeCloseTo((now?.left ?? NaN) / SAMPLE, 12);
});
