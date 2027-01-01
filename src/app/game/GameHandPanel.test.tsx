import { act, fireEvent, render, screen, within } from '@testing-library/react';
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
  useGameHandStore.setState({
    signs: [],
    walk: 0,
    run: false,
    turn: false,
    idle: null,
    panel: false,
    practice: null,
    practised: false,
  });
  delete document.documentElement.dataset.motion;
});

const said = () => document.querySelector('[aria-live="polite"]');
/** The practice as drawn (the live region says it too). */
function drawn() {
  const shown = document.querySelector<HTMLElement>('.hand-practice');
  if (!shown) throw new Error('no practice drawn');
  return within(shown);
}

describe('the practice over SimLab 3D', () => {
  it('shows the sign asked for, says it politely, and "Bỏ qua" plays at once', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: PRACTICE_START });
    render(<GameHandPanel />);
    expect(screen.getByText('Làm quen trước khi chơi · bước 1/6')).toBeInTheDocument();
    expect(said()).toHaveTextContent(/^Làm quen trước khi chơi · bước 1\/6 Giơ thẳng ngón trỏ/);
    // No hand in view is what the last step asks for: the panel does not ask for one.
    expect(screen.queryByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeNull();
    act(() => {
      useGameHandStore.setState({ practice: { step: 'rest', held: 0.5, tip: true } });
    });
    expect(said()).toHaveTextContent(/bước 6\/6 Hạ tay xuống.* Mẹo: hạ hẳn tay/);
    expect(drawn().getByText('Camera thấy rồi, giữ yên nhé…')).toBeInTheDocument();
    expect(document.querySelector('.hand-practice__held')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua' }));
    expect(useGameHandStore.getState()).toMatchObject({ practice: null, practised: true });
    expect(screen.getByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeInTheDocument();
  });

  it('the live region is there before the camera is on, and stays while game panels come and go', () => {
    useHandStore.setState({ status: 'starting', poses: [] });
    useGameHandStore.setState({ practice: PRACTICE_START });
    render(<GameHandPanel />);
    const region = said();
    expect(region).toBeEmptyDOMElement();
    act(() => {
      useHandStore.setState({ status: 'on' });
    });
    expect(said()).toBe(region);
    expect(region).toHaveTextContent(/^Làm quen trước khi chơi · bước 1\/6 Giơ thẳng ngón trỏ/);
    act(() => {
      useGameHandStore.setState({ panel: true });
    });
    expect(said()).toBe(region);
    expect(region).toBeEmptyDOMElement();
    act(() => {
      useGameHandStore.setState({ panel: false });
    });
    expect(region).toHaveTextContent(/bước 1\/6/);
    // That the camera reads the sign is said too.
    act(() => {
      useGameHandStore.setState({ practice: { step: 'walk', held: 0.3, tip: false } });
    });
    expect(region).toHaveTextContent(/Giơ thẳng ngón trỏ.* Camera thấy rồi, giữ yên nhé…$/);
  });

  it('shows the V sign as the second practice step', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: { step: 'back', held: 0, tip: false } });
    render(<GameHandPanel />);
    expect(screen.getByText('Làm quen trước khi chơi · bước 2/6')).toBeInTheDocument();
    expect(
      screen.getByText('Giơ ngón trỏ và ngón giữa lên thành chữ V. Đây là dấu để lùi.'),
    ).toBeInTheDocument();
  });

  it('the pull says to let go once the fist has moved far enough, and never to hold still', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: { step: 'drag', held: 0.5, tip: false } });
    render(<GameHandPanel />);
    expect(screen.getByText('Làm quen trước khi chơi · bước 5/6')).toBeInTheDocument();
    expect(drawn().getByText(/^Nắm tay, đưa tay sang bên/)).toBeInTheDocument();
    expect(document.querySelector('.hand-practice__held')).not.toBeNull();
    expect(said()).not.toHaveTextContent('Kéo được rồi');
    act(() => {
      useGameHandStore.setState({ practice: { step: 'drag', held: 1, tip: false } });
    });
    expect(said()).toHaveTextContent(/Kéo được rồi! Giờ xòe tay để thả\.$/);
    expect(screen.queryByText('Camera thấy rồi, giữ yên nhé…')).toBeNull();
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
    expect(drawn().getByText('Camera thấy rồi, giữ yên nhé…')).toBeInTheDocument();
    expect(document.querySelector('.hand-practice__held')).toBeNull();
  });

  it('over a panel of the game: the mark, the off button and the pointer, no practice', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ practice: PRACTICE_START, panel: true });
    render(<GameHandPanel />);
    expect(screen.queryByText(/Làm quen/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Tắt camera' })).toBeInTheDocument();
    expect(screen.getByText(/^Bàn tay đang là con trỏ trên bảng/)).toBeInTheDocument();
  });
});

describe('GameHandPanel', () => {
  it('says why the player stopped though the hand let down has left the picture', () => {
    // The arm let down: gameHand says so for a while, the pointer has given the hand up already.
    useHandStore.setState({ status: 'on', poses: [] });
    useGameHandStore.setState({ idle: 'low' });
    render(<GameHandPanel />);
    expect(
      screen.getByText('Tay đang hạ: đứng yên. Giơ ngón trỏ để đi tiếp, hoặc chữ V để lùi.'),
    ).toBeInTheDocument();
    // Once that has been said, no hand is no hand; a hand seen making no sign is told what to do.
    act(() => {
      useGameHandStore.setState({ idle: null });
    });
    expect(screen.getByText('Đưa một hoặc hai bàn tay vào khung hình.')).toBeInTheDocument();
    act(() => {
      useHandStore.setState({ poses: ['open'] });
    });
    expect(
      screen.getByText(/^Giơ ngón trỏ để đi tới, giơ ngón trỏ và ngón giữa thành chữ V để lùi/),
    ).toBeInTheDocument();
  });
});
