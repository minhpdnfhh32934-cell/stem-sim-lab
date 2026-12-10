import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useAnalyzeStore } from '@/app/ai/analyze';
import { ProblemDialog } from '@/app/ai/ProblemDialog';
import { usePlatformStore } from '@/app/android/platform';
import { useAiStore } from '@/ai/aiStore';
import { loadSafety } from '@/safety/safetyStore';
import { ProblemInput } from './ProblemInput';

const MANUAL = 'Tự dựng cảnh (không dùng AI)';
const NOT_ON_PHONE = 'Phân tích đề bằng AI chưa có trên điện thoại';

afterEach(() => {
  usePlatformStore.setState({ android: false });
  useAnalyzeStore.setState({ phase: 'idle', mode: 'ai', moduleId: null });
});

describe('the top-bar problem box on the Android copy (plan #402)', () => {
  it('"Tự dựng cảnh" is the one main button: no "Phân tích đề", no camera', async () => {
    await act(async () => {
      await loadSafety();
    });
    useAiStore.setState({ provider: 'gemini', status: 'noKey' });
    const desktop = render(<ProblemInput />);
    // The desktop copy is unchanged: analysis, a manual icon button and the camera.
    expect(screen.getByRole('button', { name: 'Phân tích đề' })).toBeVisible();
    expect(screen.getByRole('button', { name: MANUAL })).not.toHaveClass('btn--accent');
    expect(screen.getByRole('button', { name: 'Chụp đề bài' })).toBeVisible();
    desktop.unmount();

    usePlatformStore.setState({ android: true });
    render(<ProblemInput />);
    expect(screen.queryByRole('button', { name: /Phân tích đề|Kết nối AI/ })).toBeNull();
    const manual = screen.getAllByRole('button', { name: MANUAL });
    expect(manual).toHaveLength(1);
    expect(manual[0]).toHaveClass('btn--accent');
    expect(screen.queryByRole('button', { name: 'Chụp đề bài' })).toBeNull();
  });

  it('the manual mode it opens says AI analysis is not on the phone (the bar shows icons only)', () => {
    useAnalyzeStore.setState({ phase: 'review', mode: 'manual', moduleId: 'periodicTable' });
    const desktop = render(<ProblemDialog />);
    expect(screen.queryByText(NOT_ON_PHONE)).toBeNull();
    desktop.unmount();
    usePlatformStore.setState({ android: true });
    render(<ProblemDialog />);
    expect(screen.getByText(NOT_ON_PHONE)).toBeVisible();
  });
});
