import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: (o: { caption?: string; scene: { running?: boolean } }) => (
    <p data-testid="caption" data-running={String(o.scene.running)}>
      {o.caption}
    </p>
  ),
}));

import { Nucleus3DView } from './Nucleus3DView';

afterEach(() => {
  cleanup();
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
});

it.each([
  ['vi', 'rung', 'chỗ nằm và dấu + in trên proton chỉ để minh họa'],
  ['en', 'trembling', 'sits and the + printed on the protons are illustrations'],
] as const)('promises a trembling only where the nucleons move, in %s', (locale, word, still) => {
  useSettingsStore.setState({ locale });
  render(<Nucleus3DView top={null} />);
  // The setting may change while the lesson is open.
  for (const motion of ['full', 'reduce', 'full'] as const) {
    act(() => {
      useSettingsStore.setState({ motion });
    });
    const caption = screen.getByTestId('caption');
    expect(caption.dataset.running).toBe(String(motion === 'full'));
    expect(caption.textContent.includes(word)).toBe(motion === 'full');
    expect(caption.textContent.includes(still)).toBe(motion === 'reduce');
  }
});
