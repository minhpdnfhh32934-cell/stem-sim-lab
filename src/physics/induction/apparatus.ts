/**
 * The apparatus of "Cảm ứng điện từ" on the bench, in metres: a coil of copper wire on its former,
 * a panel of centre-zero voltmeters (with a lamp each for the generator) and the school generator
 * itself. The generator is built in the lesson's own axes (B⃗ along +x, the axle along +y) inside a
 * group that lies on its side: B⃗ then points down, from the north pole on top to the south pole.
 */
import * as THREE from 'three';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { sci } from '@/ui/sciNumber';
import { BENCH, addFieldArrows, addPoles, type PoleShape } from '../magnetic/apparatus';
import { addSocket, type BenchMaterials, type Built, type Socket } from '../magnetic/bench';
import { canvasOf, printed } from '../view3d/props';

/* ───────── The coil ───────── */

/** Half the side of the coil (to the middle of its winding) and half its width along n⃗ (m). */
export const SIDE = 0.052;
export const WIDTH = 0.0085;
const WIRE = 0.0013;

/** Points and outward directions round a rectangle of half sides y, z with rounded corners. */
function rounded(y: number, z: number, r: number, perCorner: number) {
  const out: { p: [number, number]; n: [number, number] }[] = [];
  for (const [i, [sy, sz]] of (
    [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ] as const
  ).entries())
    for (let k = 0; k <= perCorner; k++) {
      const a = Math.PI / 2 - ((i + k / perCorner) * Math.PI) / 2;
      const n: [number, number] = [Math.cos(a), Math.sin(a)];
      out.push({ p: [sy * (y - r) + r * n[0], sz * (z - r) + r * n[1]], n });
    }
  return out;
}

/**
 * One closed turn of wire in the plane x = `x`, lying round a rectangle of half sides `y`, `z`.
 * The corner order runs with the outward direction: (+y, +z), (+y, −z), (−y, −z), (−y, +z).
 */
export function turnOfWire(
  y: number,
  z: number,
  r: number,
  x = 0,
  corner = 0.009,
  perCorner = 3,
  sides = 6,
): THREE.BufferGeometry {
  // Outward at the corner (sy, sz) = (1, 1) sweeps from +z to +y: start a quarter turn earlier.
  const path = rounded(y, z, corner, perCorner);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  path.forEach(({ p, n }, i) => {
    for (let j = 0; j < sides; j++) {
      const a = (2 * Math.PI * j) / sides;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      position.push(x + r * s, p[0] + r * c * n[0], p[1] + r * c * n[1]);
      normal.push(s, c * n[0], c * n[1]);
      uv.push(i / path.length, j / sides);
      const [i2, j2] = [((i + 1) % path.length) * sides, (j + 1) % sides];
      const at = i * sides;
      index.push(at + j, at + j2, i2 + j, i2 + j, at + j2, i2 + j2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/**
 * A square coil round the origin of the builder's frame, its normal along +x: strands of copper on
 * a former. `long`: half its length along y (the coils of a three-phase machine nest).
 */
export function addCoil(
  b: Built,
  m: BenchMaterials,
  former: THREE.Material,
  long = SIDE,
  strands = 6,
): void {
  const pitch = (2 * (WIDTH - 0.0015)) / strands;
  for (let layer = 0; layer < 2; layer++)
    for (let i = 0; i < strands; i++) {
      const out = layer * 1.8 * WIRE;
      b.add(m.copper, turnOfWire(long + out, SIDE + out, WIRE, pitch * (i - (strands - 1) / 2)));
    }
  // The former: a flat frame under the wire and a cheek on each side of it.
  const cheek = (x: number, outer: number, inner: number, t: number) => {
    const plate = new THREE.Shape(
      rounded(long + outer, SIDE + outer, 0.01, 3).map(({ p }) => new THREE.Vector2(-p[1], p[0])),
    );
    plate.holes.push(
      new THREE.Path(
        rounded(long - inner, SIDE - inner, 0.006, 3).map(
          ({ p }) => new THREE.Vector2(-p[1], p[0]),
        ),
      ),
    );
    b.add(
      former,
      new THREE.ExtrudeGeometry(plate, { depth: t, bevelEnabled: false }),
      [x - t / 2, 0, 0],
      [0, Math.PI / 2, 0],
    );
  };
  cheek(0, -0.0016, 0.006, 2 * WIDTH);
  for (const side of [-1, 1]) cheek(side * WIDTH, 0.0045, 0.006, 0.0014);
}

export interface Film {
  /** |Φ| in shares of its largest: the film inside the coil is as strong as the flux. */
  set: (share: number) => void;
  /** The height of the coil's middle in the parent. */
  at: (y: number) => void;
}

/** The surface S of the coil as a thin film in the field's colour. */
export function addFilm(kit: SceneKit, parent: THREE.Object3D, long = SIDE): Film {
  const material = kit.own(
    new THREE.MeshBasicMaterial({
      color: kit.color('--chart-2'),
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      forceSinglePass: true,
    }),
  );
  const film = kit.mesh(
    kit.geometry(
      new THREE.PlaneGeometry(2 * (SIDE - 0.006), 2 * (long - 0.006)).rotateY(Math.PI / 2),
    ),
    material,
    parent,
  );
  film.name = 'ind-flux';
  return {
    at: (y) => film.position.setY(y),
    set(share) {
      material.opacity = 0.5 * share;
      film.visible = share > 1e-6;
    },
  };
}

/* ───────── The panel of instruments ───────── */

/** Half swing of a pointer (rad). */
export const SWING = (48 * Math.PI) / 180;

interface PanelShape {
  w: number;
  h: number;
  d: number;
  /** The dial's window and the pointer's length. */
  dial: { w: number; h: number; needle: number };
}
const ONE: PanelShape = { w: 0.196, h: 0.15, d: 0.07, dial: { w: 0.172, h: 0.098, needle: 0.078 } };
const THREE_ROWS: PanelShape = {
  w: 0.186,
  h: 0.25,
  d: 0.07,
  dial: { w: 0.122, h: 0.06, needle: 0.043 },
};
/** Height of the strip with the sockets under the dials. */
const STRIP = 0.042;
const LAMP_R = 0.0125;
/** Height of a pointer's pivot over the lower edge of its dial (m). */
const PIVOT = 0.002;

/** The printed face: zero in the middle, five or four divisions each way, the unit (or 10ⁿ V). */
function dialFace(
  kit: SceneKit,
  shape: PanelShape,
  full: number,
  name: string,
  locale: Locale,
): THREE.Material {
  const { w, h, needle } = shape.dial;
  const W = 768;
  const px = W / w;
  const H = Math.round(h * px);
  const ctx = canvasOf(W, H);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = ctx.strokeStyle = kit.color('--place-ink');
    const [cx, cy] = [W / 2, H - PIVOT * px];
    const R = needle * px * 0.96;
    const parts = full.toExponential().startsWith('2') ? 4 : 5;
    const exp = Math.floor(Math.log10(full) + 1e-9);
    const plain = exp >= -2 && exp <= 3;
    const unit = plain ? 'V' : `× ${sci(locale, 10 ** exp)} V`;
    const shown = plain ? full : full / 10 ** exp;
    ctx.lineWidth = 0.0006 * px;
    ctx.beginPath();
    ctx.arc(cx, cy, R, -Math.PI / 2 - SWING, -Math.PI / 2 + SWING);
    ctx.stroke();
    const size = 0.0128 * px * (h > 0.08 ? 1 : 0.76);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = -parts * 4; i <= parts * 4; i++) {
      const a = (SWING * i) / (parts * 4);
      const [s, c] = [Math.sin(a), -Math.cos(a)];
      const major = i % 4 === 0;
      const tick = (major ? 0.0052 : 0.003) * px;
      ctx.lineWidth = (major ? 0.0011 : 0.0006) * px;
      ctx.beginPath();
      ctx.moveTo(cx + s * R, cy + c * R);
      ctx.lineTo(cx + s * (R + tick), cy + c * (R + tick));
      ctx.stroke();
      if (i % (parts * 2) !== 0) continue;
      ctx.font = `700 ${String(Math.round(size))}px Inter, sans-serif`;
      const value = formatNumber(locale, Math.abs((shown * i) / (parts * 4)));
      const sign = i < 0 ? '−' : i > 0 ? '+' : '';
      const away = R + tick + size * 0.62;
      ctx.fillText(`${sign}${value}`, cx + s * away, cy + c * away);
    }
    ctx.font = `800 ${String(Math.round(size * 1.35))}px Inter, sans-serif`;
    ctx.fillText(unit, cx, cy - R * 0.5);
    if (name) {
      ctx.textAlign = 'left';
      ctx.fillText(name, 0.004 * px, 0.011 * px);
    }
  }
  const map = printed(kit, ctx);
  return kit.own(
    new THREE.MeshStandardMaterial({
      color: map ? NEUTRAL : kit.color('--place-label'),
      map,
      roughness: 0.6,
    }),
  );
}

export interface Panel {
  sockets: Socket[];
  /** The top of the panel, for the name of what it shows. */
  top: Vec3;
  /** Turns the pointers to the readings (V) and lights the lamps by (reading / peak)². */
  set: (readings: readonly number[]) => void;
  /** The angles of the pointers from the zero (rad, + to the right). */
  angles: () => number[];
}

/**
 * A panel standing at `at`, turned by `turn`: one centre-zero voltmeter for each colour of
 * `needles`, of range `full`, with a small lamp beside each when `peak` is given.
 */
export function addPanel(
  kit: SceneKit,
  b: Built,
  m: BenchMaterials,
  parent: THREE.Object3D,
  o: {
    at: Vec3;
    turn: number;
    full: number;
    needles: readonly { color: string; name: string }[];
    peak?: number;
    sockets: number;
    locale: Locale;
  },
): Panel {
  const rows = o.needles.length;
  const shape = rows > 1 ? THREE_ROWS : ONE;
  const { d, dial } = shape;
  const lamps = o.peak !== undefined;
  // Room for the lamps on the right of the dials.
  const w = shape.w + (lamps && rows === 1 ? 0.04 : 0);
  const left = lamps ? -0.02 : 0;
  b.from(o.at, o.turn);
  b.box(m.shell, [w, shape.h, d], [0, shape.h / 2 + 0.004, 0], 0.005);
  for (const x of [-1, 1]) b.box(m.dark, [0.02, 0.004, d - 0.01], [x * (w / 2 - 0.022), 0.002, 0]);
  const front = d / 2;
  b.box(m.dark, [w - 0.012, STRIP - 0.01, 0.003], [0, 0.026, front + 0.0005], 0.001);

  const angles = new Float64Array(rows);
  const pointers: THREE.Group[] = [];
  const pitch = (shape.h - STRIP - 0.004) / rows;
  const lampAt: Vec3[] = [];
  o.needles.forEach(({ color, name }, i) => {
    const y = shape.h - 0.004 - pitch * (i + 0.5);
    const face = kit.mesh(
      kit.shared(`dial|${String(dial.w)}`, () => new THREE.PlaneGeometry(dial.w, dial.h)),
      dialFace(kit, shape, o.full, name, o.locale),
      parent,
    );
    face.position.set(...b.point([left, y, front + 0.0012]));
    face.rotation.y = o.turn;
    // The rim, and the cover over the pointer's pivot.
    const rim = 0.003;
    for (const s of [-1, 1]) {
      b.box(
        m.dark,
        [dial.w + 2 * rim, rim, 0.005],
        [left, y + (s * (dial.h + rim)) / 2, front + 0.001],
      );
      b.box(m.dark, [rim, dial.h, 0.005], [left + (s * (dial.w + rim)) / 2, y, front + 0.001]);
    }
    const pivotY = y - dial.h / 2 + PIVOT;
    const hub = dial.needle * 0.17;
    b.rod(
      m.dark,
      hub,
      0.006,
      [left, pivotY + 0.001, front + 0.004],
      [Math.PI / 2, 0, 0],
      hub - 0.001,
      24,
    );
    const pointer = new THREE.Group();
    pointer.name = `ind-needle-${String(i + 1)}`;
    pointer.position.set(...b.point([left, pivotY, front + 0.0032]));
    pointer.rotation.order = 'YXZ';
    pointer.rotation.y = o.turn;
    parent.add(pointer);
    const bar = kit.mesh(
      kit.shared(`pointer|${String(dial.needle)}`, () =>
        new THREE.BoxGeometry(0.0017, dial.needle, 0.0008).translate(0, dial.needle / 2, 0),
      ),
      kit.solid(color, { roughness: 0.4 }),
      pointer,
    );
    bar.castShadow = true;
    pointers.push(pointer);
    if (lamps) lampAt.push([left + dial.w / 2 + (w / 2 - left - dial.w / 2) / 2, y, front]);
  });

  // A lamp: a brass ring in the panel and a frosted bulb standing out of it.
  let glow: ((i: number, share: number) => void) | null = null;
  if (lamps) {
    for (const p of lampAt)
      b.rod(
        m.brass,
        LAMP_R + 0.003,
        0.012,
        [p[0], p[1], p[2] + 0.005],
        [Math.PI / 2, 0, 0],
        LAMP_R + 0.002,
        24,
      );
    // Not so bright that a quarter of the power already looks like all of it.
    const bright = kit.hdr ? 1.1 : 0.8;
    const bulb = kit.own(new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.25 }));
    const light = kit.own(
      new THREE.MeshBasicMaterial({
        color: NEUTRAL,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    light.userData.bloom = kit.hdr;
    const glass = kit.instanced(kit.sphere(), bulb, rows, parent);
    const lit = kit.instanced(kit.sphere(), light, rows, parent);
    glass.name = 'ind-lamps';
    lit.name = 'ind-lamps-lit';
    const m4 = new THREE.Matrix4();
    const off = new THREE.Color(kit.color('--place-paint-white')).multiplyScalar(0.2);
    lampAt.forEach((p, i) => {
      const at = b.point([p[0], p[1], p[2] + 0.014]);
      glass.setMatrixAt(i, m4.makeScale(LAMP_R, LAMP_R, LAMP_R).setPosition(...at));
      glass.setColorAt(i, off);
      lit.setMatrixAt(
        i,
        m4.makeScale(1.04 * LAMP_R, 1.04 * LAMP_R, 1.04 * LAMP_R).setPosition(...at),
      );
    });
    // A filament: a dull orange when it is weak, yellow at its brightest.
    const weak = new THREE.Color(kit.color('--chart-4'));
    const full = new THREE.Color(kit.color('--place-paint-yellow'));
    const c = new THREE.Color();
    glow = (i, share) => {
      lit.setColorAt(i, c.lerpColors(weak, full, share).multiplyScalar(bright * share));
      if (lit.instanceColor) lit.instanceColor.needsUpdate = true;
    };
  }

  const sockets = Array.from({ length: o.sockets }, (_, i) =>
    addSocket(b, m, i === o.sockets - 1 ? m.shell : m.red, [
      (i - (o.sockets - 1) / 2) * 0.036,
      0.026,
      front + 0.002,
    ]),
  );
  const top = b.point([left, shape.h + 0.012, 0]);
  b.from();
  const set = (readings: readonly number[]) => {
    pointers.forEach((p, i) => {
      const v = readings[i] ?? 0;
      const a = SWING * Math.max(-1.05, Math.min(1.05, v / o.full));
      angles[i] = a;
      p.rotation.z = -a;
      const share = o.peak !== undefined && o.peak > 0 ? v / o.peak : 0;
      glow?.(i, share * share);
    });
  };
  set([]);
  return { sockets, top, set, angles: () => [...angles] };
}

/* ───────── The generator ───────── */

/** Half the gap between the pole faces, the poles, and the axle's height over the bench (m). */
export const G_GAP = 0.067;
const G_POLE: Vec3 = [0.046, 0.124, 0.108];
const PLATE = 0.013;
const BASE = 0.018;
export const G_AXLE = BENCH + BASE + PLATE + G_POLE[0] + G_GAP;
export const G_TOP = G_AXLE + G_GAP + G_POLE[0] + PLATE;
const WHEEL = 0.052;
const WHEEL_Y = -0.128;
const RING_Y = 0.104;
const RING_PITCH = 0.02;
const RING = 0.0135;

/** On their sides: the letters on the front, upright once the machine lies down. */
const LYING: PoleShape = {
  size: G_POLE,
  letters: [
    { at: [0, 0, G_POLE[2] / 2 + 0.0006], turn: [0, 0, Math.PI / 2], size: 0.044 },
    { at: [0, 0, -G_POLE[2] / 2 - 0.0006], turn: [0, Math.PI, Math.PI / 2], size: 0.044 },
  ],
};

export interface Generator3D {
  /** Turns with the coil: the lesson's axes, +y along the axle. */
  rotor: THREE.Group;
  /** The room the machine takes along the screen (m). */
  left: number;
  right: number;
  terminals: Socket[];
}

/**
 * The machine round x = 0, its axle along the screen. `rotor` holds everything that turns with the
 * coil: axle, hand wheel, slip rings. The caller draws the coils' normal and film into it.
 */
export function addGenerator(
  kit: SceneKit,
  b: Built,
  m: BenchMaterials,
  rotorParts: (rotor: THREE.Group) => Built,
  o: { coils: readonly number[]; formers: readonly string[]; field: boolean },
): Generator3D {
  // The lesson's axes laid on their side: +x (B⃗) down, +y (the axle) to the right.
  const lying = new THREE.Group();
  lying.position.y = G_AXLE;
  lying.rotation.z = -Math.PI / 2;
  kit.scene.add(lying);

  const rings = o.coils.length > 1 ? 4 : 2;
  const lastRing = RING_Y + RING_PITCH * (rings - 1);
  const bearing = lastRing + 0.024;
  const [left, right] = [WHEEL_Y - 0.03, bearing + 0.022];
  const [mid, wide] = [(left + right) / 2 + 0.018, right - left - 0.036];

  // Fixed: the wooden base on rubber feet, the C of steel behind the poles, bearings, brushes.
  b.from([0, BENCH, 0]);
  b.box(m.wood, [wide, BASE - 0.004, 0.2], [mid, 0.004 + (BASE - 0.004) / 2, 0.012], 0.003);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      b.rod(m.dark, 0.009, 0.004, [mid + x * (wide / 2 - 0.02), 0.002, 0.012 + z * 0.082]);
  const grey = new THREE.Color(kit.color('--place-steel'));
  grey.lerp(new THREE.Color(kit.color('--place-ink')), 0.5);
  const steel = kit.solid(`#${grey.getHexString()}`, { roughness: 0.42, metalness: 0.6 });
  const [py, pz] = [G_POLE[1], G_POLE[2]];
  const back = -pz / 2 - 0.03;
  const height = G_TOP - BENCH - BASE;
  for (const y of [BASE + PLATE / 2, BASE + height - PLATE / 2])
    b.box(steel, [py, PLATE, pz / 2 - back], [0, y, (pz / 2 + back) / 2], 0.002);
  b.box(steel, [py, height, PLATE], [0, BASE + height / 2, back - PLATE / 2 + 0.002], 0.002);

  const axle = G_AXLE - BENCH;
  for (const x of [-py / 2 - 0.016, bearing]) {
    b.box(steel, [0.014, axle - BASE, 0.03], [x, BASE + (axle - BASE) / 2, 0], 0.002);
    b.rod(steel, 0.016, 0.014, [x, axle, 0], [0, 0, Math.PI / 2], 0.016, 28);
    b.rod(m.brass, 0.0085, 0.018, [x, axle, 0], [0, 0, Math.PI / 2], 0.0085, 24);
    b.box(steel, [0.024, 0.006, 0.05], [x, BASE + 0.003, 0], 0.001);
  }
  // A brush to each ring: carbon pressed on it by a brass strip that rises from its terminal.
  const terminals: Socket[] = [];
  for (let i = 0; i < rings; i++) {
    const x = RING_Y + RING_PITCH * i;
    const z = RING + 0.0045;
    b.box(m.dark, [0.007, 0.009, 0.009], [x, axle, z], 0.0008);
    b.bar(m.brass, 0.0018, [x, axle, z + 0.004], [x, axle - 0.03, z + 0.014]);
    b.bar(m.brass, 0.0018, [x, axle - 0.03, z + 0.014], [x, BASE, z + 0.018]);
    b.bar(m.copper, 0.0015, [x, BASE + 0.0015, z + 0.018], [x, BASE + 0.0015, 0.096]);
  }
  const front = 0.012 + 0.1;
  b.box(
    m.dark,
    [RING_PITCH * rings + 0.026, 0.03, 0.022],
    [RING_Y + (RING_PITCH * (rings - 1)) / 2, BASE + 0.012, front - 0.011],
    0.002,
  );
  for (let i = 0; i < rings; i++)
    terminals.push(
      addSocket(b, m, i === rings - 1 ? m.shell : m.red, [
        RING_Y + RING_PITCH * i,
        BASE + 0.012,
        front,
      ]),
    );
  b.from();

  if (o.field) {
    addPoles(kit, lying, 'ind', LYING, G_GAP, 0).set(1);
    const at: Vec3[] = [];
    for (const y of [-0.036, 0, 0.036]) for (const z of [-0.04, 0, 0.04]) at.push([0, y, z]);
    addFieldArrows(kit, lying, {
      at,
      length: 2 * G_GAP - 0.008,
      radius: 0.0013,
      name: 'ind-field',
    }).set(1);
  }

  const rotor = new THREE.Group();
  lying.add(rotor);
  const r = rotorParts(rotor);
  // The axle, left out where it would run through the middle of the coil.
  const end = SIDE + 0.002;
  r.bar(m.metal, 0.0046, [0, WHEEL_Y - 0.012, 0], [0, -end, 0], 18);
  r.bar(m.metal, 0.0046, [0, end, 0], [0, bearing + 0.012, 0], 18);
  r.rod(
    m.dark,
    0.0105,
    RING_PITCH * rings + 0.004,
    [0, (RING_Y + lastRing) / 2, 0],
    [0, 0, 0],
    0.0105,
    24,
  );
  for (let i = 0; i < rings; i++) {
    const y = RING_Y + RING_PITCH * i;
    r.rod(m.brass, RING, 0.0095, [0, y, 0], [0, 0, 0], RING, 32);
    // The coil's end runs along the axle to its ring.
    const a = (2 * Math.PI * i) / rings + 0.6;
    const [x, z] = [0.0072 * Math.cos(a), 0.0072 * Math.sin(a)];
    r.bar(m.copper, 0.0011, [x, end - 0.004, z], [x, y - 0.004, z], 6);
  }
  o.coils.forEach((turn, i) => {
    r.from([0, 0, 0], (turn * Math.PI) / 180);
    const color = o.formers[i];
    addCoil(
      r,
      m,
      color ? kit.solid(color, { roughness: 0.5 }) : m.dark,
      SIDE - 0.0062 * i,
      o.coils.length > 1 ? 4 : 6,
    );
  });
  r.from();
  // The hand wheel: rim, spokes, hub, and the handle that shows how far it has turned.
  r.add(
    m.dark,
    new THREE.TorusGeometry(WHEEL - 0.006, 0.006, 12, 44),
    [0, WHEEL_Y, 0],
    [Math.PI / 2, 0, 0],
  );
  for (let k = 0; k < 4; k++) {
    const a = (Math.PI * k) / 2;
    r.bar(
      m.metal,
      0.0032,
      [0, WHEEL_Y, 0],
      [(WHEEL - 0.008) * Math.cos(a), WHEEL_Y, (WHEEL - 0.008) * Math.sin(a)],
    );
  }
  r.rod(m.brass, 0.0115, 0.018, [0, WHEEL_Y, 0], [0, 0, 0], 0.0115, 24);
  r.bar(m.metal, 0.003, [WHEEL - 0.006, WHEEL_Y, 0], [WHEEL - 0.006, WHEEL_Y - 0.036, 0]);
  r.rod(m.red, 0.0078, 0.026, [WHEEL - 0.006, WHEEL_Y - 0.026, 0], [0, 0, 0], 0.0066, 18);
  r.done();
  return { rotor, left: left - 0.012, right, terminals };
}
