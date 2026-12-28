import type { ReactNode } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import { usePerfStore } from '@/perf/perfStore';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: (o: { caption?: string; bottom?: ReactNode; top?: ReactNode }) => (
    <>
      <div data-testid="caption">{o.caption}</div>
      <div data-testid="chips">{o.top}</div>
      {o.bottom}
    </>
  ),
}));
vi.mock('../view3d/place', () => ({ EYE: 1.6, usePlace: () => null }));

import Interference3DView from './Interference3DView';
import { interference } from './scenes';

function texts(locale: 'vi' | 'en', params: Record<string, number>, coarse = false) {
  useSettingsStore.setState({ locale });
  usePerfStore.setState({ preference: 'high', benchmark: null, degraded: false, coarse });
  useSimStore.setState({ params: { ...interference.defaults, ...params }, scrubTime: null });
  render(<Interference3DView />);
  const said = {
    caption: screen.getByTestId('caption').textContent,
    chips: screen.getByTestId('chips').textContent,
    note: screen.queryByRole('status')?.textContent ?? null,
  };
  cleanup();
  return said;
}

describe('the ripple tank says what its picture leaves out', () => {
  afterEach(() => {
    cleanup();
    useSettingsStore.setState({ ...DEFAULT_SETTINGS });
    usePerfStore.setState({ preference: 'auto', benchmark: null, degraded: false, coarse: false });
    useSimStore.setState({ params: {}, scrubTime: null });
  });

  it.each([
    ['vi', 'đỏ: cực đại · nét đứt: cực tiểu'],
    ['en', 'red: maxima · dashed: minima'],
  ] as const)(
    'tells the two kinds of lines apart only while it draws them, in %s',
    (locale, key) => {
      expect(texts(locale, {}).chips).toContain(key);
      // Too close to draw, waves too fine to draw, two frequencies: no line stands still.
      for (const own of [{ f: 18 }, { f: 100 }, { mode: 1, f2: 12 }])
        expect(texts(locale, own).chips).not.toContain(key);
    },
  );

  it.each([
    ['vi', 'đỏ: cực đại', 'cực tiểu', 'Vân quá sít'],
    ['en', 'red: maximum', 'minima', 'too close together'],
  ] as const)(
    'names no minima where the sources are too close, in %s',
    (locale, key, none, crowded) => {
      // λ = 3 cm. The second picture is so wide that λ is a few pixels: still one line.
      for (const own of [{ d: 0.01 }, { d: 0.0149 }, { d: 0.01, d1: 1, d2: 1, v: 0.8 }]) {
        const said = texts(locale, own);
        expect(said.chips).toContain(key);
        for (const word of [none, crowded]) expect(said.chips + said.caption).not.toContain(word);
      }
      // From λ/2 on they are there.
      for (const d of [0.015, 0.02]) {
        expect(texts(locale, { d }).chips).toContain(none);
        expect(texts(locale, { d }).caption).toContain(none);
      }
    },
  );

  it.each([
    ['vi', 'Vân quá sít', 'chỗ đó mặt nước để phẳng', 'mặt nước 3D để phẳng'],
    ['en', 'too close together', 'the water is left flat.', 'the 3D water is left flat'],
  ] as const)('in %s', (locale, crowded, faint, flat) => {
    // Everything can be seen.
    for (const f of [10, 15]) {
      expect(texts(locale, { f }).caption).not.toContain(crowded);
      expect(texts(locale, { f }).note).toBeNull();
    }
    // The lines, then the waves too are finer than the pixels of a laptop's stage.
    expect(texts(locale, { f: 18 }).caption).toContain(crowded);
    expect(texts(locale, { f: 18 }).note).toBeNull();
    for (const f of [30, 85]) expect(texts(locale, { f }).note).toContain(faint);
    expect(texts(locale, { mode: 1, f2: 85 }).note).toContain(faint);
    expect(texts(locale, { f: 100 }).note).toContain(flat);
    // Sooner on a computer that draws fewer pixels.
    expect(texts(locale, { f: 15 }, true).caption).toContain(crowded);
    expect(texts(locale, { f: 22 }).note).toBeNull();
    expect(texts(locale, { f: 22 }, true).note).toContain(faint);
  });
});
