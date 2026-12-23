import { isTauri } from '@tauri-apps/api/core';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useWorkspaceStore } from '@/app/workspaceStore';
import * as gpuInfo from '@/ui/three/gpuInfo';
import { useSettingsStore } from './settingsStore';
import { SimulationSettings } from './GeneralSettings';

vi.mock('@tauri-apps/api/core', { spy: true });
vi.mock('@/ui/three/gpuInfo', { spy: true });

describe('Simulation settings', () => {
  it('shows standard gravity with all its digits (9,80665, never a rounded 9,807)', () => {
    useSettingsStore.setState({ locale: 'vi' });
    render(<SimulationSettings />);
    expect(screen.getByRole('radio', { name: /^9,80665 \(chuẩn\)$/ })).toBeInTheDocument();
    expect(screen.queryByText(/9,807\b/)).toBeNull();
  });
});

describe('the graphics card next to the quality (#481)', () => {
  it('names the card that draws; only the Windows app offers another', () => {
    useSettingsStore.setState({ locale: 'vi' });
    const nvidia =
      'ANGLE (NVIDIA, NVIDIA GeForce RTX 5060 Laptop GPU (0x00002D19) Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const probe = vi.spyOn(gpuInfo, 'detectGpuRenderer').mockReturnValue(nvidia);
    const { rerender } = render(<SimulationSettings />);
    const line = 'Đang vẽ bằng: NVIDIA GeForce RTX 5060 Laptop GPU (card đồ họa rời)';
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Chọn card đồ họa' })).toBeNull();

    vi.mocked(isTauri).mockReturnValue(true);
    probe.mockReturnValue('');
    rerender(<SimulationSettings key="app" />);
    expect(screen.getByText('Đang vẽ bằng: — (chưa rõ loại)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Chọn card đồ họa' }));
    expect(useWorkspaceStore.getState().settingsSection).toBe('gpu');
  });
});
