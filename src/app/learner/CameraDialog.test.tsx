import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { CameraDialog } from './CameraDialog';

// No camera in jsdom: the dialog shows "unsupported", which does not matter for these tests.
describe('camera dialog errors', () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ settingsOpen: false, settingsSection: 'appearance' });
  });

  it('an error with a Settings page offers it, closing the camera first', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <CameraDialog
        open
        busy={false}
        error="Mình chưa kết nối được tới Ollama trên máy này."
        errorSection="runtimes"
        onClose={onClose}
        onCapture={() => undefined}
      />,
    );
    expect(screen.getByText('Mình chưa kết nối được tới Ollama trên máy này.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cài đặt' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState()).toMatchObject({
      settingsOpen: true,
      settingsSection: 'runtimes',
    });
  });

  it('an error without a Settings page shows no Settings button', () => {
    render(
      <CameraDialog
        open
        busy={false}
        error="Chưa đọc được đề trong ảnh. Hãy chụp lại rõ hơn."
        onClose={() => undefined}
        onCapture={() => undefined}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Cài đặt' })).not.toBeInTheDocument();
  });

  it('the camera goes off and the dialog closes when the page is hidden', async () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }], getVideoTracks: () => [] };
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: () => Promise.resolve(stream) },
      configurable: true,
    });
    const onClose = vi.fn();
    try {
      render(
        <CameraDialog open busy={false} error="" onClose={onClose} onCapture={() => undefined} />,
      );
      await vi.waitFor(() => {
        expect(screen.queryByText(/chưa dùng được camera|không hỗ trợ/i)).not.toBeInTheDocument();
      });
      await Promise.resolve();
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(stop).toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  /** A camera that counts what it hands out and what is stopped. */
  function fakeCamera() {
    const stops: number[] = [];
    let given = 0;
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: () => {
          const n = given++;
          return Promise.resolve({
            getTracks: () => [{ stop: () => stops.push(n) }],
            getVideoTracks: () => [],
          });
        },
      },
      configurable: true,
    });
    return { given: () => given, stopped: () => new Set(stops).size };
  }

  it('a photo taken has no camera behind it, even when the language changes', async () => {
    const user = userEvent.setup();
    const camera = fakeCamera();
    const width = vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    const height = vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    const picture = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/jpeg;base64,AA');
    try {
      render(
        <CameraDialog
          open
          busy={false}
          error=""
          onClose={() => undefined}
          onCapture={() => undefined}
        />,
      );
      const take = screen.getByRole('button', { name: 'Chụp' });
      await vi.waitFor(() => {
        expect(take).toBeEnabled();
      });
      await user.click(take);
      expect(screen.getByRole('img')).toBeInTheDocument();
      act(() => {
        useSettingsStore.setState({ locale: 'en' });
      });
      await Promise.resolve();
      expect(camera.given()).toBe(1);
      expect(camera.stopped()).toBe(1);
    } finally {
      act(() => {
        useSettingsStore.setState({ locale: 'vi' });
      });
      width.mockRestore();
      height.mockRestore();
      picture.mockRestore();
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('opened while the page is hidden: the dialog closes and no camera stays on', async () => {
    const camera = fakeCamera();
    const onClose = vi.fn();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    try {
      const { rerender } = render(
        <CameraDialog open busy={false} error="" onClose={onClose} onCapture={() => undefined} />,
      );
      expect(onClose).toHaveBeenCalledTimes(1);
      // The page closes the dialog, as SimLab's own caller does on onClose.
      rerender(
        <CameraDialog
          open={false}
          busy={false}
          error=""
          onClose={onClose}
          onCapture={() => undefined}
        />,
      );
      await new Promise((r) => setTimeout(r, 0));
      expect(camera.stopped()).toBe(camera.given());
    } finally {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });
});
