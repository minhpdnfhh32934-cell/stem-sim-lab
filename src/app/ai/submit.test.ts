import { afterEach, describe, expect, it } from 'vitest';
import { usePlatformStore } from '@/app/android/platform';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { useAiStore } from '@/ai/aiStore';
import { useLocalAiStore } from '@/ai/local/localAiStore';
import { useChatStore } from '@/teacher/chat/chatStore';
import { useAnalyzeStore } from './analyze';
import { analyzeAction, submitProblem } from './submit';

afterEach(() => {
  usePlatformStore.setState({ android: false });
  useWorkspaceStore.setState({ settingsOpen: false });
  useChatStore.setState({ engine: 'gemma' });
});

describe('"Phân tích đề" on the Android copy (plan #402)', () => {
  it('never leads to "Kết nối AI": a phone cannot store a key', async () => {
    useAiStore.setState({ provider: 'gemini', status: 'noKey' });
    // The desktop copy is unchanged.
    expect(analyzeAction('Một vật rơi tự do từ độ cao 20 m.')).toBe('connect');
    usePlatformStore.setState({ android: true });
    expect(analyzeAction('Một vật rơi tự do từ độ cao 20 m.')).toBe('off');
    await submitProblem('Một vật rơi tự do từ độ cao 20 m.');
    expect(useWorkspaceStore.getState().settingsOpen).toBe(false);
    expect(useAnalyzeStore.getState().phase).not.toBe('running');
  });

  it('never leads to a runtime or Gemma on this computer either', async () => {
    // A runtime chosen but none picked: the desktop copy opens Settings → runtimes.
    useChatStore.setState({ engine: 'local' });
    useLocalAiStore.setState({ selected: null });
    usePlatformStore.setState({ android: true });
    await submitProblem('Một vật rơi tự do từ độ cao 20 m.');
    expect(useWorkspaceStore.getState().settingsOpen).toBe(false);
    usePlatformStore.setState({ android: false });
    await submitProblem('Một vật rơi tự do từ độ cao 20 m.');
    expect(useWorkspaceStore.getState().settingsOpen).toBe(true);
  });
});
