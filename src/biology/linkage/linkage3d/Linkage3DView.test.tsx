import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, useSettingsStore } from '@/app/settings/settingsStore';
import { useLinkage } from '../store';

vi.mock('@/biology/view3d/Bio3DView', () => ({
  Bio3DView: ({ caption }: { caption?: string }) => <p data-testid="caption">{caption}</p>,
}));

import { linkageClock } from '../clock';
import { Linkage3DView } from './Linkage3DView';

const start = useLinkage.getState();

afterEach(() => {
  cleanup();
  useLinkage.setState(start);
  useSettingsStore.setState({ ...DEFAULT_SETTINGS });
});

describe('Linkage3DView', () => {
  it('says that a female fly’s meiosis makes one egg: the gametes are kinds, not four eggs', () => {
    for (const [locale, parent, cells, kinds, oneEgg] of [
      ['vi', 'female', 0.34, 'Bốn loại giao tử', true],
      ['vi', 'female', 0, 'Hai loại giao tử', true],
      ['vi', 'male', 0.34, 'Hai loại giao tử', false],
      ['en', 'female', 0.34, 'Four kinds of gamete', true],
      ['en', 'male', 0.34, 'Two kinds of gamete', false],
    ] as const) {
      useSettingsStore.setState({ locale });
      useLinkage.setState({ parent, cells });
      const { unmount } = render(<Linkage3DView top={null} label="" />);
      linkageClock.seek(3);
      expect(linkageClock.get()?.text[locale]).toBe(kinds);
      const said = locale === 'vi' ? /chỉ cho một trứng.*không phải bốn trứng/ : /only one egg/;
      expect(said.test(screen.getByTestId('caption').textContent)).toBe(oneEgg);
      unmount();
    }
  });
});
