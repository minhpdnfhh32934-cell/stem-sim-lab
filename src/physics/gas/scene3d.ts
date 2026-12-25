/**
 * The 3D scene of "Khí lí tưởng" (three.js, on the 3D scene kit): on a laboratory bench, one glass
 * cylinder per state of `gas3d` with a piston on a screw spindle, a pressure gauge, a thermometer
 * and a printed volume scale. The gas column is as tall as V, the needle stands at p, the column of
 * the thermometer at T, and the force arrow on the piston is as long as p (the pistons are alike).
 * Both hold the same number of particles, bouncing at a speed ∝ √T (illustrative motion; `tick`
 * moves them in place, no allocation). `setTime` takes the last cylinder from state 1 to state 2;
 * the coil around its foot glows while T rises and is blue while T falls (illustration).
 *
 * Lengths are in the apparatus's own units, `UNIT` metres each: the cylinders are drawn to one
 * scale of volume, whatever their real size.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { mixLinear } from '@/ui/three/color';
import { jitter } from '../common/jitter';
import {
  addThermometer,
  addVessel,
  gaugeFace,
  glowing,
  printedFace,
  printNumbers,
  SWEEP,
} from '../thermal/labware';
import { addMovingArrow, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { enterPlace, type Place } from '../view3d/place';
import { addBench, Parts } from '../view3d/props';
import { PARTICLES, type Cylinder3D, type DialScale } from './gas3d';

export const BENCH = 0.9;
export const UNIT = 0.0625;
/** Bore of the cylinders, tallest gas column, distance between the two (units). */
export const RADIUS = 0.6;
export const COLUMN = 2.4;
export const GAP = 3.8;
/** Height of the cylinders' rim, where the cap with the nut of the spindle sits. */
export const RIM = 2.62;
/** Height of the base block the gas column stands on, and from the piston up to its hand wheel. */
const BASE = 0.3;
const PISTON = 0.12;
export const SPINDLE = RIM + 0.3;
/** How far the wheel climbs in one turn. */
const PITCH = 0.16;
export const WHEEL = 0.4;
/** The arrow of the largest pressure; the others in proportion, nothing added. */
export const PUSH = 1.2;
/** The gauge's face: centre beside the cylinder, radius; its needle turns 270° over the scale. */
export const GAUGE = { x: 1.34, y: 1.75, z: 0.3, r: 0.52 };
/** Particle speed (units/s) at the higher temperature: illustration, slowed down. */
const SPEED = 1.1;

/** A point of the apparatus (units, above the base block) in the scene (m). */
export const toWorld = (x: number, y: number, z: number): Vec3 => [
  x * UNIT,
  BENCH + (BASE + y) * UNIT,
  z * UNIT,
];

export interface GasScene extends Bio3DScene {
  /**
   * `arrows`: the lengths drawn; `needles`: the shares of the gauge's scale shown; the rest as
   * shares of the larger state's.
   */
  state(): {
    heights: number[];
    pushes: number[];
    speeds: number[];
    arrows: number[];
    needles: number[];
    /** The coil of the last cylinder: 1 warms the gas, −1 cools it, 0 is off. */
    coil: number;
  };
}

/** What is printed on an instrument: its scale, its unit, how a number is written. */
export interface Dial extends DialScale {
  unit: string;
}

export interface GasSceneOptions {
  cylinders: Cylinder3D[];
  place: Place | null;
  /** Per cylinder the state's name, p, V and T; what the arrow on the piston is called. */
  texts: string[][];
  push: string;
  dials: { p: Dial; V: Dial; T: Dial };
  write: (v: number) => string;
  /** The largest volume (m³): the gas column is `COLUMN` tall there. */
  vMax: number;
  /** The cylinders, and the last one's texts, a share `along` of the way from state 1 to 2. */
  at?: ((along: number) => { cylinders: Cylinder3D[]; texts: string[] }) | null;
}

export function buildGasScene(kit: SceneKit, o: GasSceneOptions): GasScene {
  const n = o.cylinders.length;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 14,
      shadow: { center: [0, BENCH + 0.15, 0], radius: 0.6, reach: 5 },
    });
  addBench(kit, o.place?.things.wood ?? null, { width: 1.5, depth: 0.62, height: BENCH });
  const rig = new THREE.Group();
  rig.position.set(...toWorld(0, 0, 0));
  rig.scale.setScalar(UNIT);
  kit.scene.add(rig);

  const steel = surface(kit, 'steel');
  const dark = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.3 });
  const paint = kit.solid(kit.color('--place-paint'), { roughness: 0.4, clearcoat: 0.5 });
  const brass = surface(kit, 'brass');
  const body = kit.solid(mixLinear(kit.color('--place-water'), kit.color('--place-ink'), 0.5), {
    roughness: 0.55,
    metalness: 0.15,
  });
  const still = new Parts(kit, rig);
  /** Still pieces given in metres (the thermometers). */
  const upright = new Parts(kit, kit.scene);
  const dialFace = gaugeFace(kit, o.dials.p, o.write);
  const volumeFace = volumeStrip(kit, o.dials.V, o.vMax, o.write);
  const disc = kit.geometry(new THREE.CircleGeometry(1, 40));
  const strip = kit.geometry(new THREE.PlaneGeometry(STRIP.w, STRIP.h));
  const ring = kit.geometry(new THREE.TorusGeometry(1, 0.1, 10, 40));

  const faces = kit.instanced(disc, dialFace, n, rig);
  /** The gauges' rims, and the coil around the foot of the cylinder that stays as it is. */
  const bezels = kit.instanced(ring, steel, 2 * n - 1, rig);
  const lying = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const hoopSize = new THREE.Vector3(0.72, 0.72, 0.42);
  // The last one's coil glows while its gas warms or cools.
  const coil = glowing(kit, kit.color('--place-steel'), {
    kelvin: 1550,
    roughness: 0.42,
    metalness: 0.4,
  });

  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const size = new THREE.Vector3().setScalar(0.052);
  const v3 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const dot =
    kit.tier === 'high' ? kit.sphere(0.6) : kit.geometry(new THREE.IcosahedronGeometry(1, 1));
  const partMat = kit.solid(kit.color('--chart-1'), { roughness: 0.35 });

  const columns = o.cylinders.map((c, i) => {
    const cx = (i - (n - 1) / 2) * GAP;
    /** The outer side of the pair: volume scale, thermometer and texts; the gauge is on the other. */
    const side = i === 0 ? -1 : 1;
    const h = COLUMN * c.height;

    // The press: base block, glass tube, cap with the nut, two tie rods.
    still.box(body, [3.6, BASE, 1.7], [cx, -BASE / 2, 0]);
    still.box(dark, [3.66, 0.05, 1.76], [cx, -BASE + 0.025, 0]);
    still.rod(steel, RADIUS * 1.25, 0.06, [cx, -0.015, 0]);
    addVessel(kit, rig, { r: RADIUS, height: RIM - 0.05, wall: 0.05, at: [cx, 0.012, 0] });
    still.rod(steel, RADIUS * 1.3, 0.14, [cx, RIM + 0.03, 0]);
    still.rod(brass, 0.17, 0.12, [cx, RIM + 0.14, 0]);
    for (const x of [-0.72, 0.72]) {
      still.rod(steel, 0.045, RIM + 0.1, [cx + x, RIM / 2, 0]);
      still.rod(steel, 0.1, 0.12, [cx + x, RIM + 0.03, 0]);
      still.rod(dark, 0.08, 0.08, [cx + x, RIM + 0.13, 0]);
    }

    // The piston, its spindle and the hand wheel move as one.
    const piston = new THREE.Group();
    piston.name = `gas-piston-${String(i + 1)}`;
    rig.add(piston);
    const moving = new Parts(kit, piston);
    moving.rod(steel, RADIUS * 0.985, PISTON, [0, 0, 0]);
    moving.rod(steel, 0.055, SPINDLE, [0, PISTON / 2 + SPINDLE / 2, 0]);
    for (const y of [-0.028, 0.028]) moving.rod(dark, RADIUS * 0.995, 0.02, [0, y, 0]);
    moving.done();
    const wheel = new THREE.Group();
    wheel.position.y = PISTON / 2 + SPINDLE;
    piston.add(wheel);
    const rim = kit.mesh(ring, paint, wheel);
    rim.rotation.x = Math.PI / 2;
    rim.scale.set(WHEEL, WHEEL, WHEEL * 1.3);
    rim.castShadow = true;
    const spokes = new Parts(kit, wheel);
    for (let k = 0; k < 3; k++)
      spokes.rod(paint, 0.035, 2 * WHEEL, [0, 0, 0], [Math.PI / 2, 0, (k * Math.PI) / 3]);
    spokes.rod(paint, 0.1, 0.14, [0, 0, 0]);
    // The handle a hand turns it by.
    spokes.rod(paint, 0.045, 0.26, [WHEEL, 0.16, 0]);
    spokes.done();

    // The pressure gauge and the pocket with the thermometer, on pipes from the floor the gas
    // stands on: they reach it however low the piston is.
    const gx = cx - side * GAUGE.x;
    const y = -0.02;
    const pipe = (to: number, z: number) => {
      const from = cx + Math.sign(to - cx) * RADIUS * 1.2;
      still.rod(brass, 0.045, Math.abs(to - from), [(from + to) / 2, y, z], [0, 0, Math.PI / 2]);
      still.rod(brass, 0.085, 0.09, [from + Math.sign(to - cx) * 0.1, y, z], [0, 0, Math.PI / 2]);
    };
    pipe(gx, GAUGE.z - 0.1);
    pipe(cx + side * 1.5, -0.15);
    still.rod(brass, 0.045, 0.25, [cx + side * 1.5, y, -0.03], [Math.PI / 2, 0, 0]);
    still.rod(brass, 0.12, 0.26, [cx + side * 1.5, 0.12, 0.1]);
    still.rod(brass, 0.055, GAUGE.y - GAUGE.r + 0.1, [gx, (GAUGE.y - GAUGE.r) / 2, GAUGE.z - 0.1]);
    still.rod(brass, 0.11, 0.12, [gx, 0.06, GAUGE.z - 0.1]);
    still.rod(dark, GAUGE.r, 0.2, [gx, GAUGE.y, GAUGE.z - 0.1], [Math.PI / 2, 0, 0]);
    still.rod(dark, 0.05, 0.05, [gx, GAUGE.y, GAUGE.z + 0.025], [Math.PI / 2, 0, 0]);
    faces.setMatrixAt(
      i,
      m4.compose(v3.set(gx, GAUGE.y, GAUGE.z + 0.003), one, v2.setScalar(GAUGE.r * 0.95)),
    );
    bezels.setMatrixAt(
      i,
      m4.compose(v3.set(gx, GAUGE.y, GAUGE.z), one, v2.set(GAUGE.r, GAUGE.r, GAUGE.r * 0.9)),
    );
    const needle = new THREE.Group();
    needle.name = `gas-needle-${String(i + 1)}`;
    needle.position.set(gx, GAUGE.y, GAUGE.z + 0.03);
    rig.add(needle);
    const hand = new Parts(kit, needle);
    hand.box(paint, [0.026, GAUGE.r * 0.86, 0.012], [0, GAUGE.r * 0.27, 0]);
    hand.done();

    // The volume scale beside the glass and the thermometer standing in the base.
    const sx = cx + side * STRIP.x;
    upright.box(
      surface(kit, 'label'),
      [STRIP.w * UNIT, STRIP.h * UNIT, 0.04 * UNIT],
      toWorld(sx, STRIP.y, 0.1),
    );
    const marks = kit.mesh(strip, side < 0 ? volumeFace.left : volumeFace.right, rig);
    marks.position.set(sx, STRIP.y, 0.122);
    const { T } = o.dials;
    const thermometer = addThermometer(kit, kit.scene, upright, {
      at: toWorld(cx + side * 1.5, 0.24, 0.1),
      stem: 0.12 * UNIT,
      length: 0.128,
      lo: 0,
      hi: T.top,
      every: T.step,
      unit: T.unit,
      write: o.write,
    });

    v3.set(cx, 0.06, 0);
    if (i < n - 1) bezels.setMatrixAt(n + i, m4.compose(v3, lying, hoopSize));
    else {
      const hoop = kit.mesh(ring, coil.material, rig);
      hoop.position.copy(v3);
      hoop.quaternion.copy(lying);
      hoop.scale.copy(hoopSize);
    }

    // The force that holds the piston against the gas, as long as p, around the spindle.
    const push = addMovingArrow(
      kit,
      {
        radius: 0.085,
        color: kit.color('--chart-4'),
        name: `gas-push-${String(i + 1)}`,
        // The cap of the cylinder would hide a short arrow on a piston near the top.
        overlay: true,
      },
      rig,
    );
    const pushTag = kit.label(o.push, toWorld(cx, 0, 0), 'plain');
    pushTag.center.set(side < 0 ? 1 : 0, 0.5);
    // Beside its apparatus, on the outer side: everything read stays in full view.
    const labels = (o.texts[i] ?? []).map((t, k) => {
      const tag = kit.label(
        t,
        toWorld(cx + side * TEXT_X, COLUMN + 0.1 - k * 0.7, 0),
        k === 0 ? 'strong' : 'plain',
      );
      tag.center.set(side < 0 ? 1 : 0, 0.5);
      return tag;
    });

    // The particles: seeded places and directions, the same count in every state.
    const parts = kit.instanced(dot, partMat, PARTICLES, rig);
    parts.name = `gas-parts-${String(i + 1)}`;
    const pos = new Float32Array(PARTICLES * 3);
    const vel = new Float32Array(PARTICLES * 3);
    for (let k = 0; k < PARTICLES; k++) {
      const rho = 0.85 * RADIUS * Math.sqrt(jitter(k, 1));
      const phi = 2 * Math.PI * jitter(k, 2);
      pos[3 * k] = rho * Math.cos(phi);
      pos[3 * k + 1] = h * (0.05 + 0.9 * jitter(k, 3));
      pos[3 * k + 2] = rho * Math.sin(phi);
      // A random direction (uniform on the sphere), the speed of this state.
      const z = 2 * jitter(k, 4) - 1;
      const a = 2 * Math.PI * jitter(k, 5);
      const s = Math.sqrt(1 - z * z);
      const sp = SPEED * c.speed;
      vel[3 * k] = sp * s * Math.cos(a);
      vel[3 * k + 1] = sp * z;
      vel[3 * k + 2] = sp * s * Math.sin(a);
    }
    return {
      cx,
      side,
      h,
      c,
      piston,
      wheel,
      needle,
      thermometer,
      push,
      pushTag,
      labels,
      parts,
      pos,
      vel,
    };
  });
  still.done();
  upright.done();
  type Column = (typeof columns)[number];

  /** Where the arrow on a cylinder's piston begins. */
  const arrowTop = (c: Cylinder3D) => COLUMN * c.height + PISTON + PUSH * c.push;
  /** Share of the gauge's scale that p reaches. */
  const onDial = (c: Cylinder3D) => c.state.p / o.dials.p.one / o.dials.p.top;
  /** Puts the piston, the arrow and the instruments where the column's state says. */
  const place = (col: Column) => {
    const push = PUSH * col.c.push;
    col.piston.position.set(col.cx, col.h + PISTON / 2, 0);
    col.wheel.rotation.y = (2 * Math.PI * col.h) / PITCH;
    col.push.set(col.cx, arrowTop(col.c), 0, 0, -push, 0);
    // The arrow's name stands beside its tail, above the cap and clear of the wheel.
    const wheel = col.h + PISTON + SPINDLE;
    const y = Math.max(RIM + 0.55, Math.min(arrowTop(col.c), wheel - 0.45));
    const [, up] = toWorld(0, y, 0);
    // On the outer side, and it gives way to a wheel that comes down to it.
    const beside = Math.min(0.55, Math.max(0.18, 0.18 + 4 * (3.62 - wheel)));
    col.pushTag.position.set((col.cx + col.side * beside) * UNIT, up, 0);
    col.needle.rotation.z = SWEEP / 2 - SWEEP * onDial(col.c);
    col.thermometer.show(col.c.state.T / o.dials.T.one);
  };
  columns.forEach(place);

  const move = (dt: number) => {
    for (const col of columns) {
      const { pos, vel, h } = col;
      const rMax = 0.9 * RADIUS;
      // A very thin column keeps its particles in the middle of it.
      const wall = Math.min(0.06, h / 2);
      for (let k = 0; k < PARTICLES; k++) {
        const i = 3 * k;
        let x = (pos[i] ?? 0) + (vel[i] ?? 0) * dt;
        let y = (pos[i + 1] ?? 0) + (vel[i + 1] ?? 0) * dt;
        let z = (pos[i + 2] ?? 0) + (vel[i + 2] ?? 0) * dt;
        // Floor and piston: bounce.
        if (y < wall || y > h - wall) {
          vel[i + 1] = -(vel[i + 1] ?? 0);
          y = Math.min(h - wall, Math.max(wall, y));
        }
        // The round wall: reflect the velocity about the wall's normal.
        const r = Math.hypot(x, z);
        if (r > rMax) {
          const nx = x / r;
          const nz = z / r;
          const dot2 = 2 * ((vel[i] ?? 0) * nx + (vel[i + 2] ?? 0) * nz);
          vel[i] = (vel[i] ?? 0) - dot2 * nx;
          vel[i + 2] = (vel[i + 2] ?? 0) - dot2 * nz;
          x = nx * rMax;
          z = nz * rMax;
        }
        pos[i] = x;
        pos[i + 1] = y;
        pos[i + 2] = z;
        col.parts.setMatrixAt(k, m4.compose(v3.set(col.cx + x, y, z), one, size));
      }
      col.parts.instanceMatrix.needsUpdate = true;
    }
  };
  move(0);

  const last = columns.at(-1);
  const { at } = o;
  const way = Array.from({ length: STEPS + 1 }, (_, k) => at?.(k / STEPS).cylinders ?? o.cylinders);
  /** Whether T rises (1), falls (−1) or stays on each part of the way. */
  const trend = way.slice(1).map((c, k) => {
    const [from, to] = [way[k]?.at(-1)?.state.T ?? 1, c.at(-1)?.state.T ?? 1];
    return Math.abs(to / from - 1) < 1e-9 ? 0 : Math.sign(to - from);
  });
  let coilNow = 0;
  const runCoil = (now: number) => {
    if (now === coilNow) return;
    coilNow = now;
    if (now < 0) coil.material.emissive.set(kit.color('--chart-1'));
    else coil.heat(1550);
    // A bright steel body would bleach the glow.
    coil.material.color.set(kit.color(now === 0 ? '--place-steel' : '--place-ink'));
    coil.glow(Math.abs(now));
  };
  const setTime =
    at &&
    last &&
    ((along: number) => {
      const { cylinders, texts } = at(along);
      const cylinder = cylinders.at(-1) ?? last.c;
      // The gas is squeezed with its column and its particles take the new speed at once.
      const h = COLUMN * cylinder.height;
      const squeeze = h / last.h;
      const faster = cylinder.speed / last.c.speed;
      for (let i = 0; i < last.vel.length; i++) last.vel[i] = (last.vel[i] ?? 0) * faster;
      for (let i = 1; i < last.pos.length; i += 3) last.pos[i] = (last.pos[i] ?? 0) * squeeze;
      last.h = h;
      last.c = cylinder;
      place(last);
      runCoil(along > 0 && along < 1 ? (trend[Math.floor(along * STEPS)] ?? 0) : 0);
      last.labels.forEach((l, k) => {
        const text = texts[k] ?? '';
        if (l.element.textContent !== text) l.element.textContent = text;
      });
      move(0);
    });

  const half = ((n - 1) / 2) * GAP + TEXT_X - 0.05;
  // Room for the highest wheel of the whole way.
  const top = Math.max(...way.flat().map((c) => COLUMN * c.height)) + PISTON + SPINDLE + 0.3;
  const points: Vec3[] = [];
  for (const x of [-half, half])
    for (const y of [-BASE, top]) for (const z of [-0.85, 0.85]) points.push(toWorld(x, y, z));
  return {
    kit,
    bounds: {
      center: toWorld(0, top / 2, 0),
      radius: Math.hypot(half, top / 2) * UNIT,
      points,
      labelInsets: { top: 0, left: 130, right: 130 },
      fitEye: BENCH + 0.23,
      fitMargin: 1.03,
    },
    tick: (dt) => {
      // Big gaps (a tab in the background) would let particles jump through the piston.
      move(Math.min(dt, 0.05));
    },
    ...(setTime && { setTime }),
    state: () => ({
      heights: columns.map((col) => col.c.height),
      pushes: columns.map((col) => col.c.push),
      arrows: columns.map((col) => col.push.group.position.y - col.piston.position.y - PISTON / 2),
      needles: columns.map((col) => 0.5 - col.needle.rotation.z / SWEEP),
      speeds: columns.map(
        (col) => Math.hypot(col.vel[0] ?? 0, col.vel[1] ?? 0, col.vel[2] ?? 0) / SPEED,
      ),
      coil: coilNow,
    }),
  };
}

/** Parts of the way from state 1 to 2 looked at before it is shown (a general change turns at ½). */
const STEPS = 20;
/** Where a cylinder's texts begin, on its outer side. */
const TEXT_X = 1.92;
/** The volume scale: its middle beside the glass, its size. */
const STRIP = { x: 0.99, w: 0.34, h: COLUMN + 0.2, y: COLUMN / 2 + 0.05 };

/** The printed volume scale for the cylinder on the left and the one on the right. */
function volumeStrip(kit: SceneKit, dial: Dial, vMax: number, write: (v: number) => string) {
  const k = 200;
  const [w, h] = [Math.round(STRIP.w * k), Math.round(STRIP.h * k)];
  const bottom = STRIP.y - STRIP.h / 2;
  const make = (marksRight: boolean) =>
    printedFace(kit, [w, h], '--place-label', (ctx) => {
      ctx.fillStyle = kit.color('--place-ink');
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      const size = 0.12 * k;
      ctx.font = `700 ${String(size)}px Inter, sans-serif`;
      const y = (v: number) => h - ((COLUMN * v * dial.one) / vMax - bottom) * k;
      ctx.fillText(dial.unit, 0.5 * w, y(0) - 0.05 * k, 0.6 * w);
      const numbers = [];
      for (let j = 0; ; j++) {
        const v = (j * dial.step) / 5;
        if (v * dial.one > vMax * 1.0001) break;
        const main = j % 5 === 0;
        const long = main ? 0.26 * w : 0.14 * w;
        ctx.fillRect(marksRight ? w - long : 0, y(v) - (main ? 2 : 1), long, main ? 4 : 2);
        if (main && j > 0)
          numbers.push({ text: write(v), x: marksRight ? 0.38 * w : 0.62 * w, y: y(v) + 1 });
      }
      // Clear of the marks beside them.
      printNumbers(ctx, size, 0.7 * w, numbers);
    });
  return { left: make(true), right: make(false) };
}
