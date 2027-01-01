import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSimStore } from '@/app/sim/simStore';
import { useProgressStore } from '@/learn/progressStore';
import { useProfileStore } from './learner/profileStore';
import { useChatStore } from '@/teacher/chat/chatStore';
import { STORAGE_FULL } from './storage';
import { goHome, openTopic } from './topics';

describe('a full localStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    goHome();
  });

  it('a topic still opens; what could not be saved holds until SimLab closes', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await openTopic('freeFall');
    expect(useSimStore.getState().scene?.id).toBe('freeFall');
    expect(useProfileStore.getState().lastTopic).toBe('freeFall');
    expect(useProgressStore.getState().visited.freeFall).toBe(true);
  });

  it('tells the window that a change was not kept', () => {
    const told = vi.fn();
    window.addEventListener(STORAGE_FULL, told, { once: true });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    useProgressStore.getState().markVisited('freeFall');
    expect(told).toHaveBeenCalledOnce();
  });

  it('a deleted conversation leaves the saved copy, even when the new state finds no room', () => {
    const key = 'stemsim.teacher-chat';
    useChatStore.getState().addMessage({
      id: 'q1',
      role: 'user',
      content: 'chuyện riêng',
      createdAt: 1,
    } as never);
    expect(localStorage.getItem(key)).toContain('chuyện riêng');
    const room = localStorage.getItem(key)?.length ?? 0;
    const setItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => {
      if (v.length > room) throw new DOMException('full', 'QuotaExceededError');
      setItem(k, v);
    });
    useChatStore.getState().addDocument({
      id: 'd1',
      name: 'bài.md',
      content: 'x'.repeat(room + 1),
    } as never);
    useChatStore.getState().clearMessages();
    expect(localStorage.getItem(key)).not.toContain('chuyện riêng');
    useChatStore.setState({ documents: [] });
  });

  it('history turned off and a deleted document stay so, even when the new state finds no room', () => {
    const key = 'stemsim.teacher-chat';
    const chat = useChatStore.getState();
    chat.addDocument({ id: 'd1', name: 'riêng.md', content: 'nhật ký của em' } as never);
    const room = localStorage.getItem(key)?.length ?? 0;
    const setItem = localStorage.setItem.bind(localStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k, v) => {
      if (v.length > room + 1) throw new DOMException('full', 'QuotaExceededError');
      setItem(k, v);
    });
    chat.addDocument({ id: 'd2', name: 'dài.md', content: 'x'.repeat(room + 1) } as never);
    chat.removeDocument('d1');
    chat.setSaveHistory(false);
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as { state: object };
    expect(saved.state).toMatchObject({ saveHistory: false, documents: [] });
    expect(useChatStore.getState().documents.map((d) => d.id)).toEqual(['d2']);
    useChatStore.setState({ documents: [], saveHistory: true });
  });
});
