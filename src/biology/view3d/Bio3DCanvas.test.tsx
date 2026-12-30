import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { atom3d } from '@/chemistry/nuclide/atom3d';
import { buildAtomScene, outline } from '@/chemistry/nuclide/scene3d';
import { usePerfStore } from '@/perf/perfStore';
import { biomolecule } from '../biomolecules/data';
import { buildMoleculeScene, moleculeOutline } from '../biomolecules/scene';
import { LogisticStage } from '../ecology/EcologyViews';
import { Bio3DCanvas, type Bio3DDebug } from './Bio3DCanvas';
import type { Bio3DScene, SceneKit } from './kit';
import { BIO3D_LESSONS, set3d, useBio3DHealth, useBio3DPrefs } from './prefs';
import type { RendererFactory, RendererLike } from './renderer';
import { resetWebgl2Cache } from './support';
import { KEY_ORBIT_STEP } from '@/ui/three/camera';
import { ThreeHost } from '@/ui/three/useThreeHost';
import { Bio3DSwitch } from './switch';

// The 2D charts' plot library is not under test here (it needs matchMedia and a canvas).
vi.mock('@/ui/charts/uplot', () => ({
  SERIES_VARS: ['--chart-1'],
  loadUPlot: () => new Promise(() => undefined),
}));

function fakeRenderer() {
  const made: RendererLike[] = [];
  const factory: RendererFactory = () => {
    const r: RendererLike = {
      domElement: document.createElement('canvas'),
      localClippingEnabled: false,
      setPixelRatio: vi.fn(),
      setSize: vi.fn(),
      render: vi.fn(),
      dispose: vi.fn(),
      info: {
        memory: { geometries: 0, textures: 0 },
        programs: [],
        render: { calls: 0, triangles: 0 },
      },
    };
    made.push(r);
    return r;
  };
  return { factory, made };
}

const debugHook = (lesson: string) => window.__simlab3d?.[lesson] as Bio3DDebug | undefined;

/** A scene that records what the canvas does with it. */
function probeScene() {
  const calls = {
    builds: 0,
    times: [] as number[],
    selections: [] as (string | null)[],
    disposed: 0,
  };
  const build = (kit: SceneKit): Bio3DScene => {
    calls.builds++;
    kit.mesh(kit.sphere(), kit.solid('#808080'));
    const dispose = kit.dispose.bind(kit);
    kit.dispose = () => {
      calls.disposed++;
      dispose();
    };
    return {
      kit,
      bounds: { center: [0, 0, 0], radius: 2 },
      setTime: (t) => {
        calls.times.push(t);
      },
      select: (id) => {
        calls.selections.push(id);
      },
    };
  };
  return { build, calls };
}

let resizeCallbacks: (() => void)[] = [];

beforeEach(() => {
  resizeCallbacks = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
    setTimeout(() => {
      cb(performance.now());
    }, 0),
  );
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(id);
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  useBio3DHealth.setState({ failed: false });
  useBio3DPrefs.setState({ off: [] });
  usePerfStore.setState({ preference: 'medium', degraded: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetWebgl2Cache();
});

describe('biology 3D canvas', () => {
  it('mounts an asynchronously prepared scene at the latest time and selection', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    let resolvePreparation!: () => void;
    const preparation = new Promise<void>((resolve) => {
      resolvePreparation = resolve;
    });
    const build = (kit: SceneKit) => {
      const scene = probe.build(kit);
      kit.prepareWith(() => preparation);
      return scene;
    };
    const view = render(
      <Bio3DCanvas
        lesson="logistic"
        build={build}
        buildKey="async-place-fallback"
        label="x"
        time={1}
        selected="initial"
        createRenderer={r.factory}
      />,
    );

    view.rerender(
      <Bio3DCanvas
        lesson="logistic"
        build={build}
        buildKey="async-place-fallback"
        label="x"
        time={2}
        frame={1}
        selected="latest"
        createRenderer={r.factory}
      />,
    );
    await act(async () => {
      resolvePreparation();
      await preparation;
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    expect(probe.calls.times.at(-1)).toBe(2);
    expect(probe.calls.selections.at(-1)).toBe('latest');
    view.unmount();
  });

  it('draws on demand, moves the scene in time without rebuilding, frees everything on unmount', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    const view = render(
      <Bio3DCanvas
        lesson="logistic"
        build={probe.build}
        buildKey="a"
        label="x"
        time={1}
        createRenderer={r.factory}
      />,
    );
    await act(() => new Promise((res) => setTimeout(res, 25)));
    expect(probe.calls.builds).toBe(1);
    const renderer = r.made[0];
    if (!renderer) throw new Error('no renderer');
    expect(renderer.render).toHaveBeenCalled();
    const drawn = vi.mocked(renderer.render).mock.calls.length;
    // Nothing changes: no new frame.
    await act(() => new Promise((res) => setTimeout(res, 40)));
    expect(vi.mocked(renderer.render).mock.calls.length).toBe(drawn);
    // A new moment: the same scene moves (no rebuild) and one frame is drawn.
    view.rerender(
      <Bio3DCanvas
        lesson="logistic"
        build={probe.build}
        buildKey="a"
        label="x"
        time={2}
        createRenderer={r.factory}
      />,
    );
    await act(() => new Promise((res) => setTimeout(res, 25)));
    expect(probe.calls.builds).toBe(1);
    expect(probe.calls.times.at(-1)).toBe(2);
    expect(vi.mocked(renderer.render).mock.calls.length).toBe(drawn + 1);
    // A new model: rebuilt, the renderer kept, the old scene freed once the new one is drawn.
    view.rerender(
      <Bio3DCanvas
        lesson="logistic"
        build={probe.build}
        buildKey="b"
        label="x"
        time={2}
        createRenderer={r.factory}
      />,
    );
    expect(probe.calls.builds).toBe(2);
    expect(probe.calls.disposed).toBe(0);
    expect(renderer.domElement.style.visibility).toBe('');
    await act(() => new Promise((res) => setTimeout(res, 25)));
    expect(probe.calls.disposed).toBe(1);
    expect(r.made).toHaveLength(1);
    view.unmount();
    expect(probe.calls.disposed).toBe(2);
    expect(renderer.dispose).toHaveBeenCalled();
    expect(renderer.domElement.isConnected).toBe(false);
  });

  it('reads the clock of a playing lesson by itself, and takes the page’s time when it stops (#481)', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    let exact = 1;
    const canvas = (clock?: () => number) => (
      <Bio3DCanvas
        lesson="logistic"
        build={probe.build}
        buildKey="a"
        label="x"
        time={1}
        clock={clock}
        createRenderer={r.factory}
      />
    );
    const view = render(canvas(() => exact));
    const settle = () => act(() => new Promise((res) => setTimeout(res, 60)));
    await settle();
    for (exact of [1.25, 1.5]) {
      await settle();
      expect(probe.calls.times.at(-1)).toBe(exact);
    }
    expect(probe.calls.builds).toBe(1);
    // Scrubbed back to the very time the page showed last: the picture goes back too, then rests.
    view.rerender(canvas());
    expect(probe.calls.times.at(-1)).toBe(1);
    await settle();
    const { length } = probe.calls.times;
    await settle();
    expect(probe.calls.times).toHaveLength(length);
    view.unmount();
  });

  it('resizes the follow drawing on paused camera changes without waking the scene', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    const windows: number[] = [];
    const build = (kit: SceneKit): Bio3DScene => ({
      ...probe.build(kit),
      setCameraMode: (mode, height) => {
        if (mode === 'follow' && height !== undefined) windows.push(height);
      },
    });
    const view = render(
      <Bio3DCanvas
        lesson="freeFall"
        build={build}
        buildKey="follow"
        label="x"
        cameraMode="follow"
        followCamera={{
          readTarget: (out) => {
            out[0] = 1;
            out[1] = 3;
            out[2] = 0;
            return true;
          },
          offset: [2, 1, 8],
        }}
        createRenderer={r.factory}
      />,
    );
    const settle = () => act(() => new Promise((res) => setTimeout(res, 25)));
    await settle();
    const renderer = r.made[0];
    if (!renderer) throw new Error('no renderer');
    const initialHeight = windows.at(-1);
    expect(initialHeight).toBeGreaterThan(0);
    const initialDraws = vi.mocked(renderer.render).mock.calls.length;

    for (let index = 0; index < 12; index++) fireEvent.wheel(renderer.domElement, { deltaY: 100 });
    await settle();
    expect(windows.at(-1)).not.toBe(initialHeight);
    const afterZoomDraws = vi.mocked(renderer.render).mock.calls.length;
    expect(afterZoomDraws).toBeGreaterThan(initialDraws);

    const changesBeforeOrbit = windows.length;
    fireEvent.keyDown(view.getByRole('img'), { key: 'ArrowUp' });
    await settle();
    expect(windows.length).toBeGreaterThan(changesBeforeOrbit);
    expect(probe.calls.times).toEqual([]);
    view.unmount();
  });

  it('a renderer that cannot start marks 3D as unavailable (the lessons fall back to 2D)', () => {
    const probe = probeScene();
    const failing: RendererFactory = () => {
      throw new Error('no WebGL');
    };
    render(
      <Bio3DCanvas
        lesson="drift"
        build={probe.build}
        buildKey="a"
        label="x"
        createRenderer={failing}
      />,
    );
    expect(useBio3DHealth.getState().failed).toBe(true);
    expect(probe.calls.builds).toBe(0);
  });

  it('a lost GPU context hands every lesson to its 2D picture', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    render(
      <Bio3DCanvas
        lesson="drift"
        build={probe.build}
        buildKey="a"
        label="x"
        createRenderer={r.factory}
      />,
    );
    await act(() => new Promise((res) => setTimeout(res, 25)));
    act(() => {
      r.made[0]?.domElement.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    });
    expect(useBio3DHealth.getState().failed).toBe(true);
  });
});

describe('framing a rebuilt subject', () => {
  type Vec = [number, number, number];
  /** The stage of a 1366 × 768 window: a wide canvas, as in the lessons. */
  const W = 900;
  const H = 520;
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(W);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(H);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: W,
      bottom: H,
      width: W,
      height: H,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Lesson = 'atomComposition' | 'biomolecules';
  const hook = (lesson: Lesson) => window.__simlab3d?.[lesson] as Bio3DDebug | undefined;
  /** Every point inside the canvas (1 px of tolerance). */
  const inView = (lesson: Lesson, pts: readonly Vec[]) =>
    pts.every((p) => {
      const q = hook(lesson)?.project(p);
      return !!q && q[0] > -1 && q[0] < W + 1 && q[1] > -1 && q[1] < H + 1;
    });
  const settle = () => act(() => new Promise((res) => setTimeout(res, 25)));

  it('glides clear of the card that explains a run and back, never over a view the learner chose', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    const place = vi.spyOn(ThreeHost.prototype, 'place');
    const hudRef = createRef<HTMLDivElement>();
    const renderCanvas = (inset: 'none' | 'right' | 'bottom', card = true) => (
      <div className="stage">
        <Bio3DCanvas
          lesson="logistic"
          build={probe.build}
          buildKey="inset-selection"
          label="x"
          selected="selected-card"
          hudRef={hudRef}
          createRenderer={r.factory}
        />
        <div className="bio3d__hud" ref={hudRef} />
        {inset !== 'none' && (
          <div
            className={card ? 'scene-explanation' : undefined}
            data-inset={inset}
            ref={(element) => {
              if (element)
                element.getBoundingClientRect = () =>
                  inset === 'right' ? new DOMRect(700, 0, 200, 80) : new DOMRect(0, 440, 900, 80);
            }}
          />
        )}
      </div>
    );
    const view = render(renderCanvas('none'));
    await settle();
    const project = () => debugHook('logistic')?.project([0.3, 0.2, 0.1]);
    const full = project();
    if (!full) throw new Error('missing biology camera');
    const remeasure = () => {
      act(() => {
        resizeCallbacks.forEach((callback) => {
          callback();
        });
      });
    };

    view.rerender(renderCanvas('right'));
    remeasure();
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    const covered = project();
    expect(covered).not.toEqual(full);
    expect(probe.calls.selections.at(-1)).toBe('selected-card');

    view.rerender(renderCanvas('none'));
    remeasure();
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    const restored = project();
    expect(restored?.[0]).toBeCloseTo(full[0], 0);
    expect(restored?.[1]).toBeCloseTo(full[1], 0);

    Object.assign(r.made[0]!.domElement, {
      setPointerCapture: () => undefined,
      hasPointerCapture: () => false,
      releasePointerCapture: () => undefined,
    });
    const placedBeforePointer = place.mock.calls.length;
    fireEvent.pointerDown(r.made[0]!.domElement, { pointerId: 1, clientX: 300, clientY: 200 });
    view.rerender(renderCanvas('bottom'));
    remeasure();
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    expect(place).toHaveBeenCalledTimes(placedBeforePointer);
    fireEvent.pointerUp(r.made[0]!.domElement, { pointerId: 1, clientX: 300, clientY: 200 });
    view.rerender(renderCanvas('none'));
    remeasure();
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));

    const beforeOrbit = project();
    if (!beforeOrbit) throw new Error('missing biology camera before orbit');
    fireEvent.keyDown(r.made[0]!.domElement.parentElement!, { key: 'ArrowLeft' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    const learnerView = project();
    if (!learnerView) throw new Error('missing biology camera after orbit');
    expect(learnerView).not.toEqual(beforeOrbit);
    const placementsBeforeInset = place.mock.calls.length;
    view.rerender(renderCanvas('right'));
    remeasure();
    await act(() => new Promise((resolve) => setTimeout(resolve, 800)));
    expect(place).toHaveBeenCalledTimes(placementsBeforeInset);
    expect(probe.calls.selections.at(-1)).toBe('selected-card');

    // Any other control fits the view at once, as before, whatever the learner did.
    view.rerender(renderCanvas('none'));
    remeasure();
    await settle();
    const placementsBeforeControl = place.mock.calls.length;
    view.rerender(renderCanvas('right', false));
    remeasure();
    await settle();
    expect(place.mock.calls.length).toBeGreaterThan(placementsBeforeControl);
    view.unmount();
  });

  it('keeps the priority label lookup off rendered frames', async () => {
    const r = fakeRenderer();
    const probe = probeScene();
    const hudRef = createRef<HTMLDivElement>();
    const view = render(
      <div className="stage">
        <Bio3DCanvas
          lesson="logistic"
          build={probe.build}
          buildKey="priority-label"
          label="x"
          hudRef={hudRef}
          createRenderer={r.factory}
        />
        <div className="bio3d__hud" ref={hudRef}>
          <span data-label-priority />
        </div>
      </div>,
    );
    await settle();
    const hud = hudRef.current;
    if (!hud) throw new Error('missing biology HUD');
    const lookup = vi.spyOn(hud, 'querySelector');
    const draw = vi.spyOn(r.made[0]!, 'render');
    draw.mockClear();

    fireEvent.wheel(r.made[0]!.domElement, { deltaY: 120 });
    await settle();

    expect(draw).toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalledWith('[data-label-priority]');
    // A label that comes later is found at once, before any frame asks for it.
    hud.append(document.createElement('i'));
    await settle();
    expect(lookup).toHaveBeenCalledWith('[data-label-priority]');
    view.unmount();
  });

  /**
   * Shows `first`, then rebuilds with `then` (a new buildKey, as a slider or an opened file does):
   * whether `then`'s outline is all in view, and where a fixed point was drawn before and after.
   */
  async function rebuild(
    lesson: Lesson,
    first: (kit: SceneKit) => Bio3DScene,
    then: (kit: SceneKit) => Bio3DScene,
    outlineThen: readonly Vec[],
  ) {
    const r = fakeRenderer();
    const view = render(
      <Bio3DCanvas
        lesson={lesson}
        build={first}
        buildKey="a"
        label="x"
        createRenderer={r.factory}
      />,
    );
    await settle();
    const before = hook(lesson)?.project([0.3, 0.2, 0.1]);
    view.rerender(
      <Bio3DCanvas
        lesson={lesson}
        build={then}
        buildKey="b"
        label="x"
        createRenderer={r.factory}
      />,
    );
    await settle();
    const after = hook(lesson)?.project([0.3, 0.2, 0.1]);
    const seen = inView(lesson, outlineThen);
    view.unmount();
    return { before, after, seen };
  }

  const atomOf = (z: number, n: number, e: number) => ({
    build: (kit: SceneKit) => buildAtomScene(kit, { atom: atom3d(z, n, e) }),
    outline: outline(atom3d(z, n, e)),
  });

  it.each([
    [1, 0, 1, 2],
    [6, 6, 1, 9],
  ])('Z = %i, N = %i: %i → %i electrons frames the atom again', async (z, n, from, to) => {
    // The atom's radius does not change with its electrons: only the outline says one is out
    // (from 6 to 9 the view already holds them: their cloud is in it).
    const a = atomOf(z, n, from);
    const b = atomOf(z, n, to);
    const { before, after, seen } = await rebuild('atomComposition', a.build, b.build, b.outline);
    expect(seen).toBe(true);
    expect(after).not.toEqual(before);
  });

  it('fewer electrons, all still in view: the camera stays where it was', async () => {
    const a = atomOf(6, 6, 9);
    const b = atomOf(6, 6, 6);
    const { before, after, seen } = await rebuild('atomComposition', a.build, b.build, b.outline);
    expect(seen).toBe(true);
    expect(before).toBeDefined();
    expect(after).toEqual(before);
  });

  it('alanine → glycerol (radii 2,8 % apart) frames the new molecule', async () => {
    const mol = (id: string) => {
      const m = biomolecule(id);
      if (!m) throw new Error(id);
      return m;
    };
    const show = (id: string) => (kit: SceneKit) =>
      buildMoleculeScene(kit, { molecule: mol(id), names: null });
    const { seen } = await rebuild(
      'biomolecules',
      show('alanine'),
      show('glycerol'),
      moleculeOutline(mol('glycerol')),
    );
    expect(seen).toBe(true);
  });

  it('a long subject turned across the view is fitted again, and comes nearer once turned back', async () => {
    const r = fakeRenderer();
    const ends: Vec[] = [
      [0, 0, -5],
      [0, 0, 5],
    ];
    const view = render(
      <Bio3DCanvas
        lesson="biomolecules"
        build={(kit) => {
          kit.mesh(kit.sphere(), kit.solid('#808080'));
          return { kit, bounds: { center: [0, 0, 0], radius: 5, points: ends } };
        }}
        buildKey="long"
        label="x"
        viewDir={[0, 0.3, 1]}
        createRenderer={r.factory}
      />,
    );
    await settle();
    const away = () => vi.mocked(r.made[0]!.render).mock.lastCall?.[1]?.position.length() ?? NaN;
    const turn = async (key: string) => {
      for (let k = 0; k < Math.round(Math.PI / 2 / KEY_ORBIT_STEP); k++)
        fireEvent.keyDown(view.getByRole('img'), { key });
      // The orbit glides to rest, then the camera to its new place.
      for (let last = NaN, still = 0; still < 5; last = away()) {
        await act(() => new Promise((res) => setTimeout(res, 60)));
        still = away() === last ? still + 1 : 0;
      }
    };
    const opening = away();
    await turn('ArrowLeft');
    expect(inView('biomolecules', ends)).toBe(true);
    expect(away()).toBeGreaterThan(1.1 * opening);
    await turn('ArrowRight');
    expect(away() / opening).toBeCloseTo(1, 1);
    // A learner who zoomed in keeps the distance they chose.
    fireEvent.wheel(r.made[0]!.domElement, { deltaY: -400 });
    await settle();
    expect(away()).toBeLessThan(opening);
    await turn('ArrowLeft');
    expect(away()).toBeLessThan(opening);
    view.unmount();
  });

  /** A tower of height h (m) in a real place, seen from a standing eye. */
  const standingView = async (first: number) => {
    const r = fakeRenderer();
    const stood = vi.fn();
    const tower = (h: number, resetNonce = 0) => (
      <Bio3DCanvas
        lesson="freeFall"
        build={(kit) => {
          kit.mesh(kit.sphere(), kit.solid('#808080'));
          kit.scene.userData.stand = stood;
          const points = [0, h].flatMap((y): Vec[] => [
            [-h / 8, y, 0],
            [h / 8, y, 0],
          ]);
          return { kit, bounds: { center: [0, h / 2, 0], radius: 0.6 * h, points } };
        }}
        buildKey={String(h)}
        label="x"
        eye={1.6}
        viewDir={[0.3, 0, 1]}
        resetNonce={resetNonce}
        createRenderer={r.factory}
      />
    );
    const view = render(tower(first));
    await settle();
    const height = () => vi.mocked(r.made[0]!.render).mock.lastCall?.[1]?.position.y ?? NaN;
    const zoom = async (deltaY: number) => {
      for (let k = 0; k < 12; k++) {
        fireEvent.wheel(r.made[0]!.domElement, { deltaY });
        await settle();
      }
    };
    const orbit = async (key: 'ArrowUp' | 'ArrowDown', times: number, wait = 250) => {
      for (let k = 0; k < times; k++) fireEvent.keyDown(view.getByRole('img'), { key });
      await act(() => new Promise((res) => setTimeout(res, wait)));
    };
    const show = async (h: number, resetNonce = 0) => {
      view.rerender(tower(h, resetNonce));
      await act(() => new Promise((res) => setTimeout(res, 60)));
    };
    return { stood, height, zoom, orbit, show };
  };

  it('in a real place the camera stands at eye height, unless the learner looks from above', async () => {
    const { stood, height, zoom, orbit, show } = await standingView(45);
    expect(height()).toBeCloseTo(1.6, 1);
    expect(stood).toHaveBeenCalledTimes(1);
    // Far away the camera nears the ground: the reset must not leave it up in the air.
    await zoom(100);
    await show(45, 1);
    expect(height()).toBeCloseTo(1.6, 1);
    expect(stood).toHaveBeenCalledTimes(2);
    // Out and in again is no view from above, although the floor tilted it on the way.
    await zoom(100);
    await zoom(-100);
    await show(60, 1);
    expect(height()).toBeCloseTo(1.6, 1);
    expect(stood).toHaveBeenCalledTimes(3);
    // Orbited up, then another height of fall: still from above, and no new place to stand.
    await orbit('ArrowUp', 8, 60);
    const above = height();
    expect(above).toBeGreaterThan(10);
    // Several times: the orbit still glides at first, and a camera at rest must stay up as well.
    for (const h of [90, 120, 150, 180]) {
      await show(h, 1);
      expect(height()).toBeGreaterThan(above);
      expect(stood).toHaveBeenCalledTimes(3);
    }
  });

  it('in a real place a reset stands at eye height, however the last orbit still glides', async () => {
    const { height, orbit, show } = await standingView(45);
    await orbit('ArrowDown', 3);
    expect(height()).toBeLessThan(1);
    await show(45, 1);
    expect(height()).toBeCloseTo(1.6, 1);
    await orbit('ArrowUp', 8, 0);
    await show(45, 2);
    expect(height()).toBeCloseTo(1.6, 1);
  });

  it('in a real place a view from above is kept on a low subject too, and never ends below the eyes', async () => {
    const { height, orbit, show } = await standingView(1);
    const standing = height();
    await orbit('ArrowUp', 1);
    const above = height();
    expect(above).toBeGreaterThan(standing + 0.1);
    await show(1.01);
    expect(height()).toBeGreaterThan(standing + 0.1);
    // A view from above of something tall would be a worm's-eye view of something low.
    await show(45);
    await orbit('ArrowUp', 1);
    expect(height()).toBeGreaterThan(3);
    await show(1);
    expect(height()).toBeGreaterThan(1.5);
  });
});

describe('3D / 2D choice', () => {
  it('lessons open in 3D; the switch keeps the learner’s choice per lesson', async () => {
    const user = userEvent.setup();
    expect(BIO3D_LESSONS.every((l) => !useBio3DPrefs.getState().off.includes(l))).toBe(true);
    render(<Bio3DSwitch lesson="lotkaVolterra" />);
    expect(screen.getByRole('radio', { name: '3D' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: '2D' }));
    expect(useBio3DPrefs.getState().off).toEqual(['lotkaVolterra']);
    act(() => {
      set3d('lotkaVolterra', true);
    });
    expect(useBio3DPrefs.getState().off).toEqual([]);
  });

  it('physics lessons open in 2D and remember a switch to 3D', async () => {
    const user = userEvent.setup();
    useBio3DPrefs.setState({ on: [] });
    render(<Bio3DSwitch lesson="magneticForce" />);
    expect(screen.getByRole('radio', { name: '2D' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: '3D' }));
    expect(useBio3DPrefs.getState().on).toEqual(['magneticForce']);
    expect(useBio3DPrefs.getState().off).toEqual([]);
    act(() => {
      set3d('magneticForce', false);
    });
    expect(useBio3DPrefs.getState().on).toEqual([]);
  });

  it('without WebGL a lesson shows its 2D picture and says why', () => {
    // jsdom has no WebGL 2.
    render(<LogisticStage />);
    expect(screen.getByText(/Máy này chưa vẽ được 3D \(WebGL\)/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '3D' })).toHaveAttribute('aria-checked', 'true');
    expect(document.querySelector('.bio3d')).toBeNull();
  });

  it('the Low quality tier uses the 2D picture (and says how to change it)', () => {
    usePerfStore.setState({
      preference: 'low',
      benchmark: {
        cpuScore: 1,
        drawScore: 1,
        webgl2: true,
        cores: 4,
        tier: 'low',
        measuredAt: '2026-10-20',
        durationMs: 1,
      },
    });
    resetWebgl2Cache();
    render(<LogisticStage />);
    expect(screen.getByText(/chất lượng hiển thị Thấp/)).toBeInTheDocument();
    usePerfStore.setState({ benchmark: null });
  });
});
