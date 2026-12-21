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

  it('merges waiting asks of one kind only: a Step is neither replaced nor lengthened', async () => {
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

    host.requestFrame(0, 1, true); // on its way
    host.requestFrame(1 / 60, 1, true);
    host.requestFrame(1 / 60, 1, true);
    host.requestFrame(1 / 240, 1, false); // two Steps
    host.requestFrame(1 / 240, 1, false);
    host.requestFrame(1 / 60, 4, true);
    for (let seq = 1; seq <= 4; seq++)
      worker.onmessage?.({ data: { type: 'frame', seq, frame: { t: 0 } as Frame } });
    expect(sent).toEqual([
      { type: 'frame', seq: 1, frameSeconds: 0, speed: 1, paused: true },
      { type: 'frame', seq: 2, frameSeconds: 1 / 30, speed: 1, paused: true },
      { type: 'frame', seq: 3, frameSeconds: 1 / 120, speed: 1, paused: false },
      { type: 'frame', seq: 4, frameSeconds: 1 / 60, speed: 4, paused: true },
    ]);

    // An engine error stops the run: the time that waited behind it does not run.
    sent.length = 0;
    host.requestFrame(1 / 60, 1, false);
    host.requestFrame(1 / 60, 1, false);
    worker.onmessage?.({ data: { type: 'error', error: { code: 'nonFinite', t: 0 } } });
    host.requestFrame(0, 1, true);
    worker.onmessage?.({ data: { type: 'frame', seq: 6, frame: { t: 0 } as Frame } });
    expect(sent.map((m) => m.type === 'frame' && m.paused)).toEqual([false, true]);
  });
});
