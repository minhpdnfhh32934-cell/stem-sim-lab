import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Timing3DView from './Timing3DView';

const { state, callbacks } = vi.hoisted(() => ({
  state: {
    sim: {
      scene: { id: 'reactionRuler', title: 'Reaction ruler' },
      params: { g: 9.8, d: 0.2 },
      scrubTime: null,
      tick: 0,
    },
    workspace: { simTime: 0, playing: false },
  },
  callbacks: { peopleDrawn: undefined as ((drawn: boolean) => void) | undefined },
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
      React.useEffect(() => {
        scene.build({} as never);
      }, [scene]);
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
vi.mock('./scene3d', () => ({
  buildGateScene: () => ({}),
  buildRulerScene: (_kit: unknown, options: { onPeopleDrawn?: (drawn: boolean) => void }) => {
    callbacks.peopleDrawn = options.onPeopleDrawn;
    return {};
  },
}));

describe('Timing3DView', () => {
  beforeEach(() => {
    state.sim.scene = { id: 'reactionRuler', title: 'Reaction ruler' };
    state.sim.params = { g: 9.8, d: 0.2 };
    state.sim.scrubTime = null;
    state.sim.tick = 0;
    state.workspace = { simTime: 0, playing: false };
    callbacks.peopleDrawn = undefined;
  });

  it('redraws a paused frame when the people finish loading', () => {
    render(<Timing3DView />);
    const frame = screen.getByTestId('timing-3d-frame');

    expect(frame.dataset.running).toBe('false');
    expect(frame.dataset.frame).toBe('0');
    expect(callbacks.peopleDrawn).toBeTypeOf('function');

    act(() => {
      callbacks.peopleDrawn?.(true);
    });

    expect(frame.dataset.frame).toBe('1');
    expect(frame.dataset.view).toBe('people');
  });

  it('redraws a paused frame when they cannot load: the hands are drawn then', () => {
    render(<Timing3DView />);
    const frame = screen.getByTestId('timing-3d-frame');
    act(() => {
      callbacks.peopleDrawn?.(false);
    });
    expect(frame.dataset.frame).toBe('1');
    expect(frame.dataset.view).not.toBe('people');
  });
});
