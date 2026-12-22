import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { askInBubble } from '@/teacher/teacherStore';
import { useToastStore } from '@/ui/toast';
import { ChatBubble } from './ChatBubble';

vi.mock('./ChatPanel', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

it('a chat that did not load is tried again when the same question is asked again (#481)', async () => {
  const toasts = () => useToastStore.getState().toasts.length;
  render(<ChatBubble />);
  for (let ask = 0; ask < 2; ask++) {
    useToastStore.setState({ toasts: [] });
    act(() => {
      askInBubble('Vì sao vật rơi nhanh dần?');
    });
    await waitFor(
      () => {
        expect(toasts()).toBe(1);
      },
      { timeout: 20000 },
    );
    expect(screen.getByRole('button', { name: 'AI Teacher' })).toBeEnabled();
  }
}, 45000);
