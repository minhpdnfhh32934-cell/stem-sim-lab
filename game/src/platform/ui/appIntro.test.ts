import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemorySaveStorage } from '../../persistence/SaveSystem';
import { AppIntro, COVER_WAIT_MS, flipOffset } from './AppIntro';

// translate(t) scale(s) about the element's top-left `box` maps p to box + t + s·(p − box).
const apply = (
  box: { x: number; y: number },
  t: { x: number; y: number },
  s: number,
  p: { x: number; y: number },
) => ({
  x: box.x + t.x + s * (p.x - box.x),
  y: box.y + t.y + s * (p.y - box.y),
});

describe('the opening logo flies onto the menu’s', () => {
  it('carries its anchor exactly onto the target, scaled', () => {
    const box = { x: 700, y: 420 };
    const from = { x: 712, y: 431 }; // the first letter, inside the element
    const to = { x: 150, y: 520 };
    for (const scale of [0.5, 1, 1.37]) {
      const end = apply(box, flipOffset(box, from, to, scale), scale, from);
      expect(end.x).toBeCloseTo(to.x, 9);
      expect(end.y).toBeCloseTo(to.y, 9);
    }
  });

  it('moves a box whose anchor is its corner by the plain difference', () => {
    expect(flipOffset({ x: 10, y: 20 }, { x: 10, y: 20 }, { x: 50, y: 5 }, 2)).toEqual({
      x: 40,
      y: -15,
    });
  });
});

// N11, 2026-12-14: opening cover must match the preset the boot actually picks, end when skipped
// or when the still menu is shown, and never sit on screen for 15 seconds.
describe('AppIntro rocket prologue decision and opening cover (N11, 2026-12-14)', () => {
  const IGPU = 'ANGLE (AMD, AMD Radeon(TM) 610M (0x0000164E) Direct3D11 vs_5_0 ps_5_0, D3D11)';
  const SW = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))';
  const DGPU = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Laptop GPU Direct3D11 vs_5_0 ps_5_0)';

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('skips the rocket prologue on first start for integrated and software GPUs, matching boot Low', () => {
    const fresh = new MemorySaveStorage();
    expect(
      AppIntro.rocketWanted({ gpu: IGPU, search: '', reducedMotion: false, storage: fresh }),
    ).toBe(false);
    expect(
      AppIntro.rocketWanted({ gpu: SW, search: '', reducedMotion: false, storage: fresh }),
    ).toBe(false);
    expect(
      AppIntro.rocketWanted({ gpu: null, search: '', reducedMotion: false, storage: fresh }),
    ).toBe(false);
    expect(
      AppIntro.rocketWanted({ gpu: DGPU, search: '', reducedMotion: false, storage: fresh }),
    ).toBe(true);
    expect(
      AppIntro.rocketWanted({ gpu: '', search: '', reducedMotion: false, storage: fresh }),
    ).toBe(true);
  });

  it('honours an explicit stored graphics preset, menu background, URL flags, and reduced motion', () => {
    const pickedMedium = new MemorySaveStorage();
    pickedMedium.write('simlab.settings.graphics', 'medium');
    expect(
      AppIntro.rocketWanted({ gpu: IGPU, search: '', reducedMotion: false, storage: pickedMedium }),
    ).toBe(true);

    const pickedLow = new MemorySaveStorage();
    pickedLow.write('simlab.settings.graphics', 'low');
    expect(
      AppIntro.rocketWanted({ gpu: DGPU, search: '', reducedMotion: false, storage: pickedLow }),
    ).toBe(false);

    const stillBg = new MemorySaveStorage();
    stillBg.write('simlab.settings.menuBackground', 'default');
    expect(
      AppIntro.rocketWanted({ gpu: DGPU, search: '', reducedMotion: false, storage: stillBg }),
    ).toBe(false);

    // Reduced motion keeps the still emblem opening unless `?intro=rocket` explicitly asks for it.
    const fresh = new MemorySaveStorage();
    expect(
      AppIntro.rocketWanted({ gpu: DGPU, search: '', reducedMotion: true, storage: fresh }),
    ).toBe(false);
    expect(
      AppIntro.rocketWanted({
        gpu: IGPU,
        search: '?intro=rocket',
        reducedMotion: true,
        storage: fresh,
      }),
    ).toBe(true);
    expect(
      AppIntro.rocketWanted({
        gpu: DGPU,
        search: '?intro=emblem',
        reducedMotion: false,
        storage: fresh,
      }),
    ).toBe(false);
  });

  /** Minimal DOM stand-in for Node: enough for `AppIntro` to mount, listen, fade and remove its cover. */
  function stubCoverDom() {
    type Listener = (event: Event) => void;
    const windowListeners = new Map<string, Set<Listener>>();
    const makeNode = () => {
      const classes = new Set<string>();
      const listeners = new Map<string, Set<Listener>>();
      const node = {
        children: [] as unknown[],
        className: '',
        textContent: '',
        isConnected: true,
        style: { setProperty: () => undefined, visibility: '' },
        classList: {
          add: (...names: string[]) => names.forEach((n) => classes.add(n)),
          remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
          contains: (name: string) => classes.has(name),
        },
        setAttribute: () => undefined,
        append: (...items: unknown[]) => node.children.push(...items),
        remove: () => {
          node.isConnected = false;
        },
        addEventListener: (type: string, fn: Listener) => {
          const set = listeners.get(type) ?? new Set<Listener>();
          set.add(fn);
          listeners.set(type, set);
        },
        removeEventListener: (type: string, fn: Listener) => {
          listeners.get(type)?.delete(fn);
        },
        dispatch: (type: string) => {
          const event = { stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event;
          for (const fn of [...(listeners.get(type) ?? [])]) fn(event);
          return event;
        },
        animate: () => ({ finished: Promise.resolve() }),
      };
      return node;
    };
    const parent = makeNode();
    vi.stubGlobal('location', { search: '?intro=rocket' });
    vi.stubGlobal('navigator', { webdriver: false });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('document', {
      createElement: () => makeNode(),
      createElementNS: () => makeNode(),
    });
    vi.stubGlobal('window', {
      setTimeout: (fn: () => void, ms: number) => globalThis.setTimeout(fn, ms),
      clearTimeout: (id: ReturnType<typeof setTimeout>) => globalThis.clearTimeout(id),
      addEventListener: (type: string, fn: Listener) => {
        const set = windowListeners.get(type) ?? new Set<Listener>();
        set.add(fn);
        windowListeners.set(type, set);
      },
      removeEventListener: (type: string, fn: Listener) => {
        windowListeners.get(type)?.delete(fn);
      },
    });
    const fireKeydown = () => {
      const event = { stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event;
      for (const fn of [...(windowListeners.get('keydown') ?? [])]) fn(event);
      return event;
    };
    return { parent, fireKeydown };
  }

  it('ends the cover on its own when the fallback timeout expires', async () => {
    vi.useFakeTimers();
    const { parent } = stubCoverDom();
    const intro = new AppIntro(parent as unknown as HTMLElement, DGPU);
    expect(intro.phases.prologue).toBe(true);
    let left = false;
    void intro.phases.leaving.then(() => (left = true));
    intro.done();

    await vi.advanceTimersByTimeAsync(COVER_WAIT_MS - 1);
    expect(left).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(left).toBe(true);
    await intro.phases.gone;
  });

  it('ends the cover immediately on a key press or pointer click/tap', async () => {
    const { parent, fireKeydown } = stubCoverDom();
    const byKey = new AppIntro(parent as unknown as HTMLElement, DGPU);
    let keyLeft = false;
    void byKey.phases.leaving.then(() => (keyLeft = true));
    fireKeydown();
    await byKey.phases.leaving;
    expect(keyLeft).toBe(true);
    expect(byKey.phases.release()).toBe(true); // remembers the player skipped
    await byKey.phases.gone;

    const { parent: clickParent } = stubCoverDom();
    const byClick = new AppIntro(clickParent as unknown as HTMLElement, DGPU);
    const root = clickParent.children[0] as { dispatch: (type: string) => Event };
    let clickLeft = false;
    void byClick.phases.leaving.then(() => (clickLeft = true));
    root.dispatch('pointerdown');
    await byClick.phases.leaving;
    expect(clickLeft).toBe(true);
    expect(byClick.phases.release()).toBe(true);
    await byClick.phases.gone;
  });

  it('ends the cover immediately when released as a safety net (e.g. still menu shown)', async () => {
    vi.useFakeTimers();
    const { parent } = stubCoverDom();
    const intro = new AppIntro(parent as unknown as HTMLElement, DGPU);
    intro.done();
    expect(intro.phases.release()).toBe(false); // released without a player skip
    await intro.phases.leaving;
    await intro.phases.gone;
  });
});
