import { createStore, type StoreApi } from 'zustand/vanilla';
import { MEDIAPIPE_VERSION, MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import { useHandStore } from '../handStore';
import { POSE, type TapFrame } from '../types';
import { buildPlan } from './plan';
import type { GestureLine, SessionHeader, TakeLine } from './schema';
import { recordTakeFrames } from './takeRecorder';

/** What the operator chooses before recording; the codes never say who the person is. */
export type SessionChoice = Pick<
  SessionHeader,
  'participant' | 'session' | 'lighting' | 'mainHand'
>;

/** The save route's answer; null = no answer (the dev server is gone). */
export type SaveAnswer = { status: number; nextN?: number } | null;
export type Post = (file: string, line: GestureLine) => Promise<SaveAnswer>;

export interface HandSource {
  start(): Promise<void>;
  stop(): void;
  tap(fn: (frame: TapFrame) => void): () => void;
}

export type Step = 'consent' | 'camera' | 'record' | 'done';
/** `conflict`: the file refuses this line and would refuse it again, so a retry cannot help. */
export type Phase = 'countdown' | 'running' | 'saving' | 'failed' | 'conflict' | 'paused';

export interface RecorderState {
  step: Step;
  phase: Phase;
  /** Position in the plan. */
  index: number;
  /** 3, 2, 1 before a take. */
  count: number;
  elapsedMs: number;
  /** The motion's "now" moment has come. */
  cue: boolean;
  /** The last take was dropped, not saved (camera off, pause, another picture shape). */
  abandoned: boolean;
  /** The last saved take can be recorded again. */
  canRedo: boolean;
  /** The header is being saved / was refused. */
  header: 'idle' | 'saving' | 'failed' | 'conflict';
  live: { hand: boolean; arm: boolean; hz: number; ready: boolean };
  saved: number;
  redone: number;
  skipped: number;
}

export const COUNTDOWN = 3;
const READY_MS = 2000;
const SHOULDER_VISIBILITY = 0.5;
const REFRESH_MS = 100;
/** A result for a frame taken just before the end arrives a little after it. */
const LATE_RESULT_MS = 250;

const START: RecorderState = {
  step: 'consent',
  phase: 'paused',
  index: 0,
  count: COUNTDOWN,
  elapsedMs: 0,
  cue: false,
  abandoned: false,
  canRedo: false,
  header: 'idle',
  live: { hand: false, arm: false, hz: 0, ready: false },
  saved: 0,
  redone: 0,
  skipped: 0,
};

const shouldersSeen = (frame: TapFrame): boolean =>
  [POSE.LEFT_SHOULDER, POSE.RIGHT_SHOULDER].every((i) => {
    const p = frame.pose?.image[i];
    return p !== undefined && (p.visibility ?? 1) >= SHOULDER_VISIBILITY;
  });

/**
 * One recording session of the dev page: camera check, then the plan's takes one after the other.
 * A take is posted only once it ran to its end with the camera on; anything else is dropped and
 * offered again. Nothing is kept outside memory.
 */
export function createRecorder({
  hand,
  post,
  plan = buildPlan(),
}: {
  hand: HandSource;
  post: Post;
  plan?: ReturnType<typeof buildPlan>;
}) {
  const store: StoreApi<RecorderState> = createStore(() => START);
  const set = (s: Partial<RecorderState>): void => {
    store.setState(s);
  };
  const get = store.getState;

  let file = '';
  let header: SessionHeader | null = null;
  let nextN = 1;
  /** The take that "record again" would discard. */
  let last: { index: number; n: number } | null = null;
  /** The line being saved and what follows once it is in the file. */
  let pending: { line: GestureLine; done: () => void } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let ticking: ReturnType<typeof setInterval> | null = null;
  let frames: TapFrame[] = [];
  /** `sentAt` of the last second's frames, for the rate shown. */
  let recent: number[] = [];
  let seenSince: number | null = null;
  let aspect: number | null = null;
  let t0: number | null = null;

  const clearTimers = (): void => {
    for (const id of timers) clearTimeout(id);
    timers = [];
  };
  const after = (ms: number, fn: () => void): void => {
    timers.push(setTimeout(fn, ms));
  };
  const cameraOn = (): boolean => useHandStore.getState().status === 'on';

  /** Counts down and records the current plan item, or ends the session after the last one. */
  const begin = (): void => {
    clearTimers();
    const item = plan[get().index];
    if (!item) {
      set({ step: 'done' });
      hand.stop();
      return;
    }
    frames = [];
    aspect = null;
    t0 = null;
    if (!cameraOn()) {
      set({ phase: 'paused' });
      return;
    }
    set({ phase: 'countdown', count: COUNTDOWN, elapsedMs: 0, cue: false });
    for (let i = 1; i < COUNTDOWN; i++) {
      after(i * 1000, () => {
        set({ count: COUNTDOWN - i });
      });
    }
    after(COUNTDOWN * 1000, () => {
      t0 = performance.now();
      set({ phase: 'running', abandoned: false });
      if (item.cueMs !== null) {
        after(item.cueMs, () => {
          set({ cue: true });
        });
      }
      after(item.durationMs + LATE_RESULT_MS, finish);
    });
  };

  /** Drops the take that is counting down or running; nothing of it was posted. */
  const abandon = (): void => {
    const { step, phase } = get();
    if (step !== 'record' || (phase !== 'countdown' && phase !== 'running')) return;
    clearTimers();
    frames = [];
    t0 = null;
    set({ phase: 'paused', abandoned: true, elapsedMs: 0, cue: false });
  };

  const finish = (): void => {
    const { index } = get();
    const item = plan[index];
    if (!item || t0 === null) return;
    let line: TakeLine;
    try {
      const n = nextN;
      const { hand: side, task, label, durationMs, cueMs } = item;
      const {
        frames: kept,
        hz,
        aspect: ratio,
        latencyMs,
      } = recordTakeFrames(frames, t0, durationMs);
      line = {
        kind: 'take',
        n,
        task,
        label,
        hand: side,
        durationMs,
        cueMs,
        hz,
        aspect: ratio,
        latencyMs,
        frames: kept,
      };
    } catch {
      // No frame at all, or a broken one: the same take again.
      abandon();
      return;
    }
    frames = [];
    t0 = null;
    save(line, () => {
      last = { index, n: line.n };
      nextN = line.n + 1;
      set({ saved: get().saved + 1, index: index + 1, canRedo: true });
      begin();
    });
  };

  const send = async (): Promise<void> => {
    const job = pending;
    if (!job) return;
    set({ phase: 'saving' });
    const answer = await post(file, job.line);
    if (pending !== job) return;
    if (answer && answer.status >= 200 && answer.status < 300) {
      pending = null;
      job.done();
      return;
    }
    set({ phase: answer && answer.status >= 400 && answer.status < 500 ? 'conflict' : 'failed' });
  };
  const save = (line: GestureLine, done: () => void): void => {
    clearTimers();
    pending = { line, done };
    void send();
  };

  const onFrame = (frame: TapFrame): void => {
    recent.push(frame.sentAt);
    const armSeen = shouldersSeen(frame);
    const handSeen = frame.hand !== null;
    if (!armSeen || !handSeen) seenSince = null;
    else seenSince ??= frame.sentAt;
    const { live, step, phase } = get();
    const ready = seenSince !== null && frame.sentAt - seenSince >= READY_MS;
    if (live.hand !== handSeen || live.arm !== armSeen || live.ready !== ready) {
      set({ live: { ...live, hand: handSeen, arm: armSeen, ready } });
    }
    if (step !== 'record' || (phase !== 'countdown' && phase !== 'running')) return;
    aspect ??= frame.aspect;
    if (frame.aspect !== aspect) {
      abandon();
      return;
    }
    if (phase === 'running') frames.push(frame);
  };

  const refresh = (): void => {
    const now = performance.now();
    recent = recent.filter((t) => t > now - 1000);
    const { live, phase } = get();
    if (live.hz !== recent.length) set({ live: { ...live, hz: recent.length } });
    if (phase === 'running' && t0 !== null) set({ elapsedMs: now - t0 });
  };

  return {
    store,
    plan,
    /** Starts listening; the returned function stops listening, the timers and the camera. */
    attach: (): (() => void) => {
      const offTap = hand.tap(onFrame);
      const offStatus = useHandStore.subscribe((s) => {
        if (s.status === 'on') return;
        seenSince = null;
        recent = [];
        set({ live: START.live });
        abandon();
      });
      ticking = setInterval(refresh, REFRESH_MS);
      return () => {
        offTap();
        offStatus();
        if (ticking !== null) clearInterval(ticking);
        abandon();
        hand.stop();
      };
    },
    /** The consent box is ticked and the codes are chosen: on to the camera. */
    open: (choice: SessionChoice): void => {
      file = `${choice.participant}/S${String(choice.session)}`;
      header = {
        kind: 'session',
        format: 'simlab-gestures',
        version: 1,
        protocol: 1,
        ...choice,
        mediapipe: MEDIAPIPE_VERSION,
        poseLabels: [...POSE_LABELS],
        motionLabels: [...MOTION_LABELS],
        consent: true,
      };
      set({ step: 'camera', header: 'idle' });
      void hand.start();
    },
    back: (): void => {
      hand.stop();
      set({ step: 'consent', header: 'idle' });
    },
    /** The camera sees the hand and both shoulders: save the header, then record. */
    record: async (): Promise<void> => {
      if (!header || get().header === 'saving') return;
      set({ header: 'saving' });
      const answer = await post(file, header);
      if (get().step !== 'camera') return;
      if (!answer || answer.nextN === undefined) {
        const refused = answer && answer.status >= 400 && answer.status < 500;
        set({ header: refused ? 'conflict' : 'failed' });
        return;
      }
      nextN = answer.nextN;
      set({ step: 'record', header: 'idle' });
      begin();
    },
    pause: abandon,
    resume: (): void => {
      if (get().phase === 'paused') begin();
    },
    retry: (): void => {
      if (get().phase === 'failed') void send();
    },
    /** Leaves the current take out (also one whose save failed: its number is not used again). */
    skip: (): void => {
      const { phase, index, skipped } = get();
      if (phase === 'saving') return;
      const unsaved = pending?.line;
      pending = null;
      if (unsaved?.kind === 'take') nextN = unsaved.n + 1;
      // Skipping a failed discard keeps the earlier take as it was saved.
      if (unsaved?.kind === 'discard') {
        set({ canRedo: false });
        begin();
        return;
      }
      last = null;
      set({ index: index + 1, skipped: skipped + 1, canRedo: false, abandoned: false });
      begin();
    },
    /** Discards the last saved take and records that item again under a new number. */
    redo: (): void => {
      const { phase } = get();
      if (!last || phase === 'saving' || phase === 'failed' || phase === 'conflict') return;
      const { index, n } = last;
      save({ kind: 'discard', n }, () => {
        last = null;
        set({ index, redone: get().redone + 1, saved: get().saved - 1, canRedo: false });
        begin();
      });
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
