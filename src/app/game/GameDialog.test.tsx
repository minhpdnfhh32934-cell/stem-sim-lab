import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

  it("Esc and Android's Back step back in the game first; its main menu closes it (#402)", () => {
    render(<GameDialog />);
    act(() => {
      openGame('vi');
    });
    const dialog = screen.getByRole('dialog', { name: 'SimLab 3D', hidden: true });
    const game = screen.getByTitle<HTMLIFrameElement>('Trò chơi SimLab 3D');
    const w = game.contentWindow as unknown as { simlabBack?: () => boolean };
    const cancel = () => {
      act(() => {
        fireEvent(dialog, new Event('cancel', { cancelable: true }));
      });
    };
    // A panel, play, a pause menu: the game took the step and stays open.
    w.simlabBack = vi.fn(() => true);
    cancel();
    expect(w.simlabBack).toHaveBeenCalledTimes(1);
    expect(useGameStore.getState().open).toBe(true);
    // The game's main menu: back to SimLab.
    w.simlabBack = vi.fn(() => false);
    cancel();
    expect(useGameStore.getState().open).toBe(false);
    // A game not ready yet (no simlabBack) closes at once.
    act(() => {
      openGame('vi');
    });
    cancel();
    expect(useGameStore.getState().open).toBe(false);
  });

  it('the game starts in the app language once; a choice made in the game stays', () => {
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('vi');
    localStorage.setItem('simlab.settings.language', 'en');
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('en');
  });
});
