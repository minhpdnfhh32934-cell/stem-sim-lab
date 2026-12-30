import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearVirtualPointers,
  createVirtualPointers,
  VIRTUAL_POINTERS,
  type VirtualPointers,
} from '@/app/sim/virtualPointer';
import type { QualityTier } from '@/perf/tiers';
import {
  createHandControl,
  type HandDeps,
  type TrackerPort,
  type VideoSource,
} from './handControl';
import { resetHandRuntime, useHandStore } from './handStore';
import { GRACE, toCanvas } from './mapping';
import type { TrackerIn, TrackerOut } from './protocol';
import { BOX, makeFistHand, makeSyntheticHand } from './testing';
import { HAND, type HandFrame, type TapFrame } from './types';

const [useVirtualPointer, useSecondPointer] = VIRTUAL_POINTERS;

class FakeWorker implements TrackerPort {
  sent: TrackerIn[] = [];
  terminated = false;
  onmessage: ((e: MessageEvent<TrackerOut>) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  postMessage(msg: TrackerIn): void {
    this.sent.push(msg);
  }
  terminate(): void {
    this.terminated = true;
  }
  reply(out: TrackerOut): void {
    this.onmessage?.({ data: out } as MessageEvent<TrackerOut>);
  }
  frames(): Extract<TrackerIn, { kind: 'frame' }>[] {
    return this.sent.filter((m): m is Extract<TrackerIn, { kind: 'frame' }> => m.kind === 'frame');
  }
}

class FakeTrack {
  stopped = false;
  muted = false;
  readyState: 'live' | 'ended' = 'live';
  private listeners: { type: string; fn: () => void }[] = [];
  stop(): void {
    this.stopped = true;
  }
  addEventListener(type: string, fn: () => void): void {
    this.listeners.push({ type, fn });
  }
  removeEventListener(type: string, fn: () => void): void {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn);
  }
  fire(type: 'ended' | 'mute'): void {
    for (const l of this.listeners) if (l.type === type) l.fn();
  }
  /** The camera went away (unplugged, switched off, taken by another app). */
  end(): void {
    this.fire('ended');
  }
}

function setup(over: Partial<HandDeps> = {}) {
  const track = new FakeTrack();
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const workers: FakeWorker[] = [];
  let hidden: (() => void) | null = null;
  let pageHidden = false;
  let tierFn: ((t: QualityTier) => void) | null = null;
  let clock = 0;
  const video: VideoSource & { stopped: boolean; frozen: boolean; readyState: number } = {
    videoWidth: 640,
    videoHeight: 480,
    readyState: 4,
    stopped: false,
    frozen: false,
    // A live camera's picture moves on with the clock; a frozen one does not.
    get currentTime() {
      return this.frozen ? 0 : clock / 1000;
    },
    stop() {
      this.stopped = true;
    },
  };
  const getUserMedia = vi.fn(() => Promise.resolve(stream));
  const deps: HandDeps = {
    getUserMedia,
    createWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    makeVideo: () => video,
    grab: () => Promise.resolve({ close: vi.fn() } as unknown as ImageBitmap),
    now: () => clock,
    tier: () => 'high',
    onTierChange: (fn) => {
      tierFn = fn;
      return () => {
        tierFn = null;
      };
    },
    onHidden: (fn) => {
      hidden = fn;
      return () => {
        hidden = null;
      };
    },
    hidden: () => pageHidden,
    base: '/',
    ...over,
  };
  return {
    control: createHandControl(deps),
    track,
    video,
    workers,
    getUserMedia,
    hide: () => {
      pageHidden = true;
      hidden?.();
    },
    setPageHidden: (h: boolean) => {
      pageHidden = h;
    },
    hasHidden: () => hidden !== null,
    tier: (t: QualityTier) => tierFn?.(t),
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

/** A right hand with thumb and index tips together (a pinch) in the middle of the picture. */
function pinchingHand(): HandFrame {
  const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  const world = Array.from({ length: 21 }, (_, i) => ({ x: 0, y: -0.01 * i, z: 0 }));
  world[HAND.WRIST] = { x: 0, y: 0, z: 0 };
  world[HAND.MIDDLE_MCP] = { x: 0, y: -0.09, z: 0 };
  world[HAND.THUMB_TIP] = { x: 0.001, y: -0.1, z: 0 };
  world[HAND.INDEX_TIP] = { x: 0, y: -0.1, z: 0 };
  return { image: p, world, handedness: 'Right' };
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

async function startReady(s: ReturnType<typeof setup>): Promise<FakeWorker> {
  const p = s.control.start();
  await flush();
  const w = s.workers[0];
  if (!w) throw new Error('no worker');
  w.reply({ kind: 'ready' });
  await p;
  return w;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetHandRuntime();
  clearVirtualPointers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createHandControl', () => {
  it('starts the camera, the worker and the frame loop, then sends frames', async () => {
    const s = setup();
    const w = await startReady(s);
    expect(useHandStore.getState().status).toBe('on');
    expect(w.sent[0]).toEqual({ kind: 'init', base: '/', hands: 1, armEvery: 1 });
    await vi.advanceTimersByTimeAsync(1000 / 30 + 1);
    expect(w.frames()).toHaveLength(1);
    s.control.stop();
  });

  it('moves only the pointers it was started with, and clears them', async () => {
    const s = setup();
    const own = createVirtualPointers();
    const started = s.control.start(2, own);
    await flush();
    s.workers[0]?.reply({ kind: 'ready' });
    await started;
    await vi.advanceTimersByTimeAsync(1000 / 30 + 1);
    s.workers[0]?.reply({ kind: 'result', id: 1, hands: [pinchingHand()], pose: null });
    const sources = (pointers: VirtualPointers) => pointers.map((p) => p.getState().source);
    expect(sources(own)).toContain('hand');
    expect(sources(VIRTUAL_POINTERS)).toEqual([null, null]);
    s.control.stop();
    expect(sources(own)).toEqual([null, null]);
  });

  it('a slow answer is followed by the next picture at once, and no picture is sent twice', async () => {
    const s = setup();
    const w = await startReady(s);
    const pass = async (ms: number) => {
      for (let i = 0; i < ms; i += 4) {
        s.advance(4);
        await vi.advanceTimersByTimeAsync(4);
      }
    };
    const answer = () => {
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands: [], pose: null });
    };
    await pass(8);
    expect(w.frames()).toHaveLength(1);
    // 44 ms: over its 33 ms slot.
    await pass(44);
    answer();
    await pass(8);
    expect(w.frames()).toHaveLength(2);
    // The camera shows nothing new.
    Object.defineProperty(s.video, 'currentTime', { value: s.video.currentTime });
    answer();
    await pass(100);
    expect(w.frames()).toHaveLength(3);
    answer();
    await pass(100);
    expect(w.frames()).toHaveLength(3);
    s.control.stop();
  });

  it('sends a camera picture as it comes, never one left over, and one at a time', async () => {
    for (const [tier, latency, count] of [
      ['high', 8, 60],
      ['low', 8, 40],
      ['low', 28, 40],
      // Slower than the camera: the rest of the time the computer is reading.
      ['high', 48, 40],
    ] as const) {
      const s = setup({ tier: () => tier });
      let now = 0;
      // A camera of 30 pictures a second.
      Object.defineProperty(s.video, 'currentTime', {
        get: () => Math.floor(now / (1000 / 30) + 1e-9) / 30,
      });
      const started = s.control.start(2);
      await flush();
      const w = s.workers[0]!;
      w.reply({ kind: 'ready' });
      await started;
      const ages: number[] = [];
      let answerAt = Infinity;
      for (; now < 2000; now++) {
        if (now >= answerAt) {
          answerAt = Infinity;
          w.reply({ kind: 'result', id: w.frames().length, hands: [], pose: null });
        }
        const before = w.frames().length;
        s.advance(1);
        await vi.advanceTimersByTimeAsync(1);
        if (w.frames().length > before) {
          expect(w.frames()).toHaveLength(before + 1);
          expect(answerAt).toBe(Infinity);
          answerAt = now + latency;
          ages.push(now - s.video.currentTime * 1000);
        }
      }
      expect(Math.abs(ages.length - count)).toBeLessThanOrEqual(3);
      if (latency < 33) expect(Math.max(...ages.slice(2))).toBeLessThanOrEqual(6);
      s.control.stop();
      resetHandRuntime();
    }
  });

  it('turns a result into the virtual pointer and clears it when the hand leaves', async () => {
    const s = setup();
    const w = await startReady(s);
    const reply = async (hands: HandFrame[]) => {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(10);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
    };
    await reply([pinchingHand()]);
    // Its label may still be wrong: no hold in its first frame.
    expect(useVirtualPointer.getState()).toMatchObject({ source: 'hand', pressed: false });
    await reply([pinchingHand()]);
    expect(useVirtualPointer.getState()).toMatchObject({ source: 'hand', pressed: true });
    expect(useHandStore.getState().poses).toEqual(['pinch']);
    // Missed for a moment: it goes on holding.
    await reply([]);
    expect(useVirtualPointer.getState()).toMatchObject({ source: 'hand', pressed: true });
    s.advance(1000 * GRACE);
    await reply([]);
    expect(useVirtualPointer.getState().source).toBeNull();
    expect(useHandStore.getState().poses).toEqual([]);
    s.control.stop();
  });

  it('a tracker person change starts both hand slots with a fresh pointer identity', async () => {
    const s = setup();
    const own = createVirtualPointers();
    const frames: TapFrame[] = [];
    const off = s.control.tap((frame) => frames.push(frame));
    const started = s.control.start(2, own);
    await flush();
    s.workers[0]?.reply({ kind: 'ready' });
    await started;
    await vi.advanceTimersByTimeAsync(40);
    s.workers[0]?.reply({ kind: 'result', id: 1, hands: [pinchingHand()], pose: null });
    expect(own[0].getState().source).toBe('hand');

    await vi.advanceTimersByTimeAsync(40);
    s.workers[0]?.reply({
      kind: 'result',
      id: 2,
      hands: [],
      pose: null,
      personChanged: true,
    });
    expect(frames.at(-1)).toMatchObject({ newPerson: true, first: [false, false] });
    expect(own.map((pointer) => pointer.getState().source)).toEqual([null, null]);

    await vi.advanceTimersByTimeAsync(40);
    s.workers[0]?.reply({ kind: 'result', id: 3, hands: [pinchingHand()], pose: null });
    expect(frames.at(-1)).toMatchObject({ first: [true, false] });
    expect(frames.at(-1)).not.toHaveProperty('newPerson');
    off();
    s.control.stop();
  });

  it('two hands move two pointers, each keeps its own when the order swaps, and stop clears both', async () => {
    const s = setup();
    const p = s.control.start(2);
    await flush();
    const w = s.workers[0];
    if (!w) throw new Error('no worker');
    w.reply({ kind: 'ready' });
    await p;
    expect(w.sent[0]).toMatchObject({ kind: 'init', hands: 2, armEvery: 4 });
    const at = (x: number, pinched: boolean) =>
      makeSyntheticHand({ center: { x, y: 0.5 }, pinched });
    const reply = async (hands: HandFrame[]) => {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
    };
    await reply([at(0.3, true), at(0.7, false)]);
    await reply([at(0.7, false), at(0.3, true)]);
    expect(useVirtualPointer.getState()).toMatchObject({ source: 'hand', pressed: true });
    expect(useSecondPointer.getState()).toMatchObject({ source: 'hand', pressed: false });
    expect(useHandStore.getState().poses).toEqual(['pinch', 'open']);
    // The first hand leaves: the second one does not take over what it held.
    await reply([at(0.7, false)]);
    expect(useSecondPointer.getState()).toMatchObject({ source: 'hand', pressed: false });
    s.advance(1000 * GRACE);
    await reply([at(0.7, false)]);
    expect(useVirtualPointer.getState().source).toBeNull();
    expect(useSecondPointer.getState()).toMatchObject({ source: 'hand', pressed: false });
    s.control.stop();
    expect(useSecondPointer.getState().source).toBeNull();
  });

  it('hands that are hidden in turn each come back to their own pointer', async () => {
    const s = setup();
    const w = await startReady(s);
    const left = makeSyntheticHand({
      center: { x: 0.38, y: 0.5 },
      handedness: 'Left',
      pinched: true,
    });
    const right = makeSyntheticHand({ center: { x: 0.62, y: 0.5 }, pinched: true });
    const shown: number[][] = [];
    for (const hands of [[left, right], [left], [right], [right, left]]) {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
      shown.push(VIRTUAL_POINTERS.map((pointer) => pointer.getState().x));
    }
    const [first, , , last] = shown;
    expect(last?.[0]).toBeCloseTo(first?.[0] ?? 9, 1);
    expect(last?.[1]).toBeCloseTo(first?.[1] ?? 9, 1);
    // The picture is mirrored: the left hand, on the picture's left, points further right.
    const [a, b] = VIRTUAL_POINTERS.map((pointer) => pointer.getState().x);
    expect(a).toBeGreaterThan(b ?? 1);
    s.control.stop();
  });

  it('a hand that may be the other one takes no hold, so the right one inherits none', async () => {
    const s = setup();
    const w = await startReady(s);
    // Near by, but its joints do not go on from the first one's.
    const open = makeSyntheticHand({ center: { x: 0.4, y: 0.5 }, handedness: 'Left' });
    const pinching = makeSyntheticHand({ center: { x: 0.5, y: 0.5 }, pinched: true });
    const pressed: boolean[][] = [];
    for (const hands of [[open], [open], [pinching], [open, pinching], [open, pinching]]) {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
      pressed.push(VIRTUAL_POINTERS.map((pointer) => pointer.getState().pressed));
    }
    expect(pressed).toEqual([
      [false, false],
      [false, false],
      [false, false],
      [false, false],
      [false, true],
    ]);
    s.control.stop();
  });

  it('another hand at the place of one that held lets go before it takes hold', async () => {
    const s = setup();
    const w = await startReady(s);
    const fistAt = (x: number, handedness: 'Left' | 'Right') => {
      const hand = makeFistHand({ handedness });
      const wrist = hand.image[HAND.WRIST]?.x ?? 0;
      // The left hand is the mirror image of the right one.
      const side = handedness === 'Left' ? -1 : 1;
      return { ...hand, image: hand.image.map((p) => ({ ...p, x: x + side * (p.x - wrist) })) };
    };
    const held: number[] = [];
    for (const hand of [
      ...[0.4, 0.4, 0.4].map((x) => fistAt(x, 'Left')),
      ...[0.5, 0.5, 0.5, 0.5, 0.5].map((x) => fistAt(x, 'Right')),
    ]) {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands: [hand], pose: null });
      held.push(VIRTUAL_POINTERS.filter((pointer) => pointer.getState().pressed).length);
    }
    expect(held.slice(0, 3)).toEqual([0, 1, 1]);
    expect(held.slice(3)).toContain(0);
    expect(held.at(-1)).toBe(1);
    s.control.stop();
  });

  it('a hand that is missed for a moment says nothing new: no take may start from it', async () => {
    const s = setup();
    const w = await startReady(s);
    const reply = async (hands: HandFrame[]) => {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
    };
    await reply([pinchingHand()]);
    await reply([pinchingHand()]);
    const told = vi.fn();
    const off = useVirtualPointer.subscribe(told);
    await reply([]);
    await reply([]);
    expect(told).not.toHaveBeenCalled();
    expect(useVirtualPointer.getState().pressed).toBe(true);
    off();
    s.control.stop();
  });

  it('a hand that lets go is told first, so that the other can take hold in the same frame', async () => {
    const s = setup();
    const w = await startReady(s);
    const at = (x: number, pinched: boolean) =>
      makeSyntheticHand({ center: { x, y: 0.5 }, pinched });
    const order: string[] = [];
    const offs = VIRTUAL_POINTERS.map((pointer, i) =>
      pointer.subscribe((v, prev) => {
        if (v.pressed !== prev.pressed) order.push(`${i} ${v.pressed ? 'holds' : 'lets go'}`);
      }),
    );
    // The second hand opens as the first one closes.
    for (let frame = 0; frame < 9; frame++) {
      const a = frame >= 7;
      const b = frame < 2;
      await vi.advanceTimersByTimeAsync(45);
      s.advance(45);
      const id = w.frames().at(-1)?.id ?? 0;
      w.reply({ kind: 'result', id, hands: [at(0.3, a), at(0.7, b)], pose: null });
    }
    for (const off of offs) off();
    expect(order).toEqual(['1 holds', '1 lets go', '0 holds']);
    s.control.stop();
  });

  it('stop ends everything: tracks, video, worker, pointer, listeners', async () => {
    const s = setup();
    const w = await startReady(s);
    useVirtualPointer.getState().set({ source: 'hand', x: 0.5, y: 0.5, pressed: true });
    s.control.stop();
    expect(s.track.stopped).toBe(true);
    expect(s.video.stopped).toBe(true);
    expect(w.sent.at(-1)).toEqual({ kind: 'close' });
    w.reply({ kind: 'closed' });
    expect(w.terminated).toBe(true);
    expect(useVirtualPointer.getState()).toMatchObject({ source: null, pressed: false });
    expect(useHandStore.getState()).toMatchObject({ status: 'off', stream: null });
    expect(s.hasHidden()).toBe(false);
    const before = w.frames().length;
    await vi.advanceTimersByTimeAsync(500);
    expect(w.frames()).toHaveLength(before);
  });

  it('a worker that never answers close is ended anyway', async () => {
    const s = setup();
    const w = await startReady(s);
    s.control.stop();
    expect(w.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(w.terminated).toBe(true);
  });

  it('stops when the page is hidden', async () => {
    const s = setup();
    await startReady(s);
    s.hide();
    expect(useHandStore.getState().status).toBe('off');
    expect(s.track.stopped).toBe(true);
  });

  it('a page hidden during the model load never ends up with the camera on', async () => {
    const s = setup();
    const p = s.control.start();
    await flush();
    s.hide();
    s.workers[0]?.reply({ kind: 'ready' });
    await p;
    expect(useHandStore.getState().status).toBe('off');
    expect(s.track.stopped).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(s.workers[0]?.frames()).toHaveLength(0);
  });

  it('does not start on a page that is already hidden', async () => {
    const s = setup();
    s.setPageHidden(true);
    await s.control.start();
    expect(s.getUserMedia).not.toHaveBeenCalled();
    expect(useHandStore.getState().status).toBe('off');
  });

  it('a camera that goes away turns hand control off and says so', async () => {
    const s = setup();
    await startReady(s);
    useVirtualPointer.getState().set({ source: 'hand', x: 0.5, y: 0.5, pressed: true });
    s.track.end();
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'lost' });
    expect(useVirtualPointer.getState().pressed).toBe(false);
  });

  it('a muted camera track is treated as a lost camera', async () => {
    const s = setup();
    await startReady(s);
    s.track.fire('mute');
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'lost' });
  });

  it('a picture that stops changing turns the camera off and lets go', async () => {
    const s = setup();
    await startReady(s);
    s.video.frozen = true;
    useVirtualPointer.getState().set({ source: 'hand', x: 0.5, y: 0.5, pressed: true });
    for (let i = 0; i < 20 && useHandStore.getState().status === 'on'; i++) {
      s.advance(200);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'lost' });
    expect(useVirtualPointer.getState().pressed).toBe(false);
  });

  it('a camera slow to send its first frame is not taken for a lost one', async () => {
    const s = setup();
    s.video.readyState = 0;
    s.video.frozen = true;
    await startReady(s);
    for (let i = 0; i < 15; i++) {
      s.advance(200);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(useHandStore.getState().status).toBe('on');
    s.video.readyState = 4;
    s.video.frozen = false;
    s.advance(40);
    await vi.advanceTimersByTimeAsync(40);
    expect(useHandStore.getState().status).toBe('on');
    expect(s.workers[0]?.frames().length).toBeGreaterThan(0);
    s.control.stop();
  });

  it('a camera that never sends a first frame is given up on', async () => {
    const s = setup();
    s.video.readyState = 0;
    await startReady(s);
    for (let i = 0; i < 60 && useHandStore.getState().status === 'on'; i++) {
      s.advance(250);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'lost' });
    expect(s.track.stopped).toBe(true);
  });

  it('a worker that cannot be created releases the camera', async () => {
    const s = setup({
      createWorker: () => {
        throw new Error('no workers');
      },
    });
    await s.control.start();
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'failed' });
    expect(s.track.stopped).toBe(true);
  });

  it('frames that cannot be copied count as errors', async () => {
    const s = setup({ grab: () => Promise.reject(new Error('no frame')) });
    await startReady(s);
    for (let i = 0; i < 10; i++) {
      s.advance(40);
      await vi.advanceTimersByTimeAsync(40);
    }
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'failed' });
  });

  it('names a refused camera, a missing camera and no camera API', async () => {
    const denied = setup({
      getUserMedia: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
    });
    await denied.control.start();
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'denied' });

    const missing = setup({
      getUserMedia: () => Promise.reject(new DOMException('no', 'NotFoundError')),
    });
    await missing.control.start();
    expect(useHandStore.getState().error).toBe('noCamera');

    const none = setup({ getUserMedia: null });
    await none.control.start();
    expect(useHandStore.getState().error).toBe('unsupported');
  });

  it('a stop during the camera prompt releases the late stream and starts no worker', async () => {
    let resolve: (m: MediaStream) => void = () => undefined;
    const track = new FakeTrack();
    const s = setup({
      getUserMedia: () =>
        new Promise<MediaStream>((r) => {
          resolve = r;
        }),
    });
    const p = s.control.start();
    s.control.stop();
    resolve({ getTracks: () => [track] } as unknown as MediaStream);
    await p;
    expect(track.stopped).toBe(true);
    expect(s.workers).toHaveLength(0);
    expect(useHandStore.getState().status).toBe('off');
  });

  it('a tracker that fails to load turns the camera off with an error', async () => {
    const s = setup();
    const p = s.control.start();
    await flush();
    s.workers[0]?.reply({ kind: 'error', id: -1, message: 'wasm' });
    await p;
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'failed' });
    expect(s.track.stopped).toBe(true);
  });

  it('replaces a GPU-failed worker with one fresh CPU-only worker', async () => {
    const s = setup();
    const p = s.control.start();
    await flush();
    const gpu = s.workers[0];
    if (!gpu) throw new Error('no GPU worker');

    gpu.reply({ kind: 'error', id: -1, message: 'GPU setup failed', gpuFailed: true });
    await flush();

    expect(gpu.terminated).toBe(true);
    expect(s.workers).toHaveLength(2);
    const cpu = s.workers[1];
    if (!cpu) throw new Error('no CPU worker');
    expect(cpu.sent[0]).toEqual({
      kind: 'init',
      base: '/',
      hands: 1,
      armEvery: 1,
      cpuOnly: true,
    });
    cpu.reply({ kind: 'ready' });
    await p;
    expect(useHandStore.getState().status).toBe('on');
    s.control.stop();
  });

  it('does not retry a CPU-only worker failure', async () => {
    const s = setup();
    const p = s.control.start();
    await flush();
    s.workers[0]?.reply({ kind: 'error', id: -1, message: 'GPU setup failed', gpuFailed: true });
    await flush();
    s.workers[1]?.reply({ kind: 'error', id: -1, message: 'CPU setup failed' });
    await p;

    expect(s.workers).toHaveLength(2);
    expect(useHandStore.getState()).toMatchObject({ status: 'error', error: 'failed' });
    expect(s.track.stopped).toBe(true);
  });

  it('gives up after repeated frame errors', async () => {
    const s = setup();
    const w = await startReady(s);
    for (let i = 1; i <= 5; i++) w.reply({ kind: 'error', id: i, message: 'x' });
    expect(useHandStore.getState().error).toBe('failed');
  });

  it('tap gives each result with its capture time, and goes on after a stop and a new start', async () => {
    const s = setup();
    const seen: unknown[] = [];
    const off = s.control.tap((f) => seen.push(f));
    const w = await startReady(s);
    s.advance(40);
    await vi.advanceTimersByTimeAsync(40);
    s.advance(15);
    // A picture that changed after this frame was taken does not change the frame's shape.
    Object.assign(s.video, { videoWidth: 1280, videoHeight: 720 });
    const hand = pinchingHand();
    w.reply({ kind: 'result', id: 1, hands: [hand], pose: null });
    expect(seen).toEqual([
      {
        sentAt: 40,
        hand,
        hands: [hand],
        tracked: [{ hand, sure: false }, null],
        // The first pointer's first reading of this hand.
        first: [true, false],
        pose: null,
        boxes: [{ ...BOX, h: expect.closeTo(0.5, 9) as number }],
        slotBoxes: [{ ...BOX, h: expect.closeTo(0.5, 9) as number }, null],
        aspect: 640 / 480,
        latencyMs: 15,
      },
    ]);

    s.control.stop();
    const again = s.control.start();
    await flush();
    s.workers[1]?.reply({ kind: 'ready' });
    await again;
    await vi.advanceTimersByTimeAsync(40);
    s.workers[1]?.reply({ kind: 'result', id: 1, hands: [], pose: null });
    expect(seen).toHaveLength(2);
    off();
    await vi.advanceTimersByTimeAsync(40);
    s.workers[1]?.reply({ kind: 'result', id: 2, hands: [], pose: null });
    expect(seen).toHaveLength(2);
    s.control.stop();
  });

  it('with two hands each pointer has its own box, still while it holds', async () => {
    const s = setup();
    const w = await startReady(s);
    const at = (x: number, pinched: boolean) =>
      makeSyntheticHand({ center: { x, y: 0.5 }, pinched });
    const palmX = (hand: HandFrame) =>
      [HAND.WRIST, HAND.INDEX_MCP, HAND.MIDDLE_MCP, HAND.RING_MCP, HAND.PINKY_MCP].reduce<number>(
        (sum, joint) => sum + (hand.image[joint]?.x ?? 0) / 5,
        0,
      );
    let last: TapFrame | null = null;
    const off = s.control.tap((frame) => (last = frame));
    const reply = async (hands: HandFrame[]): Promise<TapFrame> => {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      w.reply({ kind: 'result', id: w.frames().at(-1)?.id ?? 0, hands, pose: null });
      if (!last) throw new Error('no frame');
      return last;
    };
    const [holding, open] = [at(0.4, true), at(0.65, false)];
    for (let i = 0; i < 4; i++) await reply([holding]);
    expect(VIRTUAL_POINTERS[0].getState().pressed).toBe(true);
    let frame = await reply([holding]);
    expect(frame.boxes).toHaveLength(1);
    expect((frame as TapFrame & { slotBoxes?: readonly unknown[] }).slotBoxes).toEqual([
      frame.boxes[0],
      null,
    ]);
    // MediaPipe gives them in the other order.
    for (let i = 0; i < 50; i++) frame = await reply([open, holding]);
    const [first, second] = frame.boxes;
    expect(first?.cx).toBe(0.5);
    expect(second?.cx).toBeCloseTo(0.6, 3);
    const { x, y } = VIRTUAL_POINTERS[1].getState();
    expect(x).toBeCloseTo(toCanvas({ x: palmX(open), y: 0.5 }, second ?? BOX).x, 3);
    expect(y).toBeGreaterThan(0);
    // Missed for a moment it still holds, so its box is still drawn.
    frame = await reply([open]);
    expect(frame.boxes).toHaveLength(2);
    expect(frame.boxes[0]).toEqual(first);
    expect((frame as TapFrame & { slotBoxes?: readonly unknown[] }).slotBoxes).toEqual([
      frame.boxes[0],
      frame.boxes[1],
    ]);
    off();
    s.control.stop();
  });

  it('a hand whose palm cannot be read is told as not seen', async () => {
    const s = setup();
    const w = await startReady(s);
    const tracked: boolean[] = [];
    const off = s.control.tap((frame) => tracked.push(frame.tracked[0] !== null));
    const hand = pinchingHand();
    const broken = {
      ...hand,
      image: hand.image.map((p, i) => (i === HAND.INDEX_MCP ? { ...p, x: NaN } : p)),
    };
    for (const each of [hand, hand, broken, hand]) {
      await vi.advanceTimersByTimeAsync(40);
      s.advance(40);
      const id = w.frames().at(-1)?.id ?? 0;
      w.reply({ kind: 'result', id, hands: [each], pose: null });
    }
    expect(tracked).toEqual([true, true, false, true]);
    off();
    s.control.stop();
  });

  it('marks slowed when frames come back late, and asks the same camera again', async () => {
    useHandStore.setState({ deviceId: 'cam-2' });
    const s = setup();
    const w = await startReady(s);
    expect(s.getUserMedia).toHaveBeenCalledWith({
      video: { deviceId: { exact: 'cam-2' } },
      audio: false,
    });
    for (let i = 0; i < 8; i++) {
      await vi.advanceTimersByTimeAsync(50);
      const id = w.frames().at(-1)?.id ?? 0;
      s.advance(100);
      w.reply({ kind: 'result', id, hands: [], pose: null });
    }
    expect(useHandStore.getState().slowed).toBe(true);
    s.tier('low');
    s.control.stop();
    useHandStore.setState({ deviceId: null });
  });
});
