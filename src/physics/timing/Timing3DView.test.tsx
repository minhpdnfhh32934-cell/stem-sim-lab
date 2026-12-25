import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Timing3DView from './Timing3DView';

const { state, callbacks, pair, views } = vi.hoisted(() => ({
  /** Whether the two people are loaded, and every framing the view asked for. */
  pair: { loaded: false },
  views: [] as string[],
  state: {
    sim: {
      scene: { id: 'reactionRuler', title: 'Reaction ruler' },
      params: { g: 9.8, d: 0.2 },
      scrubTime: null,
      tick: 0,
    },
    workspace: { simTime: 0, playing: false },
  },
  callbacks: {
    peopleDrawn: undefined as ((drawn: boolean) => void) | undefined,
    rebuild: undefined as (() => unknown) | undefined,
  },
}));

vi.mock('@/app/i18n', () => ({ useT: () => (key: string) => key }));
vi.mock('@/app/i18n/localized', () => ({ useLocalized: () => (text: string) => text }));
vi.mock('@/app/settings/settingsStore', () => ({
  useSettingsStore: (selector: (value: { locale: string }) => unknown) =>
    selector({ locale: 'en' }),
}));
vi.mock('@/app/sim/runtime', () => ({ sim: {} }));
vi.mock('@/app/sim/simStore', () => ({
  useSimStore: (selector: (value: typeof state.sim) => unknown) => selector(state.sim),
}));
vi.mock('@/app/workspaceStore', () => ({
  useWorkspaceStore: (selector: (value: typeof state.workspace) => unknown) =>
    selector(state.workspace),
}));
vi.mock('@/biology/view3d/Bio3DView', async () => {
  const React = await import('react');
  return {
    Bio3DView: ({
      scene,
    }: {
      scene: {
        build: (kit: never) => unknown;
        buildKey: string;
        frame: number;
        running: boolean;
        view?: string;
      };
    }) => {
      // Built once a build key, and again on `rebuild()` as for another theme.
      const latest = React.useRef(scene);
      latest.current = scene;
      views.push(scene.view ?? '');
      const { buildKey } = scene;
      React.useEffect(() => {
        const build = () => latest.current.build({} as never);
        callbacks.rebuild = build;
        build();
      }, [buildKey]);
      return React.createElement('output', {
        'data-testid': 'timing-3d-frame',
        'data-frame': scene.frame,
        'data-running': scene.running,
        'data-view': scene.view ?? '',
      });
    },
  };
});
vi.mock('../common/scene-helpers', () => ({ L: (_vi: string, en: string) => en }));
vi.mock('../common/tex', () => ({
  fmtQty: (_locale: string, n: number, unit: string) => `${n} ${unit}`,
}));
vi.mock('./draw', () => ({ fmtReading: (_locale: string, n: number) => String(n) }));
vi.mock('./model', () => ({
  fallTime: () => 1,
  measure: () => ({ gRead: 9.8 }),
  timerReading: () => 0,
}));
vi.mock('../view3d/place', () => ({ EYE: [0, 1.6, 0], usePlace: () => null }));
vi.mock('./people', () => ({ rulerPeopleLoaded: () => pair.loaded }));
vi.mock('./scene3d', () => ({
  buildGateScene: () => ({}),
  buildRulerScene: (_kit: unknown, options: { onPeopleDrawn?: (drawn: boolean) => void }) => {
    callbacks.peopleDrawn = options.onPeopleDrawn;
    if (pair.loaded) options.onPeopleDrawn?.(true);
    return {};
  },
}));

describe('Timing3DView', () => {
  it('takes no answer of a scene that was replaced while its people loaded', () => {
    render(<Timing3DView />);
    const frame = screen.getByTestId('timing-3d-frame');
    const old = callbacks.peopleDrawn;
    act(() => {
      callbacks.rebuild?.();
    });
    act(() => {
      old?.(true);
    });
    expect(frame.dataset.view).toBe('');
    act(() => {
      callbacks.peopleDrawn?.(true);
    });
    expect(frame.dataset.view).toBe('people');
    act(() => {
      old?.(false);
    });
    expect(frame.dataset.view).toBe('people');
  });

  beforeEach(() => {
    state.sim.scene = { id: 'reactionRuler', title: 'Reaction ruler' };
    state.sim.params = { g: 9.8, d: 0.2 };
    state.sim.scrubTime = null;
    state.sim.tick = 0;
    state.workspace = { simTime: 0, playing: false };
    callbacks.peopleDrawn = undefined;
    pair.loaded = false;
  });

  it('keeps the camera on the people while a slider moves: they are loaded already', () => {
    const { rerender } = render(<Timing3DView />);
    act(() => {
      callbacks.peopleDrawn?.(true);
    });
    pair.loaded = true;
    views.length = 0;
    for (let step = 1; step <= 5; step++) {
      state.sim.params = { g: 9.8, d: 0.2 + step / 100 };
      rerender(<Timing3DView />);
    }
    expect(views.length).toBeGreaterThanOrEqual(5);
    expect(new Set(views)).toEqual(new Set(['people']));
  });

  it('redraws a paused frame when the people finish loading', () => {
    render(<Timing3DView />);
    const frame = screen.getByTestId('timing-3d-frame');
    const before = Number(frame.dataset.frame);

    expect(frame.dataset.running).toBe('false');
    expect(callbacks.peopleDrawn).toBeTypeOf('function');

    act(() => {
      callbacks.peopleDrawn?.(true);
    });

    expect(Number(frame.dataset.frame)).toBeGreaterThan(before);
    expect(frame.dataset.view).toBe('people');
  });

  it.each([true, false])(
    'redraws every time the same scene is built again (another theme), people drawn: %s',
    (drawn) => {
      render(<Timing3DView />);
      const frame = screen.getByTestId('timing-3d-frame');
      act(() => {
        callbacks.peopleDrawn?.(drawn);
      });
      const first = Number(frame.dataset.frame);
      act(() => {
        callbacks.rebuild?.();
      });
      // Its own people are still on their way: framed without them until then.
      expect(frame.dataset.view).not.toBe('people');
      const rebuilt = Number(frame.dataset.frame);
      act(() => {
        callbacks.peopleDrawn?.(drawn);
      });
      expect(rebuilt).toBeGreaterThan(first);
      expect(Number(frame.dataset.frame)).toBeGreaterThan(rebuilt);
      expect(frame.dataset.view === 'people').toBe(drawn);
    },
  );

  it('redraws a paused frame when they cannot load: the hands are drawn then', () => {
    render(<Timing3DView />);
    const frame = screen.getByTestId('timing-3d-frame');
    const before = Number(frame.dataset.frame);
    act(() => {
      callbacks.peopleDrawn?.(false);
    });
    expect(Number(frame.dataset.frame)).toBeGreaterThan(before);
    expect(frame.dataset.view).not.toBe('people');
  });
});
