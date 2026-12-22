import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { useNavigationStore } from '@/app/navigationStore';
import { useSafetyStore } from '@/safety/safetyStore';
import { askInBubble, openTeacher, useTeacherStore } from '@/teacher/teacherStore';
import { ChatBubble } from './ChatBubble';

const minor = { termsVersion: 1, answered: true, aiAllowed: false, minor: true };
const before = useSafetyStore.getState().status;

afterEach(() => {
  useSafetyStore.setState({ status: before });
  usePlatformStore.setState({ android: false });
  // The question a locked bubble never took.
  useTeacherStore.setState({ bubbleDraft: null });
});

describe('ChatBubble', () => {
  it('loads the chat on the first click and gives it the question another screen wrote (#481)', async () => {
    render(<ChatBubble />);
    expect(screen.queryByRole('textbox')).toBeNull();
    act(() => {
      askInBubble('Vì sao vật rơi nhanh dần?');
    });
    expect(await screen.findByRole('textbox', {}, { timeout: 20000 })).toHaveValue(
      'Vì sao vật rơi nhanh dần?',
    );
    expect(screen.queryByRole('button', { name: 'AI Teacher' })).toBeNull();
  }, 30000);
});

describe('ChatBubble under 18 (#246, classic window since #263)', () => {
  it('opens a lock card, not the chat: no message box, no way to the AI Teacher page', async () => {
    act(() => {
      useSafetyStore.setState({ status: minor });
    });
    const user = userEvent.setup();
    render(<ChatBubble />);
    await user.click(screen.getByRole('button', { name: 'AI Teacher' }));
    expect(screen.getByText('AI Teacher cần bạn đủ 18 tuổi')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở trang AI Teacher' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Đóng chat' }));
    expect(screen.queryByText('AI Teacher cần bạn đủ 18 tuổi')).toBeNull();
  });

  it('a question from another screen ("Hỏi thầy") opens the same lock card', () => {
    act(() => {
      useSafetyStore.setState({ status: minor });
    });
    render(<ChatBubble />);
    act(() => {
      askInBubble('Vì sao vật rơi nhanh dần?');
    });
    expect(screen.getByText('AI Teacher cần bạn đủ 18 tuổi')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});

describe('ChatBubble on the Android copy (plan #402, decision Q1 a)', () => {
  it('stays on screen and opens a card saying AI Teacher is not on the phone yet', async () => {
    act(() => {
      usePlatformStore.setState({ android: true });
    });
    const user = userEvent.setup();
    render(<ChatBubble />);
    await user.click(screen.getByRole('button', { name: 'AI Teacher' }));
    expect(screen.getByText('AI Teacher chưa có trên điện thoại')).toBeInTheDocument();
    expect(screen.getByText(/Tự dựng cảnh vẫn dùng bình thường/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('openTeacher does not open the page either', () => {
    usePlatformStore.setState({ android: true });
    useNavigationStore.setState({ screen: 'lab' });
    openTeacher();
    expect(useNavigationStore.getState().screen).toBe('lab');
  });
});
