import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import { useGameHandStore } from './gameHand';
import { GameHandPanel } from './GameHandPanel';
import { PRACTICE_START } from './handPractice';

const again = vi.hoisted(() => vi.fn());
vi.mock('./gameHand', async (importOriginal) => {
  const real = await importOriginal<typeof import('./gameHand')>();
  return { ...real, practiseAgain: again };
});

afterEach(() => {
  resetHandRuntime();
  useGameHandStore.setState({ signs: [], panel: false, practice: null, practised: false });
  delete document.documentElement.dataset.motion;
});

const said = () => document.querySelector('[aria-live="polite"]');

describe('the practice over SimLab 3D', () => {
  it('shows the sign asked for, says it politely, and "Bỏ qua" plays at once', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: PRACTICE_START });
    render(<GameHandPanel />);
    expect(screen.getByText('Làm quen trước khi chơi · bước 1/4')).toBeInTheDocument();
    expect(said()).toHaveTextContent(/^Làm quen trước khi chơi · bước 1\/4 Giơ thẳng ngón trỏ/);
    // No hand in view is what the last step asks for: the panel does not ask for one.
    expect(screen.queryByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeNull();
    act(() => {
      useGameHandStore.setState({ practice: { step: 'rest', held: 0.5, tip: true } });
    });
    expect(said()).toHaveTextContent(/bước 4\/4 Hạ tay xuống.* Mẹo: hạ hẳn tay/);
    expect(screen.getByText('Camera thấy rồi, giữ yên nhé…')).toBeInTheDocument();
    expect(document.querySelector('.hand-practice__held')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    expect(useGameHandStore.getState()).toMatchObject({ practice: null, practised: true });
    expect(screen.getByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeInTheDocument();
  });

  it('says when every step has passed; "Làm quen lại" asks again', () => {
    useHandStore.setState({ status: 'on', poses: ['point'] });
    useGameHandStore.setState({ signs: ['walk'], practice: { step: null, held: 0, tip: false } });
    render(<GameHandPanel />);
    expect(said()).toHaveTextContent('Xong phần làm quen! Giờ tay của bạn điều khiển trò chơi.');
    expect(screen.getByText(/^Ngón trỏ: đi tới/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Làm quen lại' }));
    expect(again).toHaveBeenCalledOnce();
  });

  it('with reduced motion no bar fills; the words still say that the sign is read', () => {
    document.documentElement.dataset.motion = 'reduce';
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: { step: 'walk', held: 0.6, tip: false } });
    render(<GameHandPanel />);
    expect(screen.getByText('Camera thấy rồi, giữ yên nhé…')).toBeInTheDocument();
    expect(document.querySelector('.hand-practice__held')).toBeNull();
  });

  it('over a panel of the game: the mark and the off button only', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: PRACTICE_START, panel: true });
    render(<GameHandPanel />);
    expect(screen.queryByText(/Làm quen/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Tắt camera' })).toBeInTheDocument();
  });
});
