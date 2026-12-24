import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useSimStore } from '@/app/sim/simStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { closeModule, openModule, useModuleStore } from '@/modules/moduleStore';
import type { ModuleView } from '@/modules/types';
import { dcCircuit } from '@/physics/circuit/scenes';
import { Stage } from './Stage';

beforeEach(() => {
  useSettingsStore.setState({ locale: 'vi' });
});

afterEach(() => {
  act(() => {
    closeModule();
    useModuleStore.setState({ active: null, requested: null, loading: false, error: null });
  });
});

const frame = (name: string) => screen.getByRole('region', { name });

describe('the stage frame of a module', () => {
  it('a descriptive textbook lesson is a lesson, never a simulation, while it loads or fails', () => {
    act(() => {
      useModuleStore.setState({ requested: 'levelsOfLife', loading: true, error: null });
    });
    const { container, rerender } = render(<Stage />);
    expect(frame('Khung bài học')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải bài học…');
    expect(container.textContent).not.toMatch(/mô phỏng/i);

    act(() => {
      useModuleStore.setState({ loading: false, error: 'boom' });
    });
    rerender(<Stage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Không mở được bài học: boom');
    expect(container.textContent).not.toMatch(/mô phỏng/i);
  });

  it('after a lesson whose stage broke, the next one shows (it loads while that one is still up)', () => {
    const reported = vi.fn();
    vi.stubGlobal('reportError', reported);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const view = (Lesson: ModuleView['Stage']): ModuleView => ({
      title: { vi: 'Bài', en: 'Lesson' },
      Stage: Lesson,
    });
    const broken = view(() => {
      throw new Error('broken');
    });
    act(() => {
      useModuleStore.setState({ active: { id: 'a', view: broken }, requested: 'a' });
    });
    render(<Stage />);
    expect(screen.getByRole('alert')).toHaveTextContent('Mình chưa hiện được phần này');
    act(() => {
      useModuleStore.setState({ requested: 'b', loading: true });
    });
    expect(reported).toHaveBeenCalledTimes(1);
    act(() => {
      useModuleStore.setState({
        active: { id: 'b', view: view(() => <p>Hình của bài sau</p>) },
        loading: false,
      });
    });
    expect(screen.getByText('Hình của bài sau')).toBeVisible();
    vi.unstubAllGlobals();
    quiet.mockRestore();
  });

  it('every other module keeps its simulation frame', () => {
    act(() => {
      useModuleStore.setState({ requested: 'atomStructure', loading: true, error: null });
    });
    render(<Stage />);
    expect(frame('Khung mô phỏng')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Đang tải mô phỏng…');
  });

  it('opening a module records which topic was asked for; closing forgets it', async () => {
    await act(() => openModule('levelsOfLife'));
    expect(useModuleStore.getState()).toMatchObject({
      requested: 'levelsOfLife',
      active: { id: 'levelsOfLife' },
    });
    render(<Stage />);
    expect(frame('Khung bài học')).toBeInTheDocument();
    act(() => {
      closeModule();
    });
    expect(useModuleStore.getState().requested).toBeNull();
  });
});

it('a circuit has no ruler: with the ruler chosen before, the stage says it selects', () => {
  act(() => {
    useWorkspaceStore.setState({ activeTool: 'ruler' });
    useSimStore.setState({ scene: dcCircuit, params: dcCircuit.defaults });
  });
  render(<Stage />);
  expect(screen.queryByRole('button', { name: /^Thước/ })).toBeNull();
  expect(screen.getByRole('button', { name: /^Chọn/ })).toHaveAttribute('aria-pressed', 'true');
  act(() => {
    useWorkspaceStore.setState({ activeTool: 'select' });
    useSimStore.setState({ scene: null });
  });
});
