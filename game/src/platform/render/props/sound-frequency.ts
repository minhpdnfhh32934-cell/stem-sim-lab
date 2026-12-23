import * as THREE from 'three';
import type { Prop } from '../../../gameplay/props';
import { slab } from '../assembly';
import { alongX, alongZ, assemble, glyphs, type Pieces, tube } from './pilot';
import { box, drum, type PropBuilder, rod, sphere } from './parts';

// Phase N8d, sound-frequency: the oscilloscope bench's pieces as school lab kit — a steel tuning
// fork stamped with its frequency, the microphone on its amplifier box with the offset screw and a
// cable with its BNC plug, the bench oscilloscope (green-grid screen, time base with its fine knob
// and CAL mark, INPUT and EXT TRIG sockets, power rocker) and the cursor readout clipped on its top.
// Each in its item's box — origin at the box's centre, floor at −h/2 — its front (what a student
// reads or works at) at +z, so `fit.yaw` stays 0.

type G = THREE.BufferGeometry;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A model designed at its item's nominal size, scaled uniformly to the size asked. */
function sized(nominal: readonly number[], build: () => Pieces): PropBuilder {
  return (size) => {
    const k = Math.min(...nominal.map((n, i) => (size[i] ?? n) / n));
    const parts = assemble(build());
    if (Math.abs(k - 1) > 1e-9) for (const { geometry } of parts) geometry.scale(k, k, k);
    return parts;
  };
}

/** A knob on a front panel: a round cap along z from `z0` to `z1`, a white pointer along its face. */
function knob(
  x: number,
  y: number,
  z0: number,
  z1: number,
  radius: number,
  angle: number,
  caps: G[],
  marks: G[],
): void {
  caps.push(alongZ(radius, radius * 0.96, z0, z1, 20).translate(x, y, 0));
  const r = radius * 0.62;
  marks.push(
    box(0.0016, radius * 0.7, 0.0006)
      .rotateZ(angle)
      .translate(x - Math.sin(angle) * r, y + Math.cos(angle) * r, z1 + 0.0003),
  );
}

// ---- tuning fork [0.03, 0.15, 0.012] --------------------------------------------------------

/**
 * A tuning fork standing on its stem: two round prongs joined by a half-circle bend, a flat shank
 * below it with the frequency stamped on its front (+z), a button at its foot to seat in the box.
 */
function tuningFork(stamp: string): Pieces {
  const [H, r, gap] = [0.15, 0.0033, 0.0108];
  const y0 = -H / 2;
  const bend = y0 + 0.052; // the half circle's centre
  const path = [
    v(-gap, H / 2 - 0.0005, 0),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = Math.PI + (i / 8) * Math.PI;
      return v(gap * Math.cos(a), bend + gap * Math.sin(a), 0);
    }),
    v(gap, H / 2 - 0.0005, 0),
  ];
  return {
    body: [tube(path, r, 8), box(0.016, 0.038, 0.007, 0, y0 + 0.025, 0)],
    trim: glyphs(stamp, 0.005, 0.0004).map((g) => g.translate(0, y0 + 0.027, 0.0035)),
    aluminium: [drum(0.0055, 0.0045, y0, y0 + 0.006, 20)],
  };
}

// ---- microphone [0.05, 0.16, 0.05] ----------------------------------------------------------

/**
 * A microphone: the amplifier box it stands on (four feet; on its front the offset screw — a knob
 * with a slot and four marks — a label strip and the power LED), a steel stem to a head turned
 * towards −x (the fork) with a foam windscreen, and the cable from its rear ending in a BNC plug.
 */
function microphone(): Pieces {
  const y0 = -0.08;
  const front = 0.018;
  const feet = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      drum(0.004, 0.004, y0, y0 + 0.002, 10).translate(sx * 0.018, 0, 0.003 + sz * 0.01),
    ),
  );
  const cable = tube(
    [
      v(0.012, y0 + 0.022, -0.012),
      v(0.012, y0 + 0.022, -0.016),
      v(0.012, y0 + 0.018, -0.0195),
      v(0.012, y0 + 0.012, -0.0205),
      v(0.012, y0 + 0.011, -0.0205),
    ],
    0.0015,
    6,
  );
  const ticks = [-0.8, -0.27, 0.27, 0.8].map((k) =>
    box(0.0012, 0.0035, 0.0004)
      .rotateZ(-k * 1.6)
      .translate(
        0.008 + Math.sin(k * 1.6) * 0.0098,
        y0 + 0.025 + Math.cos(k * 1.6) * 0.0098,
        front + 0.0001,
      ),
  );
  return {
    body: [slab(0.044, 0.03, 0.04, 0.004, 0.0015).translate(0, y0 + 0.002, 0.003)],
    steel: [
      rod(0.0035, v(0, y0 + 0.042, 0.003), v(0, y0 + 0.125, 0.003)),
      alongZ(0.0065, 0.0065, front, front + 0.0045, 20).translate(0.008, y0 + 0.025, 0),
      // the BNC plug's collar hanging from the cable's end
      drum(0.0042, 0.0042, y0 + 0.0025, y0 + 0.011, 12).translate(0.012, 0, -0.0205),
    ],
    aluminium: [
      alongX(0.0105, 0.0105, -0.022, 0.006, 20).translate(0, y0 + 0.131, 0.003),
      drum(0.0016, 0.0016, y0, y0 + 0.0025, 8).translate(0.012, 0, -0.0205), // the plug's centre pin
    ],
    'display-dark': [sphere(0.0125, -0.0105, y0 + 0.131, 0.003, 14)],
    trim: [
      ...feet,
      cable,
      box(0.0105, 0.0016, 0.0012, 0.008, y0 + 0.025, front + 0.0049), // the screw's slot
    ],
    'dial-white': [...ticks, box(0.018, 0.007, 0.0005, -0.008, y0 + 0.014, front + 0.00025)],
    'alarm-red': [sphere(0.0022, -0.014, y0 + 0.035, front, 8)],
  };
}

// ---- bench oscilloscope [0.36, 0.22, 0.28] --------------------------------------------------

/** The oscilloscope's screen: its centre (x, y) on the front, its size, its 10 × 8 divisions. */
export const SCOPE_SCREEN = { x: -0.06, y: 0.02, width: 0.14, height: 0.112, columns: 10, rows: 8 };
/** Where the time base's knob and the two sockets stand on the front panel. */
export const SCOPE_PANEL = {
  front: 0.11,
  timeBase: { x: 0.085, y: 0.045 },
  input: { x: 0.115, y: -0.055 },
  trigger: { x: 0.155, y: -0.055 },
} as const;

/**
 * A bench oscilloscope: a case on four feet with a carrying handle; on its front (+z) a bezelled
 * screen with its 10 × 8 grid, the time base's knob with its three settings 5 · 1 · 2 and the
 * fine knob in the middle (a red cap with its CAL mark up), a volts/div knob and two position
 * knobs, two BNC sockets (INPUT with one bar under it, EXT TRIG with two), the power rocker and its
 * lamp; a mains socket at the rear.
 */
export function oscilloscopePieces(): Pieces {
  const S = SCOPE_SCREEN;
  const P = SCOPE_PANEL;
  const y0 = -0.11;
  const front = P.front;
  const caseY = y0 + 0.008;
  const feet = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) =>
      drum(0.012, 0.012, y0, caseY, 14).translate(sx * 0.15, 0, -0.0125 + sz * 0.085),
    ),
  );
  const grid: G[] = [];
  for (let i = 0; i <= S.columns; i++) {
    const x = S.x + (i / S.columns - 0.5) * S.width;
    grid.push(box(i === S.columns / 2 ? 0.0009 : 0.0005, S.height, 0.0004, x, S.y, front + 0.0047));
  }
  for (let j = 0; j <= S.rows; j++) {
    const y = S.y + (j / S.rows - 0.5) * S.height;
    grid.push(box(S.width, j === S.rows / 2 ? 0.0009 : 0.0005, 0.0004, S.x, y, front + 0.0047));
  }
  const caps: G[] = [];
  const marks: G[] = [];
  knob(P.timeBase.x, P.timeBase.y, front, front + 0.011, 0.016, 0, caps, marks);
  // the fine knob: a red cap on the middle, its CAL mark straight up (clicked in)
  const cal: G[] = [
    alongZ(0.0075, 0.0072, front + 0.011, front + 0.0155, 20).translate(
      P.timeBase.x,
      P.timeBase.y,
      0,
    ),
  ];
  marks.push(box(0.0013, 0.006, 0.0006, P.timeBase.x, P.timeBase.y + 0.0035, front + 0.0158));
  [-0.75, 0, 0.75].forEach((a, i) => {
    const text = ['5', '1', '2'][i] ?? '';
    marks.push(
      ...glyphs(text, 0.0055, 0.0004).map((g) =>
        g.translate(
          P.timeBase.x + Math.sin(a) * 0.0245,
          P.timeBase.y + Math.cos(a) * 0.0245,
          front,
        ),
      ),
    );
  });
  knob(0.145, 0.045, front, front + 0.009, 0.0115, 0.6, caps, marks);
  knob(0.085, -0.01, front, front + 0.008, 0.008, -0.4, caps, marks);
  knob(0.145, -0.01, front, front + 0.008, 0.008, 0.3, caps, marks);
  const sockets = [P.input, P.trigger];
  return {
    body: [slab(0.36, 0.245, 0.2, 0.012, 0.003).translate(0, caseY, -0.0125)],
    trim: [
      ...feet,
      box(0.16, 0.132, 0.0035, S.x, S.y + 0.002, front + 0.00175), // the bezel
      ...caps,
      ...sockets.map(({ x, y }) =>
        alongZ(0.0055, 0.0055, front + 0.004, front + 0.0105, 14).translate(x, y, 0),
      ),
      box(0.04, 0.025, 0.004, 0.1, -0.02, -0.1375), // the mains socket at the rear
    ],
    steel: [
      // the carrying handle over the top
      rod(
        0.0035,
        v(-0.1, caseY + 0.2 + 0.0155 - 0.008, -0.0125),
        v(0.1, caseY + 0.2 + 0.0155 - 0.008, -0.0125),
      ),
      box(0.008, 0.0105, 0.008, -0.1, caseY + 0.2 + 0.001, -0.0125),
      box(0.008, 0.0105, 0.008, 0.1, caseY + 0.2 + 0.001, -0.0125),
      // the two BNC sockets
      ...sockets.map(({ x, y }) =>
        alongZ(0.0085, 0.0085, front, front + 0.0095, 18).translate(x, y, 0),
      ),
      ...sockets.map(({ x, y }) =>
        alongZ(0.0015, 0.0015, front + 0.004, front + 0.012, 8).translate(x, y, 0),
      ),
    ],
    'display-dark': [box(S.width + 0.004, S.height + 0.004, 0.0012, S.x, S.y, front + 0.0041)],
    'pipe-teal': grid,
    'dial-white': [
      ...marks,
      box(0.016, 0.0022, 0.0006, P.input.x, P.input.y - 0.014, front),
      box(0.016, 0.0022, 0.0006, P.trigger.x, P.trigger.y - 0.012, front),
      box(0.016, 0.0022, 0.0006, P.trigger.x, P.trigger.y - 0.0165, front),
    ],
    'alarm-red': [
      ...cal,
      box(0.012, 0.018, 0.006, 0.15, 0.082, front + 0.003), // the power rocker
      sphere(0.0028, 0.12, 0.082, front + 0.001, 10), // its lamp
    ],
  };
}

// ---- cursor readout [0.12, 0.05, 0.08] ------------------------------------------------------

/**
 * The cursor readout: a small case on four feet, clipped on the oscilloscope's top by a steel
 * plate at its back (a thumbscrew behind it); on its front (+z) the display window (no reading
 * until a run: three dashes), the cursor buttons and the knob that turns the reading step.
 */
function cursorReadout(): Pieces {
  const y0 = -0.025;
  const caseY = y0 + 0.002;
  const front = 0.035;
  const feet = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => drum(0.005, 0.005, y0, caseY, 10).translate(sx * 0.05, 0, sz * 0.026)),
  );
  const caps: G[] = [];
  const marks: G[] = [];
  knob(0.047, -0.006, front, front + 0.004, 0.0095, 0.5, caps, marks);
  return {
    body: [slab(0.12, 0.07, 0.03, 0.006, 0.002).translate(0, caseY, 0)],
    trim: [...feet, ...caps],
    steel: [
      box(0.06, 0.033, 0.003, -0.01, y0 + 0.0165, -0.0385), // the clip's plate behind the case
      box(0.06, 0.003, 0.012, -0.01, y0 + 0.0015, -0.0315), // its foot, under the case's rear edge
      alongZ(0.004, 0.004, -0.04, -0.0355, 12).translate(-0.01, y0 + 0.024, 0), // the thumbscrew
    ],
    'display-dark': [box(0.056, 0.016, 0.0008, -0.026, -0.008, front + 0.0004)],
    'pipe-teal': glyphs('---', 0.009, 0.0004).map((g) =>
      g.translate(-0.026, -0.008, front + 0.0008),
    ),
    'alarm-red': [
      alongZ(0.0048, 0.0048, front, front + 0.0035, 14).translate(0.01, 0.004, 0),
      alongZ(0.0048, 0.0048, front, front + 0.0035, 14).translate(0.026, 0.004, 0),
    ],
    'dial-white': marks,
  };
}

/** The sound-frequency bench's props: forks by their stamp, the microphone, the oscilloscope, the readout. */
export const SOUND_FREQUENCY_PROPS = {
  'tuning-fork-256': sized([0.03, 0.15, 0.012], () => tuningFork('256')),
  'tuning-fork-320': sized([0.03, 0.15, 0.012], () => tuningFork('320')),
  'tuning-fork-384': sized([0.03, 0.15, 0.012], () => tuningFork('384')),
  'tuning-fork-440': sized([0.03, 0.15, 0.012], () => tuningFork('440')),
  'tuning-fork-512': sized([0.03, 0.15, 0.012], () => tuningFork('512')),
  'bench-microphone': sized([0.05, 0.16, 0.05], microphone),
  'bench-oscilloscope': sized([0.36, 0.22, 0.28], oscilloscopePieces),
  'cursor-readout': sized([0.12, 0.05, 0.08], cursorReadout),
} satisfies Partial<Record<Prop, PropBuilder>>;
