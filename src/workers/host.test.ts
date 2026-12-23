import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Frame } from '@/core/sim/runner';
import type { FromWorker, ToWorker } from './protocol';
import { InProcessHost, WorkerHost, createSimulationHost } from './host';

describe('simulation host', () => {
  it('uses the in-process host under test', () => {
    expect(createSimulationHost()).toBeInstanceOf(InProcessHost);
  });

  it('loads a registered engine lazily and streams frames', async () => {
    const host = new InProcessHost();
    const info = await host.load('demo.oscillator', { mass: 1, k: 1, x0: 1, v0: 0 });
    expect(info.stateSize).toBe(2);
    const frames: Frame[] = [];
    host.onFrame((f) => frames.push(f));
    for (let i = 0; i < 30; i++) host.requestFrame(1 / 60, 1, false);
    expect(frames).toHaveLength(30);
    expect(frames.at(-1)!.t).toBeCloseTo(0.5, 2);
  });

  it('rejects unknown engines', async () => {
    await expect(new InProcessHost().load('nope', {})).rejects.toThrow(/Unknown simulation engine/);
  });
});

describe('worker host', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('drops a frame asked for before a seek or a reset', async () => {
    const sent: ToWorker[] = [];
    class FakeWorker {
      onmessage: ((ev: MessageEvent<FromWorker>) => void) | null = null;
      onerror = null;
      postMessage(msg: ToWorker) {
        sent.push(msg);
      }
      terminate() {}
    }
    vi.stubGlobal('Worker', FakeWorker);
    const host = new WorkerHost();
    const worker = Reflect.get(host, 'worker') as FakeWorker;
    const answer = (msg: FromWorker) =>
      worker.onmessage?.({ data: msg } as MessageEvent<FromWorker>);
    const loading = host.load('demo.oscillator', {});
    answer({ type: 'loaded', requestId: 1, stateSize: 2, dt: 0.01 });
    await loading;
    const shown: number[] = [];
    host.onFrame((f) => shown.push(f.t));
    const frame = (seq: number, t: number): FromWorker => ({
      type: 'frame',
      seq,
      frame: { t } as Frame,
    });

    host.requestFrame(1 / 60, 1, false);
    host.seek(new Float64Array(2), 0.5);
    answer(frame(1, 3)); // computed before the seek: the old end of the run
    host.requestFrame(1 / 60, 1, false);
    answer(frame(2, 0.52));
    host.requestFrame(1 / 60, 1, false);
    host.reset({});
    answer(frame(3, 0.54));
    expect(shown).toEqual([0.52]);
    expect(sent.filter((m) => m.type === 'frame')).toHaveLength(3);
  });

  /** A loaded worker host whose worker answers by hand. */
  async function loadedHost() {
    const sent: ToWorker[] = [];
    class FakeWorker {
      onmessage: ((ev: { data: FromWorker }) => void) | null = null;
      postMessage(msg: ToWorker) {
        sent.push(msg);
      }
    }
    vi.stubGlobal('Worker', FakeWorker);
    const host = new WorkerHost();
    const worker = Reflect.get(host, 'worker') as FakeWorker;
    const loading = host.load('demo.oscillator', {});
    worker.onmessage?.({ data: { type: 'loaded', requestId: 1, stateSize: 2, dt: 0.01 } });
    await loading;
    sent.length = 0;
    const errors: string[] = [];
    host.onError((e) => errors.push(e.code));
    let seq = 0;
    return {
      host,
      errors,
      /** What the worker was asked since the last call; `paused` frames run no time. */
      asked: () =>
        sent
          .splice(0)
          .map((m) =>
            m.type !== 'frame'
              ? m.type
              : m.paused
                ? 'paused'
                : m.steps
                  ? `${m.steps} steps`
                  : m.frameSeconds,
          ),
      answer: () =>
        worker.onmessage?.({ data: { type: 'frame', seq: ++seq, frame: { t: 0 } as Frame } }),
      fail: () => {
        seq++;
        worker.onmessage?.({ data: { type: 'error', error: { code: 'nonFinite', t: 0 } } });
      },
    };
  }

  it('a waiting Step is neither replaced nor lengthened by paused asks, and nothing piles up', async () => {
    const { host, asked, answer } = await loadedHost();
    host.requestFrame(0, 1, true); // on its way
    host.requestFrame(1 / 60, 1, true);
    host.requestFrame(1 / 60, 1, true);
    host.requestFrame(0, 1, false, 1); // two Steps
    host.requestFrame(0, 1, false, 1);
    host.requestFrame(1 / 60, 4, true);
    host.requestFrame(0, 1, false, 1);
    for (let i = 0; i < 6; i++) answer();
    expect(asked()).toEqual(['paused', '3 steps', 'paused']);
  });

  it('hold drops the play still on its way, and only that', async () => {
    const { host, asked, answer } = await loadedHost();
    // No time on its way: the engine is left alone (it keeps the part of a step it has saved up).
    host.requestFrame(0, 1, true);
    host.hold(new Float64Array(2), 0.5);
    answer();
    host.requestFrame(0, 1, false);
    host.hold(new Float64Array(2), 0.5);
    expect(asked()).toEqual(['paused', 0]);
    host.requestFrame(1 / 60, 1, false);
    host.hold(new Float64Array(2), 0.5);
    expect(asked()).toEqual(['seek']);
    host.requestFrame(0, 1, false, 1);
    const shown = vi.fn();
    host.onFrame(shown);
    answer(); // asked for before the hold, like the time that waited behind it
    expect(shown).not.toHaveBeenCalled();
    expect(asked()).toEqual(['1 steps']);
    host.hold(new Float64Array(2), 0.5);
    expect(asked()).toEqual(['seek']);
  });

  it('an engine error stops the time that waits, but not a run started since', async () => {
    const { host, errors, asked, fail } = await loadedHost();
    host.requestFrame(1 / 60, 1, false);
    host.requestFrame(1 / 60, 1, false);
    host.requestFrame(0, 1, true);
    fail();
    expect(errors).toEqual(['nonFinite']);
    expect(asked()).toEqual([1 / 60, 'paused']);
    fail();
    host.requestFrame(1 / 60, 1, false);
    host.reset({});
    host.requestFrame(1 / 240, 1, false);
    fail(); // the old run's error
    expect(errors).toHaveLength(2);
    expect(asked()).toEqual([1 / 60, 'reset', 1 / 240]);
  });
});
