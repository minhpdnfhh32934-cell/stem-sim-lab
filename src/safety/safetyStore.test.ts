import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { statusOf, TERMS_VERSION } from './safety';
import { teacherBlock, useSafetyStore, useTeacherBlock, type SafetyUiState } from './safetyStore';

const SOURCES = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Every way into AI Teacher (#246, plan #402 step 24). */
const WAYS_IN = [
  '/src/app/command/CommandPalette.tsx',
  '/src/app/learner/HomeScreen.tsx',
  '/src/app/learner/LandingScreen.tsx',
  '/src/biology/division/mitosis3d/Mitosis3DView.tsx',
  '/src/biology/division/meiosis3d/Meiosis3DView.tsx',
  '/src/teacher/chat/ChatBubble.tsx',
  '/src/teacher/teacherStore.ts',
];

const state = (status: SafetyUiState['status']): SafetyUiState => ({
  status,
  gateRequested: false,
  privacyOpen: false,
});
const adult = statusOf({ adultTerms: TERMS_VERSION });
const minor = statusOf({ declaredMinor: true });

afterEach(() => {
  usePlatformStore.setState({ android: false });
});

describe('AI Teacher: one rule for every way in', () => {
  it('says why the door is locked: the phone first, then the age answer', () => {
    expect(teacherBlock(state(adult), false)).toBeNull();
    expect(teacherBlock(state(null), false)).toBeNull();
    expect(teacherBlock(state(minor), false)).toBe('age');
    expect(teacherBlock(state(adult), true)).toBe('phone');
    // Turning 18 would not open it on a phone: the phone is the reason given.
    expect(teacherBlock(state(minor), true)).toBe('phone');
  });

  it('follows the platform once app_info answers', () => {
    useSafetyStore.setState({ status: adult });
    const { result } = renderHook(() => useTeacherBlock());
    expect(result.current).toBeNull();
    act(() => {
      usePlatformStore.setState({ android: true });
    });
    expect(result.current).toBe('phone');
  });

  it('is read by every way in, and nothing else reads the age rule alone', () => {
    for (const file of WAYS_IN) {
      expect(SOURCES[file], file).toMatch(/\b(useTeacherBlock\(\)|teacherBlock\()/);
    }
    const ageOnly = Object.entries(SOURCES)
      .filter(([file, text]) => file !== '/src/safety/safetyStore.ts' && /teacherLocked/.test(text))
      .map(([file]) => file);
    expect(ageOnly).toEqual([]);
  });
});
