import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeOpenHand, makePoseFrame } from './testing';
import { POSE, type PoseFrame } from './types';
import type { TrackerIn, TrackerOut } from './protocol';

const detections = vi.hoisted(() => ({
  pose: vi.fn(),
  one: vi.fn(),
  all: vi.fn(),
}));

vi.mock('@mediapipe/tasks-vision', () => ({
  HandLandmarker: {
    createFromOptions: (_files: unknown, options: { numHands: number }) => ({
      detectForVideo: options.numHands === 1 ? detections.one : detections.all,
      close: vi.fn(),
    }),
  },
  PoseLandmarker: {
    createFromOptions: () => ({ detectForVideo: detections.pose, close: vi.fn() }),
  },
}));

vi.mock('./convert', () => ({
  handFramesOf: (result: { hands: ReturnType<typeof makeOpenHand>[] }) => result.hands,
  posesOf: (result: { poses: PoseFrame[] }) => result.poses,
  sameHand: (a: unknown, b: unknown) => a === b,
}));

vi.mock('./netGuard', () => ({ guardNetwork: vi.fn() }));

describe('tracker worker person changes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    vi.clearAllMocks();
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

    const scope = {
      onmessage: null as ((event: MessageEvent<TrackerIn>) => void) | null,
      postMessage: vi.fn<(message: TrackerOut) => void>(),
    };
    vi.stubGlobal('self', scope);
    await import('./tracker.worker');
    scope.onmessage?.({
      data: { kind: 'init', base: '/', hands: 1, armEvery: 1 },
    } as MessageEvent<TrackerIn>);
    await vi.waitFor(() => {
      expect(scope.postMessage).toHaveBeenCalledWith({ kind: 'ready' });
    });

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
