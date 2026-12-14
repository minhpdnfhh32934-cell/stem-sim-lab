import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import type { Camera } from '@/physics/render/camera';
import type { PhysicsScene } from '@/physics/types';
import type { SimulationHost } from '@/workers/host';
import { useCompareStore } from './compare';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { StageCanvas } from './StageCanvas';

// Every picture starts with the grid: counting it counts the pictures drawn (jsdom draws nothing).
// It also hands over the camera, to find a body on screen and read the zoom.
const grid = vi.hoisted(() => ({ drawn: 0, cam: null as Camera | null }));
vi.mock('@/physics/render/draw', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/physics/render/draw')>()),
  drawGrid: (_c: unknown, cam: Camera) => {
    grid.drawn++;
    grid.cam = cam;
  },
  line: () => {},
  polyline: () => {},
  text: () => {},
}));

/** jsdom has no ResizeObserver: this one lets the test resize the canvas. */
let resized: (() => void)[] = [];
vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(cb: () => void) {
      resized.push(cb);
    }
    observe() {}
    disconnect() {}
  },
);

/** Manual requestAnimationFrame queue: the test drives the loop. */
let queue = new Map<number, FrameRequestCallback>();
let nextId = 0;
let now = 0;
function frames(n: number) {
  act(() => {
    for (let i = 0; i < n; i++) {
      now = Math.max(now, performance.now()) + 16;
      const due = [...queue.values()];
      queue = new Map();
      for (const cb of due) cb(now);
    }
  });
}

let canvas: HTMLCanvasElement;

beforeEach(async () => {
  queue = new Map();
  resized = [];
  grid.drawn = 0;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    queue.set(++nextId, cb);
    return nextId;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
    queue.delete(id);
  });
  const ctx = { setTransform() {}, clearRect() {}, imageSmoothingEnabled: true };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  // jsdom lays nothing out: a canvas of 800 × 600 px gives the camera a real scale.
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ width: 800, height: 600 }),
  );
  Object.assign(HTMLCanvasElement.prototype, {
    setPointerCapture() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  });
  await sim.open('obliqueProjectile');
  const scene = useSimStore.getState().scene as PhysicsScene;
  const { container } = render(<StageCanvas scene={{ ...scene, draw: () => {} }} />);
  canvas = container.querySelector('canvas') as HTMLCanvasElement;
  frames(3);
});

afterEach(() => {
  sim.shutdown();
  useSettingsStore.setState({ locale: 'vi', fontScale: 1, theme: 'system' });
  useLayoutStore.setState({ presentation: false });
  usePerfStore.setState({ degraded: false });
  useCompareStore.setState({ ghost: null });
  useWorkspaceStore.setState({ activeTool: 'select' });
  vi.restoreAllMocks();
});

/** Pictures drawn by `change` while paused, once the loop has gone quiet again. */
function drawnBy(change: () => void): number {
  const before = grid.drawn;
  act(change);
  frames(5);
  return grid.drawn - before;
}

describe('StageCanvas while the run is paused (#402)', () => {
  it('draws nothing and keeps no frame loop going when nothing changes', () => {
    expect(grid.drawn).toBeGreaterThan(0);
    expect(drawnBy(() => {})).toBe(0);
    expect(queue.size).toBe(0);
  });

  it('draws every frame while the run plays', () => {
    act(() => {
      sim.togglePlay();
    });
    const before = grid.drawn;
    frames(10);
    expect(grid.drawn - before).toBe(10);
    act(() => {
      sim.togglePlay();
    });
    frames(3);
    expect(drawnBy(() => {})).toBe(0);
  });

  it('a new frame from the engine', () => {
    const host = Reflect.get(sim, 'host') as SimulationHost;
    expect(
      drawnBy(() => {
        host.requestFrame(0, 1, true);
      }),
    ).toBe(1);
  });

  it('a change in the lesson store (vectors)', () => {
    const vectors = useSimStore.getState().vectors;
    expect(
      drawnBy(() => {
        useSimStore.setState({ vectors: !vectors });
      }),
    ).toBe(1);
  });

  it('a parameter change (a new run at t = 0)', () => {
    expect(
      drawnBy(() => {
        sim.setParam('v0', 12);
      }),
    ).toBe(1);
  });

  it('a pinned run (the dashed copy)', () => {
    const ghost = {
      sceneId: 'obliqueProjectile',
      tracks: [],
      params: {},
      run: { times: [], states: [] },
    };
    expect(
      drawnBy(() => {
        useCompareStore.setState({ ghost });
      }),
    ).toBe(1);
  });

  it('the language', () => {
    expect(drawnBy(() => useSettingsStore.setState({ locale: 'en' }))).toBe(1);
  });

  it('the text size', () => {
    expect(drawnBy(() => useSettingsStore.setState({ fontScale: 1.25 }))).toBe(1);
  });

  it('presentation mode (larger labels)', () => {
    expect(drawnBy(() => useLayoutStore.setState({ presentation: true }))).toBe(1);
  });

  it('light / dark', () => {
    expect(drawnBy(() => useSettingsStore.setState({ theme: 'dark' }))).toBe(1);
  });

  it('the quality tier (one step lower under overload)', () => {
    expect(drawnBy(() => usePerfStore.setState({ degraded: true }))).toBe(1);
  });

  it('a resize', () => {
    expect(drawnBy(() => resized.at(-1)?.())).toBe(1);
  });

  it('zooming with the wheel', () => {
    expect(drawnBy(() => fireEvent.wheel(canvas, { deltaY: 120 }))).toBe(1);
  });

  /** One press, two moves and the release: each step is drawn on its own. */
  function dragDrawn(): number[] {
    return [
      drawnBy(() => fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 })),
      drawnBy(() => fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 340, clientY: 330 })),
      drawnBy(() => fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 380, clientY: 300 })),
      drawnBy(() => fireEvent.pointerUp(canvas, { pointerId: 1 })),
    ];
  }

  it('panning by pointer or touch', () => {
    expect(dragDrawn()).toEqual([1, 1, 1, 1]);
    // Hovering changes only the cursor.
    expect(drawnBy(() => fireEvent.pointerMove(canvas, { clientX: 350, clientY: 330 }))).toBe(0);
  });

  it('pinching with two fingers (each move zooms the view)', () => {
    const finger = (id: number, x: number) => ({
      pointerId: id,
      pointerType: 'touch',
      clientX: x,
      clientY: 300,
    });
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, 300)));
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, 400)));
    const scale = grid.cam?.scale ?? 0;
    expect(drawnBy(() => fireEvent.pointerMove(canvas, finger(2, 500)))).toBe(1);
    expect(grid.cam?.scale).toBeCloseTo(scale * 2, 9);
    expect(drawnBy(() => fireEvent.pointerMove(canvas, finger(1, 250)))).toBe(1);
  });

  it('measuring with the ruler or the protractor (the line follows the pointer)', () => {
    for (const tool of ['ruler', 'protractor'] as const) {
      act(() => {
        useWorkspaceStore.setState({ activeTool: tool });
      });
      frames(3);
      expect([tool, ...dragDrawn()]).toEqual([tool, 1, 1, 1, 1]);
    }
  });

  it('"fit view"', () => {
    const fit = useSimStore.getState().fitRequest;
    expect(
      drawnBy(() => {
        useSimStore.setState({ fitRequest: fit + 1 });
      }),
    ).toBe(1);
  });

  it('leaving a measuring tool (its line goes)', () => {
    act(() => {
      useWorkspaceStore.setState({ activeTool: 'ruler' });
    });
    frames(3);
    expect(
      drawnBy(() => {
        useWorkspaceStore.setState({ activeTool: 'select' });
      }),
    ).toBe(1);
  });
});

describe('a finger on the stage (#402 step 46: a pinch never touches the run)', () => {
  const finger = (id: number, x: number, y: number) => ({
    pointerId: id,
    pointerType: 'touch',
    clientX: x,
    clientY: y,
  });
  /** The ball's place on screen (the camera the last picture used). */
  function ball() {
    const state = sim.renderState;
    const scene = useSimStore.getState().scene as PhysicsScene;
    const body = scene.bodies.find((b) => b.id === 'ball');
    if (!state || !body || !grid.cam) throw new Error('no ball on screen');
    const pos = body.position(state, useSimStore.getState().params);
    const s = grid.cam.toScreen(pos.x, pos.y);
    return { x: s.sx, y: s.sy };
  }
  function spies() {
    return {
      input: vi.spyOn(sim, 'input'),
      setParams: vi.spyOn(sim, 'setParams'),
      togglePlay: vi.spyOn(sim, 'togglePlay'),
    };
  }

  it('a second finger before the first moved: zoom only, no input, no intervention, still paused', () => {
    const s = spies();
    const b = ball();
    const scale = grid.cam?.scale ?? 0;
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x, b.y)));
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, b.x + 60, b.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, b.x - 40, b.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, b.x + 100, b.y)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, b.x - 40, b.y)));
    // The finger left behind does nothing until it is lifted too.
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, b.x + 200, b.y + 50)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(2, b.x + 200, b.y + 50)));
    expect(s.input).not.toHaveBeenCalled();
    expect(s.setParams).not.toHaveBeenCalled();
    expect(s.togglePlay).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().playing).toBe(false);
    expect(useSimStore.getState().intervened).toBe(false);
    expect(grid.cam?.scale).toBeGreaterThan(scale);
  });

  it('a finger on the ball drags it only once it moved past a few px', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x, b.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, b.x + 3, b.y)));
    expect(s.input).not.toHaveBeenCalled();
    expect(s.togglePlay).not.toHaveBeenCalled();
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, b.x + 30, b.y)));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragStart', 'dragMove']);
    expect(s.togglePlay).toHaveBeenCalledTimes(1);
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, b.x + 30, b.y)));
    expect(s.input.mock.calls.at(-1)?.[0].kind).toBe('dragEnd');
  });

  it('a tap on the ball only selects it', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x, b.y)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, b.x, b.y)));
    expect(useSimStore.getState().selected).toBe('ball');
    expect(s.input).not.toHaveBeenCalled();
    expect(s.togglePlay).not.toHaveBeenCalled();
  });

  it('a mouse still grabs the ball at once', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, { pointerId: 1, clientX: b.x, clientY: b.y }));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragStart']);
    drawnBy(() => fireEvent.pointerUp(canvas, { pointerId: 1 }));
  });
});
