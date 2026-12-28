import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import { KeplerEngine } from './engine';
import Kepler3DView from './Kepler3DView';

// jsdom has no WebGL: the view's renderer is a stand-in (the scene itself is the real one).
vi.mock('@/ui/three/renderer', async (importOriginal) => {
  const { fakeRenderer } = await import('@/ui/three/testing');
  return {
    ...(await importOriginal<typeof import('@/ui/three/renderer')>()),
    webglRenderer: fakeRenderer().factory,
  };
});

beforeEach(async () => {
  usePerfStore.setState({ preference: 'medium', degraded: false });
  await sim.open('keplerOrbit');
});

afterEach(() => {
  sim.shutdown();
  usePerfStore.setState({ preference: 'auto', degraded: false });
});

it('fills the sector the planet is in, also while the page’s clock is behind the picture', async () => {
  act(() => {
    sim.setParam('T', 4);
    sim.setParam('N', 12);
  });
  render(<Kepler3DView />);
  const slice = () => (window.__simlabBio3d?.state() as { slice: number } | null)?.slice;
  await waitFor(() => {
    expect(slice()).toBe(0);
  });
  // A frame of the run between two updates of the page's clock (ten a second).
  const engine = new KeplerEngine();
  engine.reset(useSimStore.getState().params);
  while (engine.time() < 0.35) engine.step();
  const state = new Float64Array(engine.stateSize);
  engine.readState(state);
  act(() => {
    sim.renderState = state;
    sim.renderTime = engine.time();
    useWorkspaceStore.setState({ simTime: 0.25 });
    useSimStore.setState((s) => ({ tick: s.tick + 1 }));
  });
  expect(slice()).toBe(1);
});
