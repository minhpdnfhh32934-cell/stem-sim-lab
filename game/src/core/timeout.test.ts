import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './timeout';

// 2026-12-13 (N11 loading): the bound on a world entry's wait for its first frame.
describe('withTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the value of a promise that settles in time', async () => {
    await expect(withTimeout(Promise.resolve(7), 100)).resolves.toBe(7);
  });

  it('gives null once the time is up', async () => {
    vi.useFakeTimers();
    const never = new Promise<number>(() => undefined);
    const bounded = withTimeout(never, 50);
    await vi.advanceTimersByTimeAsync(49);
    let settled = false;
    void bounded.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(bounded).resolves.toBeNull();
  });

  it('passes a rejection through and leaves no timer behind', async () => {
    vi.useFakeTimers();
    await expect(withTimeout(Promise.reject(new Error('lost')), 50)).rejects.toThrow('lost');
    expect(vi.getTimerCount()).toBe(0);
  });
});
