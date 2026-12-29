import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { closeGame, openGame } from '@/app/game/gameStore';
import { useLayoutStore } from '@/app/layout/layoutStore';
import { useSettingsStore } from '@/app/settings/settingsStore';
import { useWorkspaceStore } from '@/app/workspaceStore';
import { usePerfStore } from '@/perf/perfStore';
import { PS } from '@/physics/projectile/engine';
import type { Camera } from '@/physics/render/camera';
import type { BodyDef, PhysicsScene } from '@/physics/types';
import type { SimulationHost } from '@/workers/host';
import { useCompareStore } from './compare';
import { sim } from './runtime';
import { useSimStore } from './simStore';
import { StageCanvas } from './StageCanvas';
import { clearVirtualPointers, VIRTUAL_POINTERS } from './virtualPointer';

// Every picture starts with the grid: counting it counts the pictures drawn (jsdom draws nothing).
// It also hands over the camera, to find a body on screen and read the zoom.
const grid = vi.hoisted(() => ({
  drawn: 0,
  cam: null as Camera | null,
  texts: [] as string[],
  lines: [] as { x: number; y: number }[][],
}));
vi.mock('@/physics/render/draw', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/physics/render/draw')>()),
  drawGrid: (_c: unknown, cam: Camera) => {
    grid.drawn++;
    grid.cam = cam;
  },
  line: () => {},
  polyline: (_c: unknown, _cam: Camera, points: { x: number; y: number }[]) => {
    grid.lines.push(points);
  },
  text: (_c: unknown, _cam: Camera, _x: number, _y: number, said: string) => {
    grid.texts.push(said);
  },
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
      now = Math.max(now, performance.now()) + 1000 / 60;
      const due = [...queue.values()];
      queue = new Map();
      for (const cb of due) cb(now);
    }
  });
}

let canvas: HTMLCanvasElement;
let unmount: () => void;
let rerender: ReturnType<typeof render>['rerender'];
const ctx = {
  setTransform() {},
  clearRect() {},
  imageSmoothingEnabled: true,
  beginPath() {},
  closePath() {},
  save() {},
  restore() {},
  moveTo() {},
  lineTo() {},
  translate() {},
  rotate() {},
  roundRect() {},
  arc: vi.fn(),
  setLineDash() {},
  fill: vi.fn(),
  stroke: vi.fn(),
  fillText() {},
  strokeText() {},
  measureText: (text: string) => ({ width: text.length * 7 }),
  font: '12px sans-serif',
};

/** Shows the open lesson in a new canvas, its bodies replaced when given. */
function mount(bodies?: BodyDef[], extra: Partial<PhysicsScene> = {}) {
  const scene = useSimStore.getState().scene as PhysicsScene;
  const view = render(
    <StageCanvas scene={{ ...scene, draw: () => {}, bodies: bodies ?? scene.bodies, ...extra }} />,
  );
  canvas = view.container.querySelector('canvas') as HTMLCanvasElement;
  unmount = view.unmount;
  rerender = view.rerender;
  frames(3);
}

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
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  Object.assign(HTMLCanvasElement.prototype, {
    setPointerCapture() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  });
  await sim.open('obliqueProjectile');
  mount();
});

afterEach(() => {
  act(() => {
    clearVirtualPointers();
  });
  sim.shutdown();
  useSettingsStore.setState({ locale: 'vi', fontScale: 1, theme: 'system' });
  useLayoutStore.setState({ presentation: false });
  usePerfStore.setState({ degraded: false });
  useCompareStore.setState({ ghost: null });
  useWorkspaceStore.setState({ activeTool: 'select' });
  vi.restoreAllMocks();
});

it('values the scene refuses leave a view to stand on, not one computed from them', async () => {
  unmount();
  await sim.open('obliqueProjectile', { params: { h0: -1 }, sources: { h0: 'user' } });
  mount();
  expect(useSimStore.getState().validation).not.toEqual([]);
  expect(grid.cam?.scale).toBeGreaterThan(0);
  expect([grid.cam?.cx, grid.cam?.cy].every(Number.isFinite)).toBe(true);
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

  it('draws the new drone scene in its first paused frame (#402)', async () => {
    const before = grid.drawn;
    const { droneDrop } = await import('@/physics/projectile/scenes');
    const draw = vi.spyOn(droneDrop, 'draw');
    await act(async () => {
      await sim.open('droneDrop');
    });
    act(() => {
      rerender(<StageCanvas scene={droneDrop} />);
    });
    frames(5);
    expect(grid.drawn).toBeGreaterThan(before);
    expect(draw).toHaveBeenCalled();
  });

  it('draws the drone at the interpolated render-state time', async () => {
    const { droneDrop } = await import('@/physics/projectile/scenes');
    await act(async () => {
      await sim.open('droneDrop');
    });
    act(() => {
      rerender(<StageCanvas scene={droneDrop} />);
    });
    frames(3);

    const renderState = sim.renderState;
    if (!renderState) throw new Error('missing interpolated render state');
    const drawnTime = 0.0125;
    renderState[PS.x] = (useSimStore.getState().params.v0 ?? 0) * drawnTime;
    sim.renderTime = drawnTime;
    const draw = vi.spyOn(droneDrop, 'draw');
    expect(
      drawnBy(() => {
        useSimStore.setState({ vectors: !useSimStore.getState().vectors });
      }),
    ).toBe(1);
    let frame = draw.mock.calls.at(-1)?.[0];
    expect(frame?.state).toBe(sim.renderState);
    expect(frame?.opts.time).toBeCloseTo((frame?.state[PS.x] ?? 0) / (frame?.p.v0 ?? 1), 12);

    draw.mockClear();
    expect(
      drawnBy(() => {
        useSimStore.setState({ scrubTime: 0 });
      }),
    ).toBe(1);
    frame = draw.mock.calls.at(-1)?.[0];
    expect(frame?.opts.time).toBe(0);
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

  it('a new size: drawn before that frame is shown, never a cleared stage', () => {
    const size = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    for (const width of [620, 640, 660]) {
      size.mockReturnValue(new DOMRect(0, 0, width, 300));
      const before = grid.drawn;
      act(() => {
        resized.at(-1)?.();
      });
      expect(canvas.width).toBe(width);
      expect(grid.drawn - before).toBe(1);
      frames(5);
      expect(grid.drawn - before).toBe(1);
    }
    // The tool column alone changed: the canvas keeps its picture (writing a width clears it).
    const cleared = vi.spyOn(canvas, 'width', 'set');
    expect(drawnBy(() => resized.at(-1)?.())).toBe(1);
    expect(cleared).not.toHaveBeenCalled();
  });

  it('the trail of a lesson without end: its latest minute, a point every 1/20 s', async () => {
    await act(async () => {
      await sim.open('simplePendulum');
    });
    sim.history.clear();
    for (let i = 0; i <= 199 * 60; i++) sim.history.push(i / 60, Float64Array.of(i / 60));
    sim.renderState = Float64Array.of(199);
    grid.lines = [];
    unmount();
    mount([], { trail: (s) => [{ x: s[0] ?? 0, y: 0 }] });
    // Its last point is the state on screen.
    const xs = (grid.lines.at(-1) ?? []).slice(0, -1).map((pt) => pt.x);
    expect(xs[0]).toBeCloseTo(139, 1);
    expect(xs.at(-1)).toBeCloseTo(199, 1);
    expect(Math.max(...xs.slice(1).map((x, k) => x - (xs[k] ?? 0)))).toBeLessThan(0.051);
  });

  it('the trail of a lesson without end: the wide swings of before stay', async () => {
    await act(async () => {
      await sim.open('simplePendulum');
    });
    sim.history.clear();
    // A swing that dies away: past the first minute nothing moves.
    for (let i = 0; i <= 150 * 60; i++)
      sim.history.push(i / 60, Float64Array.of(i < 3600 ? Math.sin(i / 20) : 0));
    sim.renderState = Float64Array.of(0);
    grid.lines = [];
    unmount();
    mount([], { trail: (s) => [{ x: s[0] ?? 0, y: 0 }] });
    const xs = grid.lines.map((track) => track.map((pt) => pt.x));
    // The latest minute, then the state on screen; what came before it is drawn first.
    expect(Math.max(...(xs.pop() ?? []).slice(0, -1))).toBe(0);
    expect(Math.max(...xs.flat())).toBeGreaterThan(0.99);
  });

  it('the trail of a lap longer than a minute: the whole latest lap', async () => {
    await act(async () => {
      await sim.open('uniformCircularMotion', { params: { r: 10, v: 0.1 } });
    });
    sim.history.clear();
    for (let i = 0; i <= 1000; i++) sim.history.push(i * 2, Float64Array.of(i * 2));
    sim.renderTime = 2000;
    sim.renderState = Float64Array.of(20);
    grid.lines = [];
    unmount();
    mount([], { trail: (s) => [{ x: s[0] ?? 0, y: 0 }] });
    // From the closed form, one turn (T = 2πr/v = 628,3 s) before the time shown: φ = vt/r, but for
    // whole turns (the same places).
    const turn = 2 * Math.PI;
    const drawn = (grid.lines.at(-1) ?? []).slice(0, -1).map((pt) => pt.x);
    const turns = Math.round((20 - turn - (drawn[0] ?? 0)) / turn);
    const phi = drawn.map((x) => x + turns * turn);
    expect(phi[0]).toBeCloseTo(20 - 2 * Math.PI, 9);
    expect(phi.at(-1)).toBeGreaterThan(19.99);
    expect(Math.max(...phi.slice(1).map((x, k) => x - (phi[k] ?? 0)))).toBeLessThan(0.01);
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

  it('the ruler counts in the unit of the lesson’s axes', () => {
    act(() => {
      useWorkspaceStore.setState({ activeTool: 'ruler' });
    });
    for (const [axisUnit, unit] of [
      [undefined, 'm'],
      ['a', 'a'],
    ] as const) {
      unmount();
      mount(undefined, axisUnit ? { axisUnit } : {});
      grid.texts = [];
      dragDrawn();
      expect(grid.texts.at(-1)).toMatch(new RegExp(` ${unit}$`));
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

  it('a panel over the right edge: fitted clear of it, never over a view the learner chose', () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 800, 400),
    );
    let seen: { scale: number; cx: number; cy: number } = { scale: 0, cx: 0, cy: 0 };
    const scene: PhysicsScene = {
      ...(useSimStore.getState().scene as PhysicsScene),
      draw: ({ cam }) => {
        seen = { scale: cam.scale, cx: cam.cx, cy: cam.cy };
      },
    };
    const cover = (right: number, bottom = 0) =>
      drawnBy(() => {
        rerender(<StageCanvas scene={scene} insetRight={right} insetBottom={bottom} />);
      });
    cover(0);
    const open = { ...seen };
    expect(cover(300)).toBe(1);
    expect(seen.scale).toBeLessThan(open.scale);
    expect(seen.cx).toBeGreaterThan(open.cx);
    cover(0);
    expect(seen).toEqual(open);
    expect(cover(0, 160)).toBe(1);
    expect(seen.scale).toBeLessThan(open.scale);
    expect(seen.cy).toBeLessThan(open.cy);
    cover(0, 0);
    expect(seen).toEqual(open);

    act(() => {
      fireEvent.wheel(canvas, { deltaY: -120, clientX: 200, clientY: 100 });
    });
    frames(5);
    const own = { ...seen };
    expect(own).not.toEqual(open);
    cover(300, 160);
    expect(seen).toEqual(own);
  });

  it('a stage of another size: the picture is fitted to it, never over a view the learner chose', () => {
    const size = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    const resizeTo = (width: number, height: number) => {
      size.mockReturnValue(new DOMRect(0, 0, width, height));
      act(() => {
        for (const cb of resized) cb();
      });
      frames(5);
      return { ...seen };
    };
    let seen = { scale: 0, cx: 0, cy: 0 };
    const scene: PhysicsScene = {
      ...(useSimStore.getState().scene as PhysicsScene),
      draw: ({ cam }) => {
        seen = { scale: cam.scale, cx: cam.cx, cy: cam.cy };
      },
    };
    size.mockReturnValue(new DOMRect(0, 0, 600, 300));
    rerender(<StageCanvas scene={scene} />);
    const small = resizeTo(600, 300);
    const large = resizeTo(1200, 700);
    expect(large.scale).toBeGreaterThan(small.scale * 1.5);
    expect(resizeTo(600, 300)).toEqual(small);
    act(() => {
      fireEvent.wheel(canvas, { deltaY: -120, clientX: 200, clientY: 100 });
    });
    frames(5);
    const own = { ...seen };
    expect(resizeTo(1200, 700)).toEqual(own);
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
  beforeEach(() => {
    // jsdom lays nothing out: a canvas of 800 × 600 px gives the camera a real scale.
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 800, height: 600 }),
    );
    unmount();
    mount();
  });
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

  it('a second finger turns a pan into a pinch, but leaves a drag to its one finger', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x + 200, b.y - 200)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, b.x + 230, b.y - 200)));
    const scale = grid.cam?.scale ?? 0;
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, b.x + 330, b.y - 200)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, b.x + 430, b.y - 200)));
    expect(grid.cam?.scale).toBeCloseTo(scale * 2, 6);
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, 0, 0)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(2, 0, 0)));
    expect(s.input).not.toHaveBeenCalled();

    const at = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(3, at.x, at.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(3, at.x + 20, at.y)));
    const zoomed = grid.cam?.scale;
    drawnBy(() => fireEvent.pointerDown(canvas, finger(4, at.x + 100, at.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(4, at.x + 200, at.y)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(4, at.x + 200, at.y)));
    expect(grid.cam?.scale).toBe(zoomed);
    expect(s.input.mock.calls.map(([i]) => i.kind)).not.toContain('dragEnd');
    drawnBy(() => fireEvent.pointerUp(canvas, finger(3, at.x + 20, at.y)));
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

  it('a mouse takes nothing while a finger is down, and no body follows its later moves', () => {
    const s = spies();
    const b = ball();
    const mouse = (x: number) => ({ pointerId: 9, clientX: x, clientY: b.y });
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x + 200, b.y - 200)));
    drawnBy(() => fireEvent.pointerDown(canvas, mouse(b.x)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, b.x + 230, b.y - 200)));
    drawnBy(() => fireEvent.pointerUp(canvas, mouse(b.x)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, b.x + 230, b.y - 200)));
    expect(s.input).not.toHaveBeenCalled();

    // The mouse held the ball before; now a finger does.
    drawnBy(() => fireEvent.pointerDown(canvas, mouse(ball().x)));
    drawnBy(() => fireEvent.pointerUp(canvas, mouse(ball().x)));
    const at = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, at.x, at.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, at.x + 30, at.y)));
    s.input.mockClear();
    drawnBy(() => fireEvent.pointerMove(canvas, mouse(at.x + 150)));
    expect(s.input).not.toHaveBeenCalled();
    drawnBy(() => fireEvent.pointerUp(canvas, finger(2, at.x + 30, at.y)));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragEnd']);
  });

  it('a Reset lets go of a finger that has not moved yet', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x, b.y)));
    act(() => {
      sim.reset();
    });
    fireEvent.pointerMove(canvas, finger(1, b.x + 40, b.y));
    fireEvent.pointerUp(canvas, finger(1, b.x + 40, b.y));
    expect(s.input).not.toHaveBeenCalled();
    expect(s.togglePlay).not.toHaveBeenCalled();
    // The finger is counted out: the next one drags as usual.
    const at = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, at.x, at.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, at.x + 40, at.y)));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragStart', 'dragMove']);
    drawnBy(() => fireEvent.pointerUp(canvas, finger(2, at.x + 40, at.y)));
  });

  it('a Reset lets go of a mouse, a pan and a pinch still down: they move nothing afterwards', () => {
    const s = spies();
    const b = ball();
    const mouse = (x: number) => ({ pointerId: 9, clientX: x, clientY: b.y });
    drawnBy(() => fireEvent.pointerDown(canvas, mouse(b.x)));
    act(() => {
      sim.reset();
    });
    const at = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, at.x, at.y)));
    drawnBy(() => fireEvent.pointerMove(canvas, finger(1, at.x + 30, at.y)));
    s.input.mockClear();
    drawnBy(() => fireEvent.pointerMove(canvas, mouse(at.x + 200)));
    drawnBy(() => fireEvent.pointerUp(canvas, mouse(at.x + 200)));
    expect(s.input).not.toHaveBeenCalled();
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, at.x + 30, at.y)));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragEnd']);

    const c = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, c.x + 200, c.y - 200)));
    drawnBy(() => fireEvent.pointerDown(canvas, finger(3, c.x + 260, c.y - 200)));
    act(() => {
      sim.reset();
    });
    frames(3);
    const scale = grid.cam?.scale;
    fireEvent.pointerMove(canvas, finger(3, c.x + 320, c.y - 200));
    frames(3);
    expect(grid.cam?.scale).toBe(scale);
  });

  it('a finger that waits forgets its body once a parameter started the run over', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x, b.y)));
    act(() => {
      sim.setParam('v0', 9);
    });
    fireEvent.pointerMove(canvas, finger(1, b.x + 40, b.y));
    fireEvent.pointerUp(canvas, finger(1, b.x + 40, b.y));
    expect(s.input.mock.calls.map(([i]) => i.kind)).not.toContain('dragStart');
    expect(useSimStore.getState().selected).toBeNull();
  });

  it('a hand before the camera takes nothing while a finger waits or pinches', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, finger(1, b.x + 200, b.y - 200)));
    hand(b.x / 800, b.y / 600, true);
    drawnBy(() => fireEvent.pointerDown(canvas, finger(2, b.x + 260, b.y - 200)));
    hand(b.x / 800, b.y / 600, false);
    hand(b.x / 800, b.y / 600, true);
    const scale = grid.cam?.scale ?? 0;
    drawnBy(() => fireEvent.pointerMove(canvas, finger(2, b.x + 320, b.y - 200)));
    expect(grid.cam?.scale).toBeCloseTo(scale * 2, 6);
    expect(s.input).not.toHaveBeenCalled();
    hand(b.x / 800, b.y / 600, false);
    drawnBy(() => fireEvent.pointerUp(canvas, finger(1, 0, 0)));
    drawnBy(() => fireEvent.pointerUp(canvas, finger(2, 0, 0)));
  });

  it('a mouse still grabs the ball at once', () => {
    const s = spies();
    const b = ball();
    drawnBy(() => fireEvent.pointerDown(canvas, { pointerId: 1, clientX: b.x, clientY: b.y }));
    expect(s.input.mock.calls.map(([i]) => i.kind)).toEqual(['dragStart']);
    drawnBy(() => fireEvent.pointerUp(canvas, { pointerId: 1 }));
  });
});

const [useVirtualPointer] = VIRTUAL_POINTERS;

const hand = (x: number, y: number, pressed: boolean, which: 0 | 1 = 0) => {
  act(() => {
    VIRTUAL_POINTERS[which].getState().set({ source: 'hand', x, y, pressed });
  });
};

describe('StageCanvas virtual pointer (webcam hand)', () => {
  /** A body that every press hits. */
  const body = (extra: Partial<BodyDef>): BodyDef => ({
    id: 'ball',
    label: { vi: 'Bóng', en: 'Ball' },
    position: () => ({ x: 0, y: 0 }),
    radius: () => 1e9,
    draggable: false,
    ...extra,
  });
  const kinds = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.map(([m]) => (m as { kind: string }).kind);

  it('a mouse drag on a draggable body is unchanged', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 340, clientY: 330 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(kinds(input)).toEqual(['dragStart', 'dragMove', 'dragEnd']);
  });

  it('a pinch on a draggable body drags it like the mouse (an intervention)', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, false);
    expect(input).not.toHaveBeenCalled();
    hand(0.5, 0.5, true);
    hand(0.6, 0.55, true);
    hand(0.6, 0.55, false);
    expect(kinds(input)).toEqual(['dragStart', 'dragMove', 'dragEnd']);
    expect(useSimStore.getState().selected).toBe('ball');
  });

  it('a pinch on a dragTo body starts a new run with the new parameters', () => {
    unmount();
    mount([body({ dragTo: () => ({ v0: 13 }) })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    const setParams = vi.spyOn(sim, 'setParams').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    hand(0.6, 0.5, true);
    hand(0.6, 0.5, false);
    expect(setParams).toHaveBeenCalledWith({ v0: 13 }, 'user', false);
    expect(input).not.toHaveBeenCalled();
  });

  /** Body "a" on the left, "b" on the right: a press takes the nearer one. */
  const pair = (a: Partial<BodyDef>, b: Partial<BodyDef>, twoDrags?: boolean) => {
    unmount();
    mount(
      [
        body({ id: 'a', position: () => ({ x: -1, y: 0 }), ...a }),
        body({ id: 'b', position: () => ({ x: 1, y: 0 }), ...b }),
      ],
      twoDrags === undefined ? {} : { twoDrags },
    );
  };

  it('two hands pull two bodies where the engine can, and let go one by one', () => {
    pair({ draggable: true }, { draggable: true }, true);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.01, 0.5, true, 0);
    hand(0.99, 0.5, true, 1);
    hand(0.02, 0.5, true, 0);
    hand(0.98, 0.5, true, 1);
    hand(0.02, 0.5, false, 0);
    hand(0.98, 0.5, false, 1);
    expect(input.mock.calls.map(([m]) => [m.kind, 'body' in m ? m.body : null])).toEqual([
      ['dragStart', 0],
      ['dragStart', 1],
      ['dragMove', 0],
      ['dragMove', 1],
      ['dragEnd', 0],
      ['dragEnd', 1],
    ]);
  });

  it('a second hand waits where the engine pulls one body, and on the body already held', () => {
    pair({ draggable: true }, { draggable: true });
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.01, 0.5, true, 0);
    hand(0.99, 0.5, true, 1);
    hand(0.98, 0.5, true, 1);
    hand(0.98, 0.5, false, 1);
    expect(kinds(input)).toEqual(['dragStart']);
    hand(0.01, 0.5, false, 0);

    pair({ draggable: true }, { draggable: true }, true);
    input.mockClear();
    hand(0.01, 0.5, true, 0);
    hand(0.02, 0.5, true, 1);
    hand(0.02, 0.5, false, 1);
    expect(kinds(input)).toEqual(['dragStart']);
  });

  it('two hands set two bodies by their parameters, never the same parameters twice', () => {
    const setParams = vi.spyOn(sim, 'setParams').mockImplementation(() => {});
    pair({ dragTo: () => ({ v0: 13 }) }, { dragTo: () => ({ angle: 1 }) });
    hand(0.01, 0.5, true, 0);
    hand(0.99, 0.5, true, 1);
    hand(0.02, 0.5, true, 0);
    hand(0.98, 0.5, true, 1);
    expect(setParams.mock.calls.map(([p]) => p)).toEqual([{ v0: 13 }, { angle: 1 }]);
    hand(0.02, 0.5, false, 0);
    hand(0.98, 0.5, false, 1);

    setParams.mockClear();
    pair({ dragTo: () => ({ v0: 13 }) }, { dragTo: () => ({ v0: 14 }) });
    hand(0.01, 0.5, true, 0);
    hand(0.99, 0.5, true, 1);
    hand(0.98, 0.5, true, 1);
    expect(setParams).not.toHaveBeenCalled();
  });

  it('a second finger neither takes over the body held nor lets go of it', () => {
    pair({ draggable: true }, { draggable: true }, true);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 1, clientY: 300 });
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 700, clientY: 300 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 710, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 2 });
    expect(kinds(input)).toEqual(['dragStart']);
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
  });

  it('on a fixed body lying on a draggable one, a click selects the first, a drag the second', () => {
    const setParams = vi.spyOn(sim, 'setParams').mockImplementation(() => {});
    unmount();
    mount([body({ id: 'charge' }), body({ id: 'M', dragTo: () => ({ v0: 13 }), draggable: true })]);
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(useSimStore.getState().selected).toBe('charge');
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 340, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(setParams).toHaveBeenCalled();
    expect(useSimStore.getState().selected).toBe('M');
  });

  it('opening the fingers moves nothing: the body stays where the hand held it', () => {
    pair({ draggable: true }, { draggable: true });
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.01, 0.5, true);
    hand(0.02, 0.5, true);
    hand(0.03, 0.52, false);
    expect(kinds(input)).toEqual(['dragStart', 'dragMove', 'dragEnd']);
  });

  it('a Reset lets go: the hand still closed changes nothing in the new run', () => {
    pair({ dragTo: () => ({ v0: 13 }) }, { dragTo: () => ({ angle: 1 }) });
    act(() => {
      sim.togglePlay();
    });
    hand(0.01, 0.5, true, 0);
    act(() => {
      sim.reset();
    });
    const setParams = vi.spyOn(sim, 'setParams').mockImplementation(() => {});
    hand(0.02, 0.5, true, 0);
    expect(setParams).not.toHaveBeenCalled();
    hand(0.99, 0.5, true, 1);
    hand(0.98, 0.5, true, 1);
    expect(setParams).toHaveBeenCalledWith({ angle: 1 }, 'user', false);
    hand(0.02, 0.5, false, 0);
    hand(0.98, 0.5, false, 1);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('a run that was playing plays on only after both hands let go', () => {
    pair({ dragTo: () => ({ v0: 13 }) }, { dragTo: () => ({ angle: 1 }) });
    act(() => {
      sim.togglePlay();
    });
    hand(0.01, 0.5, true, 0);
    hand(0.02, 0.5, true, 0);
    hand(0.99, 0.5, true, 1);
    hand(0.98, 0.5, true, 1);
    hand(0.02, 0.5, false, 0);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    hand(0.98, 0.5, false, 1);
    expect(useWorkspaceStore.getState().playing).toBe(true);
  });

  it('opening SimLab 3D lets go of a held point, and the lesson stays paused behind it', () => {
    pair({ dragTo: () => ({ v0: 13 }) }, { dragTo: () => ({ angle: 1 }) });
    act(() => {
      sim.togglePlay();
    });
    hand(0.01, 0.5, true, 0);
    hand(0.02, 0.5, true, 0);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    act(() => {
      openGame('vi');
    });
    expect(VIRTUAL_POINTERS[0].getState().source).toBeNull();
    expect(useWorkspaceStore.getState().playing).toBe(false);
    closeGame();
  });

  describe('beside a small body', () => {
    let input: MockInstance<typeof sim.input>;
    /** How many places have a ring around them. */
    const rings = () => new Set(ctx.arc.mock.calls.map(([x]) => x as number)).size;
    /** Where the body is in metres, and the hand's place `px` pixels to its right. */
    let at = { x: 0, y: 0 };
    let tenPixels = 0;
    let beside = (px: number): [number, number] => [px, 0];

    beforeEach(() => {
      unmount();
      mount([body({ draggable: true })]);
      input = vi.spyOn(sim, 'input').mockImplementation(() => {});
      fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 80 });
      fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 100, clientY: 80 });
      fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 110, clientY: 80 });
      fireEvent.pointerUp(canvas, { pointerId: 1 });
      const [, one, two] = input.mock.calls.map(([sent]) => sent as { x: number; y: number });
      at = { x: one?.x ?? 0, y: one?.y ?? 0 };
      tenPixels = (two?.x ?? 0) - at.x;
      // The hand's ring tells how many pixels the whole stage is.
      ctx.arc.mockClear();
      hand(1, 1, false);
      frames(2);
      const [w, h] = ctx.arc.mock.lastCall as [number, number];
      beside = (px) => [(100 + px) / w, 80 / h];
      unmount();
      mount([body({ draggable: true, position: () => at, radius: () => 1e-9 })]);
      input.mockClear();
      ctx.arc.mockClear();
    });

    it('a hand takes the body, which keeps its place beside it', () => {
      hand(...beside(40), false);
      frames(2);
      // A ring around the body it would take, and the hand's own.
      expect(rings()).toBe(2);
      hand(...beside(40), true);
      hand(...beside(50), true);
      const [start, move] = input.mock.calls.map(([sent]) => (sent as { x: number }).x);
      expect(start).toBe(at.x);
      expect(((move ?? 0) - at.x) / tenPixels).toBeCloseTo(1, 6);
    });

    it('no ring where the hand cannot take the body: measuring, or held by the other hand', () => {
      act(() => {
        useWorkspaceStore.setState({ activeTool: 'ruler' });
      });
      hand(...beside(40), false);
      frames(2);
      expect(rings()).toBe(1);
      act(() => {
        useWorkspaceStore.setState({ activeTool: 'select' });
        useVirtualPointer.getState().clear();
      });
      hand(...beside(20), true, 0);
      frames(2);
      ctx.arc.mockClear();
      hand(...beside(40), false, 1);
      frames(2);
      // In each picture one ring around the body, for the first hand, and the two hands' own.
      const around = ctx.arc.mock.calls.filter(([x]) => Math.abs((x as number) - 100) < 1);
      expect(around.length).toBeGreaterThan(0);
      expect(ctx.arc.mock.calls).toHaveLength(3 * around.length);
    });

    it('a hand closing on nothing drags nothing along, but takes what it reaches at once', () => {
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
      hand(...beside(200), false);
      frames(2);
      expect(rings()).toBe(1);
      hand(...beside(200), true);
      hand(...beside(150), true);
      expect(input).not.toHaveBeenCalled();
      clock.mockReturnValue(1200);
      hand(...beside(20), true);
      expect(kinds(input)).toEqual(['dragStart']);
      hand(...beside(20), false);
      input.mockClear();
      // Nor does a hand that closed in the run before a Reset.
      hand(...beside(200), true);
      act(() => {
        sim.reset();
      });
      input.mockClear();
      hand(...beside(20), true);
      expect(input).not.toHaveBeenCalled();
      hand(...beside(20), false);
      // Nor after a slider started the run over, or the mouse dragged something.
      hand(...beside(200), true);
      act(() => {
        sim.setParams({ v0: 13 });
      });
      hand(...beside(20), true);
      expect(input).not.toHaveBeenCalled();
      hand(...beside(20), false);
      hand(...beside(200), true);
      fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100, clientY: 80 });
      fireEvent.pointerUp(canvas, { pointerId: 1 });
      input.mockClear();
      hand(...beside(20), true);
      expect(input).not.toHaveBeenCalled();
      hand(...beside(20), false);
      // A hand closed for longer is only passing by.
      hand(...beside(200), true);
      clock.mockReturnValue(2000);
      hand(...beside(20), true);
      expect(input).not.toHaveBeenCalled();
    });

    it('but a restart by what the other hand drags does not take the body from it', () => {
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      unmount();
      let v0 = 13;
      const small = { radius: () => 1e-9 };
      const there = { x: at.x + 30 * tenPixels, y: at.y };
      mount([
        body({ ...small, position: () => at, dragTo: () => ({ angle: 1 }) }),
        body({ ...small, id: 'b', position: () => there, dragTo: () => ({ v0: v0++ }) }),
      ]);
      const setParams = vi.spyOn(sim, 'setParams');
      hand(...beside(300), false, 1);
      hand(...beside(300), true, 1);
      hand(...beside(150), true);
      hand(...beside(310), true, 1);
      expect(setParams).toHaveBeenCalledTimes(1);
      hand(...beside(20), true);
      hand(...beside(30), true);
      expect(setParams).toHaveBeenLastCalledWith({ angle: 1 }, 'user', false);
    });
  });

  it('a hand still closed after a Reset starts nothing in the new run, and holds nothing', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    expect(kinds(input)).toEqual(['dragStart']);
    act(() => {
      sim.reset();
    });
    input.mockClear();
    hand(0.51, 0.5, true);
    expect(input).not.toHaveBeenCalled();
    frames(2);
    ctx.arc.mockClear();
    hand(0.52, 0.5, true);
    frames(1);
    // The hand's own mark, no ring around the body.
    expect(ctx.arc).toHaveBeenCalledTimes(1);
    hand(0.52, 0.5, false);
    hand(0.52, 0.5, true);
    expect(kinds(input)).toEqual(['dragStart']);
  });

  it('a slider that starts the run over ends the pull: no ring, no dragEnd in the new run', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    frames(2);
    expect(kinds(input)).toEqual(['dragStart']);
    act(() => {
      sim.setParams({ v0: 13 });
    });
    input.mockClear();
    frames(2);
    ctx.arc.mockClear();
    hand(0.52, 0.5, true);
    frames(2);
    // The hand's own dot only, no ring around the body.
    expect(ctx.arc.mock.calls.filter(([, , r]) => (r as number) > 1e6)).toEqual([]);
    hand(0.52, 0.5, false);
    expect(input).not.toHaveBeenCalled();
  });

  it("a hand that moved nothing leaves the learner's Pause as it is", () => {
    unmount();
    mount([body({ dragTo: () => ({}) })]);
    act(() => {
      sim.togglePlay();
    });
    hand(0.5, 0.5, true);
    act(() => {
      sim.togglePlay();
    });
    hand(0.5, 0.5, false);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('nor when it moves the body after that Pause', () => {
    unmount();
    mount([body({ dragTo: () => ({ v0: 13 }) })]);
    act(() => {
      sim.togglePlay();
    });
    hand(0.5, 0.5, true);
    act(() => {
      sim.togglePlay();
    });
    hand(0.6, 0.5, true);
    expect(useSimStore.getState().params.v0).toBe(13);
    hand(0.6, 0.5, false);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('nor once the learner has played, paused or started the run over while holding', () => {
    const toggle = () => {
      act(() => {
        sim.togglePlay();
      });
    };
    let v0 = 13;
    for (const meanwhile of [
      () => {
        toggle();
        toggle();
      },
      () => {
        act(() => {
          sim.setParams({ angle: 1 });
        });
      },
    ]) {
      unmount();
      mount([body({ dragTo: () => ({ v0: v0++ }) })]);
      toggle();
      hand(0.5, 0.5, true);
      hand(0.6, 0.5, true);
      expect(useWorkspaceStore.getState().playing).toBe(false);
      meanwhile();
      hand(0.6, 0.5, false);
      expect(useWorkspaceStore.getState().playing).toBe(false);
    }
  });

  it('a hand that closed on a body the mouse held does not take it from the mouse', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    hand(0.5, 0.5, true);
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    hand(0.51, 0.5, true);
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
  });

  it('a hand takes nothing that is not drawn, and has a ring with the drag tool too', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    const marks = () => {
      ctx.arc.mockClear();
      hand(0.5 + Math.random() / 100, 0.5, false);
      frames(1);
      return ctx.arc.mock.calls.length;
    };
    act(() => {
      useWorkspaceStore.setState({ activeTool: 'drag' });
    });
    frames(2);
    expect(marks()).toBe(2);
    act(() => {
      useSimStore.setState({ validation: [{ vi: 'sai', en: 'wrong' }] as never });
    });
    frames(2);
    expect(marks()).toBe(1);
    hand(0.5, 0.5, true);
    expect(input).not.toHaveBeenCalled();
  });

  it('the same reading again draws no new picture of a paused run', () => {
    hand(0.4, 0.4, false);
    frames(3);
    expect(
      drawnBy(() => {
        hand(0.4, 0.4, false);
      }),
    ).toBe(0);
    expect(
      drawnBy(() => {
        hand(0.41, 0.4, false);
      }),
    ).toBe(1);
  });

  it('losing the hand mid-drag ends the drag', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    act(() => {
      useVirtualPointer.getState().clear();
    });
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
  });

  it('a hovering hand does not move a mouse drag', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    hand(0.2, 0.2, false);
    hand(0.3, 0.3, false);
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
  });

  it('one pointer at a time: a press while the other one drags is ignored (both orders)', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    // Mouse first: the hand's pinch and release leave the mouse drag alone.
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    hand(0.5, 0.5, true);
    hand(0.5, 0.5, false);
    expect(kinds(input)).toEqual(['dragStart']);
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
    // Hand first: the mouse's press and release leave the hand drag alone.
    input.mockClear();
    hand(0.5, 0.5, true);
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(kinds(input)).toEqual(['dragStart']);
    hand(0.5, 0.5, false);
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
  });

  it('a drag ends when the canvas goes (3D view), never in a newly opened lesson', async () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    unmount();
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
    // The mouse's drag too.
    mount([body({ draggable: true })]);
    hand(0.5, 0.5, false);
    input.mockClear();
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 300, clientY: 300 });
    unmount();
    expect(kinds(input)).toEqual(['dragStart', 'dragEnd']);
    // Another lesson opened: its new engine gets no `dragEnd`.
    mount([body({ draggable: true })]);
    input.mockClear();
    hand(0.5, 0.5, true);
    await act(() => sim.open('simplePendulum'));
    unmount();
    expect(kinds(input)).toEqual(['dragStart']);
  });

  it('a reopened lesson (new engine) gets no dragEnd and keeps its play state', async () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    // Released after the reopen.
    hand(0.5, 0.5, true);
    await act(() => sim.open('obliqueProjectile'));
    hand(0.5, 0.5, false);
    // Unmounted after the reopen.
    hand(0.5, 0.5, true);
    await act(() => sim.open('obliqueProjectile'));
    unmount();
    expect(kinds(input)).toEqual(['dragStart', 'dragStart']);
    // A parameter drag of a playing run: the new run stays paused.
    mount([body({ dragTo: () => ({ v0: 13 }) })]);
    hand(0.5, 0.5, false);
    vi.spyOn(sim, 'setParams').mockImplementation(() => {});
    act(() => {
      sim.togglePlay();
    });
    hand(0.5, 0.5, true);
    hand(0.6, 0.5, true);
    await act(() => sim.open('obliqueProjectile'));
    const toggle = vi.spyOn(sim, 'togglePlay');
    unmount();
    expect(toggle).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('a Reset during a drag is a new run: no dragEnd, no play restored', () => {
    unmount();
    mount([body({ draggable: true })]);
    const input = vi.spyOn(sim, 'input').mockImplementation(() => {});
    hand(0.5, 0.5, true);
    act(() => {
      sim.reset();
    });
    hand(0.5, 0.5, false);
    expect(kinds(input)).toEqual(['dragStart']);
    expect(useWorkspaceStore.getState().playing).toBe(false);
    // A parameter drag of a playing run.
    unmount();
    mount([body({ dragTo: () => ({ v0: 13 }) })]);
    act(() => {
      sim.togglePlay();
    });
    hand(0.5, 0.5, true);
    act(() => {
      sim.reset();
    });
    hand(0.5, 0.5, false);
    expect(useWorkspaceStore.getState().playing).toBe(false);
  });

  it('a parameter drag of a playing run plays on after its own restarts', () => {
    unmount();
    mount([body({ dragTo: () => ({ v0: 13 }) })]);
    act(() => {
      sim.togglePlay();
    });
    frames(3);
    hand(0.5, 0.5, true);
    hand(0.6, 0.5, true);
    expect(useSimStore.getState().params.v0).toBe(13);
    // The new run starts paused.
    expect(useWorkspaceStore.getState().playing).toBe(false);
    hand(0.6, 0.5, false);
    expect(useWorkspaceStore.getState().playing).toBe(true);
  });

  it('a pinch on the pendulum bob marks the run intervened (the real engine)', async () => {
    unmount();
    await act(() => sim.open('simplePendulum'));
    mount([body({ draggable: true })]);
    expect(useSimStore.getState().intervened).toBe(false);
    hand(0.5, 0.5, true);
    hand(0.6, 0.6, true);
    frames(3);
    expect(useSimStore.getState().intervened).toBe(true);
    hand(0.6, 0.6, false);
  });

  it('draws a ring while open, a dot while pressed, nothing without a hand', () => {
    hand(0.5, 0.5, false);
    frames(2);
    expect(ctx.stroke).toHaveBeenCalled();
    expect(ctx.fill).not.toHaveBeenCalled();
    hand(0.5, 0.5, true);
    frames(2);
    expect(ctx.fill).toHaveBeenCalled();
    act(() => {
      useVirtualPointer.getState().clear();
    });
    frames(2);
    ctx.arc.mockClear();
    act(() => {
      useSimStore.setState({ vectors: !useSimStore.getState().vectors });
    });
    frames(2);
    expect(ctx.arc).not.toHaveBeenCalled();
  });

  it('a paused run redraws when the hand moves, presses or leaves (#402)', () => {
    expect(
      drawnBy(() => {
        hand(0.5, 0.5, false);
      }),
    ).toBe(1);
    expect(
      drawnBy(() => {
        hand(0.52, 0.5, false);
      }),
    ).toBe(1);
    expect(
      drawnBy(() => {
        useVirtualPointer.getState().clear();
      }),
    ).toBe(1);
    expect(drawnBy(() => {})).toBe(0);
  });
});
