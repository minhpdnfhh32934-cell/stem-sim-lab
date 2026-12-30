import * as THREE from 'three';
import type { RoomDefinition } from '../../../world/definitions';
import { slab } from '../assembly';
import { box, drum, rod } from '../props/parts';
import { daylit } from './daylight';
import {
  type DressPart,
  footprint,
  onWall,
  Pieces,
  type SizeOf,
  wallBox,
  type WallFrame,
  wallFrames,
  WallPlan,
} from './frame';
import { glaze } from './glazing';
import { painted } from './paint';

// The lived-in rooms (the preparation room, the teacher's): a window over the desk and over the
// bed, a painted wall, a white base, and what somebody left there: a notebook, a mug, books, a
// plant, a blanket, a rug. What stands in the room decides what it gets, never its id. All of it
// is one painted draw and the panes one more; nothing here can be taken or clicked. The sky's light
// through the windows is painted in too (`daylit`): the walls beside them are the lightest.

const WHITE = '#f8f9f9';
/** The walls' warm white, and the pale blue of the one by the bed. */
const WALL = '#fdf9f0';
const BED_WALL = '#d0e2ec';
const OAK = '#e2b985';
const PAPER = '#f7f3e8';
/** Book cloth, and a book's pages. */
const BOOKS = ['#2e5a7a', '#c9a24a', '#8c4a3c', '#3f7d6b', '#e6e1d3', '#6a5a8c', '#d9714e'];
const LEAVES = ['#4f8a4b', '#6aa35c', '#3f7440'];

/** The shell's own skirting is 0.1 high and 12 mm deep: the white base covers it. */
const BASE = 0.104;
const BASE_D = 0.014;
/** The windows' sills: low enough to see the town down there from the room's middle. */
const SILL = 1;
/** Paint on a wall: thin, so that High's sockets still stand out of it. */
const PAINT_D = 0.004;
/** The walls' paint in pieces this small (m), so that the window's light falls off softly on it. */
const PATCH = 0.3;

type Box = NonNullable<ReturnType<typeof footprint>>;
const long = ([x0, , z0, x1, , z1]: Box) => Math.max(x1 - x0, z1 - z0);

export function home(room: RoomDefinition, sizeOf: SizeOf): DressPart[] {
  const out = new Pieces();
  const floor = room.bounds.min[1];
  const height = room.bounds.max[1] - floor;
  const frames = wallFrames(room);
  const plans = new Map(frames.map((f) => [f, new WallPlan(room, f, sizeOf)]));
  const clear = (f: WallFrame, a0: number, a1: number, y0: number, y1: number) =>
    plans.get(f)?.clear({ a0, a1, y0, y1 }, 0.3, 0.3) ?? false;
  const standing = room.placements
    .map((p) => footprint(p, sizeOf))
    .filter((b): b is Box => b !== null && Math.abs(b[1] - floor) < 0.01);
  // Known by its size: a bed is low and two metres long, a desk table-high and a metre wide.
  const find = (y0: number, y1: number, length: number) =>
    standing.find((b) => b[4] - floor > y0 && b[4] - floor < y1 && long(b) >= length);
  const bed = find(0.4, 0.6, 1.8);
  const desk = find(0.7, 0.8, 1);

  /** The stretch of a wall over a piece of furniture, a hand from the corners. */
  const over = (f: WallFrame, b: Box, more: number): [number, number] => {
    const [b0, b1] = along(f, b);
    return [Math.max(b0 - more, f.span[0] + 0.12), Math.min(b1 + more, f.span[1] - 0.12)];
  };
  const bedWall = bed && beside(frames, bed);
  const deskWall = desk && beside(frames, desk);
  const deskSpan = desk && deskWall && over(deskWall, desk, 0.05);
  // Free over the desk: a room to live in. A board hangs there: the teacher's, its far wall panelled.
  const free = deskWall && deskSpan ? clear(deskWall, ...deskSpan, SILL, 2.35) : false;
  const panelled =
    deskWall && !free
      ? frames.find((f) => f.alongX === deskWall.alongX && f !== deskWall)
      : undefined;

  for (const [f, plan] of plans) {
    for (const [a0, a1] of plan.runs(0, BASE, true, 0)) {
      out.add('paint', painted(wallBox(f, a0, a1, 0, BASE, 0, BASE_D), WHITE));
    }
    if (f === panelled) {
      panels(out, f, plan, height);
      continue;
    }
    const color = f === bedWall && !panelled ? BED_WALL : WALL;
    for (const [y0, y1] of storeys(plan, height)) {
      for (const [a0, a1] of plan.runs(y0, y1, true, 0)) {
        out.add('paint', painted(paper(f, a0, a1, y0, y1), color));
      }
    }
  }

  if (bed && bedWall) {
    const [a0, a1] = over(bedWall, bed, 0.1);
    if (clear(bedWall, a0, a1, SILL, 2.35)) {
      window(out, bedWall, a0, a1, SILL, [(a0 + a1) / 2]);
      sill(out, bedWall, a0, a1, SILL);
    }
    blanket(out, bed);
    // Three small pictures over its head (not across a panelled wall's fields).
    const head = frames.find((f) => f.alongX !== bedWall.alongX && f.inward < 0);
    if (head && head !== panelled) {
      const [h0, h1] = along(head, bed);
      if (clear(head, h0, h1, 1.3, 1.8)) {
        for (const i of [-1, 0, 1]) {
          picture(out, onWall(head, (h0 + h1) / 2 + 0.34 * i, 1.55, 0), 0.25, 0.32, i + 1);
        }
      }
    }
  }

  if (desk && deskWall && deskSpan) {
    const [b0, b1] = along(deskWall, desk);
    // x along the wall from the desk's middle, y up from `y`, z out of the wall.
    const set = (pieces: THREE.BufferGeometry[], y: number) => {
      const place = onWall(deskWall, (b0 + b1) / 2, y, 0);
      out.add('paint', ...pieces.map((g) => g.applyMatrix4(place)));
    };
    set(free ? studies() : papers(), desk[4] - floor);
    if (free) {
      window(out, deskWall, ...deskSpan, SILL, [(b0 + b1) / 2]);
      sill(out, deskWall, ...deskSpan, SILL);
      set(plant(-0.42, 0.065, 0.05, 0.2), SILL);
      shelf(out, frames, desk, clear);
    }
    rug(out, room, deskWall);
  }
  const parts = out.parts();
  return daylit(parts);
}

/** A sheet of paint on a wall, in patches. */
function paper(f: WallFrame, a0: number, a1: number, y0: number, y1: number): THREE.BufferGeometry {
  const [w, h] = [a1 - a0, y1 - y0];
  return new THREE.PlaneGeometry(w, h, Math.ceil(w / PATCH), Math.ceil(h / PATCH)).applyMatrix4(
    onWall(f, (a0 + a1) / 2, (y0 + y1) / 2, PAINT_D),
  );
}

/** A wall over its base in two heights, split at its doorways' top (a run is cut over its height). */
function storeys(plan: WallPlan, height: number): (readonly [number, number])[] {
  const lintel = Math.max(BASE, ...plan.openings.map((o) => o.y1));
  return (
    [
      [BASE, lintel],
      [lintel, height],
    ] as const
  ).filter(([y0, y1]) => y1 - y0 > 0.01);
}

/** The wall a piece of furniture stands along: beside its longer side, the nearer one. */
function beside(frames: readonly WallFrame[], b: Box): WallFrame {
  const alongX = b[3] - b[0] >= b[5] - b[2];
  const gap = (f: WallFrame) => {
    const [n0, n1] = f.alongX ? [b[2], b[5]] : [b[0], b[3]];
    return f.inward > 0 ? n0 - f.at : f.at - n1;
  };
  const [first, ...rest] = frames.filter((f) => f.alongX === alongX) as [WallFrame, WallFrame];
  return rest.reduce((best, f) => (gap(f) < gap(best) ? f : best), first);
}

/** A box's stretch along a wall. */
const along = (f: WallFrame, b: Box): [number, number] => (f.alongX ? [b[0], b[3]] : [b[2], b[5]]);

/** A wooden window up to 2.35 m, a rail across its upper third. */
function window(
  out: Pieces,
  f: WallFrame,
  a0: number,
  a1: number,
  y0: number,
  uprights: readonly number[],
): void {
  const rails = [2.35 - (2.35 - y0) / 3];
  glaze(
    out,
    f,
    { a0, a1, y0, y1: 2.35 },
    { color: OAK, edge: 0.06, deep: 0.045, bar: 0.035, uprights, rails },
  );
}

/** A window's sill board, its top at `y`. */
function sill(out: Pieces, f: WallFrame, a0: number, a1: number, y: number): void {
  out.add('paint', painted(wallBox(f, a0 - 0.09, a1 + 0.09, y - 0.03, y, 0, 0.12), OAK));
}

/** A small plant in a white pot, standing at (x, z) on y = 0. */
function plant(x: number, z: number, r: number, h: number): THREE.BufferGeometry[] {
  const pot = 0.42 * h;
  const pieces: THREE.BufferGeometry[] = [
    painted(drum(0.75 * r, r, 0, pot, 16), WHITE),
    painted(drum(0.9 * r, 0.9 * r, pot, pot + 0.002, 16), '#5a4636'),
  ];
  for (let i = 0; i < 11; i++) {
    // Leaves: flat almonds fanned round the stem, the inner ones steeper.
    const [turn, lean, length] = [2.4 * i, 0.25 + 0.075 * i, (0.62 - 0.02 * i) * h];
    pieces.push(
      painted(
        new THREE.SphereGeometry(1, 6, 5)
          .scale(0.17 * length, length / 2, 0.035 * length)
          .translate(0, length / 2, 0)
          .rotateX(lean)
          .rotateY(turn)
          .translate(0, pot, 0),
        LEAVES[i % LEAVES.length] ?? '#4f8a4b',
      ),
    );
  }
  return pieces.map((g) => g.translate(x, 0, z));
}

/** A closed book lying on y = 0 (its spine along x), centred at (0, 0). */
function book(w: number, d: number, t: number, cloth: string): THREE.BufferGeometry[] {
  return [
    painted(box(w, 0.003, d, 0, 0.0015, 0), cloth),
    painted(box(w, 0.003, d, 0, t - 0.0015, 0), cloth),
    painted(box(w, t, 0.004, 0, t / 2, 0.002 - d / 2), cloth),
    painted(box(w - 0.008, t - 0.006, d - 0.01, 0, t / 2, -0.001), PAPER),
  ];
}

/** What is on the desk: x along it from its middle, y from its top, z out from the wall. */
function studies(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  // An open notebook with its pen.
  const notebook = [
    painted(box(0.32, 0.004, 0.22, 0, 0.002, 0), '#2e5a7a'),
    painted(box(0.15, 0.008, 0.21, 0, 0, 0).rotateZ(0.03).translate(-0.077, 0.01, 0), PAPER),
    painted(box(0.15, 0.008, 0.21, 0, 0, 0).rotateZ(-0.03).translate(0.077, 0.01, 0), PAPER),
    painted(
      rod(0.004, new THREE.Vector3(0.05, 0.02, -0.06), new THREE.Vector3(0.12, 0.018, 0.06), 6),
      '#d9714e',
    ),
  ];
  for (let i = 0; i < 6; i++) {
    const y = -0.07 + 0.025 * i;
    notebook.push(
      painted(
        box(i === 5 ? 0.06 : 0.11, 0.0005, 0.003, i === 5 ? -0.1 : -0.077, 0.0157, y),
        '#9fb4c4',
      ),
    );
  }
  out.push(...notebook.map((g) => g.rotateY(0.12).translate(-0.04, 0, 0.6)));
  // Three books, laid down not quite square.
  let y = 0;
  [
    [0.25, 0.18, 0.032, 0.1],
    [0.23, 0.165, 0.024, -0.12],
    [0.2, 0.14, 0.028, 0.22],
  ].forEach(([w = 0, d = 0, t = 0, turn = 0], i) => {
    const cloth = BOOKS[(2 * i + 3) % BOOKS.length] ?? WHITE;
    out.push(...book(w, d, t, cloth).map((g) => g.rotateY(turn).translate(-0.42, y, 0.4)));
    y += t;
  });
  // A mug, and a cup of pencils.
  const [mx, mz] = [0.2, 0.66];
  out.push(
    painted(drum(0.034, 0.038, 0, 0.09, 20), '#d9714e').translate(mx, 0, mz),
    painted(drum(0.033, 0.033, 0.0901, 0.0905, 20), '#4a2f20').translate(mx, 0, mz),
    painted(new THREE.TorusGeometry(0.024, 0.005, 6, 14), '#d9714e').translate(
      mx + 0.044,
      0.046,
      mz,
    ),
    painted(drum(0.034, 0.034, 0, 0.1, 16), '#8fa3b3').translate(-0.17, 0, 0.3),
  );
  ['#c9a24a', '#2e5a7a', '#3f7d6b', '#8c4a3c'].forEach((color, i) => {
    const [dx, dz] = [0.02 * Math.cos(1.7 * i), 0.02 * Math.sin(1.7 * i)];
    const [from, to] = [
      new THREE.Vector3(-0.17 - dx, 0.04, 0.3 - dz),
      new THREE.Vector3(-0.17 + 1.3 * dx, 0.17 + 0.012 * i, 0.3 + 1.3 * dz),
    ];
    out.push(painted(rod(0.0038, from, to, 6), color));
  });
  return out;
}

/** What is on a teacher's desk: a keyboard, a stack of papers, two books (in `studies`' frame). */
function papers(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [painted(slab(0.36, 0.13, 0.014, 0.012, 0.004), '#d5dbe0')];
  for (let row = 0; row < 4; row++) {
    for (let k = 0; k < 12; k++) {
      if (row === 3 && k > 2 && k < 9) continue;
      out.push(
        painted(
          box(0.023, 0.005, 0.021, -0.151 + 0.0275 * k, 0.016, 0.027 * row - 0.041),
          '#f8f9f9',
        ),
      );
    }
  }
  out.push(painted(box(0.16, 0.005, 0.021, 0, 0.016, 0.04), '#f8f9f9')); // the space bar
  for (const g of out) g.translate(0, 0, 0.5);
  // Papers to mark, each sheet a little askew, and a red pen.
  for (let i = 0; i < 7; i++) {
    out.push(
      painted(box(0.21, 0.0045, 0.297, 0, 0.0025 + 0.005 * i, 0), i % 2 ? PAPER : WHITE)
        .rotateY(0.05 * Math.sin(2.4 * i))
        .translate(-0.4, 0, 0.5),
    );
  }
  const pen = [
    new THREE.Vector3(-0.45, 0.039, 0.42),
    new THREE.Vector3(-0.36, 0.039, 0.54),
  ] as const;
  out.push(painted(rod(0.004, pen[0], pen[1], 6), '#8c4a3c'));
  out.push(
    ...book(0.25, 0.18, 0.034, '#2e5a7a').map((g) => g.rotateY(-0.1).translate(0.43, 0, 0.42)),
  );
  out.push(
    ...book(0.22, 0.16, 0.026, '#c9a24a').map((g) => g.rotateY(0.16).translate(0.43, 0.034, 0.42)),
  );
  return out;
}

/** A wall panelled in slate green: tall fields between a base, a rail at the desk's height and a top. */
function panels(out: Pieces, f: WallFrame, plan: WallPlan, height: number): void {
  const [field, raised] = ['#86a093', '#9ab3a6'];
  const add = (a0: number, a1: number, y0: number, y1: number, d: number, color: string) =>
    out.add('paint', painted(wallBox(f, a0, a1, y0, y1, 0, d), color));
  for (const [y0, y1] of storeys(plan, height)) {
    for (const [a0, a1] of plan.runs(y0, y1, true, 0)) add(a0, a1, y0, y1, PAINT_D + 0.002, field);
  }
  for (const [y0, y1] of [
    [0.2, 0.86],
    [0.98, height - 0.12],
  ] as const) {
    for (const [r0, r1] of plan.runs(y0, y1, true, 0)) {
      const n = Math.max(1, Math.round((r1 - r0) / 0.72));
      const step = (r1 - r0) / n;
      if (step < 0.3) continue;
      for (let i = 0; i < n; i++) {
        add(r0 + i * step + 0.05, r0 + (i + 1) * step - 0.05, y0, y1, 0.011, raised);
      }
    }
  }
  for (const [a0, a1] of plan.runs(0.9, 0.94, true, 0)) add(a0, a1, 0.9, 0.94, BASE_D, raised);
}

/** A shelf on the side wall by the desk, over its end: books, some leaning, and a plant. */
function shelf(
  out: Pieces,
  frames: readonly WallFrame[],
  desk: Box,
  clear: (f: WallFrame, a0: number, a1: number, y0: number, y1: number) => boolean,
): void {
  const f = frames.find((w) => {
    const [n0, n1] = w.alongX ? [desk[2], desk[5]] : [desk[0], desk[3]];
    const gap = w.inward > 0 ? n0 - w.at : w.at - n1;
    return w !== beside(frames, desk) && gap < 0.35;
  });
  if (!f) return;
  const [length, y, mid] = [1.15, 1.42, (along(f, desk)[0] + along(f, desk)[1]) / 2 + 0.12];
  if (!clear(f, mid - length / 2, mid + length / 2, y - 0.1, y + 0.4)) return;
  const place = onWall(f, mid, y, 0);
  const add = (...pieces: THREE.BufferGeometry[]) =>
    out.add('paint', ...pieces.map((g) => g.applyMatrix4(place)));
  add(painted(box(length, 0.028, 0.2, 0, -0.014, 0.1), OAK));
  for (const x of [-0.4, 0.4]) {
    add(painted(box(0.02, 0.09, 0.02, x, -0.073, 0.014), '#3a424b'));
    add(painted(box(0.02, 0.014, 0.16, x, -0.035, 0.084), '#3a424b'));
  }
  let x = -0.5;
  [0.031, 0.024, 0.038, 0.027, 0.033, 0.022, 0.036, 0.029, 0.026, 0.034].forEach((t, i) => {
    const [h, d] = [0.2 + 0.028 * ((i * 5) % 4), 0.135 + 0.012 * ((i * 3) % 3)];
    const cloth = BOOKS[(i * 3) % BOOKS.length] ?? WHITE;
    // Standing: a lying book turned up, its spine to the room; the last one leans on the others.
    const lean = i === 9 ? 0.2 : 0;
    add(
      ...book(h, d, t, cloth).map((g) =>
        g
          .rotateY(Math.PI)
          .rotateZ(Math.PI / 2)
          .translate(t / 2, h / 2, 0)
          .rotateZ(lean)
          .translate(x + (i === 9 ? 0.05 : 0), 0, 0.025 + d / 2),
      ),
    );
    x += t + 0.002;
  });
  add(...plant(0.38, 0.1, 0.07, 0.3));
  if (clear(f, mid - 0.4, mid + 0.4, y + 0.42, y + 0.95)) {
    picture(out, onWall(f, mid - 0.05, y + 0.7, 0), 0.72, 0.46, 0);
  }
}

/** The pictures' skies, suns and hills (far to near): a morning, an evening, a night. */
const VIEWS = [
  { sky: '#bcdcf2', sun: '#fff3cf', hills: ['#8fb4c4', '#7aa87c', '#4f8a4b'] },
  { sky: '#f6c99a', sun: '#fff0d0', hills: ['#c98a86', '#8a6a86', '#4f4a6e'] },
  { sky: '#24365c', sun: '#f3ecd2', hills: ['#3a5480', '#2c4468', '#1c2c48'] },
] as const;

/** A framed landscape w × h, flat on a wall at `place`: a sky, its sun or moon, three hill lines. */
function picture(out: Pieces, place: THREE.Matrix4, w: number, h: number, view: number): void {
  const { sky, sun, hills } = VIEWS[view % VIEWS.length] ?? VIEWS[0];
  const add = (g: THREE.BufferGeometry, color: string) =>
    out.add('paint', painted(g, color).applyMatrix4(place));
  add(box(w, h, 0.01, 0, 0, 0.005), OAK);
  add(box(w - 0.03, h - 0.03, 0.001, 0, 0, 0.0105), PAPER);
  const [iw, ih] = [w - 0.09, h - 0.09];
  add(box(iw, ih, 0.0005, 0, 0, 0.01125), sky);
  add(
    new THREE.CircleGeometry(0.09 * Math.min(w, h) + 0.008, 20).translate(
      0.2 * iw,
      0.22 * ih,
      0.0118,
    ),
    sun,
  );
  hills.forEach((color, k) => {
    // A ridge of two sines over the picture's foot, drawn as a strip.
    const n = 16;
    const strip = new THREE.PlaneGeometry(iw, 1, n, 1);
    const p = strip.getAttribute('position');
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const ridge =
        0.52 - 0.15 * k + 0.09 * Math.sin(5 * t + 2.1 * k + view) + 0.04 * Math.sin(11 * t + k);
      p.setY(i, (ridge - 0.5) * ih);
      p.setY(i + n + 1, -ih / 2);
    }
    add(strip.translate(0, 0, 0.0121 + 0.0003 * k), color);
  });
}

/** A folded blanket across the foot of the bed (its low-z end), on the mattress (0.39 m). */
function blanket(out: Pieces, [x0, y0, z0, x1]: Box): void {
  const [w, x, z] = [x1 - x0 - 0.03, (x0 + x1) / 2, z0 + 0.36];
  const fold = (t: number, d: number, y: number, dz: number, color: string) =>
    out.add(
      'paint',
      painted(slab(w, d, t, 0.03, 0.009).translate(x, y0 + 0.386 + y, z + dz), color),
    );
  fold(0.026, 0.46, 0, 0, '#d8a23c');
  fold(0.026, 0.44, 0.025, 0.004, '#e3b457');
  // Two woven stripes on the upper fold.
  for (const dz of [-0.13, 0.13]) {
    out.add('paint', painted(box(w - 0.02, 0.001, 0.03, x, y0 + 0.4378, z + dz), PAPER));
  }
}

/** A rug on the free floor, 1.05 m clear of the desk's wall: a border and two lines, 6 mm high. */
function rug(out: Pieces, room: RoomDefinition, f: WallFrame): void {
  const { min, max } = room.bounds;
  const place = onWall(f, f.alongX ? (min[0] + max[0]) / 2 : (min[2] + max[2]) / 2, 0, 1.05 + 0.7);
  const add = (g: THREE.BufferGeometry, color: string) =>
    out.add('paint', painted(g, color).applyMatrix4(place));
  add(slab(2, 1.4, 0.006, 0.03, 0.002), '#2b3b52');
  const line = (inset: number, t: number, color: string) => {
    const [x, z] = [1 - inset, 0.7 - inset];
    for (const s of [-1, 1]) {
      add(box(2 * x + t, 0.001, t, 0, 0.0062, s * z), color);
      add(box(t, 0.001, 2 * z - t, s * x, 0.0062, 0), color);
    }
  };
  line(0.1, 0.035, '#c9d6dd');
  line(0.165, 0.012, '#d8a23c');
}
