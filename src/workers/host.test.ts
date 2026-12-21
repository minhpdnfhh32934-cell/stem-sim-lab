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
});
