import { dopri5 } from '@/core/ode/dopri5';
import type { EventHit, OdeEvent } from '@/core/ode/types';
import { stateAt, trackNodes, type StageState, type Track } from './model';

type EventDirection = -1 | 0 | 1;

export type NumericStageEvent =
  | { type: 'x'; body: number; value: number; id?: string; direction?: EventDirection }
  | { type: 'xBMinusA'; bodyA: number; bodyB: number; id?: string; direction?: EventDirection }
  | { type: 'vAMinusB'; bodyA: number; bodyB: number; id?: string; direction?: EventDirection };

export interface NumericStagesResult {
  time: number;
  bodies: StageState[];
  events: EventHit[];
  stoppedBy?: string;
}

const position = (y: Float64Array, body: number) => y[4 * body] ?? 0;
const velocity = (y: Float64Array, body: number) => y[4 * body + 1] ?? 0;

function userEvent(event: NumericStageEvent, index: number, count: number): OdeEvent {
  const id = event.id ?? `event-${index + 1}`;
  if (event.type === 'x') {
    if (event.body < 0 || event.body >= count) throw new RangeError('Event body is out of range');
    return {
      id,
      direction: event.direction ?? 0,
      terminal: true,
      g: (_t, y) => position(y, event.body) - event.value,
    };
  }
  if (event.bodyA < 0 || event.bodyB < 0 || event.bodyA >= count || event.bodyB >= count)
    throw new RangeError('Event body is out of range');
  return {
    id,
    direction: event.direction ?? 0,
    terminal: true,
    g: (_t, y) =>
      event.type === 'xBMinusA'
        ? position(y, event.bodyB) - position(y, event.bodyA)
        : velocity(y, event.bodyA) - velocity(y, event.bodyB),
  };
}

function velocityReset(track: Track, time: number): number | undefined {
  let t = 0;
  let reset: number | undefined;
  for (const stage of track.stages) {
    if (t === time && stage.v !== undefined) reset = stage.v;
    if (stage.T !== undefined) t += stage.T;
  }
  return reset;
}

/** Independent DOPRI5 run, split at every boundary and every velocity-zero turning event. */
export function numericStages(
  tracks: readonly Track[],
  tEnd: number,
  terminalEvents: readonly NumericStageEvent[] = [],
): NumericStagesResult {
  if (tracks.length < 1 || tracks.length > 2)
    throw new RangeError('numericStages supports one or two tracks');
  if (!Number.isFinite(tEnd) || tEnd < 0)
    throw new RangeError('tEnd must be finite and nonnegative');

  const length = tracks.length;
  const y = new Float64Array(4 * length);
  tracks.forEach((track, body) => {
    const state = stateAt(track, 0);
    y[4 * body] = state.x;
    y[4 * body + 1] = state.v;
    y[4 * body + 2] = 0;
    y[4 * body + 3] = state.s;
  });
  const boundaries = new Set<number>([0, tEnd]);
  for (const track of tracks)
    for (const node of trackNodes(track)) if (node.t > 0 && node.t < tEnd) boundaries.add(node.t);
  const times = [...boundaries].sort((a, b) => a - b);
  const requested = terminalEvents.map((event, index) => userEvent(event, index, length));
  let now = 0;
  let stoppedBy: string | undefined;
  let hits: EventHit[] = [];

  for (let boundary = 1; boundary < times.length && !stoppedBy; boundary++) {
    const end = times[boundary] ?? tEnd;
    tracks.forEach((track, body) => {
      const reset = velocityReset(track, now);
      if (reset !== undefined) y[4 * body + 1] = reset;
    });
    const accelerations = tracks.map((track) => stateAt(track, now).a);
    let current = now;
    while (current < end) {
      const turns: { id: string; body: number }[] = [];
      const events: OdeEvent[] = [...requested];
      tracks.forEach((_track, body) => {
        const v = velocity(y, body);
        const a = accelerations[body] ?? 0;
        if (v * a < 0) {
          const id = `__velocity-zero-${body}`;
          turns.push({ id, body });
          events.push({
            id,
            direction: -Math.sign(v) as EventDirection,
            terminal: true,
            g: (_t, state) => velocity(state, body),
          });
        }
      });
      const result = dopri5(
        (_t, state, derivative) => {
          tracks.forEach((_track, body) => {
            const offset = 4 * body;
            const v = state[offset + 1] ?? 0;
            derivative[offset] = v;
            derivative[offset + 1] = accelerations[body] ?? 0;
            derivative[offset + 2] = Math.abs(v);
            derivative[offset + 3] = 0;
          });
        },
        y,
        current,
        end,
        { rtol: 1e-12, atol: 1e-14, events, hMax: end - current },
      );
      y.set(result.y);
      current = result.t;
      if (!result.stoppedBy) break;
      const turn = turns.find((candidate) => candidate.id === result.stoppedBy);
      if (turn) {
        y[4 * turn.body + 1] = 0;
        continue;
      }
      stoppedBy = result.stoppedBy;
      hits = result.events.filter((hit) => requested.some((event) => event.id === hit.id));
      break;
    }
    now = current;
    if (!stoppedBy) now = end;
  }

  tracks.forEach((track, body) => {
    const reset = velocityReset(track, now);
    if (reset !== undefined) y[4 * body + 1] = reset;
  });
  const bodies = tracks.map((track, body) => {
    const exact = stateAt(track, now);
    return {
      x: y[4 * body] ?? 0,
      v: y[4 * body + 1] ?? 0,
      a: exact.a,
      s: y[4 * body + 2] ?? 0,
      stageIndex: exact.stageIndex,
    };
  });
  return { time: now, bodies, events: hits, ...(stoppedBy ? { stoppedBy } : {}) };
}
