import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { useProjectUi } from '@/app/project/uiStore';
import { useAiStore } from '@/ai/aiStore';
import { loadSafety } from '@/safety/safetyStore';
import { useOnboardingPhase } from './onboardingPhase';
import { useProfileStore } from './profileStore';

beforeEach(async () => {
  useProfileStore.setState({ onboarded: true, connectSeen: false });
  useAiStore.setState({ provider: 'gemini', status: 'noKey' });
  useProjectUi.setState({ tourStep: null });
  await act(async () => {
    await loadSafety();
  });
});
afterEach(() => {
  usePlatformStore.setState({ android: false });
});

describe('first-run phase', () => {
  it('asks to connect an AI when there is no key yet', () => {
    expect(renderHook(() => useOnboardingPhase()).result.current).toBe('connect');
  });

  it('never on the Android copy, where no key can be stored (plan #402)', () => {
    usePlatformStore.setState({ android: true });
    expect(renderHook(() => useOnboardingPhase()).result.current).toBe('done');
  });
});
