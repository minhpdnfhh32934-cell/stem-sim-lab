import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHandStore } from '@/input/hand/handStore';
import { FRAME_ACTIVITY } from '@/learn/useBreakReminder';
import { toast, useToastStore } from '@/ui/toast';
import { GameDialog } from './GameDialog';
import type { SimlabGame } from './gameBridge';
import { closeGame, openGame, useGameStore } from './gameStore';

afterEach(() => {
  act(() => {
    closeGame();
  });
  localStorage.removeItem('simlab.settings.language');
});

describe('SimLab 3D window (docs/GAME.md)', () => {
  it('shows nothing until opened, then the game in a frame of the app', () => {
    render(<GameDialog />);
    expect(document.querySelector('iframe')).toBeNull();
    act(() => {
      openGame('vi');
    });
    const frame = screen.getByTitle('Trò chơi SimLab 3D');
    expect(frame.getAttribute('src')).toMatch(/game\/index\.html$/);
    // No bar above the game (user decision 02/12/2026): the way back is in the game's own menu.
    expect(screen.getByRole('dialog', { name: 'SimLab 3D', hidden: true })).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { hidden: true })).toHaveLength(0);
    expect(screen.queryByText('Bản thử nghiệm')).toBeNull();
    expect(screen.queryByText(/đang chờ giáo viên duyệt/)).toBeNull();
  });

  it("the game's \"Về SimLab\" closes it and drops the frame (its GPU context goes with it)", () => {
    render(<GameDialog />);
    act(() => {
      openGame('vi');
    });
    const w = window as unknown as { simlabGame?: SimlabGame };
    expect(w.simlabGame).toBeDefined();
    act(() => {
      w.simlabGame?.back();
    });
    expect(useGameStore.getState().open).toBe(false);
    expect(document.querySelector('iframe')).toBeNull();
    expect(w.simlabGame).toBeUndefined();
  });

  it('playing counts for the break reminder, and toasts show over the game (A4.1)', () => {
    render(<GameDialog />);
    act(() => {
      openGame('vi');
    });
    const frame = screen.getByTitle<HTMLIFrameElement>('Trò chơi SimLab 3D');
    fireEvent.load(frame);
    const seen = vi.fn();
    window.addEventListener(FRAME_ACTIVITY, seen);
    frame.contentWindow?.dispatchEvent(new Event('pointerdown'));
    window.removeEventListener(FRAME_ACTIVITY, seen);
    expect(seen).toHaveBeenCalledOnce();
    // The modal is in the top layer: a toast must be inside it to be seen.
    act(() => {
      toast('Nghỉ mắt vài phút nhé');
    });
    const dialog = screen.getByRole('dialog', { name: 'SimLab 3D', hidden: true });
    expect(within(dialog).getByText('Nghỉ mắt vài phút nhé')).toBeInTheDocument();
    // Closing it gives the keyboard back to the game.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng thông báo', hidden: true }));
    expect(useToastStore.getState().toasts).toHaveLength(0);
    expect(document.activeElement).toBe(frame);
  });

  it('F5 in the game does not reload the app', () => {
    render(<GameDialog />);
    act(() => {
      openGame('vi');
    });
    const frame = screen.getByTitle<HTMLIFrameElement>('Trò chơi SimLab 3D');
    fireEvent.load(frame);
    const doc = frame.contentDocument as Document;
    // The game's text boxes (a room's chat line) keep their keys to themselves. (jsdom loads no page:
    // its frame has no body yet.)
    doc.replaceChildren(doc.createElement('html'));
    const box = doc.documentElement.appendChild(doc.createElement('input'));
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
    });
    for (const target of [doc, box]) {
      const key = (init: KeyboardEventInit) => {
        const e = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
        target.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(key({ key: 'F5' })).toBe(true);
      expect(key({ key: 'r', ctrlKey: true })).toBe(true);
      expect(key({ key: 'r' })).toBe(false);
    }
  });

  it('a camera left on ends when the game opens and when it closes; on, it shows over the game', () => {
    render(<GameDialog />);
    useHandStore.setState({ status: 'on' });
    act(() => {
      openGame('vi');
    });
    expect(useHandStore.getState().status).toBe('off');
    act(() => {
      useHandStore.setState({ status: 'on', poses: ['none'] });
    });
    const dialog = screen.getByRole('dialog', { name: 'SimLab 3D', hidden: true });
    expect(within(dialog).getByText('Camera đang bật')).toBeInTheDocument();
    expect(within(dialog).getByText(/^Giơ ngón trỏ để đi/)).toBeInTheDocument();
    act(() => {
      closeGame();
    });
    expect(useHandStore.getState().status).toBe('off');
  });

  it('the game starts in the app language once; a choice made in the game stays', () => {
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('vi');
    localStorage.setItem('simlab.settings.language', 'en');
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('en');
  });
});
