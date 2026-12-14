import { useVirtualPointer } from '@/app/sim/virtualPointer';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import { type HandError, resetHandRuntime, useHandStore } from './handStore';
import { BOX_SCALE } from './mapping';
import { createHandPointer } from './pointer';
import type { TrackerIn, TrackerOut } from './protocol';
import { createRate } from './rate';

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
  onHidden: (fn: () => void) => () => void;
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
  stop(): void;
}

/** Errors in a row before the tracker gives up and turns the camera off. */
const MAX_FRAME_ERRORS = 5;
/** How long `close` may take before the worker is ended anyway. */
const CLOSE_WAIT_MS = 300;
const HAVE_CURRENT_DATA = 2;

function errorOf(e: unknown): HandError {
  const name = e instanceof Error || e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noCamera';
  return 'failed';
}

/**
 * Hand control by camera: starts only from `start()` (a button press), stops on `stop()`, on a
 * hidden page, on a fault, and wherever the caller stops it (leaving the lesson). Frames are read
 * in the worker and dropped; the page keeps only the pointer it sends to `useVirtualPointer`.
 */
export function createHandControl(deps: HandDeps): {
  start(): Promise<void>;
  stop(error?: HandError): void;
} {
  /** Bumped by every stop: an older start that resumes after an await gives up. */
  let run = 0;
  let worker: TrackerPort | null = null;
  let video: VideoSource | null = null;
  let stream: MediaStream | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let offs: (() => void)[] = [];

  const stop = (error?: HandError): void => {
    run++;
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
    useVirtualPointer.getState().clear();
    resetHandRuntime();
    if (error) useHandStore.setState({ status: 'error', error });
  };

  const start = async (): Promise<void> => {
    const { status } = useHandStore.getState();
    if (status === 'starting' || status === 'on') return;
    if (!deps.getUserMedia) {
      useHandStore.setState({ status: 'error', error: 'unsupported' });
      return;
    }
    const mine = ++run;
    useHandStore.setState({ status: 'starting', error: null });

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

    const port = deps.createWorker();
    worker = port;
    const ready = new Promise<boolean>((resolve) => {
      port.onmessage = (e) => {
        if (e.data.kind === 'ready') resolve(true);
        if (e.data.kind === 'error' && e.data.id === -1) resolve(false);
      };
      port.onerror = (e) => {
        e.preventDefault();
        resolve(false);
      };
    });
    port.postMessage({ kind: 'init', base: deps.base });
    const ok = await ready;
    if (mine !== run) return;
    if (!ok) {
      stop('failed');
      return;
    }

    const v = deps.makeVideo(media);
    video = v;
    const rate = createRate(deps.tier());
    const makePointer = () =>
      createHandPointer({ scale: BOX_SCALE / useHandStore.getState().sensitivity });
    let pointer = makePointer();
    let busy = false;
    let sentAt = 0;
    let frameId = 0;
    let errors = 0;

    const schedule = (): void => {
      if (mine !== run) return;
      timer = setTimeout(tick, 1000 / rate.hz());
    };

    const tick = (): void => {
      timer = null;
      if (mine !== run) return;
      if (busy || v.readyState < HAVE_CURRENT_DATA) {
        schedule();
        return;
      }
      busy = true;
      sentAt = deps.now();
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
        },
      );
      schedule();
    };

    port.onmessage = (e) => {
      if (mine !== run) return;
      const msg = e.data;
      if (msg.kind === 'error' && msg.id > 0) {
        busy = false;
        if (++errors >= MAX_FRAME_ERRORS) stop('failed');
        return;
      }
      if (msg.kind !== 'result') return;
      busy = false;
      errors = 0;
      const now = deps.now();
      rate.record(now - sentAt);
      const aspect = v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 4 / 3;
      const out = pointer.update(msg.hand, msg.pose, now / 1000, aspect);
      if (out.pointer) {
        useVirtualPointer.getState().set({ source: 'hand', ...out.pointer });
      } else {
        useVirtualPointer.getState().clear();
      }
      const s = useHandStore.getState();
      const seen = out.pointer !== null;
      if (s.seen !== seen || s.pose !== out.pose || s.slowed !== rate.slowed()) {
        useHandStore.setState({ seen, pose: out.pose, slowed: rate.slowed() });
      }
    };
    port.onerror = (e) => {
      e.preventDefault();
      if (mine === run) stop('failed');
    };

    offs.push(
      deps.onHidden(() => {
        stop();
      }),
      deps.onTierChange((tier) => {
        rate.setTier(tier);
      }),
      useHandStore.subscribe((s, prev) => {
        if (s.sensitivity !== prev.sensitivity) pointer = makePointer();
      }),
    );
    useHandStore.setState({ status: 'on', stream: media });
    schedule();
  };

  return { start, stop };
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
      return () => {
        document.removeEventListener('visibilitychange', h);
      };
    },
    base: import.meta.env.BASE_URL,
  };
}

let instance: ReturnType<typeof createHandControl> | null = null;

/** The app's one hand controller (made on first use). */
export function handControl(): ReturnType<typeof createHandControl> {
  instance ??= createHandControl(browserDeps());
  return instance;
}
