import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { sim } from '@/app/sim/runtime';
import { useSimStore } from '@/app/sim/simStore';
import type { Params } from '../types';
import { springPendulum } from './scenes';
import Spring3DView from './Spring3DView';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ caption }: { caption?: string }) => <p data-testid="caption">{caption}</p>,
}));
vi.mock('../view3d/place', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../view3d/place')>()),
  usePlace: () => null,
}));

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useSimStore.setState({ params: {} });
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
    expect(caption(p, 'en')).toContain('drawn 1 : 2;');
    // A run started over: until its first frame `renderState` still holds the old run's last state.
    sim.history.clear();
    sim.renderState = dragged;
    expect(caption(p, 'en')).not.toContain('drawn 1 :');
  });
});
