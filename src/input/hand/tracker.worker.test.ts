import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOpenHand, makePoseFrame } from './testing';
import { POSE, type PoseFrame } from './types';
import type { TrackerIn, TrackerOut } from './protocol';

const detections = vi.hoisted(() => ({
  pose: vi.fn(),
  one: vi.fn(),
  all: vi.fn(),
}));

const optionsSeen = vi.hoisted(() => ({
  hand: vi.fn<
    (options: {
      numHands: number;
      baseOptions: { delegate: 'CPU' | 'GPU' };
      canvas?: OffscreenCanvas;
    }) => void
  >(),
  pose: vi.fn<
    (options: { baseOptions: { delegate: 'CPU' | 'GPU' }; canvas?: OffscreenCanvas }) => void
  >(),
}));

const creation = vi.hoisted(() => ({
  failGpuSingleHand: false,
  instances: [] as { kind: 'hand' | 'pose'; delegate: 'CPU' | 'GPU'; closes: number }[],
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  HandLandmarker: {
    createFromOptions: (
      _files: unknown,
      options: { numHands: number; baseOptions: { delegate: 'CPU' | 'GPU' } },
    ) => {
      optionsSeen.hand(options);
      if (
        creation.failGpuSingleHand &&
        options.baseOptions.delegate === 'GPU' &&
        options.numHands === 1
      ) {
        return Promise.reject(new Error('GPU hand creation failed'));
      }
      const instance = { kind: 'hand' as const, delegate: options.baseOptions.delegate, closes: 0 };
      creation.instances.push(instance);
      return Promise.resolve({
        detectForVideo: options.numHands === 1 ? detections.one : detections.all,
        close: vi.fn(() => instance.closes++),
      });
    },
  },
  PoseLandmarker: {
    createFromOptions: (_files: unknown, options: { baseOptions: { delegate: 'CPU' | 'GPU' } }) => {
      optionsSeen.pose(options);
      const instance = { kind: 'pose' as const, delegate: options.baseOptions.delegate, closes: 0 };
      creation.instances.push(instance);
      return Promise.resolve({
        detectForVideo: detections.pose,
        close: vi.fn(() => instance.closes++),
      });
    },
  },
}));

vi.mock('./convert', () => ({
  handFramesOf: (result: { hands: ReturnType<typeof makeOpenHand>[] }) => result.hands,
  posesOf: (result: { poses: PoseFrame[] }) => result.poses,
  sameHand: (a: unknown, b: unknown) => a === b,
}));

vi.mock('./netGuard', () => ({ guardNetwork: vi.fn() }));

describe('tracker worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.clearAllMocks();
    creation.failGpuSingleHand = false;
    creation.instances.length = 0;
  });

  function stubWorkerWebGL(renderer: string | string[], available = true) {
    const requestedContexts: string[] = [];
    const canvases: OffscreenCanvas[] = [];
    const loseContexts: ReturnType<typeof vi.fn>[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        constructor() {
          canvases.push(this as unknown as OffscreenCanvas);
        }

        getContext(kind: string) {
          requestedContexts.push(kind);
          if (!available || kind !== 'webgl2') return null;
          const index = canvases.length - 1;
          const loseContext = vi.fn();
          loseContexts.push(loseContext);
          const gl = {
            RENDERER: 0x1f01,
            getExtension: vi.fn((name: string) => {
              if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 0x9246 };
              if (name === 'WEBGL_lose_context') return { loseContext };
              return null;
            }),
            getParameter: vi.fn((parameter: number) => {
              const item = Array.isArray(renderer) ? renderer[index] : renderer;
              return parameter === 0x9246 ? item : 'WebGL Renderer';
            }),
          } as unknown as WebGL2RenderingContext;
          return gl;
        }
      },
    );
    return { canvases, loseContexts, requestedContexts };
  }

  async function startWorker({
    renderer = 'NVIDIA GeForce RTX 5060',
    available = true,
    hands = 2,
    armEvery = 4,
    cpuOnly = false,
    expectGpuError = false,
  }: {
    renderer?: string | string[];
    available?: boolean;
    hands?: 1 | 2;
    armEvery?: number;
    cpuOnly?: boolean;
    expectGpuError?: boolean;
  } = {}) {
    const probe = stubWorkerWebGL(renderer, available);
    const scope = {
      onmessage: null as ((event: MessageEvent<TrackerIn>) => void) | null,
      postMessage: vi.fn<(message: TrackerOut) => void>(),
    };
    vi.stubGlobal('self', scope);
    await import('./tracker.worker');
    scope.onmessage?.({
      data: { kind: 'init', base: '/', hands, armEvery, ...(cpuOnly ? { cpuOnly: true } : {}) },
    } as MessageEvent<TrackerIn>);
    await vi.waitFor(() => {
      if (expectGpuError) {
        expect(scope.postMessage).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'error', id: -1, gpuFailed: true }),
        );
      } else {
        expect(scope.postMessage).toHaveBeenCalledWith({ kind: 'ready' });
      }
    });
    return { scope, probe };
  }

  function expectDelegates(delegate: 'CPU' | 'GPU') {
    expect(optionsSeen.hand.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      delegate,
      delegate,
      delegate,
    ]);
    expect(optionsSeen.pose.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      delegate,
    ]);
  }

  it('checks every task canvas and hands those exact contexts to MediaPipe', async () => {
    const { probe } = await startWorker();

    expectDelegates('GPU');
    expect(probe.requestedContexts).toEqual(Array(4).fill('webgl2'));
    expect(optionsSeen.hand.mock.calls.map(([options]) => options.canvas)).toEqual(
      probe.canvases.slice(0, 3),
    );
    expect(optionsSeen.pose.mock.calls[0]?.[0].canvas).toBe(probe.canvases[3]);
    expect(probe.loseContexts.every((lose) => !lose.mock.calls.length)).toBe(true);
  });

  it.each([
    'ANGLE (Google, WebKit WebGL)',
    'ANGLE (NVIDIA, NVIDIA)',
    'ANGLE (AMD, AMD Radeon RX Vega 11)',
    'ANGLE (Intel, Intel(R) Arc(TM) B390 Graphics)',
  ])('uses CPU for unverified renderer "%s"', async (renderer) => {
    const { probe } = await startWorker({ renderer });

    expectDelegates('CPU');
    expect(probe.requestedContexts).toEqual(Array(4).fill('webgl2'));
    expect(optionsSeen.hand.mock.calls.every(([options]) => options.canvas === undefined)).toBe(
      true,
    );
    expect(optionsSeen.pose.mock.calls[0]?.[0].canvas).toBeUndefined();
  });

  it('uses CPU if any one of the task canvases is masked', async () => {
    const { probe } = await startWorker({
      renderer: [
        'NVIDIA GeForce RTX 5060',
        'WebKit WebGL',
        'NVIDIA GeForce RTX 5060',
        'NVIDIA GeForce RTX 5060',
      ],
    });

    expectDelegates('CPU');
    expect(probe.requestedContexts).toHaveLength(4);
    expect(optionsSeen.hand.mock.calls.every(([options]) => options.canvas === undefined)).toBe(
      true,
    );
    expect(optionsSeen.pose.mock.calls[0]?.[0].canvas).toBeUndefined();
  });

  it('uses CPU when the worker has no WebGL2 context', async () => {
    const { probe } = await startWorker({ available: false });

    expectDelegates('CPU');
    expect(probe.requestedContexts).toEqual(Array(4).fill('webgl2'));
    expect(probe.loseContexts).toHaveLength(0);
  });

  it('a cpuOnly worker never probes WebGL', async () => {
    const { probe } = await startWorker({ cpuOnly: true });

    expectDelegates('CPU');
    expect(probe.requestedContexts).toEqual([]);
    expect(optionsSeen.hand.mock.calls.every(([options]) => options.canvas === undefined)).toBe(
      true,
    );
    expect(optionsSeen.pose.mock.calls[0]?.[0].canvas).toBeUndefined();
  });

  it('closes each fulfilled GPU task once and reports GPU initialization failure on id -1', async () => {
    creation.failGpuSingleHand = true;
    const { scope } = await startWorker({ expectGpuError: true });

    expect(optionsSeen.hand.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      'GPU',
      'GPU',
      'GPU',
    ]);
    expect(optionsSeen.pose.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      'GPU',
    ]);
    expect(creation.instances).toHaveLength(3);
    expect(
      creation.instances.every(({ delegate, closes }) => delegate === 'GPU' && closes === 1),
    ).toBe(true);
    expect(scope.postMessage).toHaveBeenCalledWith({
      kind: 'error',
      id: -1,
      message: 'Error: GPU hand creation failed',
      gpuFailed: true,
    });
  });

  it('keeps a person change pending when that frame’s hand read throws', async () => {
    const personAt = (x: number, width: number): PoseFrame => {
      const at = (px: number) => ({ x: px, y: 0.7, z: 0, visibility: 1 });
      return makePoseFrame({
        [POSE.LEFT_SHOULDER]: at(x + width / 2),
        [POSE.RIGHT_SHOULDER]: at(x - width / 2),
      });
    };
    const firstPerson = personAt(0.2, 0.4);
    const newPerson = personAt(0.8, 0.56);
    const hand = makeOpenHand();
    detections.pose.mockImplementation((bitmap: { id: number }) => ({
      poses: bitmap.id === 1 ? [firstPerson] : [newPerson, firstPerson],
    }));
    detections.all.mockReturnValue({ hands: [hand] });
    let oneReads = 0;
    detections.one.mockImplementation(() => {
      if (++oneReads === 2) throw new Error('hand read failed');
      return { hands: [hand] };
    });

    const { scope } = await startWorker({ available: false, hands: 1, armEvery: 1 });

    const frame = (id: number, t: number) => {
      const bitmap = { id, width: 100, height: 100, close: vi.fn() } as unknown as ImageBitmap;
      scope.onmessage?.({ data: { kind: 'frame', id, t, bitmap } } as MessageEvent<TrackerIn>);
    };
    frame(1, 0);
    frame(2, 100);
    frame(3, 1101);
    frame(4, 1201);

    expect(scope.postMessage.mock.calls.map(([message]) => message)).toContainEqual({
      kind: 'error',
      id: 3,
      message: 'Error: hand read failed',
    });
    expect(scope.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'result', id: 4, personChanged: true }),
    );
  });
});
