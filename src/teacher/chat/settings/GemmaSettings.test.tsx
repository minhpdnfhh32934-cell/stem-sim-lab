import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';

// WebGPU is reported present (as a phone's WebView may), no model is stored, nothing is fetched.
vi.mock('@/ai/webGemma', () => ({
  webGPUStatus: () => 'webgpu',
  webGemmaStatus: () => Promise.resolve('missing'),
  downloadWebGemma: vi.fn(),
  deleteWebGemma: vi.fn(),
}));
vi.mock('./QwenSettings', () => ({ QwenSettings: () => null }));

const { GemmaSettings } = await import('./GemmaSettings');

describe('Settings → Gemma on the Android copy (plan #402, decision Q4)', () => {
  afterEach(() => {
    usePlatformStore.setState({ android: false });
  });

  it('nothing to download or pick, even with WebGPU, and it says why', async () => {
    const { unmount } = render(<GemmaSettings />);
    // The desktop copy is unchanged.
    expect(await screen.findByText('Chưa tải mô hình này.', { exact: false })).toBeVisible();
    expect(screen.getAllByRole('button', { name: /Tải/ })[0]).toBeEnabled();
    unmount();
    usePlatformStore.setState({ android: true });
    render(<GemmaSettings />);
    expect(screen.getByRole('status')).toHaveTextContent('Gemma chưa có trên điện thoại.');
    for (const b of screen.getAllByRole('button', { name: /Tải/ })) expect(b).toBeDisabled();
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
  });
});
