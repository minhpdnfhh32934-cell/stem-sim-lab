import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { usePerfStore } from '@/perf/perfStore';
import { FileMenu } from './FileMenu';
import { useProjectUi } from './uiStore';

afterEach(() => {
  act(() => {
    useLayoutStore.getState().setPresentation(false);
    useProjectUi.setState({ historyOpen: false, historyFocus: false });
    useSettingsStore.getState().setUiMode('basic');
  });
});

/** Opens the classic window's Tệp menu. */
function openMenu() {
  render(<FileMenu />);
  fireEvent.click(screen.getByRole('button', { name: 'Tệp' }));
}

describe('Tệp menu in the classic window (#263)', () => {
  it('has no "Lịch sử" item: the library tab has it', () => {
    openMenu();
    expect(screen.getByRole('menuitem', { name: 'Xuất ảnh PNG' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Lịch sử' })).toBeNull();
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull();
  });

  it("holds the top bar's optional buttons for narrow windows only (CSS shows them there)", () => {
    openMenu();
    const narrow = [
      'Tìm nhanh',
      'Hoàn tác',
      'Làm lại',
      'Đổi giao diện sáng / tối',
      'Chế độ trình chiếu',
    ];
    for (const name of narrow) {
      expect(screen.getByRole('menuitem', { name })).toHaveClass('file-menu__item--narrow');
    }
    expect(screen.getByRole('menuitem', { name: 'Xuất ảnh PNG' })).not.toHaveClass(
      'file-menu__item--narrow',
    );
    // Nothing to undo yet: the item is there but cannot be used.
    expect(screen.getByRole('menuitem', { name: 'Hoàn tác' })).toBeDisabled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chế độ trình chiếu' }));
    expect(useLayoutStore.getState().presentation).toBe(true);
  });
});

describe('"Thông tin máy" in Tệp: quality, FPS and RAM for Advanced (#201)', () => {
  afterEach(() => {
    act(() => {
      usePerfStore.setState({ benchmark: null, fps: null, memoryMB: null, preference: 'auto' });
    });
  });

  it('Basic has no "Thông tin máy"', () => {
    openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Thông tin máy' })).toBeNull();
  });

  it('Advanced: the tier with its measurement, FPS and RAM; no live region; closing returns to Tệp', () => {
    act(() => {
      useSettingsStore.getState().setUiMode('advanced');
      usePerfStore.setState({
        preference: 'auto',
        benchmarking: false,
        benchmark: {
          cpuScore: 8,
          drawScore: 100,
          webgl2: true,
          cores: 8,
          tier: 'medium',
          measuredAt: '2026-11-12T01:30:00.000Z',
          durationMs: 1200,
        },
        fps: 58.6,
        memoryMB: 212.4,
      });
    });
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Thông tin máy' }));
    const dialog = screen.getByRole('dialog', { name: 'Thông tin máy' });
    expect(within(dialog).getByText('Tự động (Trung bình)')).toBeInTheDocument();
    expect(within(dialog).getByText(/^đo lúc /)).toBeInTheDocument();
    // formatNumber: whole frames per second, whole megabytes (vi).
    expect(within(dialog).getByText('59')).toBeInTheDocument();
    expect(within(dialog).getByText('RAM 212 MB')).toBeInTheDocument();
    // The numbers change all the time: never a live region.
    expect(within(dialog).queryByRole('status')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog', { name: 'Thông tin máy' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tệp' })).toHaveFocus();
  });

  it('nothing measured or running yet: "chưa đo" and dashes, never a made-up number', () => {
    act(() => {
      useSettingsStore.getState().setUiMode('advanced');
    });
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Thông tin máy' }));
    const dialog = screen.getByRole('dialog', { name: 'Thông tin máy' });
    expect(dialog).toHaveTextContent('chưa đo');
    // FPS, memory, and the phone-testing rows (#402) jsdom has nothing for: benchmark, GPU
    // renderer, screen frame rate (not counted yet), Chrome / WebView version.
    expect(within(dialog).getAllByText('—')).toHaveLength(6);
  });
});
