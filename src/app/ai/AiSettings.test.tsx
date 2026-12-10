import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { useAiStore } from '@/ai/aiStore';
import { AiSettings } from './AiSettings';

describe('Settings → Kết nối AI on the Android copy (plan #402)', () => {
  afterEach(() => {
    usePlatformStore.setState({ android: false });
  });

  it('says why instead of a key box and the guide to get a key', () => {
    useAiStore.setState({ provider: 'gemini', status: 'noKey' });
    const { container, unmount } = render(<AiSettings />);
    // The desktop copy is unchanged.
    expect(container.querySelector('#ai-key-input')).not.toBeNull();
    unmount();
    usePlatformStore.setState({ android: true });
    const phone = render(<AiSettings />);
    expect(screen.getByText(/Bản Android chưa lưu được khóa API/)).toBeVisible();
    expect(phone.container.querySelector('input, details')).toBeNull();
  });
});
