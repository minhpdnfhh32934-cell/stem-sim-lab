import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { GameHandPanel } from './GameHandPanel';
import { useGameHandStore } from './gameHand';

afterEach(() => {
  resetHandRuntime();
  useGameHandStore.setState({ signs: [], walk: 0, run: false, turn: false, idle: null });
});

describe('GameHandPanel', () => {
  it('says why the player stopped though the hand let down has left the picture', () => {
    // The arm let down: gameHand says so for a while, the pointer has given the hand up already.
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ idle: 'low' });
    render(<GameHandPanel />);
    expect(screen.getByText('Tay đang hạ: đứng yên. Giơ ngón trỏ để đi tiếp.')).toBeInTheDocument();
    // Once that has been said, no hand is no hand; a hand seen making no sign is told what to do.
    act(() => {
      useGameHandStore.setState({ idle: null });
    });
    expect(screen.getByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeInTheDocument();
    act(() => {
      useHandStore.setState({ poses: ['open'] });
    });
    expect(screen.getByText(/^Giơ ngón trỏ để đi, xòe tay để nhìn quanh/)).toBeInTheDocument();
  });
});
