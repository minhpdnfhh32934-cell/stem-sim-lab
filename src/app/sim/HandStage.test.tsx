import { renderHook, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetHandRuntime, useHandStore } from '@/input/hand/handStore';
import type { BodyDef, PhysicsScene } from '@/physics/types';
import { HandPanel } from './HandStage';
import { useHandOffered } from './handOffered';

const sceneWith = (draggable: boolean[]): PhysicsScene =>
  ({ bodies: draggable.map((d) => ({ draggable: d }) as BodyDef) }) as PhysicsScene;

afterEach(() => {
  resetHandRuntime();
});

describe('useHandOffered', () => {
  it('needs a scene with at least one draggable body', () => {
    expect(renderHook(() => useHandOffered(null)).result.current).toBe(false);
    expect(renderHook(() => useHandOffered(sceneWith([false]))).result.current).toBe(false);
    expect(renderHook(() => useHandOffered(sceneWith([false, true]))).result.current).toBe(true);
  });
});

describe('HandPanel', () => {
  it('shows nothing while off', () => {
    const { container } = render(<HandPanel />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the camera-on mark and the off button while on, and turns off when unmounted', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    const view = render(<HandPanel />);
    expect(screen.getByText('Camera đang bật')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tắt camera' })).toBeInTheDocument();
    view.unmount();
    expect(useHandStore.getState().status).toBe('off');
  });

  it('turns off when unmounted even if saving hand settings fails', () => {
    useHandStore.setState({ status: 'on', poses: [] });
    const view = render(<HandPanel />);
    const nativeSetItem = localStorage.setItem.bind(localStorage);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key === 'stemsim.hand') throw new Error('storage full');
      nativeSetItem(key, value);
    });
    try {
      expect(() => {
        view.unmount();
      }).not.toThrow();
      expect(setItem).toHaveBeenCalledWith('stemsim.hand', expect.any(String));
      expect(useHandStore.getState().status).toBe('off');
    } finally {
      setItem.mockRestore();
    }
  });

  it('says what each hand does, once when both do the same', () => {
    useHandStore.setState({ status: 'on', poses: ['pinch', 'open'] });
    const view = render(<HandPanel />);
    expect(screen.getByText(/^Thấy tay đang chụm.* Tay đang xòe/)).toBeInTheDocument();
    view.unmount();
    useHandStore.setState({ status: 'on', poses: ['pinch', 'pinch'] });
    render(<HandPanel />);
    expect(
      screen.getByText('Thấy tay đang chụm. Nếu đã cầm vật thì di chuyển tay để kéo.'),
    ).toBeInTheDocument();
  });

  it('over the game: says that the tracking slows down, which the status bar cannot', () => {
    useHandStore.setState({ status: 'on', slowed: true });
    render(<HandPanel game={{ start: () => {}, hint: '', small: false }} />);
    expect(screen.getByText(/^Nhận dạng tay chậm lại/)).toBeInTheDocument();
  });

  it('over a panel of the game: the mark, the off button and how the hand works there only', () => {
    useHandStore.setState({ status: 'on', slowed: true, poses: [] });
    render(<HandPanel game={{ start: () => {}, hint: 'Con trỏ', small: true }} />);
    expect(screen.getByText('Camera đang bật')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tắt camera' })).toBeInTheDocument();
    // Even with no hand seen yet: the hint says what the hand will do.
    expect(screen.getByText('Con trỏ')).toBeInTheDocument();
    expect(screen.queryByText(/Nhận dạng tay chậm lại|Đưa một hoặc hai bàn tay/)).toBeNull();
  });

  it('over the game: another camera is chosen back in SimLab', () => {
    useHandStore.setState({ status: 'error', error: 'noCamera' });
    render(<HandPanel game={{ start: () => {}, hint: '', small: false }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('về SimLab, mở Cài đặt');
  });

  it('names the reason when the camera was refused', () => {
    useHandStore.setState({ status: 'error', error: 'denied' });
    render(<HandPanel />);
    expect(screen.getByRole('alert')).toHaveTextContent('chưa được phép dùng camera');
  });
});
