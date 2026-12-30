import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSimStore } from '@/app/sim/simStore';
import { useProgressStore } from '@/learn/progressStore';
import { useProfileStore } from './learner/profileStore';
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
});
