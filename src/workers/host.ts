import { createEngine, type EngineInput } from '@/core/sim/engine';
import { EngineRunner, type Frame, type RunnerError } from '@/core/sim/runner';
import './engines';
import type { FromWorker, ToWorker } from './protocol';

export type HostError = RunnerError | { code: 'load'; message: string };

export interface LoadedInfo {
  stateSize: number;
  dt: number;
}

/**
 * UI-side handle on a running simulation. The default implementation runs the engine in
 * a Web Worker so heavy physics never blocks rendering; `InProcessHost` runs it on the
 * calling thread (tests, environments without workers).
 */
export interface SimulationHost {
  load(engineId: string, params: unknown): Promise<LoadedInfo>;
  /**
   * Requests the next frame. Calls made while one is in flight are merged. `steps`: engine steps to
   * run besides the time (the Step button), whatever the engine's own step is.
   */
  requestFrame(frameSeconds: number, speed: number, paused: boolean, steps?: number): void;
  onFrame(cb: (frame: Frame) => void): () => void;
  onError(cb: (error: HostError) => void): () => void;
  reset(params: unknown): void;
  input(msg: EngineInput): void;
  seek(state: Float64Array, t: number): void;
  /** Keeps the run at this shown state: play still on its way is dropped, the engine goes back. */
  hold(state: Float64Array, t: number): void;
  dispose(): void;
}

class Listeners<T> {
  private set = new Set<(v: T) => void>();
  add(cb: (v: T) => void) {
    this.set.add(cb);
    return () => {
      this.set.delete(cb);
    };
  }
  emit(v: T) {
    for (const cb of this.set) cb(v);
  }
}

export class InProcessHost implements SimulationHost {
  private runner: EngineRunner | undefined;
  private readonly frames = new Listeners<Frame>();
  private readonly errors = new Listeners<HostError>();

  async load(engineId: string, params: unknown): Promise<LoadedInfo> {
    const engine = await createEngine(engineId);
    engine.reset(params);
    this.runner = new EngineRunner(engine);
    return { stateSize: engine.stateSize, dt: engine.dt };
  }

  requestFrame(frameSeconds: number, speed: number, paused: boolean, steps = 0): void {
    if (!this.runner) return;
    const out = this.runner.frame(frameSeconds, speed, paused, steps);
    if ('code' in out) this.errors.emit(out);
    else this.frames.emit(out);
  }

  onFrame(cb: (frame: Frame) => void) {
    return this.frames.add(cb);
  }
  onError(cb: (error: HostError) => void) {
    return this.errors.add(cb);
  }
  reset(params: unknown): void {
    this.runner?.reset(params);
  }
  input(msg: EngineInput): void {
    this.runner?.input(msg);
  }
  seek(state: Float64Array, t: number): void {
    this.runner?.seek(state, t);
  }
  hold(): void {
    // Every ask is answered at once: nothing is ever on its way.
  }
  dispose(): void {
    this.runner = undefined;
  }
}

export class WorkerHost implements SimulationHost {
  private readonly worker: Worker;
  private readonly frames = new Listeners<Frame>();
  private readonly errors = new Listeners<HostError>();
  private pending = new Map<number, (info: LoadedInfo) => void>();
  private nextRequest = 1;
  private seq = 0;
  /** Frames with a lower `seq` were asked for before the last seek or reset: another run's moment. */
  private staleBelow = 0;
  /** Whether the ask in flight moves the run (a paused frame does not); undefined when none is. */
  private inFlight: boolean | undefined;
  private loaded = false;
  /** Merged time and steps waiting for the answer in flight; whether a paused frame is owed after. */
  private queued: { frameSeconds: number; speed: number; steps: number } | undefined;
  private pausedQueued = false;

  constructor() {
    this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => {
      this.handle(ev.data);
    };
    this.worker.onerror = (ev) => {
      this.errors.emit({ code: 'engine', message: ev.message });
    };
  }

  private send(msg: ToWorker) {
    this.worker.postMessage(msg);
  }

  private handle(msg: FromWorker) {
    switch (msg.type) {
      case 'loaded': {
        this.loaded = true;
        this.pending.get(msg.requestId)?.({ stateSize: msg.stateSize, dt: msg.dt });
        this.pending.delete(msg.requestId);
        return;
      }
      case 'frame': {
        this.inFlight = undefined;
        if (msg.seq >= this.staleBelow) this.frames.emit(msg.frame);
        this.sendQueued();
        return;
      }
      case 'error': {
        // One ask is in flight at a time, the last one sent: before a seek or reset, another run's.
        const stale = this.inFlight !== undefined && this.seq < this.staleBelow;
        this.inFlight = undefined;
        if (!stale) {
          // The run stops here: time that waited must not run on after it.
          this.queued = undefined;
          this.errors.emit(msg.error);
        }
        this.sendQueued();
        return;
      }
    }
  }

  private sendQueued(): void {
    const q = this.queued;
    if (q) {
      this.queued = undefined;
      this.requestFrame(q.frameSeconds, q.speed, false, q.steps);
    } else if (this.pausedQueued) {
      this.pausedQueued = false;
      this.requestFrame(0, 1, true);
    }
  }

  load(engineId: string, params: unknown): Promise<LoadedInfo> {
    const requestId = this.nextRequest++;
    return new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      this.send({ type: 'load', requestId, engineId, params });
    });
  }

  requestFrame(frameSeconds: number, speed: number, paused: boolean, steps = 0): void {
    // Frames requested before the engine has loaded would be dropped by the worker.
    if (!this.loaded) return;
    if (this.inFlight !== undefined) {
      // Backpressure: merge elapsed time instead of queueing many frames. A paused ask waits behind
      // it: it must not replace a Step, nor add its seconds to one.
      if (paused) this.pausedQueued = true;
      else {
        const { frameSeconds: seconds, steps: before } = this.queued ?? {
          frameSeconds: 0,
          steps: 0,
        };
        this.queued = { frameSeconds: seconds + frameSeconds, speed, steps: before + steps };
      }
      return;
    }
    this.inFlight = !paused && (frameSeconds > 0 || steps > 0);
    this.send({ type: 'frame', seq: ++this.seq, frameSeconds, speed, paused, steps });
  }

  onFrame(cb: (frame: Frame) => void) {
    return this.frames.add(cb);
  }
  onError(cb: (error: HostError) => void) {
    return this.errors.add(cb);
  }
  /** From here on the worker's answers are another moment's: what waits goes, the rest is dropped. */
  private dropAsks(): void {
    this.queued = undefined;
    this.pausedQueued = false;
    this.staleBelow = this.seq + 1;
  }
  reset(params: unknown): void {
    this.dropAsks();
    this.send({ type: 'reset', params });
  }
  input(msg: EngineInput): void {
    this.send({ type: 'input', msg });
  }
  seek(state: Float64Array, t: number): void {
    this.dropAsks();
    this.send({ type: 'seek', t, state });
  }
  hold(state: Float64Array, t: number): void {
    const q = this.queued;
    if (this.inFlight || (q && q.frameSeconds + q.steps > 0)) this.seek(state, t);
  }
  dispose(): void {
    this.worker.terminate();
  }
}

/** Worker-backed host when available, in-process otherwise. */
export function createSimulationHost(): SimulationHost {
  if (typeof Worker !== 'undefined' && import.meta.env.MODE !== 'test') return new WorkerHost();
  return new InProcessHost();
}
