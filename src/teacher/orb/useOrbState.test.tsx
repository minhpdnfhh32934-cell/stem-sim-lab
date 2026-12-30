import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useChatStore, type ChatRole } from '@/teacher/chat/chatStore';
import { useVoiceStore } from '@/teacher/voice/voiceStore';
import { BOOT_MS, DONE_MS, useOrbState } from './useOrbState';

const say = (role: ChatRole) => {
  useChatStore.getState().addMessage({ id: crypto.randomUUID(), role, content: 'x' });
};

beforeEach(() => {
  vi.useFakeTimers();
  useChatStore.setState({ answering: false, messages: [] });
  useVoiceStore.setState({ speaking: false });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useOrbState (#234)', () => {
  it('boots on the first open, then waits', () => {
    const { result } = renderHook(() => useOrbState(false));
    expect(result.current).toBe('boot');
    act(() => {
      vi.advanceTimersByTime(BOOT_MS);
    });
    expect(result.current).toBe('idle');
  });

  it('an answer on its way thinks, a voice speaks, a finished answer is done for a while', () => {
    const { result } = renderHook(() => useOrbState(false));
    act(() => {
      vi.advanceTimersByTime(BOOT_MS);
      useChatStore.setState({ answering: true });
    });
    expect(result.current).toBe('thinking');
    act(() => {
      useVoiceStore.setState({ speaking: true });
    });
    expect(result.current).toBe('speaking');
    act(() => {
      useVoiceStore.setState({ speaking: false });
      say('assistant');
      useChatStore.setState({ answering: false });
    });
    expect(result.current).toBe('done');
    act(() => {
      vi.advanceTimersByTime(DONE_MS);
    });
    expect(result.current).toBe('idle');
  });

  it('a question being typed listens; sending it thinks, then done, never back to listening', () => {
    const { result, rerender } = renderHook(({ typing }) => useOrbState(typing), {
      initialProps: { typing: false },
    });
    act(() => {
      vi.advanceTimersByTime(BOOT_MS);
    });
    expect(result.current).toBe('idle');
    rerender({ typing: true });
    expect(result.current).toBe('listening');
    // Sent: the answer is on its way (the panel reports the emptied box at the same time).
    act(() => {
      useChatStore.setState({ answering: true });
    });
    rerender({ typing: false });
    expect(result.current).toBe('thinking');
    act(() => {
      say('assistant');
      useChatStore.setState({ answering: false });
    });
    expect(result.current).toBe('done');
  });

  it('a question that got no answer (no key, stopped) is never "done"', () => {
    say('assistant');
    const { result } = renderHook(() => useOrbState(false));
    act(() => {
      vi.advanceTimersByTime(BOOT_MS);
      useChatStore.setState({ answering: true });
      say('user');
    });
    expect(result.current).toBe('thinking');
    act(() => {
      useChatStore.setState({ answering: false });
    });
    expect(result.current).toBe('idle');
    // "Viết tiếp" that fails: the last message is an answer, but an old one.
    act(() => {
      useChatStore.getState().clearMessages();
      say('assistant');
      useChatStore.setState({ answering: true });
      useChatStore.setState({ answering: false });
    });
    expect(result.current).toBe('idle');
  });
});
