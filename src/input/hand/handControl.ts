import { isTauri } from '@tauri-apps/api/core';
import {
  clearVirtualPointers,
  VIRTUAL_POINTERS,
  type VirtualPointers,
} from '@/app/sim/virtualPointer';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import { createHandMatcher, type HandCount } from './hands';
import { type HandError, resetHandRuntime, useHandStore } from './handStore';
import { createReachBox, type ReachBox } from './mapping';
import { createHandPointer } from './pointer';
import type { TrackerIn, TrackerOut } from './protocol';
import { createRate } from './rate';
import type { HandPose, TapFrame } from './types';

/** What the controller needs from the browser; tests pass fakes. */
export interface HandDeps {
  getUserMedia: ((c: MediaStreamConstraints) => Promise<MediaStream>) | null;
  createWorker: () => TrackerPort;
  /** A video element playing the stream (never attached to the page by the controller). */
  makeVideo: (stream: MediaStream) => VideoSource;
  /** Copies the current video frame; the worker closes it. */
  grab: (video: VideoSource) => Promise<ImageBitmap>;
  now: () => number;
  tier: () => QualityTier;
  onTierChange: (fn: (tier: QualityTier) => void) => () => void;
  /** Calls `fn` when the page is hidden or the window minimised; returns the unsubscribe. */
  onHidden: (fn: () => void) => () => void;
  /** The page is hidden right now. */
  hidden: () => boolean;
  /** Where public/ is served (Vite BASE_URL). */
  base: string;
}

export interface TrackerPort {
  postMessage(msg: TrackerIn, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<TrackerOut>) => void) | null;
  onerror: ((e: Event) => void) | null;
}

export interface VideoSource {
  readonly videoWidth: number;
  readonly videoHeight: number;
  readonly readyState: number;
  /** Seconds of video played; it stops moving when the camera stops sending frames. */
  readonly currentTime: number;
  stop(): void;
}

/** A picture that has not changed for this long means the camera stopped sending frames. */
export const STALE_MS = 1500;
/** A camera that has not sent its first frame by then is treated as lost. */
export const FIRST_FRAME_MS = 10_000;
/** Errors in a row before the tracker gives up and turns the camera off. */
const MAX_FRAME_ERRORS = 5;
/** How long `close` may take before the worker is ended anyway. */
const CLOSE_WAIT_MS = 300;
const HAVE_CURRENT_DATA = 2;
/** How often to look for a new camera picture while one is due. */
const LOOK_MS = 4;
/** How often to look at the camera while a frame is being read (its answer looks at once). */
const BUSY_LOOK_MS = 100;
/** The lessons read the arm less often than the hands: it only places the box of reach. */
const ARM_EVERY = 4;

function errorOf(e: unknown): HandError {
  const name = e instanceof Error || e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera';
  return 'failed';
}

/**
 * Hand control by camera: starts only from `start()` (a button press), stops on `stop()`, on a
 * hidden page, on a fault, and wherever the caller stops it (leaving the lesson). Frames are read
 * in the worker and dropped; the page keeps only the pointers it sends to `VIRTUAL_POINTERS` (or to
 * the caller's own), one per hand.
 */
export function createHandControl(deps: HandDeps): {
  /**
   * `hands`: how many to look for. The recording page keeps one; the lessons use both. `pointers`:
   * whom the hands move; SimLab 3D has its own, or a lesson behind it would move too.
   */
  start(hands?: HandCount, pointers?: VirtualPointers): Promise<void>;
  stop(error?: HandError): void;
  /**
   * Reads every result (the dev recording page). It starts nothing, and a stop does not end it:
   * the same listener goes on after the next start, until its own unsubscribe.
   */
  tap(fn: (frame: TapFrame) => void): () => void;
} {
  /** Bumped by every stop: an older start that resumes after an await gives up. */
  let run = 0;
  let worker: TrackerPort | null = null;
  let video: VideoSource | null = null;
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let offs: (() => void)[] = [];
  /** Ends a start that waits for the worker's `ready`: stop() takes over the worker's messages. */
  let cancelReady: (() => void) | null = null;
  const taps = new Set<(frame: TapFrame) => void>();
  let moved = VIRTUAL_POINTERS;

  const stop = (error?: HandError): void => {
    run++;
    cancelReady?.();
    cancelReady = null;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    for (const off of offs) off();
    offs = [];
    const w = worker;
    worker = null;
    if (w) {
      const end = setTimeout(() => {
        w.terminate();
      }, CLOSE_WAIT_MS);
      w.onmessage = (e) => {
        if (e.data.kind !== 'closed') return;
        clearTimeout(end);
        w.terminate();
      };
      w.onerror = null;
      try {
        w.postMessage({ kind: 'close' });
      } catch {
        clearTimeout(end);
        w.terminate();
      }
    }
    video?.stop();
    video = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    clearVirtualPointers(moved);
    resetHandRuntime();
    if (error) useHandStore.setState({ status: 'error', error });
  };

  const start = async (hands: HandCount = 1, virtuals = VIRTUAL_POINTERS): Promise<void> => {
    const { status } = useHandStore.getState();
    if (status === 'starting' || status === 'on') return;
    if (!deps.getUserMedia) {
      useHandStore.setState({ status: 'error', error: 'unsupported' });
      return;
    }
    const mine = ++run;
    moved = virtuals;
    useHandStore.setState({ status: 'starting', error: null });
    // Watched from the first moment: a window hidden during the camera prompt or the model load
    // must not end up with the camera on.
    offs.push(
      deps.onHidden(() => {
        stop();
      }),
    );
    if (deps.hidden()) {
      stop();
      return;
    }

    const { deviceId } = useHandStore.getState();
    let media: MediaStream;
    try {
      media = await deps.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
        audio: false,
      });
    } catch (e) {
      if (mine === run) stop(errorOf(e));
      return;
    }
    if (mine !== run) {
      for (const track of media.getTracks()) track.stop();
      return;
    }
    stream = media;
    // A camera unplugged, switched off in Windows or taken by another app ends or mutes its
    // track: say so and let go, rather than tracking a frozen picture (a held body would stay
    // held). Fail closed: a mute is treated like an end.
    const lost = (): void => {
      if (mine === run) stop('lost');
    };
    const tracks = media.getTracks();
    for (const track of tracks) {
      track.addEventListener('ended', lost);
      track.addEventListener('mute', lost);
    }
    offs.push(() => {
      for (const track of tracks) {
        track.removeEventListener('ended', lost);
        track.removeEventListener('mute', lost);
      }
    });
    if (tracks.some((track) => track.readyState === 'ended' || track.muted)) {
      lost();
      return;
    }

    let port: TrackerPort;
    try {
      port = deps.createWorker();
    } catch {
      stop('failed');
      return;
    }
    worker = port;
    const ready = new Promise<boolean>((resolve) => {
      cancelReady = () => {
        resolve(false);
      };
      port.onmessage = (e) => {
        if (e.data.kind === 'ready') resolve(true);
        if (e.data.kind === 'error' && e.data.id === -1) resolve(false);
      };
      port.onerror = (e) => {
        e.preventDefault();
        resolve(false);
      };
    });
    try {
      // The recording page (one hand) keeps the arm of every frame.
      port.postMessage({
        kind: 'init',
        base: deps.base,
        hands,
        armEvery: hands === 1 ? 1 : ARM_EVERY,
      });
    } catch {
      stop('failed');
      return;
    }
    // Not cleared here: a newer start may own it already; a resolved promise ignores a 2nd call.
    const ok = await ready;
    if (mine !== run) return;
    if (!ok) {
      stop('failed');
      return;
    }

    let v: VideoSource;
    try {
      v = deps.makeVideo(media);
    } catch {
      stop('failed');
      return;
    }
    video = v;
    let lastTime = v.currentTime;
    let lastChange = deps.now();
    const firstFrameBy = lastChange + FIRST_FRAME_MS;
    const rate = createRate(deps.tier(), hands === 1);
    const pointers = [createHandPointer(), createHandPointer()] as const;
    const reach = createReachBox();
    let match = createHandMatcher();
    let busy = false;
    let sentAt = 0;
    /** The video time of the last picture sent, and when the next one may go. */
    let sentTime = -1;
    let dueAt = 0;
    let aspect = 4 / 3;
    let frameId = 0;
    let errors = 0;

    const schedule = (): void => {
      if (mine !== run) return;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(tick, busy ? BUSY_LOOK_MS : Math.max(LOOK_MS, dueAt - deps.now()));
    };

    const tick = (): void => {
      timer = null;
      if (mine !== run) return;
      const now = deps.now();
      // The frozen-picture clock starts with the first frame: a camera may be slow to deliver it.
      if (v.readyState < HAVE_CURRENT_DATA) {
        if (now > firstFrameBy) {
          stop('lost');
          return;
        }
        lastChange = now;
        schedule();
        return;
      }
      if (v.currentTime !== lastTime) {
        lastTime = v.currentTime;
        lastChange = now;
      } else if (now - lastChange > STALE_MS) {
        stop('lost');
        return;
      }
      // The same picture again would tell nothing new: wait for the next one, then send it at once.
      if (busy || now < dueAt - LOOK_MS || v.currentTime === sentTime) {
        schedule();
        return;
      }
      busy = true;
      sentAt = now;
      sentTime = v.currentTime;
      // A late picture may be made up for, by half a slot at most.
      const slot = 1000 / rate.hz();
      dueAt = Math.max(dueAt, now - slot / 2) + slot;
      // With the frame, not its answer: the camera may change its picture in between.
      aspect = v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 4 / 3;
      const id = ++frameId;
      deps.grab(v).then(
        (bitmap) => {
          if (mine !== run) {
            bitmap.close();
            return;
          }
          port.postMessage({ kind: 'frame', id, bitmap, t: sentAt }, [bitmap]);
        },
        () => {
          busy = false;
          sentTime = -1;
          schedule();
          if (mine === run && ++errors >= MAX_FRAME_ERRORS) stop('failed');
        },
      );
      schedule();
    };

    port.onmessage = (e) => {
      if (mine !== run) return;
      const msg = e.data;
      if (msg.kind === 'error' && msg.id > 0) {
        busy = false;
        schedule();
        if (++errors >= MAX_FRAME_ERRORS) stop('failed');
        return;
      }
      if (msg.kind !== 'result') return;
      busy = false;
      schedule();
      errors = 0;
      const now = deps.now();
      rate.record(now - sentAt);
      if (msg.personChanged) {
        match = createHandMatcher();
        pointers.forEach((pointer) => {
          pointer.reset();
        });
      }
      const assigned = match(msg.hands, aspect, (i) => {
        pointers[i].reset();
      });
      const t = sentAt / 1000;
      const boxes = reach.update(msg.pose, t, aspect, {
        hands: [assigned[0]?.hand ?? null, assigned[1]?.hand ?? null],
        holds: [virtuals[0].getState().pressed, virtuals[1].getState().pressed],
        sensitivity: useHandStore.getState().sensitivity,
      });
      const update = (i: 0 | 1) => {
        const { hand, sure } = assigned[i] ?? { hand: null, sure: true };
        return pointers[i].update(hand, boxes[i], t, sure, (now - sentAt) / 1000);
      };
      const outs = [update(0), update(1)] as const;
      // A hand that lets go comes before one that takes hold, or the taker would find it busy.
      for (const i of outs[0].pointer?.pressed ? ([1, 0] as const) : ([0, 1] as const)) {
        const virtual = virtuals[i].getState();
        const { pointer, kept } = outs[i];
        // Told again, the place of a hand that is not seen could take what moves under it.
        if (kept) continue;
        if (pointer) virtual.set({ source: 'hand', ...pointer });
        else if (virtual.source) virtual.clear();
      }
      const poses: HandPose[] = outs.flatMap((out) => (out.pointer ? [out.pose] : []));
      const s = useHandStore.getState();
      if (s.poses.join() !== poses.join() || s.slowed !== rate.slowed()) {
        useHandStore.setState({ poses, slowed: rate.slowed() });
      }
      // A hand whose palm cannot be read counts as not seen.
      const tracked = (i: 0 | 1) => (outs[i].kept ? null : (assigned[i] ?? null));
      const slotBoxes: readonly [ReachBox | null, ReachBox | null] = [
        virtuals[0].getState().source === 'hand' ? boxes[0] : null,
        virtuals[1].getState().source === 'hand' ? boxes[1] : null,
      ];
      const used = slotBoxes.filter((box): box is ReachBox => box !== null);
      // Last: a listener may stop the camera.
      const frame: TapFrame = {
        sentAt,
        hand: msg.hands[0] ?? null,
        hands: msg.hands,
        tracked: [tracked(0), tracked(1)],
        first: [outs[0].first === true, outs[1].first === true],
        ...(msg.personChanged ? { newPerson: true } : {}),
        pose: msg.pose,
        boxes: used.length > 0 ? used : [boxes[0]],
        slotBoxes,
        aspect,
        latencyMs: now - sentAt,
      };
      for (const fn of [...taps]) fn(frame);
    };
    port.onerror = (e) => {
      e.preventDefault();
      if (mine === run) stop('failed');
    };

    offs.push(
      deps.onTierChange((tier) => {
        rate.setTier(tier);
      }),
    );
    useHandStore.setState({ status: 'on', stream: media });
    schedule();
  };

  const tap = (fn: (frame: TapFrame) => void): (() => void) => {
    taps.add(fn);
    return () => {
      taps.delete(fn);
    };
  };

  return { start, stop, tap };
}

function browserDeps(): HandDeps {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  return {
    getUserMedia: typeof md?.getUserMedia === 'function' ? (c) => md.getUserMedia(c) : null,
    createWorker: () =>
      new Worker(new URL('./tracker.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as TrackerPort,
    makeVideo: (stream) => {
      const el = document.createElement('video');
      el.muted = true;
      el.playsInline = true;
      el.srcObject = stream;
      void el.play().catch(() => undefined);
      return {
        get videoWidth() {
          return el.videoWidth;
        },
        get videoHeight() {
          return el.videoHeight;
        },
        get readyState() {
          return el.readyState;
        },
        get currentTime() {
          return el.currentTime;
        },
        stop: () => {
          el.pause();
          el.srcObject = null;
        },
        el,
      } as VideoSource & { el: HTMLVideoElement };
    },
    grab: (v) => createImageBitmap((v as VideoSource & { el: HTMLVideoElement }).el),
    now: () => performance.now(),
    tier: () => effectiveTier(usePerfStore.getState()),
    onTierChange: (fn) =>
      usePerfStore.subscribe((s, prev) => {
        const next = effectiveTier(s);
        if (next !== effectiveTier(prev)) fn(next);
      }),
    onHidden: (fn) => {
      const h = () => {
        if (document.visibilityState === 'hidden') fn();
      };
      document.addEventListener('visibilitychange', h);
      // WebView2 in Tauri does not report a minimised window as hidden: ask the window itself.
      let unlisten: (() => void) | null = null;
      let gone = false;
      if (isTauri()) {
        import('@tauri-apps/api/window')
          .then(({ getCurrentWindow }) => {
            const win = getCurrentWindow();
            return win.onResized(() => {
              win.isMinimized().then(
                (minimised) => {
                  if (minimised) fn();
                },
                () => undefined,
              );
            });
          })
          .then(
            (un) => {
              if (gone) {
                un();
                return;
              }
              unlisten = un;
              // Minimised before the listener existed: no resize event will come.
              import('@tauri-apps/api/window')
                .then(({ getCurrentWindow }) => getCurrentWindow().isMinimized())
                .then(
                  (minimised) => {
                    if (minimised && !gone) fn();
                  },
                  () => undefined,
                );
            },
            () => undefined,
          );
      }
      return () => {
        gone = true;
        document.removeEventListener('visibilitychange', h);
        unlisten?.();
      };
    },
    hidden: () => document.visibilityState === 'hidden',
    base: import.meta.env.BASE_URL,
  };
}

let instance: ReturnType<typeof createHandControl> | null = null;

/** The app's one hand controller (made on first use). */
export function handControl(): ReturnType<typeof createHandControl> {
  instance ??= createHandControl(browserDeps());
  return instance;
}
