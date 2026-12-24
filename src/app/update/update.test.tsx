import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The desktop backend (src-tauri/src/webupdate.rs) is replaced by a fake answer.
const answer = { current: {} as Record<string, unknown> };
const channel = { current: 'github' };
const running = { current: '0.3.0' };
const native = { current: '0.3.0' };
const downloaded = { current: null as string | null };
const invoke = vi.fn((cmd: string) =>
  Promise.resolve(
    cmd === 'web_update_check'
      ? answer.current
      : {
          native: native.current,
          embedded: '0.3.0',
          downloaded: downloaded.current,
          running: running.current,
          channel: channel.current,
        },
  ),
);
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke }));

const { checkForUpdate, scheduleAutoCheck, useUpdateStore } = await import('./updater');
const { UpdateDialog } = await import('./UpdateDialog');
const { StatusBar } = await import('@/app/layout/StatusBar');

function result(over: Record<string, unknown>) {
  return {
    status: { native: '0.3.0', embedded: '0.3.0', downloaded: null, running: '0.3.0' },
    manifest: { webVersion: '0.3.1', minNative: '0.3.0', size: 4e6, notes: '', date: '2026-10-07' },
    available: true,
    needsInstaller: false,
    required: false,
    ...over,
  };
}

async function startUpCheck(over: Record<string, unknown>) {
  answer.current = result(over);
  render(<UpdateDialog />);
  await act(async () => {
    await checkForUpdate(true);
  });
}

describe('update window at start-up (in-app updates)', () => {
  beforeEach(() => {
    channel.current = 'github';
    running.current = '0.3.0';
    native.current = '0.3.0';
    downloaded.current = null;
    invoke.mockClear();
    useUpdateStore.setState({
      phase: 'idle',
      dialogOpen: false,
      required: false,
      manifest: null,
      status: null,
      error: null,
    });
  });

  it('a new version opens the window with "Cập nhật ngay" and "Để sau"', async () => {
    const user = userEvent.setup();
    await startUpCheck({});
    expect(useUpdateStore.getState().dialogOpen).toBe(true);
    expect(screen.getByRole('button', { name: 'Cập nhật ngay' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
  });

  it('after "Để sau", the status bar keeps "Có bản cập nhật 0.3.1" and opens the window again', async () => {
    const user = userEvent.setup();
    render(<StatusBar />);
    expect(screen.queryByRole('button', { name: /Có bản cập nhật/ })).toBeNull();
    await startUpCheck({});
    await user.click(screen.getByRole('button', { name: 'Để sau' }));
    await user.click(screen.getByRole('button', { name: 'Có bản cập nhật 0.3.1' }));
    expect(useUpdateStore.getState().dialogOpen).toBe(true);
  });

  it('a version that needs the installer is reminded too', async () => {
    render(<StatusBar />);
    await startUpCheck({ available: false, needsInstaller: true });
    expect(screen.getByRole('button', { name: 'Có bản cập nhật 0.3.1' })).toBeInTheDocument();
  });

  it('nothing new: no window at start-up', async () => {
    await startUpCheck({ available: false });
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
  });

  it('a new installer is needed: the window offers the download page and "Để sau"', async () => {
    await startUpCheck({ available: false, needsInstaller: true });
    expect(useUpdateStore.getState().dialogOpen).toBe(true);
    expect(screen.getByRole('button', { name: 'Mở trang tải bộ cài' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Để sau' })).toBeInTheDocument();
  });

  it('a mandatory update cannot be dismissed: no ✕, no "Để sau", Esc does nothing', async () => {
    await startUpCheck({ required: true });
    expect(screen.getByRole('alert')).toHaveTextContent('bắt buộc');
    expect(screen.queryByRole('button', { name: 'Để sau' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đóng' })).toBeNull();
    const dialog = document.querySelector('dialog');
    if (!dialog) throw new Error('no dialog');
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(useUpdateStore.getState().dialogOpen).toBe(true);
    expect(screen.getByRole('button', { name: 'Cập nhật ngay' })).toBeInTheDocument();
  });

  it('a mandatory update closed by a non-cancelable Esc comes straight back', async () => {
    await startUpCheck({ required: true });
    const dialog = document.querySelector('dialog');
    if (!dialog) throw new Error('no dialog');
    // Chromium: the first Esc before any click is not cancelable and closes the dialog.
    fireEvent(dialog, new Event('cancel', { cancelable: false }));
    act(() => {
      dialog.close();
    });
    expect(dialog.open).toBe(true);
    expect(useUpdateStore.getState().dialogOpen).toBe(true);
  });

  it('a dialog closed behind the store is shown again by "Có bản mới"', async () => {
    await startUpCheck({});
    const dialog = document.querySelector('dialog');
    if (!dialog) throw new Error('no dialog');
    // Closed without its close event (as a browser may do): the store still says open.
    dialog.removeAttribute('open');
    act(() => {
      useUpdateStore.setState({ dialogOpen: true });
    });
    expect(dialog.open).toBe(true);
  });

  it('mandatory and a new installer: only the download page', async () => {
    await startUpCheck({ available: false, needsInstaller: true, required: true });
    expect(screen.getByRole('button', { name: 'Mở trang tải bộ cài' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Để sau' })).toBeNull();
  });

  it('a mandatory download that fails offers "Thử lại" and the download page', async () => {
    await startUpCheck({ required: true });
    invoke.mockImplementationOnce(() => Promise.reject(new Error('mạng ngừng gửi dữ liệu')));
    await userEvent.click(screen.getByRole('button', { name: 'Cập nhật ngay' }));
    expect(screen.getByRole('alert')).toHaveTextContent('mạng ngừng gửi dữ liệu');
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Đóng' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Mở trang tải bộ cài' }));
    expect(invoke).toHaveBeenCalledWith('open_releases_page');
  });

  it('npm run tauri dev (no built web part: "0.0.0") checks nothing at start-up', async () => {
    running.current = '0.0.0';
    await startUpCheck({ required: true });
    expect(invoke).not.toHaveBeenCalledWith('web_update_check');
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
  });

  it('"Kiểm tra cập nhật" in npm run tauri dev is never mandatory: "Để sau" closes it', async () => {
    const user = userEvent.setup();
    running.current = '0.0.0';
    answer.current = result({ required: true });
    render(<UpdateDialog />);
    await act(async () => {
      await checkForUpdate();
    });
    expect(useUpdateStore.getState().required).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Để sau' }));
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
  });

  it('a Microsoft Store copy never checks GitHub: the Store updates it', async () => {
    channel.current = 'store';
    await startUpCheck({});
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
    expect(invoke).not.toHaveBeenCalledWith('web_update_check');
  });

  it('"Kiểm tra cập nhật" in a Store copy points to the Microsoft Store', async () => {
    const user = userEvent.setup();
    channel.current = 'store';
    render(<UpdateDialog />);
    await act(async () => {
      await checkForUpdate();
    });
    expect(screen.getByText(/được cài từ Microsoft Store/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật ngay' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mở Microsoft Store' }));
    expect(invoke).toHaveBeenCalledWith('open_known_page', { id: 'store-updates' });
    expect(invoke).not.toHaveBeenCalledWith('web_update_check');
  });

  it('the Android copy never checks for a web update: a new APK updates it', async () => {
    channel.current = 'android';
    await startUpCheck({});
    expect(useUpdateStore.getState().dialogOpen).toBe(false);
    await act(async () => {
      await checkForUpdate();
    });
    expect(screen.getByText(/cài tệp APK mới/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mở trang tải bộ cài' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cập nhật ngay' })).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith('web_update_check');
  });

  describe('an older installer was run over a newer downloaded web part', () => {
    async function start(nativeVersion: string) {
      native.current = nativeVersion;
      downloaded.current = __APP_VERSION__;
      running.current = __APP_VERSION__;
      const stop = scheduleAutoCheck();
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      stop();
      return invoke.mock.calls.map(([cmd]) => cmd);
    }

    it('goes back to the built-in web part, also offline', async () => {
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      const calls = await start('0.1.0');
      online.mockRestore();
      expect(calls).toEqual(['web_update_status', 'web_update_reset', 'app_restart']);
    });

    it('keeps the download on the desktop part it was made for', async () => {
      expect(await start(__MIN_NATIVE__)).toEqual(['web_update_status']);
    });
  });
});
