import { describe, expect, it, vi } from 'vitest';
import { classify, cpuProbe, hasWebGL2 } from './benchmark';
import { FrameMonitor } from './frameMonitor';
import {
  E2E_NO_OVERLOAD_KEY,
  effectiveTier,
  report3dOverload,
  reportOverload,
  usePerfStore,
} from './perfStore';
import { TIERS, lowerTier } from './tiers';

describe('quality tiers', () => {
  it('tiers only get richer from low to high', () => {
    expect(TIERS.low.pixelRatioCap).toBeLessThan(TIERS.high.pixelRatioCap);
    expect(TIERS.low.maxParticles).toBeLessThan(TIERS.medium.maxParticles);
    expect(lowerTier('high')).toBe('medium');
    expect(lowerTier('low')).toBe('low');
  });

  it('classifies weak and strong machines', () => {
    expect(classify(2, 30, true, 4)).toBe('low');
    expect(classify(20, 300, false, 8)).toBe('low'); // no WebGL2 → low
    expect(classify(8, 100, true, 4)).toBe('medium');
    expect(classify(20, 300, true, 8)).toBe('high');
  });

  it('user preference overrides the benchmark', () => {
    expect(effectiveTier({ preference: 'auto', benchmark: null })).toBe('medium');
    expect(effectiveTier({ preference: 'low', benchmark: null })).toBe('low');
  });

  it('degradation lowers the drawing tier by one step, never below low', () => {
    expect(effectiveTier({ preference: 'high', benchmark: null, degraded: true })).toBe('medium');
    expect(effectiveTier({ preference: 'low', benchmark: null, degraded: true })).toBe('low');
  });

  it('sustained overload lowers the tier, unless the end-to-end tests turned the ladder off', () => {
    usePerfStore.setState({ preference: 'medium', degraded: false });
    localStorage.setItem(E2E_NO_OVERLOAD_KEY, '1');
    reportOverload();
    expect(usePerfStore.getState().degraded).toBe(false);
    localStorage.removeItem(E2E_NO_OVERLOAD_KEY);
    reportOverload();
    expect(usePerfStore.getState().degraded).toBe(true);
    usePerfStore.setState({ preference: 'auto', degraded: false });
  });

  it('a slow 3D view loses pixels before it loses its tier (3D stays)', () => {
    usePerfStore.setState({ preference: 'medium', degraded: false, coarse: false });
    localStorage.setItem(E2E_NO_OVERLOAD_KEY, '1');
    report3dOverload();
    expect(usePerfStore.getState()).toMatchObject({ coarse: false, degraded: false });
    localStorage.removeItem(E2E_NO_OVERLOAD_KEY);
    report3dOverload();
    expect(usePerfStore.getState()).toMatchObject({ coarse: true, degraded: false });
    expect(effectiveTier(usePerfStore.getState())).toBe('medium');
    report3dOverload();
    expect(effectiveTier(usePerfStore.getState())).toBe('low');
    usePerfStore.setState({ preference: 'auto', degraded: false, coarse: false });
  });

  it('cpu probe returns a positive score within its budget', async () => {
    const t0 = performance.now();
    expect(await cpuProbe(30)).toBeGreaterThan(0);
    expect(performance.now() - t0).toBeLessThan(500);
  });

  it('the hardware test gives the page a turn every 50 ms', async () => {
    let turns = 0;
    const page = setInterval(() => turns++, 1);
    await cpuProbe(300);
    clearInterval(page);
    expect(turns).toBeGreaterThanOrEqual(4);
  });

  it('what the page does in its turns does not change the score', async () => {
    const score = async (away: number) => {
      // Every reading of the clock is 10 ms later; the page keeps each turn for `away` ms.
      let t = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => (t += 10));
      vi.stubGlobal('setTimeout', (then: () => void) => {
        t += away;
        then();
      });
      try {
        return await cpuProbe(300);
      } finally {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
      }
    };
    expect(await score(1000)).toBe(await score(0));
  });

  it('a clock that stands still ends the hardware test without a score', async () => {
    let readings = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => {
      if (++readings > 100_000) throw new Error('still measuring');
      return 5;
    });
    try {
      await expect(cpuProbe(30)).rejects.toThrow('the clock stands still');
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('the hardware test waits while the page is hidden', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    let score: number | null = null;
    const probe = cpuProbe(30).then((s) => (score = s));
    await new Promise((r) => setTimeout(r, 200));
    document.dispatchEvent(new Event('visibilitychange')); // still hidden
    await new Promise((r) => setTimeout(r, 100));
    expect(score).toBeNull();
    visibility.mockRestore();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(await probe).toBeGreaterThan(0);
  });

  it('a time scale that did not change is not saved again (10 readings a second)', () => {
    const { setTimeScale } = usePerfStore.getState();
    setTimeScale(0.5);
    const saves = vi.spyOn(Storage.prototype, 'setItem');
    setTimeScale(0.5);
    expect(saves).not.toHaveBeenCalled();
    setTimeScale(1);
    expect(usePerfStore.getState().timeScale).toBe(1);
    saves.mockRestore();
  });
});

describe('FrameMonitor', () => {
  it('computes fps and detects sustained overload only', () => {
    const m = new FrameMonitor(1 / 60, 5);
    for (let i = 0; i < 100; i++) m.record(1 / 60);
    expect(m.fps).toBeCloseTo(60, 0);
    expect(m.overloaded).toBe(false);
    for (let i = 0; i < 4; i++) m.record(1 / 20);
    expect(m.overloaded).toBe(false);
    m.record(1 / 20);
    expect(m.overloaded).toBe(true);
    m.record(1 / 60);
    expect(m.overloaded).toBe(false);
  });
});

describe('memory watchdog', () => {
  it('fires once when crossing the threshold and re-arms after recovering', async () => {
    const { MemoryWatchdog, thresholdMB } = await import('./memory');
    const dog = new MemoryWatchdog();
    const at = (usedMB: number) => dog.check({ usedMB, limitMB: null });
    const limit = thresholdMB({ usedMB: 0, limitMB: null });
    expect(at(limit - 1)).toBe('ok');
    expect(at(limit + 1)).toBe('high');
    expect(at(limit + 5)).toBe('ok'); // no repeated warnings
    expect(at(limit * 0.9)).toBe('ok'); // not yet recovered
    expect(at(limit * 0.5)).toBe('ok'); // re-armed
    expect(at(limit + 1)).toBe('high');
  });

  it('says nothing about the heap SimLab 3D takes (it warned at every start of the game)', async () => {
    const { MemoryWatchdog } = await import('./memory');
    expect(new MemoryWatchdog().check({ usedMB: 330, limitMB: 4096 })).toBe('ok');
  });

  it('uses the heap limit when it is low', async () => {
    const { thresholdMB } = await import('./memory');
    expect(thresholdMB({ usedMB: 0, limitMB: 100 })).toBeCloseTo(80);
    expect(thresholdMB({ usedMB: 0, limitMB: 4096 })).toBe(1000);
  });

  it('releases registered caches', async () => {
    const { registerCacheRelease, releaseCaches } = await import('./memory');
    let freed = 0;
    const off = registerCacheRelease(() => {
      freed++;
    });
    expect(releaseCaches()).toBeGreaterThanOrEqual(1);
    expect(freed).toBe(1);
    off();
    releaseCaches();
    expect(freed).toBe(1);
  });
});

describe('WebGL 2 probe (#402)', () => {
  it('hands its context back as soon as it has looked', () => {
    const loseContext = vi.fn();
    const gl = {
      getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null),
    };
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(gl as never);
    try {
      expect(hasWebGL2()).toBe(true);
      expect(loseContext).toHaveBeenCalledTimes(1);
      spy.mockReturnValue(null);
      expect(hasWebGL2()).toBe(false);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
