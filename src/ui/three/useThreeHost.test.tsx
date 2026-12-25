import { act, fireEvent, render } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePerfStore } from '@/perf/perfStore';
import { TIERS } from '@/perf/tiers';
import { NO_INSETS, type Insets } from './frame';
import { LAYER } from './layers';
import * as lighting from './lighting';
import { lightRig } from './lighting';
import { quality3d, type Quality3D } from './quality3d';
import type { RendererFactory, RendererLike } from './renderer';
import type { PostFx } from './postfx';
import { SLOW_FRAMES } from './postfxSupport';
import { fakeRenderer, withReducedMotion } from './testing';
import { CAMERA_MOVE_MS, COARSE_PIXELS, useThreeHost, type ThreeHost } from './useThreeHost';
import { applyHostViewportProjection } from './viewport';
import * as THREE from 'three';

/** The post-processing chain must never load for a fake renderer (no WebGL). */
const postfx = vi.hoisted(() => ({ created: 0 }));
vi.mock('./postfx', () => ({
  createPostFx: () => {
    postfx.created++;
    throw new Error('post-processing needs WebGL');
  },
}));

const frames: FrameRequestCallback[] = [];
let now = 1000;

beforeEach(() => {
  frames.length = 0;
  now += 1000;
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    frames.push(cb);
    return frames.length;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function flush(dt = 1000 / 60) {
  now += dt;
  const due = frames.splice(0);
  act(() => {
    for (const cb of due) cb(now);
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fakePostFx(compileAsync: () => Promise<void> = () => Promise.resolve()) {
  const compile = vi.fn(compileAsync);
  const render = vi.fn();
  const dispose = vi.fn();
  const degrade = vi.fn(() => null);
  const postfx = {
    state: { ao: false, bloom: false, transmission: false },
    highlight: false,
    setScene: vi.fn(),
    setSubject: vi.fn(),
    setTheme: vi.fn(),
    setHighlight: vi.fn(),
    setSize: vi.fn(),
    compileAsync: compile,
    render,
    degrade,
    dispose,
  } as unknown as PostFx;
  return { postfx, compile, render, degrade, dispose };
}

/** Like three.js: the one program of every scene goes with the last scene that uses it. */
function oneProgram() {
  const { factory } = fakeRenderer();
  const program = { ready: false, isReady: () => program.ready };
  const programs: object[] = [{ isReady: () => true }];
  const users = new Set<object>();
  let links = 0;
  const withPrograms: RendererFactory = (options) => {
    const renderer = factory(options);
    renderer.info.programs = programs;
    renderer.compileAsync = vi.fn((scene: THREE.Object3D) => {
      if (users.size === 0) {
        links++;
        program.ready = false;
        programs.push(program);
      }
      users.add(scene);
      return new Promise<THREE.Object3D>(() => undefined);
    });
    return renderer;
  };
  const free = (scene: THREE.Scene) => {
    users.delete(scene);
    if (users.size === 0) programs.pop();
  };
  return { withPrograms, program, users, free, links: () => links };
}

/** Receives the host after each render. */
interface Out {
  host: ThreeHost | null;
  set: (h: ThreeHost | null) => void;
}
const outBox = (): Out => {
  const o: Out = {
    host: null,
    set: (h) => {
      o.host = h;
    },
  };
  return o;
};

function Host(props: {
  factory: RendererFactory;
  onFail?: () => void;
  onFrame?: () => void;
  out: Out;
  quality?: Quality3D;
  fov?: number;
  viewport?: { width: number; height: number };
  insets?: Insets;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const host = useThreeHost(ref, {
    createRenderer: props.factory,
    quality: props.quality ?? quality3d('medium', TIERS.medium),
    fov: props.fov ?? 40,
    canvasClass: 'test-canvas',
    insets: () => props.insets ?? NO_INSETS,
    onFail: props.onFail ?? (() => undefined),
    onFrame: () => props.onFrame?.(),
    debug: (h) => {
      const un = (window.__simlab3d ??= {});
      un.test = { frames: () => h.frames };
      return () => {
        delete window.__simlab3d?.test;
      };
    },
  });
  const { out } = props;
  useEffect(() => {
    out.set(host.current);
  });
  return (
    <div
      ref={(element) => {
        ref.current = element;
        const viewport = props.viewport;
        if (!element || !viewport) return;
        Object.defineProperties(element, {
          clientWidth: { configurable: true, get: () => viewport.width },
          clientHeight: { configurable: true, get: () => viewport.height },
        });
      }}
      data-testid="host"
    />
  );
}

describe('useThreeHost', () => {
  it('too slow: the same host draws with fewer pixels, at once (#481)', () => {
    const { factory, made } = fakeRenderer();
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    const r = made[0]!;
    out.host?.setScene(new THREE.Scene());
    flush();
    vi.mocked(r.render).mockClear();
    expect(r.setPixelRatio).toHaveBeenLastCalledWith(1);
    act(() => {
      usePerfStore.setState({ coarse: true });
    });
    expect(r.setPixelRatio).toHaveBeenLastCalledWith(COARSE_PIXELS);
    // The resized canvas is empty: drawn before the browser shows it.
    expect(r.render).toHaveBeenCalledTimes(1);
    expect(made).toHaveLength(1);
    view.unmount();
    act(() => {
      usePerfStore.setState({ coarse: false });
    });
    expect(r.setPixelRatio).toHaveBeenLastCalledWith(COARSE_PIXELS);
  });

  it('applies projection from the host viewport and inset inputs', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    const viewport = { width: 808, height: 425 };
    const insets: Insets = { top: 48, right: 182, bottom: 98, left: 12 };
    const fov = 50;
    const view = render(
      <Host factory={factory} out={out} fov={fov} viewport={viewport} insets={insets} />,
    );
    const host = out.host;
    if (!host) throw new Error('no host');
    const expected = new THREE.PerspectiveCamera(fov, viewport.width / viewport.height, 0.1, 400);
    applyHostViewportProjection(expected, {
      width: () => viewport.width,
      height: () => viewport.height,
      projectionFov: () => fov,
      currentInsets: () => insets,
    });

    expect(host.camera.projectionMatrix.elements).toEqual(expected.projectionMatrix.elements);
    view.unmount();
  });

  it('creates the renderer once, draws on demand, frees everything on unmount', () => {
    const { factory, made } = fakeRenderer();
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    const h = out.host;
    if (!h) throw new Error('no host');
    expect(made).toHaveLength(1);
    expect(view.container.querySelector('canvas.test-canvas')).not.toBeNull();
    expect(window.__simlab3d?.test).toBeDefined();
    h.setScene(new THREE.Scene());
    h.request();
    h.request();
    expect(frames).toHaveLength(1);
    flush();
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    // Nothing moves: no further frame is asked for.
    expect(frames).toHaveLength(0);
    view.unmount();
    expect(made[0]?.dispose).toHaveBeenCalled();
    expect(made[0]?.forceContextLoss).toHaveBeenCalled();
    expect(made[0]?.domElement.isConnected).toBe(false);
    expect(window.__simlab3d?.test).toBeUndefined();
  });

  it('a slider that builds a new scene at every beat is drawn at every beat (#481)', async () => {
    const { factory, made } = fakeRenderer();
    const linked = { isReady: () => true };
    const linking = { ready: false, isReady: () => linking.ready };
    let brings: object[] = [linked];
    // Like three.js: a program is made once and found again; the answer always comes a beat later.
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => {
        const { programs } = renderer.info;
        for (const p of brings) if (!programs?.includes(p)) programs?.push(p);
        return Promise.resolve();
      });
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const compiled = () =>
      act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
    // The first scene brings the programs: it waits for them.
    out.host!.setScene(new THREE.Scene());
    flush();
    expect(out.host!.frames).toBe(0);
    await compiled();
    flush();
    expect(out.host!.frames).toBe(1);
    for (let step = 1; step <= 20; step++) {
      out.host!.setScene(new THREE.Scene());
      flush();
      expect(out.host!.frames).toBe(1 + step);
    }
    // Drawn on demand still: no beat is asked for once the slider stands.
    await compiled();
    expect(frames).toHaveLength(0);

    // A new program, or one that is still linking for a scene before, is waited for as ever.
    brings = [linked, linking];
    for (let step = 0; step < 2; step++) {
      out.host!.setScene(new THREE.Scene());
      flush();
      expect(out.host!.frames).toBe(21);
    }
    linking.ready = true;
    const last = new THREE.Scene();
    out.host!.setScene(last);
    flush();
    expect(made[0]?.render).toHaveBeenLastCalledWith(last, out.host!.camera);
    view.unmount();
  });

  it('with the chain too, a slider that builds a new scene at every beat is drawn (#481)', async () => {
    const { factory } = fakeRenderer();
    const linked = { isReady: () => true };
    const linking = { ready: false, isReady: () => linking.ready };
    const programs: object[] = [];
    let brings: object[] = [linked];
    const withPrograms: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.info.programs = programs;
      return renderer;
    };
    // The chain asks for all its programs before it answers, a beat later.
    const { postfx: fx, render: renderFx } = fakePostFx(() => {
      for (const p of brings) if (!programs.includes(p)) programs.push(p);
      return Promise.resolve();
    });
    const out = outBox();
    const view = render(<Host factory={withPrograms} out={out} />);
    const compiled = () =>
      act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
    const step = () => {
      out.host!.setScene(new THREE.Scene());
      flush();
    };
    programs.push({ isReady: () => true }); // The direct path's: the chain is loaded after it.
    (out.host as unknown as { postfx: PostFx | null }).postfx = fx;
    // The first scene of a fresh chain brings the chain's own programs: it waits for them.
    step();
    expect(renderFx).not.toHaveBeenCalled();
    await compiled();
    flush();
    expect(renderFx).toHaveBeenCalledTimes(1);
    for (let k = 1; k <= 20; k++) {
      step();
      expect(renderFx).toHaveBeenCalledTimes(1 + k);
    }
    // Drawn on demand still: no beat is asked for once the slider stands.
    await compiled();
    expect(frames).toHaveLength(0);

    // A new program, or one that is still linking for a scene before, is waited for as ever.
    brings = [linked, linking];
    step();
    step();
    expect(renderFx).toHaveBeenCalledTimes(21);
    linking.ready = true;
    step();
    expect(renderFx).toHaveBeenCalledTimes(22);
    view.unmount();
  });

  it('a slider step that needs a new program links it once, not again at every step (#481)', () => {
    const { withPrograms, program, users, free, links } = oneProgram();
    const out = outBox();
    const view = render(<Host factory={withPrograms} out={out} />);
    const step = () => {
      const scene = new THREE.Scene();
      // As every 3D view does: the old scene is taken away first, then the new one is set.
      out.host!.setScene(null);
      out.host!.setScene(scene, () => {
        free(scene);
      });
      flush();
      expect(users.size).toBe(1); // One never drawn is not kept beside its successor.
    };
    for (let k = 0; k < 5; k++) step();
    expect(links()).toBe(1);
    expect(out.host!.frames).toBe(0);
    program.ready = true;
    step();
    expect(out.host!.frames).toBe(1);
    expect(links()).toBe(1);
    // Taken away before it was drawn, and nothing comes after it: freed with the host.
    program.ready = false;
    out.host!.setScene(null);
    const last = new THREE.Scene();
    out.host!.setScene(last, () => {
      free(last);
    });
    flush();
    out.host!.setScene(null);
    expect(users.has(last)).toBe(true);
    view.unmount();
    expect(users.size).toBe(0);
  });

  it('a scene that takes longer to build than the old picture stays finds its programs too (#481)', () => {
    const { withPrograms, program, free, links } = oneProgram();
    const out = outBox();
    const view = render(<Host factory={withPrograms} out={out} />);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const step = () => {
      const scene = new THREE.Scene();
      out.host!.setScene(null);
      out.host!.setScene(scene, () => {
        free(scene);
      });
      vi.advanceTimersByTime(160); // The old picture's time is over before the next beat.
      flush();
    };
    step();
    program.ready = true;
    step();
    expect(out.host!.frames).toBe(1);
    for (let k = 1; k <= 5; k++) {
      step();
      expect(out.host!.frames).toBe(1 + k);
    }
    expect(links()).toBe(1);
    vi.useRealTimers();
    view.unmount();
  });

  it('a slider whose scenes take long to build keeps the effects; slow play loses one (#481)', () => {
    const { factory } = fakeRenderer();
    const withPrograms: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.info.programs = [{ isReady: () => true }];
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withPrograms} out={out} />);
    const { postfx: fx, render: renderFx, degrade } = fakePostFx();
    (out.host as unknown as { postfx: PostFx | null }).postfx = fx;
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    for (let k = 1; k <= 100; k++) {
      now += 40;
      out.host!.setScene(null);
      out.host!.setScene(new THREE.Scene());
      flush();
      expect(renderFx).toHaveBeenCalledTimes(k);
    }
    expect(degrade).not.toHaveBeenCalled();
    // The same scene, animated just as slowly: the card is too slow for all of them.
    for (let k = 0; k < SLOW_FRAMES; k++) {
      now += 40;
      out.host!.request();
      flush();
    }
    expect(degrade).toHaveBeenCalledTimes(1);
    clock.mockRestore();
    view.unmount();
  });

  it('awaits async program compilation before the first draw', async () => {
    const { factory, made } = fakeRenderer();
    const compilation = deferred<undefined>();
    const compileAsync = vi.fn(() => compilation.promise);
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = compileAsync;
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const scene = new THREE.Scene();
    out.host!.setScene(scene);
    flush();

    expect(compileAsync).toHaveBeenCalledWith(scene, out.host!.camera);
    expect(made[0]?.render).not.toHaveBeenCalled();

    await act(async () => {
      compilation.resolve(undefined);
      await compilation.promise;
      await Promise.resolve();
    });
    flush();
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('does not draw a stale scene or draw after unmount while compilation is pending', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { factory, made } = fakeRenderer();
    const pending: ReturnType<typeof deferred<undefined>>[] = [];
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => {
        const task = deferred<undefined>();
        pending.push(task);
        return task.promise;
      });
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const first = new THREE.Scene();
    const second = new THREE.Scene();
    out.host!.setScene(first);
    flush();
    expect(vi.getTimerCount()).toBe(1);
    out.host!.setScene(second);
    flush();
    expect(vi.getTimerCount()).toBe(1);

    await act(async () => {
      pending[0]!.resolve(undefined);
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(made[0]?.render).not.toHaveBeenCalled();
    await act(async () => {
      pending[1]!.resolve(undefined);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(vi.getTimerCount()).toBe(0);
    flush();
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    expect(made[0]?.render).toHaveBeenCalledWith(second, out.host!.camera);

    out.host!.setScene(new THREE.Scene());
    flush();
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      pending[2]!.resolve(undefined);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
  });

  it('with the chain: compiles every scene for it, and never draws a stale one', async () => {
    const { factory, made } = fakeRenderer();
    const pending: ReturnType<typeof deferred<undefined>>[] = [];
    const later = () => {
      const task = deferred<undefined>();
      pending.push(task);
      return task.promise;
    };
    const direct = vi.fn(() => Promise.resolve());
    const withCompilation: RendererFactory = (options) =>
      Object.assign(factory(options), { compileAsync: direct });
    const { postfx: fx, compile: compileFx, render: renderFx } = fakePostFx(later);
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const settle = (k: number) =>
      act(async () => {
        pending[k]!.resolve(undefined);
        await Promise.resolve();
        await Promise.resolve();
      });

    // Drawn directly first: the chain is loaded while the picture is already there.
    out.host!.setScene(new THREE.Scene());
    flush();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(direct).toHaveBeenCalledTimes(1);
    (out.host as unknown as { postfx: PostFx | null }).postfx = fx;
    out.host!.request();
    flush();
    // Its programs are others than the screen's: this scene is compiled again, for the chain.
    expect(compileFx).toHaveBeenCalledTimes(1);
    // A new moment of the same scene meanwhile: shown without the chain, never held back.
    const shown = out.host!.frames;
    out.host!.request();
    flush();
    expect(out.host!.frames).toBe(shown + 1);
    expect(made[0]?.render).toHaveBeenCalledTimes(shown + 1);

    out.host!.setScene(new THREE.Scene());
    flush();
    expect(compileFx).toHaveBeenCalledTimes(2);
    await settle(0);
    flush();
    expect(renderFx).not.toHaveBeenCalled();
    await settle(1);
    flush();
    expect(renderFx).toHaveBeenCalledTimes(1);
    expect(direct).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('clears a pending postfx compilation on teardown', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { factory, made } = fakeRenderer();
    const pending = deferred<undefined>();
    const {
      postfx: fx,
      compile: compileFx,
      dispose: disposeFx,
    } = fakePostFx(() => pending.promise);
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    (out.host as unknown as { postfx: PostFx | null }).postfx = fx;
    out.host!.setScene(new THREE.Scene());
    flush();
    await act(async () => {
      await Promise.resolve();
    });
    expect(compileFx).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);

    view.unmount();
    expect(disposeFx).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
      await Promise.resolve();
    });
    expect(made[0]?.render).not.toHaveBeenCalled();
  });

  it('draws after the compile timeout and does not wait for the same scene again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { factory, made } = fakeRenderer();
    const pending = deferred<undefined>();
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => pending.promise);
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const scene = new THREE.Scene();
    out.host!.setScene(scene);
    flush();
    expect(made[0]?.render).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(vi.getTimerCount()).toBe(0);
    flush();
    expect(made[0]?.render).toHaveBeenCalledWith(scene, out.host!.camera);

    out.host!.setScene(scene);
    flush();
    expect(made[0]?.compileAsync).toHaveBeenCalledTimes(1);
    expect(made[0]?.render).toHaveBeenCalledTimes(2);
    view.unmount();
    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
      await Promise.resolve();
    });
  });

  it('falls back to drawing if compilation throws synchronously', async () => {
    const { factory, made } = fakeRenderer();
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => {
        throw new Error('compile failed synchronously');
      });
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const scene = new THREE.Scene();
    out.host!.setScene(scene);
    flush();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(made[0]?.render).toHaveBeenCalledWith(scene, out.host!.camera);
    view.unmount();
  });

  it('frees the old scene before the labels of the new one are laid out', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    const log: string[] = [];
    render(<Host factory={factory} out={out} onFrame={() => log.push('labels')} />);
    out.host!.setScene(new THREE.Scene(), () => log.push('old scene freed'));
    flush();
    out.host!.setScene(new THREE.Scene());
    flush();
    expect(log).toEqual(['labels', 'old scene freed', 'labels']);
  });

  it('keeps the drawn scene for a moment, then hides it until its replacement is drawn', async () => {
    const { factory, made } = fakeRenderer();
    const pending = deferred<undefined>();
    let waitingFor: THREE.Scene | null = null;
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn((scene: THREE.Object3D) =>
        scene === waitingFor ? pending.promise : Promise.resolve(),
      );
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    const first = new THREE.Scene();
    const second = new THREE.Scene();
    const canvas = made[0]!.domElement;
    // The names the view draws over the picture (`LabelLayer`) belong to the scene they name.
    const names = canvas.parentElement!.appendChild(document.createElement('div'));
    const freed: string[] = [];
    out.host!.setScene(first, () => freed.push('first'));
    flush();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(canvas.style.visibility).toBe('');
    expect(made[0]?.render).toHaveBeenCalledWith(first, out.host!.camera);

    waitingFor = second;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // Replaced before it was drawn: freed at once, and the picture's time is not extended.
    out.host!.setScene(new THREE.Scene(), () => freed.push('never drawn'));
    vi.advanceTimersByTime(100);
    out.host!.setScene(second, () => freed.push('second'));
    expect(freed).toEqual(['never drawn']);
    expect(canvas.style.visibility).toBe('');
    flush();
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60);
    vi.useRealTimers();
    expect(canvas.style.visibility).toBe('hidden');
    expect(names.style.visibility).toBe('hidden');
    expect(freed).toEqual(['never drawn', 'first']);
    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(made[0]?.render).toHaveBeenLastCalledWith(second, out.host!.camera);
    expect(canvas.style.visibility).toBe('');
    expect(names.style.visibility).toBe('');
    // The next one is ready in time: no blank, and the scene before it is freed once it is drawn.
    out.host!.setScene(first, () => freed.push('third'));
    expect(freed).toHaveLength(2);
    flush();
    expect(canvas.style.visibility).toBe('');
    expect(freed.at(-1)).toBe('second');
    view.unmount();
    expect(freed).toEqual(['never drawn', 'first', 'second', 'third']);
  });

  it('falls back to drawing if async program compilation rejects', async () => {
    const { factory, made } = fakeRenderer();
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => Promise.reject(new Error('compile failed')));
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} out={out} />);
    out.host!.setScene(new THREE.Scene());
    flush();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    flush();
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('builds the environment once for a renderer across scene changes', () => {
    const createEnvironment = vi.spyOn(lighting, 'createEnvironment');
    const { factory } = fakeRenderer();
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    out.host!.setScene(new THREE.Scene());
    flush();
    out.host!.setScene(new THREE.Scene());
    flush();
    expect(createEnvironment).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('a renderer that cannot start reports the failure', () => {
    const onFail = vi.fn();
    const failing: RendererFactory = () => {
      throw new Error('no WebGL');
    };
    render(<Host factory={failing} onFail={onFail} out={outBox()} />);
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('a studio light that cannot be made reports the failure instead of an empty view', async () => {
    const { factory } = fakeRenderer();
    const real: RendererFactory = (options) =>
      Object.setPrototypeOf(factory(options), THREE.WebGLRenderer.prototype) as RendererLike;
    vi.spyOn(lighting, 'createEnvironment').mockImplementation(() => {
      throw new Error('no memory');
    });
    const onFail = vi.fn();
    render(<Host factory={real} out={outBox()} onFail={onFail} />);
    await act(async () => {
      await new Promise((done) => setTimeout(done));
    });
    expect(onFail).toHaveBeenCalledTimes(1);
  });

  it('a scene set after the host is gone is freed at once, without a timer', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { factory } = fakeRenderer();
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    const host = out.host!;
    host.setScene(new THREE.Scene());
    flush();
    view.unmount();
    const dispose = vi.fn();
    host.setScene(new THREE.Scene(), dispose);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a lost GPU context clears the compile timeout and is never retried', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const onFail = vi.fn();
    const { factory, made } = fakeRenderer();
    const pending = deferred<undefined>();
    const withCompilation: RendererFactory = (options) => {
      const renderer = factory(options);
      renderer.compileAsync = vi.fn(() => pending.promise);
      return renderer;
    };
    const out = outBox();
    const view = render(<Host factory={withCompilation} onFail={onFail} out={out} />);
    out.host!.setScene(new THREE.Scene());
    flush();
    expect(vi.getTimerCount()).toBe(1);
    fireEvent(made[0]!.domElement, new Event('webglcontextlost', { cancelable: true }));
    expect(onFail).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      pending.resolve(undefined);
      await pending.promise;
      await Promise.resolve();
    });
    expect(made[0]?.render).not.toHaveBeenCalled();
    view.unmount();
    expect(made).toHaveLength(1);
  });

  it('camera moves glide over CAMERA_MOVE_MS, and are instant with reduced motion', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    render(<Host factory={factory} out={out} />);
    const h = out.host!;
    h.setScene(new THREE.Scene());
    h.place({ target: [0, 0, 0], position: [0, 0, 10], min: 2, max: 50 });
    flush();
    h.place({ target: [0, 0, 0], position: [10, 0, 0], min: 2, max: 50 }, { animate: true });
    flush(CAMERA_MOVE_MS / 2);
    const mid = h.camera.position.clone();
    expect(mid.x).toBeGreaterThan(0.5);
    expect(mid.z).toBeGreaterThan(0.5);
    expect(mid.length()).toBeCloseTo(10, 6);
    flush(CAMERA_MOVE_MS);
    expect(h.camera.position.x).toBeCloseTo(10, 6);
    expect(h.camera.position.z).toBeCloseTo(0, 6);
    expect(h.moving()).toBe(false);
    const restore = withReducedMotion();
    try {
      h.place({ target: [0, 0, 0], position: [0, 10, 0.001], min: 2, max: 50 }, { animate: true });
      expect(h.camera.position.y).toBeCloseTo(10, 3);
      expect(h.moving()).toBe(false);
    } finally {
      restore();
    }
  });

  it('follows a target at a close offset without losing the learner’s orbit', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    render(<Host factory={factory} out={out} />);
    const h = out.host!;
    const target: [number, number, number] = [1, 45, 0];
    const offset: [number, number, number] = [2.5, 1.6, 8];

    h.follow(target, offset);
    expect(h.controls.target.toArray()).toEqual(target);
    expect(h.camera.position.toArray()).toEqual([3.5, 46.6, 8]);

    target[1] = 42;
    h.follow(target, offset);
    expect(h.controls.target.toArray()).toEqual(target);
    expect(h.camera.position.toArray()).toEqual([3.5, 43.6, 8]);
    h.stopFollowing();
  });

  it('arrow keys orbit the camera around its target', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    const view = render(<Host factory={factory} out={out} />);
    const h = out.host!;
    h.setScene(new THREE.Scene());
    h.place({ target: [0, 0, 0], position: [0, 0, 10], min: 2, max: 50 });
    fireEvent.keyDown(view.getByTestId('host'), { key: 'ArrowLeft' });
    for (let k = 0; k < 60; k++) flush();
    expect(Math.abs(h.camera.position.x)).toBeGreaterThan(0.5);
    expect(h.camera.position.length()).toBeCloseTo(10, 6);
  });

  it('a fake renderer gets no post-processing, even when High on a discrete GPU asks for it', async () => {
    const { factory, made } = fakeRenderer();
    const out = outBox();
    const view = render(
      <Host factory={factory} out={out} quality={quality3d('high', TIERS.high, 'discrete')} />,
    );
    const h = out.host!;
    h.setScene(new THREE.Scene());
    flush();
    await Promise.resolve();
    expect(postfx.created).toBe(0);
    // Frames go straight to the renderer, as on the Medium tier.
    expect(made[0]?.render).toHaveBeenCalledTimes(1);
    expect(h.qualityInEffect()).toMatchObject({ postFx: 'none', gpu: 'discrete' });
    expect(h.postFxState()).toBeNull();
    view.unmount();
  });

  it('every scene goes on its render layers; the camera and picking rays see all of them', () => {
    const { factory } = fakeRenderer();
    const out = outBox();
    render(<Host factory={factory} out={out} />);
    const h = out.host!;
    const scene = new THREE.Scene();
    scene.add(lightRig());
    const geo = new THREE.SphereGeometry(1, 8, 6);
    const glass = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.2 });
    const solid = new THREE.MeshStandardMaterial();
    const shell = new THREE.Mesh(geo, glass);
    const body = new THREE.Mesh(geo, solid);
    scene.add(shell, body);
    h.setScene(scene);
    expect(shell.layers.mask).toBe(1 << LAYER.SHELL);
    expect(body.layers.mask).toBe(1 << LAYER.OPAQUE);
    expect(shell.layers.test(h.camera.layers)).toBe(true);
    expect(shell.layers.test(h.raycaster.layers)).toBe(true);
    // The studio's environment strength is applied (light theme, Medium tier).
    expect(scene.environmentIntensity).toBe(0.7);
    geo.dispose();
    glass.dispose();
    solid.dispose();
  });

  it('the backdrop: one per theme, freed on a theme switch and on unmount', () => {
    const root = document.documentElement;
    const set = (theme: 'light' | 'dark', stage: string, sunken: string, app: string) => {
      root.dataset.theme = theme;
      root.style.setProperty('--bg-stage', stage);
      root.style.setProperty('--bg-sunken', sunken);
      root.style.setProperty('--bg-app', app);
    };
    try {
      set('light', '#fbfcfe', '#e7ebf2', '#eef1f6');
      const { factory } = fakeRenderer();
      const out = outBox();
      const view = render(<Host factory={factory} out={out} />);
      const h = out.host!;
      const a = new THREE.Scene();
      h.setScene(a);
      const light = a.background as THREE.DataTexture;
      expect(light).toBeInstanceOf(THREE.DataTexture);
      const freedLight = vi.spyOn(light, 'dispose');
      // The view rebuilds its scene after a theme switch: a new backdrop, the old one freed.
      set('dark', '#10151d', '#0f141c', '#0d1117');
      const b = new THREE.Scene();
      h.setScene(b);
      expect(b.background).not.toBe(light);
      expect(freedLight).toHaveBeenCalledTimes(1);
      const freedDark = vi.spyOn(b.background as THREE.DataTexture, 'dispose');
      view.unmount();
      expect(freedDark).toHaveBeenCalledTimes(1);
    } finally {
      root.removeAttribute('style');
      delete root.dataset.theme;
    }
  });
});
