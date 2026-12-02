import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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

  it('the game starts in the app language once; a choice made in the game stays', () => {
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('vi');
    localStorage.setItem('simlab.settings.language', 'en');
    openGame('vi');
    expect(localStorage.getItem('simlab.settings.language')).toBe('en');
  });
});
