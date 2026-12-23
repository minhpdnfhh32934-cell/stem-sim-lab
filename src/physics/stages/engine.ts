import type { EngineInput, SimulationEngine } from '@/core/sim/engine';
import type { Params } from '../types';
import { createTrack, stateAt, type Stage, type Track } from './model';

function trackFromParams(params: Params, prefix: 'A' | 'B'): Track {
  const x0 = params[`x0${prefix}`] ?? 0;
  const v0 = params[`v0${prefix}`] ?? 0;
  const stages: Stage[] = [];
  for (let index = 1; index <= 4; index++) {
    const durationKey = `${prefix}${index}T`;
    const accelKey = `${prefix}${index}a`;
    const velocityKey = `${prefix}${index}v`;
    const present = [durationKey, accelKey, velocityKey].some((key) => params[key] !== undefined);
    if (!present) {
      const laterPresent = [index + 1, index + 2, index + 3].some((later) =>
        [`${prefix}${later}T`, `${prefix}${later}a`, `${prefix}${later}v`].some(
          (key) => params[key] !== undefined,
        ),
      );
      if (laterPresent) throw new RangeError('Stage parameters must be consecutive');
      break;
    }
    const acceleration = params[accelKey];
    if (acceleration === undefined) throw new RangeError(`${accelKey} is required for a stage`);
    const stage: Stage = { a: acceleration };
    const duration = params[durationKey];
    const velocity = params[velocityKey];
    if (duration !== undefined) stage.T = duration;
    if (velocity !== undefined) stage.v = velocity;
    stages.push(stage);
    if (duration === undefined) {
      const laterPresent = [index + 1, index + 2, index + 3].some((later) =>
        [`${prefix}${later}T`, `${prefix}${later}a`, `${prefix}${later}v`].some(
          (key) => params[key] !== undefined,
        ),
      );
      if (laterPresent) throw new RangeError('No stage can follow an unbounded stage');
      break;
    }
  }
  if (stages.length === 0) stages.push({ a: 0 });
  return createTrack(x0, v0, stages);
}

function tracksFromParams(params: Params): Track[] {
  const tracks = [trackFromParams(params, 'A')];
  if ((params.twoBodies ?? 0) > 0.5) tracks.push(trackFromParams(params, 'B'));
  return tracks;
}

function writeTracks(tracks: readonly Track[], t: number, out: Float64Array): void {
  out.fill(0);
  tracks.forEach((track, body) => {
    const state = stateAt(track, t);
    const offset = 4 * body;
    out[offset] = state.x;
    out[offset + 1] = state.v;
    out[offset + 2] = state.a;
    out[offset + 3] = state.s;
  });
}

/** `PhysicsScene.exactState` of every scene on this engine: from the engine's parameters. */
export function stagesState(params: Params, t: number): Float64Array {
  const out = new Float64Array(8);
  writeTracks(tracksFromParams(params), t, out);
  return out;
}

export class StagesEngine implements SimulationEngine<Params> {
  readonly id = 'phys.stages';
  readonly stateSize = 8;
  dt = 1 / 240;
  private t = 0;
  private tEnd = 10;
  private tracks: Track[] = [];

  reset(params: Params): void {
    this.t = 0;
    this.tEnd = params.tEnd ?? 10;
    if (!Number.isFinite(this.tEnd) || this.tEnd < 0)
      throw new RangeError('tEnd must be finite and nonnegative');
    this.dt = Math.min(0.05, Math.max(1 / 240, this.tEnd / 4800));
    this.tracks = tracksFromParams(params);
  }

  step(): void {
    if (this.finished()) return;
    this.t = Math.min((Math.floor(this.t / this.dt + 1e-9) + 1) * this.dt, this.tEnd);
  }

  time(): number {
    return this.t;
  }

  readState(out: Float64Array): void {
    writeTracks(this.tracks, this.t, out);
  }

  writeState(_state: Float64Array, t: number): void {
    this.t = t;
  }

  input(_msg: EngineInput): boolean {
    return false;
  }

  finished(): boolean {
    return this.t >= this.tEnd;
  }
}
