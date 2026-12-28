import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import type { Params } from '../types';
import { SP, SpringEngine, springInput } from './engine';
import { springPendulum } from './scenes';
import Spring3DView from './Spring3DView';
import { spring3d } from './spring3d';

vi.mock('./spring3d', async (importOriginal) => {
  const real = await importOriginal<typeof import('./spring3d')>();
  return { ...real, spring3d: vi.fn(real.spring3d) };
});
vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ caption, scene }: { caption?: string; scene: { buildKey: string } }) => (
    <p data-testid="caption" data-key={scene.buildKey}>
      {caption}
    </p>
  ),
}));
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useSimStore.setState({ params: {}, intervened: false });
  sim.renderState = null;
  sim.history.clear();
});

function caption(p: Params, locale: 'vi' | 'en') {
  useSettingsStore.setState({ locale });
  useSimStore.setState({ params: { ...springPendulum.defaults, ...p } });
  render(<Spring3DView />);
  const text = screen.getByTestId('caption').textContent;
  cleanup();
  return text;
}

it('looks for the shortest length of the spring once a run, not at every frame', () => {
  useSimStore.setState({ params: { ...springPendulum.defaults } });
  render(<Spring3DView />);
  const before = vi.mocked(spring3d).mock.calls.length;
  for (let i = 0; i < 5; i++)
    act(() => {
      useSimStore.setState((s) => ({ tick: s.tick + 1 }));
    });
  expect(vi.mocked(spring3d).mock.calls.length).toBe(before);
  act(() => {
    useSimStore.setState({ params: { ...springPendulum.defaults, x0: 0.1 } });
  });
  expect(vi.mocked(spring3d).mock.calls.length).toBeGreaterThan(before);
});

describe('the caption of the spring in 3D', () => {
  const NO_REAL = { vi: 'lò xo thật không nén được như vậy', en: 'no real spring goes that far' };
  const DRAWN = { vi: 'các vòng lò xo trong hình chạm nhau', en: 'the coils as drawn would touch' };

  it.each(['vi', 'en'] as const)(
    'speaks of real springs only where the card does, of the drawn coils before (%s)',
    (locale) => {
      const plain = caption({ x0: 0.05 }, locale);
      expect(plain).not.toContain(NO_REAL[locale]);
      expect(plain).not.toContain(DRAWN[locale]);
      // Still 13 of its 30 cm, 3 of 5 cm, and hanging 10 of 20 cm: real springs close that far.
      for (const p of [
        { x0: -0.17 },
        { l0: 0.05, x0: -0.02 },
        { l0: 0.2, x0: 0.12, vertical: 1 },
      ]) {
        const text = caption({ k: 100, m: 0.25, l0: 0.3, ...p }, locale);
        expect(text).toContain(DRAWN[locale]);
        expect(text).not.toContain(NO_REAL[locale]);
      }
      const pressed = caption({ k: 100, m: 0.25, l0: 0.3, x0: -0.3 }, locale);
      expect(pressed).toContain(NO_REAL[locale]);
      expect(pressed).not.toContain(DRAWN[locale]);
    },
  );

  it('a weight that sinks back without swinging does not “oscillate”', () => {
    // ω₀ = 20 rad/s, γ = 40 s⁻¹: overdamped.
    const slow = { k: 100, m: 0.25, vertical: 1, b: 20 };
    expect(caption(slow, 'vi')).not.toContain('dao động');
    expect(caption(slow, 'en')).not.toContain('oscillat');
  });

  it('is drawn small enough for a swing a drag has made larger than the starting one', () => {
    const p = { k: 20, m: 5, l0: 0.3, x0: 0.05 };
    expect(caption(p, 'en')).not.toContain('drawn 1 :');
    const dragged = new Float64Array([1, 0, 0, 0, 0]);
    sim.history.push(1, dragged);
    useSimStore.setState({ intervened: true });
    expect(caption(p, 'en')).toContain('drawn 1 : 2;');
    // A run started over: until its first frame `renderState` still holds the old run's last state.
    sim.history.clear();
    useSimStore.setState({ intervened: false });
    sim.renderState = dragged;
    expect(caption(p, 'en')).not.toContain('drawn 1 :');
  });

  /** What the 2D picture's drag leaves: the engine's states with the hand and after it let go. */
  function drag(p: Params, to: number) {
    const engine = new SpringEngine();
    engine.reset({ ...springPendulum.defaults, ...p });
    const state = () => {
      const s = new Float64Array(engine.stateSize);
      engine.readState(s);
      return s;
    };
    engine.input({ kind: 'dragStart', body: 0, x: to, y: to });
    for (let i = 0; i < 2000; i++) {
      engine.step();
      if (i % 20 === 0) sim.history.push(i, state());
    }
    engine.input({ kind: 'dragEnd', body: 0 });
    for (let i = 0; i < 2000; i++) {
      engine.step();
      if (i % 20 === 0) sim.history.push(2000 + i, state());
    }
    useSimStore.setState({ intervened: true });
    return Math.max(...sim.history.states.map((s) => -(s[SP.x] ?? 0)));
  }

  it('Reset after a drag draws the new run at its own scale, as a fresh one', () => {
    const p = { k: 20, m: 5, l0: 0.3, x0: 0.05 };
    useSimStore.setState({ params: { ...springPendulum.defaults, ...p } });
    const key = () => screen.getByTestId('caption').dataset.key;
    render(<Spring3DView />);
    const fresh = key();
    cleanup();
    drag(p, -0.35);
    render(<Spring3DView />);
    expect(key()).not.toBe(fresh);
    // What `sim.reset()` does to the page's side of the run.
    act(() => {
      sim.history.clear();
      useSimStore.setState({ intervened: false });
    });
    expect(key()).toBe(fresh);
    expect(screen.getByTestId('caption').textContent).not.toContain('1 : 2');
  });

  it.each(['vi', 'en'] as const)('speaks of the coils of a swing a drag has widened (%s)', (l) => {
    // As from x₀ = −0,232 m: the coils as drawn touch, no real spring is out of its range.
    const wide = drag({}, -0.35);
    expect(wide).toBeGreaterThan(0.2);
    expect(wide).toBeLessThan(springInput(springPendulum.defaults).l0);
    expect(caption({}, l)).toContain(DRAWN[l]);
    expect(caption({}, l)).not.toContain(NO_REAL[l]);
    sim.history.clear();
    // Past the fixed end of the spring.
    const p = { k: 20, m: 5, l0: 0.3, x0: 0.05 };
    expect(drag(p, -0.35)).toBeGreaterThan(0.3);
    expect(caption(p, l)).toContain(NO_REAL[l]);
  });
});
