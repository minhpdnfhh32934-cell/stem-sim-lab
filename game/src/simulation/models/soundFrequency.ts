import type { SimulationModel } from '../SimulationModel';

// State slots.
const CLOCK = 0;
const ENVELOPE = 1; // the microphone's signal amplitude (V), dying away as the fork rings down
const PERIOD = 2; // one period of the sound (s)
const DIVISIONS = 3; // how many screen divisions one period spans at the time base
const FREQUENCY = 4; // 1/T (Hz)

const DOMAIN: readonly (readonly [string, (value: number) => boolean, string])[] = [
  ['frequency', (f) => f >= 20 && f <= 2e4, 'from 20 Hz to 20 kHz (what is heard)'],
  ['timeBase', (b) => b > 0 && b <= 0.01, 'above 0 and at most 10 ms per division'],
  ['signalAmplitude', (v) => v > 0 && v <= 10, 'above 0 and at most 10 V'],
  ['ringTime', (t) => t > 0 && t <= 60, 'above 0 and at most 60 s'],
  ['duration', (t) => t > 0 && t <= 60, 'above 0 and at most 60 s'],
];

/**
 * Phase N8d: the sweep's fine knob left off its CAL click (`sweepCal` 0) runs the sweep this much
 * slower than the knob's time base says: each division stands for 1.25 × the time base. An
 * illustrative figure (a real fine knob has a range of its own, not given by the item), as τ is.
 */
export const UNCALIBRATED_SWEEP = 1.25;

// The setup inputs (each optional: absent, as it should be), with what each may be.
const SETUP: readonly (readonly [string, number, (value: number) => boolean, string])[] = [
  ['traceOffset', 0, (v) => Math.abs(v) <= 5, 'at most 5 V either side of the middle line'],
  ['micLead', 1, (v) => v === 1 || v === 0 || v === -1, '1 (in the input), 0 (out) or −1 (wrong)'],
  ['sweepCal', 1, (v) => v === 1 || v === 0, '1 (at CAL) or 0 (off CAL)'],
];

function fork(inputs: Readonly<Record<string, number>>) {
  for (const [id, accepts, rule] of DOMAIN) {
    const value = inputs[id];
    if (value === undefined) throw new Error(`Sound frequency input "${id}" is missing`);
    if (!accepts(value))
      throw new Error(`Sound frequency input "${id}" must be ${rule}, got ${value}`);
  }
  for (const [id, absent, accepts, rule] of SETUP) {
    const value = inputs[id] ?? absent;
    if (!accepts(value))
      throw new Error(`Sound frequency input "${id}" must be ${rule}, got ${value}`);
  }
  const f = inputs.frequency ?? NaN;
  const base = inputs.timeBase ?? NaN;
  // What one division really stands for (s): the time base, or 1.25 × it with the fine knob off CAL.
  const r = (inputs.sweepCal ?? 1) === 1 ? 1 : UNCALIBRATED_SWEEP;
  const sweep = base * r;
  if (1 / f > 10 * sweep) {
    throw new Error(
      `Sound frequency: one period (${(1000 / f).toFixed(2)} ms) is longer than the screen's ` +
        `10 divisions at ${sweep * 1000} ms per division; choose a slower time base`,
    );
  }
  return {
    f,
    base,
    sweep,
    r,
    // Out of the oscilloscope's input (not plugged, or in the external-trigger socket): no trace.
    signal: (inputs.micLead ?? 1) === 1,
    offset: inputs.traceOffset ?? 0,
    v0: inputs.signalAmplitude ?? NaN,
    tau: inputs.ringTime ?? NaN,
    duration: inputs.duration ?? NaN,
  };
}

type Fork = ReturnType<typeof fork>;

function derive(state: Float64Array, k: Fork, t: number): void {
  state[CLOCK] = t;
  if (!k.signal) {
    // A flat line: nothing to read (the readings stay 0, unknown).
    state[ENVELOPE] = 0;
    state[PERIOD] = 0;
    state[DIVISIONS] = 0;
    state[FREQUENCY] = 0;
    return;
  }
  // The top of the trace read against the middle line: the signal's amplitude plus the trace's offset.
  state[ENVELOPE] = k.v0 * Math.exp(-t / k.tau) + k.offset;
  // The period spans 1/(f·sweep) divisions; read as n × the time base the knob says:
  // T_read = n·TB = 1/(f·r) with r = sweep/TB (1 at CAL), and f_read = 1/T_read = f·r.
  state[DIVISIONS] = 1 / (k.f * k.sweep);
  state[PERIOD] = 1 / (k.f * k.r);
  state[FREQUENCY] = k.f * k.r;
}

/**
 * The microphone's signal at time t (V): the struck fork's tone, v0·e^(−t/τ)·sin(2π·f·t), on the
 * trace's offset from the middle line (Phase N8d `traceOffset`). What the oscilloscope draws — the
 * screen shows this function over its 10 divisions (each `sweep` s). A microphone not in the input:
 * a flat line (0).
 */
export function soundSignal(inputs: Readonly<Record<string, number>>, t: number): number {
  const k = fork(inputs);
  if (!k.signal) return 0;
  return k.offset + k.v0 * Math.exp(-t / k.tau) * Math.sin(2 * Math.PI * k.f * t);
}

/**
 * Measuring the frequency of a sound with an oscilloscope — a simplified teaching model (KNTT Vật
 * lí 11, bài 10). A tuning fork of `frequency` f (Hz) is struck by a microphone joined to an
 * oscilloscope whose `timeBase` (s per division) spreads time across its 10 divisions. The
 * microphone's signal is v0·e^(−t/τ)·sin(2πft) (`signalAmplitude` v0 in V, `ringTime` τ in s,
 * illustrative): a pure tone dying away. One period T = 1/f spans T/time base divisions on the
 * screen: counting them gives T, and f = 1/T. A period longer than the screen is refused.
 *
 * The run: the fork rings for `duration` s; the state is in closed form (the time series is the
 * envelope: the tone itself is far faster than any sample). The microphone and the oscilloscope
 * are ideal (no delay, no distortion); the fork's pitch does not change as it rings down.
 *
 * Phase N8d, the apparatus as the hand set it up (each input optional; absent: as it should be).
 * `sweepCal` 0: the time base's fine knob left off CAL, each division stands for 1.25 × the time
 * base (`UNCALIBRATED_SWEEP`, illustrative): the screen shows n = 1/(f·1.25·TB) divisions, read as
 * T = n·TB = 1/(1.25 f), so the f worked out from it is 1.25 f. `micLead` 0 (not plugged in) or −1
 * (in the external-trigger socket): no trace, nothing to read (T, n and f 0). `traceOffset` V: the
 * trace off the middle line, so the top of the trace read against it is v + the offset; the period,
 * between like points of the wave, is unchanged.
 *
 * Variables: `clock` t (s), `envelope` (V), `period` T (s), `divisions` per period, `frequency` (Hz).
 */
export const soundFrequencyModel: SimulationModel = {
  id: 'waves.sound-frequency',
  // Phase N8d setup inputs, each optional (absent: as it should be): `traceOffset`, `micLead`,
  // `sweepCal`.
  inputs: ['frequency', 'timeBase', 'signalAmplitude', 'ringTime', 'duration'],
  variables: ['clock', 'envelope', 'period', 'divisions', 'frequency'],
  predictions: ['period', 'divisions', 'frequency'],

  init(inputs, state) {
    state.fill(0);
    derive(state, fork(inputs), 0);
  },

  step(state, dt, inputs) {
    const k = fork(inputs);
    const t0 = state[CLOCK] ?? 0;
    const t1 = Math.min(t0 + dt, k.duration);
    derive(state, k, t1);
    return t1 - t0;
  },

  isComplete: (state, inputs) => (state[CLOCK] ?? 0) >= (inputs.duration ?? NaN),

  /**
   * The theory: T = 1/f and f of the fork itself, and the divisions the period really spans on the
   * screen as set up (the sweep's fine knob off CAL stretches each division). A mistake in the
   * reading (the sweep, the lead) shows as the measured T and f differing from these.
   */
  predict(inputs) {
    const k = fork(inputs);
    return { period: 1 / k.f, divisions: 1 / (k.f * k.sweep), frequency: k.f };
  },
};
