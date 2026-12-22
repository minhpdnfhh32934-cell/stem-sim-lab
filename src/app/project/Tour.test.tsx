import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { useProfileStore } from '@/app/learner/profileStore';
import { useNavigationStore } from '@/app/navigationStore';
import { loadSafety } from '@/safety/safetyStore';
import { FileMenu } from './FileMenu';
import { Tour } from './Tour';
import { startTour, useProjectUi } from './uiStore';

const esc = () => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });
};

describe('first-run tour', () => {
  afterEach(() => {
    usePlatformStore.setState({ android: false });
  });
  beforeEach(async () => {
    useProfileStore.setState({ onboarded: true, connectSeen: true });
    await loadSafety();
    startTour();
  });

  it('waits until the learner opens the lab (the launch page has nothing to point at)', () => {
    useNavigationStore.setState({ screen: 'home' });
    render(<Tour />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => {
      useNavigationStore.setState({ screen: 'lab' });
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('on the Android copy the problem step promises no AI (plan #402)', async () => {
    useNavigationStore.setState({ screen: 'lab' });
    usePlatformStore.setState({ android: true });
    const user = userEvent.setup();
    render(<Tour />);
    for (let i = 0; i < 3; i++) await user.click(screen.getByRole('button', { name: 'Tiếp' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Phân tích đề bằng AI chưa có trên điện thoại',
    );
  });

  it('Esc pressed elsewhere while it waits does not end it unseen', () => {
    useNavigationStore.setState({ screen: 'teacher' });
    render(<Tour />);
    esc();
    expect(useProjectUi.getState().tourStep).toBe(0);
    act(() => {
      useNavigationStore.setState({ screen: 'lab' });
    });
    esc();
    expect(useProjectUi.getState().tourStep).toBeNull();
  });

  it.each(['home', 'studio', 'teacher'] as const)(
    '"Hướng dẫn nhanh" in the menu on the %s screen opens the lab and shows the tour there',
    async (from) => {
      useProjectUi.setState({ tourStep: null });
      useNavigationStore.setState({ screen: from });
      const user = userEvent.setup();
      const { container } = render(
        <>
          <FileMenu />
          <Tour />
        </>,
      );
      const menu = container.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
      if (!menu) throw new Error('no menu button');
      await user.click(menu);
      await user.click(screen.getByRole('menuitem', { name: 'Hướng dẫn nhanh' }));
      expect(useNavigationStore.getState().screen).toBe('lab');
      expect(useProjectUi.getState().tourStep).toBe(0);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    },
  );
});
