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
  hand: vi.fn<(options: { numHands: number; baseOptions: { delegate: 'CPU' | 'GPU' } }) => void>(),
  pose: vi.fn<(options: { baseOptions: { delegate: 'CPU' | 'GPU' } }) => void>(),
}));

const creation = vi.hoisted(() => ({
  failGpuSingleHand: false,
  closed: [] as string[],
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
      return Promise.resolve({
        detectForVideo: options.numHands === 1 ? detections.one : detections.all,
        close: vi.fn(() => creation.closed.push(`hand:${options.baseOptions.delegate}`)),
      });
    },
  },
  PoseLandmarker: {
    createFromOptions: (_files: unknown, options: { baseOptions: { delegate: 'CPU' | 'GPU' } }) => {
      optionsSeen.pose(options);
      return Promise.resolve({
        detectForVideo: detections.pose,
        close: vi.fn(() => creation.closed.push(`pose:${options.baseOptions.delegate}`)),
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
    creation.closed.length = 0;
  });

  function stubWorkerWebGL(renderer: string, available = true) {
    const loseContext = vi.fn();
    const gl = {
      RENDERER: 0x1f01,
      getExtension: vi.fn((name: string) => {
        if (name === 'WEBGL_debug_renderer_info') return { UNMASKED_RENDERER_WEBGL: 0x9246 };
        if (name === 'WEBGL_lose_context') return { loseContext };
        return null;
      }),
      getParameter: vi.fn((parameter: number) =>
        parameter === 0x9246 ? renderer : 'WebGL Renderer',
      ),
    } as unknown as WebGLRenderingContext;
    const requestedContexts: string[] = [];
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext(kind: string) {
          requestedContexts.push(kind);
          return available ? gl : null;
        }
      },
    );
    return { loseContext, requestedContexts };
  }

  async function startWorker(renderer: string, available = true, hands = 2, armEvery = 4) {
    const probe = stubWorkerWebGL(renderer, available);
    const scope = {
      onmessage: null as ((event: MessageEvent<TrackerIn>) => void) | null,
      postMessage: vi.fn<(message: TrackerOut) => void>(),
    };
    vi.stubGlobal('self', scope);
    await import('./tracker.worker');
    scope.onmessage?.({
      data: { kind: 'init', base: '/', hands, armEvery },
    } as MessageEvent<TrackerIn>);
    await vi.waitFor(() => {
      expect(scope.postMessage).toHaveBeenCalledWith({ kind: 'ready' });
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

  it.each([
    { renderer: 'NVIDIA GeForce RTX 5060', delegate: 'GPU' as const },
    { renderer: 'AMD Radeon 780M', delegate: 'CPU' as const },
    { renderer: 'SwiftShader', delegate: 'CPU' as const },
    { renderer: 'Mystery adapter', delegate: 'CPU' as const },
  ])('uses $delegate for renderer "$renderer"', async ({ renderer, delegate }) => {
    const { probe } = await startWorker(renderer);

    expectDelegates(delegate);
    expect(probe.requestedContexts).toEqual(['webgl2']);
    expect(probe.loseContext).toHaveBeenCalledOnce();
  });

  it('uses CPU when the worker has no WebGL context', async () => {
    const { probe } = await startWorker('', false);

    expectDelegates('CPU');
    expect(probe.requestedContexts).toEqual(['webgl2', 'webgl']);
    expect(probe.loseContext).not.toHaveBeenCalled();
  });

  it('closes partial GPU tasks and recreates every task with CPU if GPU creation fails', async () => {
    creation.failGpuSingleHand = true;
    await startWorker('NVIDIA GeForce RTX 5060');

    expect(optionsSeen.hand.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      'GPU',
      'GPU',
      'GPU',
      'CPU',
      'CPU',
      'CPU',
    ]);
    expect(optionsSeen.pose.mock.calls.map(([options]) => options.baseOptions.delegate)).toEqual([
      'GPU',
      'CPU',
    ]);
    expect(creation.closed.sort()).toEqual(['hand:GPU', 'hand:GPU', 'pose:GPU']);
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

    const { scope } = await startWorker('', false, 1, 1);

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
