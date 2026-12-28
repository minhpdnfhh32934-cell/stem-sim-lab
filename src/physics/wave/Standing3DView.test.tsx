import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ caption }: { caption?: string }) => <div data-testid="caption">{caption}</div>,
}));
vi.mock('../view3d/place', () => ({ EYE: 1.6, usePlace: () => null }));

import Standing3DView from './Standing3DView';

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
  useSimStore.setState({ params: {}, scrubTime: null });
});

it.each([
  ['vi', 'được vẽ to hơn thật', 'được vẽ nhỏ hơn thật'],
  ['en', 'drawn larger than real ones', 'drawn smaller than real ones'],
] as const)(
  'says in %s when the weights are not drawn at their size',
  (locale, larger, smaller) => {
    useSettingsStore.setState({ locale });
    const caption = (tension: number) => {
      useSimStore.setState({ params: { vFrom: 1, tension }, scrubTime: null });
      render(<Standing3DView />);
      const text = screen.getByTestId('caption').textContent;
      cleanup();
      return text;
    };
    expect(caption(2)).toContain(larger);
    for (const F of [100, 500]) {
      expect(caption(F)).not.toContain(larger);
      expect(caption(F)).not.toContain(smaller);
    }
    for (const F of [1000, 1600]) expect(caption(F)).toContain(smaller);
  },
);
