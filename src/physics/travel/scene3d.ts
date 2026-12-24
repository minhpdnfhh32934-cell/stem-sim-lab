/**
 * The 3D scene of "Sóng cơ" on a bench (three.js, on the 3D scene kit, metres of the picture): a
 * turning wheel drives the source O up and down (transverse: a rubber tube) or to and fro
 * (longitudinal: a long spring hung on threads). Every piece of the tube and of the spring's wire
 * stands where the model puts it at the engine's instant (t = front / v, as the 2D picture); foam at
 * the far end swallows the wave (the model has no reflection). `setTime` / `tick` rewrite the same
 * buffers. A rule on the bench reads the lesson's own metres.
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addArrow, addLine, tagBeyond, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { addMovingLine } from '../view3d/movingLine';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addBench } from '../view3d/props';
import { addRounded, addRule, addTube, foam } from '../wave/waveProps';
import { lastBehind, viewLength } from './draw';
import { TW } from './engine';
import { KIND, partVelocity, wavelength, type Travel } from './model';
import { LENGTH, drawnShift, riseScale, sceneScale } from './travel3d';

/** Bench top; the axis of the tube and of the spring over it (m). */
const BENCH = 0.9;
const AXIS = { rope: BENCH + 0.235, spring: BENCH + 0.185 } as const;
const RULE = 0.045;
/** x of the source O; how far the medium runs on into the foam. */
const X0 = -LENGTH / 2;
const TAIL = 0.17;
/** Middle of the foam: past the last number of the rule. */
const FOAM = -X0 + 0.115;
const ROPE = 0.0105;
/** The spring: its turns over the drawn length, its radius, half its wire. */
const COIL = { turns: 96, radius: 0.047, wire: 0.0026 } as const;
const HANG = 0.17;

export interface TravelScene extends Bio3DScene {
  /** t (s); the pieces of the medium the model moves; M's rest x and its shift, in the picture (m). */
  state(): { t: number; parts: number; mX: number; mY: number };
}

export interface TravelTexts {
  O: string;
  M: string;
  v: string;
  lambda: string;
  press: string;
  thin: string;
  /** How far the wave has gone. */
  front: string;
  /** M stands past the drawn length. */
  beyond: string;
}

/**
 * A crank wheel, its pin in the slot of a slider: the slider goes `r`·sin φ along its guide, which
 * is the motion of the source. `upright`: the slider goes up and down, else to and fro.
 */
function addCrank(
  kit: SceneKit,
  still: Parts,
  o: { x: number; y: number; r: number; upright: boolean },
) {
  const { x, y, r, upright } = o;
  const steel = surface(kit, 'steel');
  // Brass where it slides: polished steel all over is lost in a bright room.
  const brass = surface(kit, 'brass');
  const ink = surface(kit, 'ink');
  const wheelR = r + 0.02;
  const facing: Vec3 = [Math.PI / 2, 0, 0];

  // The motor behind the wheel, on its column.
  still.rod(ink, 0.034, 0.09, [x, y, -0.118], facing);
  still.rod(steel, 0.006, 0.03, [x, y, -0.062], facing);
  still.box(ink, [0.05, y - BENCH, 0.03], [x, (y + BENCH) / 2, -0.125]);
  still.box(ink, [0.14, 0.014, 0.17], [x, BENCH + 0.007, -0.08]);

  const wheel = new THREE.Group();
  wheel.name = 'tw-wheel';
  wheel.position.set(x, y, 0);
  kit.scene.add(wheel);
  const turning = new Parts(kit, wheel);
  // An open wheel: the spokes show it turning; the first one carries the pin.
  const rim = kit.mesh(kit.geometry(new THREE.TorusGeometry(wheelR, 0.007, 10, 44)), ink, wheel);
  rim.position.z = -0.045;
  rim.castShadow = true;
  turning.rod(steel, 0.013, 0.018, [0, 0, -0.045], facing);
  const spokes = 5;
  for (let i = 0; i < spokes; i++) {
    const a = (2 * Math.PI * i) / spokes;
    const paint = i === 0 ? surface(kit, 'paint') : steel;
    const at: Vec3 = [(wheelR / 2) * Math.cos(a), (wheelR / 2) * Math.sin(a), -0.045];
    turning.box(paint, [wheelR, i === 0 ? 0.013 : 0.007, 0.007], at, [0, 0, a]);
  }
  turning.rod(surface(kit, 'paint'), 0.0055, 0.034, [r, 0, -0.026], facing);
  turning.done();

  const slider = new THREE.Group();
  slider.name = 'tw-slider';
  slider.position.set(x, y, 0);
  kit.scene.add(slider);
  const moving = new Parts(kit, slider);
  // The slot lies across the motion; `along` puts a piece in it whichever way that is.
  const along = (s: number, across: number, z: number): Vec3 =>
    upright ? [across, s, z] : [s, across, z];
  const size = (s: number, across: number, z: number): Vec3 =>
    upright ? [across, s, z] : [s, across, z];
  const half = r + 0.022;
  for (const s of [-0.0095, 0.0095])
    moving.box(brass, size(0.007, 2 * half, 0.01), along(s, 0, -0.018));
  for (const c of [-half, half]) moving.box(brass, size(0.03, 0.014, 0.014), along(0, c, -0.018));

  if (upright) {
    // Two posts guide the slider; a bar joins them on top.
    const top = y + r + 0.045;
    for (const c of [-half, half])
      still.rod(steel, 0.0042, top - BENCH, [x + c, (top + BENCH) / 2, -0.018]);
    still.box(ink, [2 * half + 0.03, 0.012, 0.022], [x, top, -0.018]);
    still.box(ink, [2 * half + 0.04, 0.014, 0.05], [x, BENCH + 0.007, -0.018]);
  }
  return {
    wheel,
    slider,
    moving,
    set(phase: number, shift: number) {
      if (upright) {
        wheel.rotation.z = phase;
        slider.position.y = y + shift;
      } else {
        wheel.rotation.z = Math.PI / 2 - phase;
        slider.position.x = x + shift;
      }
    },
  };
}

export function buildTravelScene(
  kit: SceneKit,
  o: {
    q: Travel;
    place?: Place | null;
    locale?: Locale;
    texts: TravelTexts;
    read: () => Float64Array | null;
  },
): TravelScene {
  const { q, place = null, locale = 'vi', texts } = o;
  const k = sceneScale(q);
  const Lv = viewLength(q);
  const lam = wavelength(q);
  const transverse = q.kind === KIND.transverse;
  const axis = transverse ? AXIS.rope : AXIS.spring;
  /** The amplitude in the picture (m). */
  const A = q.A * riseScale(q) * k;
  if (place) enterPlace(kit, place, { ground: 12, shadow: { center: [0, 1, 0], radius: 1.7 } });
  addBench(kit, place?.things.wood ?? null, { width: 2.9, depth: 0.62, height: BENCH, x: -0.05 });
  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const pink = kit.solid(kit.color('--chart-5'), { roughness: 0.35 });
  const still = new Parts(kit, kit.scene);

  // The source O: the crank left of it, its slider holding the medium.
  const crankX = transverse ? X0 - A - 0.06 : X0 - 2 * A - 0.09;
  const crank = addCrank(kit, still, { x: crankX, y: axis, r: A, upright: transverse });
  const reach = X0 - crankX;
  crank.moving.box(
    surface(kit, 'brass'),
    transverse ? [reach - 0.004, 0.012, 0.01] : [reach - 0.004, 0.009, 0.009],
    [reach / 2, 0, -0.012],
  );
  crank.moving.box(ink, [0.016, 0.034, 0.034], [reach, 0, 0]);
  crank.moving.done();
  if (!transverse) {
    // The block the slider's bar runs through.
    const x = X0 - A - 0.028;
    still.box(ink, [0.026, 0.034, 0.03], [x, axis, -0.012]);
    still.box(steel, [0.016, axis - BENCH, 0.016], [x, (axis + BENCH) / 2, -0.012]);
  }

  // The rule: the lesson's own metres, right under the medium.
  addRule(kit, kit.scene, {
    at: [0, BENCH + 0.004 + RULE / 2, transverse ? 0 : 0.012],
    length: LENGTH,
    height: RULE,
    metres: Lv,
    locale,
    name: 'tw-rule',
  });
  for (const x of [-0.8, 0, 0.8]) still.box(ink, [0.05, 0.008, 0.06], [x, BENCH + 0.004, -0.01]);

  // Foam at the far end, on both sides of the medium.
  const end = -X0;
  const slabH = transverse ? 0.36 : 0.17;
  const slabY = axis - (transverse ? 0 : 0.002);
  const gap = transverse ? 0.032 : COIL.radius + 0.02;
  for (const z of [-gap, gap])
    addRounded(kit, kit.scene, foam(kit), [0.15, slabH, 0.036], [FOAM, slabY, z], 0.01);
  still.box(ink, [0.16, 0.014, 2 * gap + 0.07], [FOAM, BENCH + 0.007, 0]);
  for (const z of [-gap, gap])
    still.box(
      ink,
      [0.05, slabY - slabH / 2 - BENCH, 0.012],
      [FOAM, (slabY - slabH / 2 + BENCH) / 2, z],
    );

  /** The model's shift of the part `d` metres of the picture past O; it dies away in the foam. */
  let t = 0;
  const shiftAt = (d: number) => {
    const inside = Math.min(1, Math.max(0, (d - LENGTH) / (TAIL - 0.02)));
    return drawnShift(q, d / k, t) * (1 - inside) ** 2;
  };

  let parts = 0;
  let moveMedium: () => void;
  if (transverse) {
    const rings = Math.min(560, Math.ceil((44 * Lv) / lam) + 12);
    const tube = addTube(kit, kit.scene, {
      rings,
      radius: ROPE,
      material: kit.solid(kit.color('--chart-2'), { roughness: 0.42 }),
      name: 'tw-parts',
    });
    // Bands of tape every λ/8, as the dots of the 2D picture: each stays over its own mark.
    const bands = Math.floor((8 * Lv) / lam);
    const tape = kit.instanced(kit.cylinder(12), surface(kit, 'label'), bands);
    tape.name = 'tw-bands';
    tape.castShadow = true;
    const m4 = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3(ROPE * 1.13, 0.009, ROPE * 1.13);
    const Z = new THREE.Vector3(0, 0, 1);
    parts = rings;
    // The slope of the tube: −(velocity of the part) / v, in the picture's proportions.
    const slopeAt = (d: number) => (-partVelocity(q, d / k, t) / q.v) * riseScale(q);
    moveMedium = () => {
      for (let i = 0; i < rings; i++) {
        const d = (i * (LENGTH + TAIL)) / (rings - 1);
        const inside = d > LENGTH;
        tube.set(i, X0 + d, axis + shiftAt(d), inside ? 0 : slopeAt(d));
      }
      tube.commit();
      for (let j = 0; j < bands; j++) {
        const d = ((j + 1) * lam * k) / 8;
        at.set(X0 + d, axis + shiftAt(d), 0);
        turn.setFromAxisAngle(Z, Math.atan(slopeAt(d)) - Math.PI / 2);
        tape.setMatrixAt(j, m4.compose(at, turn, size));
      }
      tape.instanceMatrix.needsUpdate = true;
    };
  } else {
    const spring = addSpring(kit, { xM: q.xM * k, axis });
    parts = spring.pieces;
    // A rail holds the spring by threads: no friction on the bench.
    const railY = axis + COIL.radius + HANG;
    still.rod(steel, 0.006, LENGTH + TAIL + 0.1, [TAIL / 2 + 0.02, railY, 0], [0, 0, Math.PI / 2]);
    for (const x of [X0 - 0.02, end + TAIL + 0.05]) {
      still.rod(steel, 0.006, railY + 0.03 - BENCH, [x, (railY + 0.03 + BENCH) / 2, -0.05]);
      still.box(ink, [0.024, 0.024, 0.075], [x, railY, -0.025]);
      still.box(ink, [0.1, 0.014, 0.12], [x, BENCH + 0.007, -0.05]);
    }
    const pitch = LENGTH / COIL.turns;
    const every = 4;
    const threads = Math.floor((LENGTH + TAIL) / pitch / every);
    const thread = kit.instanced(kit.cylinder(6), surface(kit, 'label'), threads);
    thread.name = 'tw-threads';
    const m4 = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const Z = new THREE.Vector3(0, 0, 1);
    moveMedium = () => {
      spring.move(shiftAt);
      for (let j = 0; j < threads; j++) {
        const d = (j + 0.5) * every * pitch;
        const u = shiftAt(d);
        const length = Math.hypot(u, HANG);
        at.set(X0 + d + u / 2, railY - HANG / 2, 0);
        turn.setFromAxisAngle(Z, Math.atan2(u, HANG));
        size.set(0.0011, length, 0.0011);
        thread.setMatrixAt(j, m4.compose(at, turn, size));
      }
      thread.instanceMatrix.needsUpdate = true;
    };
  }
  still.done();

  // M: a pink bead on its own part of the medium, and the range it swings in.
  const seen = q.xM <= Lv;
  const mX = X0 + q.xM * k;
  const top = transverse ? 0 : COIL.radius;
  const bead = seen ? kit.mesh(kit.sphere(), pink) : null;
  if (bead) {
    bead.name = 'tw-m';
    bead.scale.setScalar(0.0185);
    bead.castShadow = true;
  }
  const mTag = kit.label(
    seen ? texts.M : texts.beyond,
    [end - 0.05, axis + (transverse ? 0.21 : 0.1), 0],
    seen ? 'strong' : 'plain',
  );
  if (seen) {
    const pinkLine = kit.color('--chart-5');
    const z = transverse ? -0.016 : 0;
    const tick = 0.016;
    const range: Vec3[] = transverse
      ? [
          [mX - tick, axis + A, z],
          [mX + tick, axis + A, z],
          [mX, axis + A, z],
          [mX, axis - A, z],
          [mX - tick, axis - A, z],
          [mX + tick, axis - A, z],
        ]
      : [
          [mX - A, axis + top + 0.05, z],
          [mX - A, axis + top + 0.03, z],
          [mX - A, axis + top + 0.04, z],
          [mX + A, axis + top + 0.04, z],
          [mX + A, axis + top + 0.05, z],
          [mX + A, axis + top + 0.03, z],
        ];
    addLine(kit, range, pinkLine, 'tw-range');
  }
  const oTag = kit.label(
    texts.O,
    [X0, axis + (transverse ? A + 0.045 : COIL.radius + 0.045), 0],
    'strong',
  );
  oTag.name = 'tw-o';

  // λ between the two last crests (transverse), or the last compression and rarefaction.
  const bracket = transverse
    ? addMovingLine(kit, 6, kit.color(place ? '--place-ink' : '--text'), { name: 'tw-lambda' })
    : null;
  const tags = (transverse ? [texts.lambda] : [texts.press, texts.thin]).map((text) =>
    kit.label(text, [0, 0, 0], 'plain'),
  );
  // The front, as in the 2D picture: nothing past it moves yet. Its name stands on that still side.
  const low = BENCH + RULE + 0.012;
  const frontLine = addLine(
    kit,
    [
      [0, low, 0.02],
      [0, axis + (transverse ? A : COIL.radius) + 0.02, 0.02],
    ],
    kit.color(place ? '--place-ink' : '--text'),
    'tw-front',
  );
  frontLine.material.dashed = true;
  frontLine.material.dashSize = frontLine.material.gapSize = 0.012;
  frontLine.computeLineDistances();
  const frontTag = kit.label(texts.front, [0, 0, 0], 'plain');
  frontTag.center.set(-0.12, 0.5);
  const moveMarks = () => {
    const front = q.v * t;
    frontLine.visible = frontTag.visible = front > 0 && front < Lv;
    frontLine.position.x = X0 + front * k;
    frontTag.position.set(frontLine.position.x, low + 0.04, 0.02);
    if (bracket) {
      const last = lastBehind(front, lam, lam / 4, Lv);
      const shown = last - lam >= 0;
      bracket.line.visible = shown;
      if (tags[0]) tags[0].visible = shown;
      if (!shown) return;
      const x2 = X0 + last * k;
      const x1 = x2 - lam * k;
      const y = axis + A + 0.03;
      bracket.set(0, x1, y - 0.012, 0);
      bracket.set(1, x1, y + 0.012, 0);
      bracket.set(2, x1, y, 0);
      bracket.set(3, x2, y, 0);
      bracket.set(4, x2, y + 0.012, 0);
      bracket.set(5, x2, y - 0.012, 0);
      bracket.commit();
      tags[0]?.position.set((x1 + x2) / 2, y + 0.03, 0);
      return;
    }
    const thin = lastBehind(front, lam, lam / 2, Lv);
    const press = thin - lam / 2;
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i];
      if (!tag) continue;
      tag.visible = press >= 0;
      tag.position.set(X0 + (i === 0 ? press : thin) * k, axis - COIL.radius - 0.026, 0.03);
    }
  };

  // The direction of travel, over everything that moves.
  const vY = transverse ? axis + 0.235 : axis + COIL.radius + HANG + 0.045;
  const arrow = 0.2 * LENGTH;
  addArrow(kit, {
    from: [X0 + 0.1 * LENGTH, vY, 0],
    dir: [1, 0, 0],
    length: arrow,
    radius: 0.0065,
    color: kit.color('--chart-1'),
    name: 'tw-direction',
  });
  const vTag = kit.label(texts.v, [0, 0, 0], 'plain');
  vTag.name = 'tw-v';
  tagBeyond(vTag, X0 + 0.1 * LENGTH, vY, 0, arrow, 0);

  let shiftM = 0;
  const move = () => {
    t = (o.read()?.[TW.front] ?? 0) / q.v;
    crank.set(2 * Math.PI * q.f * t, shiftAt(0));
    moveMedium();
    moveMarks();
    if (!bead) return;
    shiftM = shiftAt(q.xM * k);
    if (transverse) bead.position.set(mX, axis + shiftM, 0);
    else bead.position.set(mX + shiftM, axis + top, 0);
    mTag.position.set(
      bead.position.x + (transverse ? 0.045 : 0),
      bead.position.y + (transverse ? 0.03 : 0.085),
      0,
    );
  };
  move();

  const left = crankX - (transverse ? A + 0.05 : A + 0.03);
  const right = end + TAIL + 0.03;
  const points: Vec3[] = [];
  for (const x of [left, right])
    for (const y of [BENCH - 0.03, vY + 0.03])
      for (const z of [-0.06, 0.06]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [(left + right) / 2, axis, 0],
      radius: Math.hypot((right - left) / 2, 0.25),
      points,
      fitMargin: 1.02,
    },
    setTime: move,
    tick: move,
    state: () => ({ t, parts, mX, mY: shiftM }),
  };
}

/**
 * The spring as one flat-sided wire: ring `i` of the helix only ever slides along x, by the shift of
 * the medium at its own rest place, so its other two coordinates are written once.
 */
function addSpring(kit: SceneKit, o: { xM: number; axis: number }) {
  const around = kit.tier === 'high' ? 24 : 18;
  const turns = Math.floor((COIL.turns * (LENGTH + TAIL)) / LENGTH);
  const rings = turns * around + 1;
  const pitch = LENGTH / COIL.turns;
  const w = COIL.wire;
  // The wire's section: along x and away from the axis.
  const corners = [
    [-w, 0],
    [0, w],
    [w, 0],
    [0, -w],
  ] as const;
  const n = corners.length;
  const position = new THREE.BufferAttribute(new Float32Array(3 * n * rings), 3);
  position.usage = THREE.DynamicDrawUsage;
  const normal = new Float32Array(3 * n * rings);
  const color = new Float32Array(3 * n * rings);
  const index: number[] = [];
  const rest = new Float64Array(rings);
  const metal = new THREE.Color(kit.color('--chart-2'));
  const pink = new THREE.Color(kit.color('--chart-5'));
  for (let i = 0; i < rings; i++) {
    const a = (2 * Math.PI * i) / around;
    const d = (i * pitch) / around;
    rest[i] = d;
    const c = Math.abs(d - o.xM) <= pitch / 2 ? pink : metal;
    corners.forEach(([dx, dr], j) => {
      const v = i * n + j;
      const r = COIL.radius + dr;
      position.setXYZ(v, 0, r * Math.cos(a), r * Math.sin(a));
      normal.set([dx / w, (dr / w) * Math.cos(a), (dr / w) * Math.sin(a)], 3 * v);
      color.set([c.r, c.g, c.b], 3 * v);
      if (i + 1 < rings) {
        const next = i * n + ((j + 1) % n);
        index.push(v, v + n, next, next, v + n, next + n);
      }
    });
  }
  const geometry = kit.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setIndex(index);
  const mesh = kit.mesh(
    geometry,
    kit.own(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.32,
        metalness: 0.45,
        side: THREE.DoubleSide,
      }),
    ),
  );
  mesh.name = 'tw-parts';
  mesh.position.set(X0, o.axis, 0);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return {
    pieces: rings,
    move(shift: (d: number) => number) {
      for (let i = 0; i < rings; i++) {
        const d = rest[i] ?? 0;
        const x = d + shift(d);
        for (let j = 0; j < n; j++) position.setX(i * n + j, x + (corners[j]?.[0] ?? 0));
      }
      position.needsUpdate = true;
    },
  };
}
