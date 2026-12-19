import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import { freeFall } from './scenes';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ scene }: { scene: { cameraMode?: string } }) => (
    <div data-testid="camera-mode">{scene.cameraMode ?? 'overview'}</div>
  ),
}));

vi.mock('../view3d/place', () => ({ EYE: 1.6, usePlace: () => null }));

import Throw3DView from './Throw3DView';

describe('Throw3DView resolved reduced motion', () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ ...DEFAULT_SETTINGS });
    useSimStore.setState({ scene: null, params: {}, intervened: false, scrubTime: null, tick: 0 });
    useWorkspaceStore.setState({ simTime: 0, playing: false });
    usePerfStore.setState({ preference: 'high', degraded: false });
    vi.restoreAllMocks();
  });

  it('changes the production camera mode when the system reduced-motion preference changes', () => {
    let reduced = false;
    const events = new EventTarget();
    const media = {
      get matches() {
        return reduced;
      },
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
      dispatchEvent: events.dispatchEvent.bind(events),
    } as unknown as MediaQueryList;
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => media),
    });
    useSettingsStore.setState({ motion: 'system', locale: 'en' });
    useSimStore.setState({ scene: freeFall, params: { h0: 45, v0: 0, g: 9.8 } });
    useWorkspaceStore.setState({ simTime: 1, playing: false });

    try {
      render(<Throw3DView />);
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('follow');

      act(() => {
        reduced = true;
        media.dispatchEvent(new Event('change'));
      });
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('overview');

      act(() => {
        reduced = false;
        media.dispatchEvent(new Event('change'));
      });
      expect(screen.getByTestId('camera-mode')).toHaveTextContent('follow');
    } finally {
      if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
      else Reflect.deleteProperty(window, 'matchMedia');
    }
  });
});
