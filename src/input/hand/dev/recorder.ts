import { createStore, type StoreApi } from 'zustand/vanilla';
import { MEDIAPIPE_VERSION, MOTION_LABELS, POSE_LABELS } from '../gestureProtocol';
import { useHandStore } from '../handStore';
import { POSE, type TapFrame } from '../types';
import { buildPlan, remainingPlan, type PlanItem } from './plan';
import type { GestureLine, SessionHeader, TakeLine } from './schema';
import { recordTakeFrames } from './takeRecorder';

/** What the operator chooses before recording; the codes never say who the person is. */
export type SessionChoice = Pick<
  SessionHeader,
  'participant' | 'session' | 'lighting' | 'mainHand'
>;

/** `raw` trains and scores the classifier; `pilot` is the trial, deleted after its checks. */
export type Place = 'raw' | 'pilot';

/**
 * The save route's answer; null = no answer (the dev server is gone). For a header: the next free
 * take number and the items the file already has.
 */
export type SaveAnswer = { status: number; nextN?: number; done?: string[] } | null;
export type Post = (file: string, line: GestureLine) => Promise<SaveAnswer>;

export interface HandSource {
  start(): Promise<void>;
  stop(): void;
  tap(fn: (frame: TapFrame) => void): () => void;
}

export type Step = 'consent' | 'camera' | 'record' | 'done';
/**
 * `conflict`: the file refuses this line and would refuse it again, so a retry cannot help.
 * `changed`: the file is no longer the one this page opened (a second window, perhaps with another
 * person, or a deletion): nothing more is added to it until the page is loaded again.
 */
export type Phase =
  'countdown' | 'running' | 'saving' | 'failed' | 'conflict' | 'changed' | 'paused';

export interface RecorderState {
  step: Step;
  /** Whose session is open, shown on every step: a wrong code mixes two people. */
  open: { place: Place; participant: string; session: number } | null;
  /** Takes the file already had; the first countdown then waits for "go on". 0 = a new file. */
  resumed: number;
  phase: Phase;
  /** What is still to record in this session. */
  plan: PlanItem[];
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
/**
 * A frame taken just before the end is answered a little after it. The take ends with the first
 * frame taken after the end (answers come in order), or after this long without one.
 */
const LATE_RESULT_MS = 1000;
/** A cue shown later than this (a stalled page) is not the cue the file would claim. */
const CUE_TOLERANCE_MS = 150;

const START: RecorderState = {
  step: 'consent',
  open: null,
  resumed: 0,
  phase: 'paused',
  plan: [],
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
  plan?: PlanItem[];
}) {
  const store: StoreApi<RecorderState> = createStore(() => ({ ...START, plan }));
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
  /** The session was paused when "record again" was pressed. */
  let redoPaused = false;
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
    frames = [];
    aspect = null;
    t0 = null;
    const item = get().plan[get().index];
    if (!item) {
      set({ step: 'done', phase: 'paused' });
      hand.stop();
      return;
    }
    if (!cameraOn()) {
      set({ phase: 'paused' });
      return;
    }
    set({ phase: 'countdown', count: COUNTDOWN, elapsedMs: 0, cue: false, resumed: 0 });
    for (let i = 1; i < COUNTDOWN; i++) {
      after(i * 1000, () => {
        set({ count: COUNTDOWN - i });
      });
    }
    after(COUNTDOWN * 1000, () => {
      t0 = performance.now();
      set({ phase: 'running', abandoned: false });
      if (item.cueMs !== null) {
        const { cueMs } = item;
        after(cueMs, () => {
          if (t0 === null || performance.now() - t0 > cueMs + CUE_TOLERANCE_MS) abandon();
          else set({ cue: true });
        });
      }
      after(item.durationMs + LATE_RESULT_MS, finish);
    });
  };

  /** The next take, or the end. A paused session stays paused: only "go on" starts a countdown. */
  const proceed = (paused: boolean): void => {
    const { index, plan: items } = get();
    if (paused && index < items.length) set({ phase: 'paused', elapsedMs: 0, cue: false });
    else begin();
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
    const item = get().plan[index];
    if (!item || t0 === null) return;
    // A stalled page can deliver the last frame before the cue's own timer.
    if (item.cueMs !== null && !get().cue) {
      abandon();
      return;
    }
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
    if (answer?.status === 409) set({ phase: 'changed' });
    else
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
    if (t0 !== null && frame.sentAt >= t0 + (get().plan[get().index]?.durationMs ?? 0)) {
      finish();
      return;
    }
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
        // An answer still on its way must not start or stop anything later.
        pending = null;
        header = null;
        abandon();
        hand.stop();
      };
    },
    /** The consent box is ticked and the codes are chosen: on to the camera. */
    open: (choice: SessionChoice, place: Place): void => {
      file = `${place}/${choice.participant}/S${String(choice.session)}`;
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
      const { participant, session } = choice;
      set({ step: 'camera', header: 'idle', open: { place, participant, session } });
      void hand.start();
    },
    back: (): void => {
      header = null;
      hand.stop();
      set({ step: 'consent', header: 'idle', open: null });
    },
    /** The camera sees the hand and both shoulders: save the header, then record. */
    record: async (): Promise<void> => {
      const mine = header;
      if (!mine || get().header === 'saving') return;
      set({ header: 'saving' });
      const answer = await post(file, mine);
      // Back was pressed meanwhile, perhaps for another person: this answer is not theirs.
      if (header !== mine) return;
      if (!answer || answer.nextN === undefined) {
        const refused = answer && answer.status >= 400 && answer.status < 500;
        set({ header: refused ? 'conflict' : 'failed' });
        return;
      }
      nextN = answer.nextN;
      const left = remainingPlan(plan, answer.done ?? []);
      set({ step: 'record', header: 'idle', plan: left, saved: plan.length - left.length });
      // Every take counts here, also the discarded ones: their coordinates are in the file.
      if (nextN > 1 && left.length > 0) set({ phase: 'paused', resumed: nextN - 1 });
      else begin();
    },
    pause: abandon,
    resume: (): void => {
      if (get().phase === 'paused') begin();
    },
    retry: (): void => {
      if (get().phase === 'failed') void send();
    },
    /**
     * Leaves the current take out, also one the file refused (its number is not used again). Not
     * while a save has no answer: the line may be in the file, so only a retry can settle it.
     */
    skip: (): void => {
      const { phase, index, skipped } = get();
      if (phase === 'saving' || phase === 'failed' || phase === 'changed') return;
      const unsaved = pending?.line;
      pending = null;
      if (unsaved?.kind === 'take') nextN = unsaved.n + 1;
      // Skipping a failed discard keeps the earlier take as it was saved.
      if (unsaved?.kind === 'discard') {
        set({ index: index + 1, canRedo: false });
        proceed(redoPaused);
        return;
      }
      last = null;
      set({ index: index + 1, skipped: skipped + 1, canRedo: false, abandoned: false });
      proceed(phase === 'paused');
    },
    /** Discards the last saved take and records that item again under a new number. */
    redo: (): void => {
      const { phase } = get();
      if (!last || ['saving', 'failed', 'conflict', 'changed'].includes(phase)) return;
      const { index, n } = last;
      redoPaused = phase === 'paused';
      frames = [];
      t0 = null;
      set({ step: 'record', index, abandoned: false });
      save({ kind: 'discard', n }, () => {
        last = null;
        set({ redone: get().redone + 1, saved: get().saved - 1, canRedo: false });
        proceed(redoPaused);
      });
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
