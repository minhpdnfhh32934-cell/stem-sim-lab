import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetHandRuntime, useHandStore } from '../handStore';
import { makeOpenHand, makePoseFrame } from '../testing';
import type { TapFrame } from '../types';
import { buildPlan, remainingPlan, type PlanItem } from './plan';
import { createRecorder, type SaveAnswer } from './recorder';
import { validateLine, type GestureLine } from './schema';

const PINCH: PlanItem = {
  task: 'pose',
  label: 'pinch',
  hand: 'main',
  durationMs: 8000,
  cueMs: null,
};
const PUSH: PlanItem = {
  task: 'motion',
  label: 'push',
  hand: 'other',
  durationMs: 3000,
  cueMs: 1200,
};
const choice = { participant: 'P2', session: 3, lighting: 'dim', mainHand: 'left' } as const;

function setup(plan: PlanItem[] = [PINCH, PUSH]) {
  let listener: ((f: TapFrame) => void) | null = null;
  const posts: { file: string; line: GestureLine }[] = [];
  const answers: SaveAnswer[] = [];
  const hand = {
    start: vi.fn(() => {
      useHandStore.setState({ status: 'on' });
      return Promise.resolve();
    }),
    stop: vi.fn(() => {
      resetHandRuntime();
    }),
    tap: (fn: (f: TapFrame) => void) => {
      listener = fn;
      return () => {
        listener = null;
      };
    },
  };
  const recorder = createRecorder({
    hand,
    plan,
    post: (file, line) => {
      posts.push({ file, line });
      return Promise.resolve(
        answers.length > 0
          ? (answers.shift() ?? null)
          : { status: 201, ...(line.kind === 'session' ? { nextN: 1 } : {}) },
      );
    },
  });
  const detach = recorder.attach();
  const frame = (over: Partial<TapFrame> = {}): void => {
    const sentAt = performance.now();
    listener?.({
      sentAt,
      hand: makeOpenHand(),
      hands: [],
      tracked: [null, null],
      pose: makePoseFrame(),
      box: { cx: 0.5, cy: 0.5, w: 0.6, h: 0.5 },
      aspect: 4 / 3,
      latencyMs: 20,
      ...over,
    });
  };
  /** Time passes with the camera reading the hand every 50 ms. */
  const run = async (ms: number): Promise<void> => {
    for (let t = 0; t < ms; t += 50) {
      frame();
      await vi.advanceTimersByTimeAsync(50);
    }
  };
  return {
    recorder,
    hand,
    posts,
    answers,
    frame,
    run,
    detach,
    state: recorder.store.getState,
    takes: () => posts.map((p) => p.line).filter((l) => l.kind === 'take'),
  };
}
/** Past the camera check, in the countdown of the first take. */
async function recording(plan?: PlanItem[]) {
  const s = setup(plan);
  s.recorder.open(choice, 'raw');
  await s.run(2100);
  await s.recorder.record();
  return s;
}

beforeEach(() => {
  vi.useFakeTimers();
  resetHandRuntime();
});
afterEach(() => {
  vi.useRealTimers();
  resetHandRuntime();
});

describe('buildPlan', () => {
  it('asks for every take of protocol 1: 15 poses, 50 motions, 16 everyday', () => {
    const plan = buildPlan();
    const count = (f: (i: PlanItem) => boolean) => plan.filter(f).length;
    expect(plan).toHaveLength(81);
    expect(count((i) => i.task === 'pose' && i.label === 'grab' && i.hand === 'main')).toBe(2);
    expect(count((i) => i.task === 'pose' && i.label === 'grab' && i.hand === 'other')).toBe(1);
    expect(count((i) => i.label === 'swipeLeft' && i.hand === 'main')).toBe(8);
    expect(count((i) => i.label === 'swipeLeft' && i.hand === 'other')).toBe(2);
    expect(count((i) => i.label === 'idle.desk')).toBe(4);
  });

  it('mixes the motions, the same way every time', () => {
    const motions = () => buildPlan().filter((i) => i.task === 'motion');
    expect(motions()).toEqual(motions());
    expect(
      new Set(
        motions()
          .slice(0, 10)
          .map((i) => i.label),
      ).size,
    ).toBeGreaterThan(2);
  });
});

describe('remainingPlan', () => {
  it('takes out one item for each take that is there', () => {
    expect(remainingPlan([PINCH, PINCH, PUSH], ['pose/pinch/main'])).toEqual([PINCH, PUSH]);
    expect(remainingPlan([PUSH], ['motion/push/main'])).toEqual([PUSH]);
  });
});

describe('createRecorder', () => {
  it('waits for a hand and both shoulders for 2 s without a break', async () => {
    const s = setup();
    s.recorder.open(choice, 'raw');
    await s.run(1900);
    expect(s.state().live).toMatchObject({ hand: true, arm: true, ready: false });
    s.frame({ hand: null });
    await s.run(1900);
    expect(s.state().live.ready).toBe(false);
    await s.run(300);
    expect(s.state().live.ready).toBe(true);
    s.frame({ pose: makePoseFrame({ 12: { x: 0, y: 0, z: 0, visibility: 0.1 } }) });
    expect(s.state().live).toMatchObject({ arm: false, ready: false });
  });

  it('saves the header with the chosen codes, then each whole take under its own number', async () => {
    const s = await recording();
    expect(s.posts).toHaveLength(1);
    expect(s.posts[0]).toMatchObject({
      file: 'raw/P2/S3',
      line: { ...choice, kind: 'session', consent: true },
    });
    await s.run(3000 + 8000 + 300);
    await s.run(3000 + 3000 + 300);
    const takes = s.takes();
    expect(takes).toMatchObject([
      { n: 1, task: 'pose', label: 'pinch', hand: 'main', durationMs: 8000, cueMs: null },
      { n: 2, task: 'motion', label: 'push', hand: 'other', durationMs: 3000, cueMs: 1200 },
    ]);
    // 20 readings a second: the countdown's frames are not in the take.
    expect(takes[0]?.frames).toHaveLength(160);
    expect(takes[0]?.hz).toBe(20);
    expect(s.posts.every((p) => validateLine(JSON.parse(JSON.stringify(p.line))))).toBe(true);
    expect(s.state()).toMatchObject({ step: 'done', saved: 2, redone: 0, skipped: 0 });
    expect(s.hand.stop).toHaveBeenCalled();
  });

  it('says "now" only at the motion cue', async () => {
    const s = await recording([PUSH]);
    await s.run(3000 + 1100);
    expect(s.state()).toMatchObject({ phase: 'running', cue: false });
    await s.run(200);
    expect(s.state().cue).toBe(true);
  });

  it.each([
    [
      'the camera stops',
      (s: Awaited<ReturnType<typeof recording>>) => {
        s.hand.stop();
      },
    ],
    [
      'the operator pauses',
      (s: Awaited<ReturnType<typeof recording>>) => {
        s.recorder.pause();
      },
    ],
    [
      'the picture changes shape',
      (s: Awaited<ReturnType<typeof recording>>) => {
        s.frame({ aspect: 16 / 9 });
      },
    ],
  ])('drops the take when %s, and records it again', async (_name, interrupt) => {
    const s = await recording();
    await s.run(3000 + 4000);
    interrupt(s);
    expect(s.state()).toMatchObject({ phase: 'paused', abandoned: true, index: 0 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.takes()).toHaveLength(0);
    useHandStore.setState({ status: 'on' });
    s.recorder.resume();
    await s.run(3000 + 8000 + 300);
    expect(s.takes()).toMatchObject([{ n: 1, label: 'pinch' }]);
    expect(s.takes()[0]?.frames).toHaveLength(160);
  });

  it('does not save a take without a single frame', async () => {
    const s = await recording();
    await vi.advanceTimersByTimeAsync(3000 + 8000 + 1100);
    expect(s.takes()).toHaveLength(0);
    expect(s.state()).toMatchObject({ phase: 'paused', abandoned: true, index: 0 });
  });

  it('keeps an unsaved take and sends the same line again', async () => {
    const s = await recording();
    s.answers.push(null);
    await s.run(3000 + 8000 + 300);
    expect(s.state()).toMatchObject({ phase: 'failed', index: 0, saved: 0 });
    s.recorder.retry();
    await vi.advanceTimersByTimeAsync(0);
    const [a, b] = s.takes();
    expect(b).toEqual(a);
    expect(s.state()).toMatchObject({ index: 1, saved: 1 });
  });

  it('cannot skip a take whose save had no answer: it may be in the file', async () => {
    const s = await recording();
    s.answers.push(null);
    await s.run(3000 + 8000 + 300);
    s.recorder.skip();
    expect(s.state()).toMatchObject({ phase: 'failed', index: 0, skipped: 0 });
  });

  it('never uses the number of a refused take for another one', async () => {
    const s = await recording();
    s.answers.push({ status: 400 });
    await s.run(3000 + 8000 + 300);
    s.recorder.skip();
    await s.run(3000 + 3000 + 300);
    expect(s.takes().map((t) => [t.n, t.label])).toEqual([
      [1, 'pinch'],
      [2, 'push'],
    ]);
  });

  it('a refused line is not offered for saving again', async () => {
    const s = await recording();
    s.answers.push({ status: 400 });
    await s.run(3000 + 8000 + 300);
    expect(s.state().phase).toBe('conflict');
    s.recorder.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.takes()).toHaveLength(1);
  });

  it('records the last take again: discard, then a new number', async () => {
    const s = await recording();
    await s.run(3000 + 8000 + 300);
    s.recorder.redo();
    await s.run(3000 + 8000 + 300);
    expect(s.posts.slice(1).map((p) => [p.line.kind, 'n' in p.line ? p.line.n : 0])).toEqual([
      ['take', 1],
      ['discard', 1],
      ['take', 2],
    ]);
    expect(s.takes()[1]).toMatchObject({ label: 'pinch' });
    expect(s.state()).toMatchObject({ saved: 1, redone: 1, index: 1 });
  });

  it('the last take can be recorded again from the end', async () => {
    const s = await recording([PUSH]);
    await s.run(3000 + 3000 + 300);
    expect(s.state()).toMatchObject({ step: 'done', canRedo: true });
    s.recorder.redo();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.posts.at(-1)?.line).toEqual({ kind: 'discard', n: 1 });
    // The camera went off at the end: it waits for it.
    expect(s.state()).toMatchObject({ step: 'record', phase: 'paused', index: 0, saved: 0 });
  });

  it('a refused discard keeps the earlier take and goes on with the next', async () => {
    const s = await recording();
    await s.run(3000 + 8000 + 300);
    s.answers.push({ status: 400 });
    s.recorder.redo();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state().phase).toBe('conflict');
    s.recorder.skip();
    expect(s.state()).toMatchObject({ index: 1, saved: 1, redone: 0, phase: 'countdown' });
  });

  it('a pause lasts over a skip', async () => {
    const s = await recording();
    s.recorder.pause();
    s.recorder.skip();
    await s.run(10_000);
    expect(s.state()).toMatchObject({ phase: 'paused', index: 1 });
    expect(s.takes()).toHaveLength(0);
  });

  it('a pause lasts over "record again", saved or refused', async () => {
    for (const status of [201, 400]) {
      const s = await recording();
      await s.run(3000 + 8000 + 300);
      s.recorder.pause();
      s.answers.push({ status });
      s.recorder.redo();
      await vi.advanceTimersByTimeAsync(0);
      if (status === 400) s.recorder.skip();
      await s.run(10_000);
      expect(s.state()).toMatchObject({ phase: 'paused', index: status === 400 ? 1 : 0 });
      expect(s.takes()).toHaveLength(1);
      s.recorder.resume();
      expect(s.state().phase).toBe('countdown');
      s.detach();
    }
  });

  it('drops a motion that ended before its cue was shown', async () => {
    const s = await recording([PUSH]);
    await s.run(3000 + 1000);
    s.frame({ sentAt: performance.now() + 5000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state()).toMatchObject({ phase: 'paused', abandoned: true });
    expect(s.takes()).toHaveLength(0);
  });

  it('drops a motion whose cue came late, because the page stalled', async () => {
    const s = await recording([PUSH]);
    await s.run(3000 + 1000);
    // The clock goes on while no timer runs.
    vi.setSystemTime(Date.now() + 1000);
    const real = performance.now.bind(performance);
    const late = vi.spyOn(performance, 'now').mockImplementation(() => real() + 1000);
    await vi.advanceTimersByTimeAsync(300);
    late.mockRestore();
    expect(s.state()).toMatchObject({ phase: 'paused', abandoned: true });
    expect(s.takes()).toHaveLength(0);
  });

  it('keeps a frame answered late, and a change after the end does not matter', async () => {
    const s = await recording([PUSH]);
    await s.run(3000);
    const t0 = performance.now();
    await s.run(2800);
    await vi.advanceTimersByTimeAsync(600);
    s.frame({ sentAt: t0 + 2990 });
    s.frame({ aspect: 16 / 9 });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.takes()[0]?.frames.at(-1)?.t).toBe(2990);
  });

  it('goes on with the takes the file does not have yet', async () => {
    const s = setup([PINCH, PINCH, PUSH]);
    s.recorder.open(choice, 'raw');
    await s.run(2100);
    s.answers.push({ status: 200, nextN: 7, done: ['pose/pinch/main'] });
    await s.recorder.record();
    expect(s.state()).toMatchObject({ plan: [PINCH, PUSH], saved: 1 });
    // The operator first says that it is the same person: nothing starts by itself.
    await s.run(10_000);
    expect(s.state()).toMatchObject({ phase: 'paused', resumed: true, index: 0 });
    expect(s.takes()).toHaveLength(0);
    s.recorder.resume();
    expect(s.state()).toMatchObject({ phase: 'countdown', resumed: false });
    await s.run(3000 + 8000 + 300);
    expect(s.takes()).toMatchObject([{ n: 7, label: 'pinch' }]);
  });

  it('asks who it is also when every take in the file was discarded', async () => {
    const s = setup();
    s.recorder.open(choice, 'raw');
    await s.run(2100);
    s.answers.push({ status: 200, nextN: 2, done: [] });
    await s.recorder.record();
    expect(s.state()).toMatchObject({ phase: 'paused', resumed: true, saved: 0 });
  });

  it('adds nothing more to a file that another window has changed', async () => {
    const s = await recording();
    s.answers.push({ status: 409 });
    await s.run(3000 + 8000 + 300);
    expect(s.state().phase).toBe('changed');
    s.recorder.skip();
    s.recorder.redo();
    s.recorder.retry();
    s.recorder.resume();
    await s.run(20_000);
    expect(s.state()).toMatchObject({ phase: 'changed', index: 0, saved: 0 });
    expect(s.takes()).toHaveLength(1);
  });

  it("ignores the header answer of the person before, after 'back'", async () => {
    const s = setup();
    s.recorder.open(choice, 'raw');
    const old = s.recorder.record();
    s.recorder.back();
    s.recorder.open({ ...choice, participant: 'P3' }, 'raw');
    await old;
    expect(s.state()).toMatchObject({ step: 'camera', header: 'idle' });
  });

  it('an answer that comes after the page closed starts and stops nothing', async () => {
    const s = await recording([PUSH]);
    await s.run(3000 + 3000);
    s.frame();
    expect(s.state().phase).toBe('saving');
    s.detach();
    s.hand.stop.mockClear();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.state().step).toBe('record');
    expect(s.hand.stop).not.toHaveBeenCalled();
  });

  it('a header the file refuses stops before any take', async () => {
    const s = setup();
    s.recorder.open(choice, 'raw');
    await s.run(2100);
    s.answers.push({ status: 409 });
    await s.recorder.record();
    expect(s.state()).toMatchObject({ step: 'camera', header: 'conflict' });
  });

  it('leaving the page drops the take and turns the camera off', async () => {
    const s = await recording();
    await s.run(3000 + 1000);
    s.detach();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(s.takes()).toHaveLength(0);
    expect(useHandStore.getState().status).toBe('off');
  });
});
