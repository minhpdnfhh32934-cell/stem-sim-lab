/**
 * The 3D scene of "Sóng dừng trên dây" on the school apparatus (three.js, on the 3D scene kit, metres
 * of the picture): a vibration generator holds the string at x = 0, a pulley at the bench's edge at
 * x = L, weights hanging from it pull the string tight. Every ring of the string stands at the model's
 * own y = 2A sin kx sin ωt, drawn S times taller, at the engine's instant t = φ/ω; both ends are nodes
 * and stay still. The see-through band is what the eye sees of a fast string: ±2A|sin kx|, brightest
 * where the string turns back. `setTime` / `tick` rewrite the same buffers.
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addCable, addTimer } from '../view3d/props';
import { STRING_POINTS } from './draw';
import { SW, type StandingInput } from './engine';
import { antinodes, nodes, standing } from './model';
import {
  drawnLength,
  drawnWave,
  riseScale,
  sceneScale,
  weightScale,
  weightSize,
  weightsOf,
} from './standing3d';
import { addBenchBehind, addRule, addTube } from './waveProps';

const BENCH = 0.9;
const RULE = 0.045;
const STRING = 0.0036;
/** The pulley: the string's radius round it; the bench ends this far before it. */
const PULLEY = { r: 0.03, edge: 0.06 } as const;
/** The weights' hook hangs under the bench top, clear of the rule. */
const HOOK = BENCH - 0.09;

export interface StandingScene extends Bio3DScene {
  /** t (s); P's height over the string at rest, in the picture (m); rings of the string. */
  state(): { t: number; yP: number; rings: number };
}

export interface StandingTexts {
  N: string;
  B: string;
  P: string;
  /** What the generator's display reads (Hz). */
  f?: string;
  /** The tension the lesson gives; without it the weights are there, unnamed. */
  F?: string | null;
}

export function buildStandingScene(
  kit: SceneKit,
  o: {
    q: StandingInput;
    place?: Place | null;
    locale?: Locale;
    texts: StandingTexts;
    read: () => Float64Array | null;
  },
): StandingScene {
  const { q, place = null, locale = 'vi', texts } = o;
  const w = drawnWave(q);
  const n = w ? (q.n ?? 0) : 0;
  const W = drawnLength(q);
  const k = sceneScale(q);
  const S = riseScale(q);
  /** The antinodes' height in the picture. */
  const H = w ? 2 * q.A * S * k : 0;
  const axis = BENCH + Math.max(0.19, H + 0.1);
  const x0 = -W / 2;
  const x1 = W / 2;
  if (place) enterPlace(kit, place, { ground: 12, shadow: { center: [0, 0.95, 0], radius: 1.6 } });
  const left = x0 - 0.5;
  const right = x1 - PULLEY.edge;
  addBenchBehind(kit, place?.things.wood ?? null, {
    width: right - left,
    depth: 0.46,
    front: 0.12,
    height: BENCH,
    x: (left + right) / 2,
  });
  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const brass = surface(kit, 'brass');
  const still = new Parts(kit, kit.scene);
  const facing: Vec3 = [Math.PI / 2, 0, 0];

  // The vibration generator: its spindle holds the string's end, which the model keeps still.
  const body = Math.min(0.12, axis - BENCH - 0.06);
  still.rod(ink, 0.05, body, [x0, BENCH + body / 2, 0]);
  still.rod(steel, 0.053, 0.008, [x0, BENCH + 0.004, 0]);
  still.rod(steel, 0.044, 0.006, [x0, BENCH + body + 0.003, 0]);
  still.rod(ink, 0.017, 0.016, [x0, BENCH + body + 0.012, 0]);
  still.rod(steel, 0.0045, axis - BENCH - body, [x0, (axis + BENCH + body) / 2, 0]);
  still.rod(brass, 0.0085, 0.02, [x0, axis, 0]);
  const socket = BENCH + 0.045;
  still.rod(surface(kit, 'paint'), 0.006, 0.014, [x0 - 0.017, socket, 0.05], facing);
  still.rod(steel, 0.006, 0.014, [x0 + 0.017, socket, 0.05], facing);
  const timer = addTimer(kit, kit.scene, [x0 - 0.25, BENCH, -0.05]);
  timer.show(texts.f ?? '');
  addCable(kit, kit.scene, [x0 - 0.13, BENCH + 0.03, 0.02], [x0 - 0.017, socket, 0.055], 0.02);

  // The pulley on its fork, clamped to the edge of the bench: the string leaves it at x = L.
  const hub: Vec3 = [x1, axis - PULLEY.r, 0];
  const groove = PULLEY.r - STRING;
  const wheel = kit.mesh(
    kit.geometry(
      new THREE.LatheGeometry(
        [
          [0.006, -0.008],
          [PULLEY.r + 0.005, -0.008],
          [PULLEY.r + 0.005, -0.006],
          [groove, -0.0015],
          [groove, 0.0015],
          [PULLEY.r + 0.005, 0.006],
          [PULLEY.r + 0.005, 0.008],
          [0.006, 0.008],
        ].map(([r = 0, z = 0]) => new THREE.Vector2(r, z)),
        32,
      ),
    ),
    ink,
  );
  wheel.name = 'sw-pulley';
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(...hub);
  wheel.castShadow = true;
  still.rod(brass, 0.006, 0.05, [hub[0], hub[1], -0.012], facing);
  const postX = right - 0.03;
  const arm = x1 - postX + 0.012;
  still.box(steel, [arm, 0.018, 0.006], [postX + arm / 2 - 0.006, hub[1], -0.03]);
  still.rod(steel, 0.006, hub[1] + 0.02 - BENCH, [postX, (hub[1] + 0.02 + BENCH) / 2, -0.03]);
  // The G-clamp round the bench top.
  still.box(ink, [0.045, 0.012, 0.04], [postX, BENCH + 0.006, -0.03]);
  still.box(ink, [0.012, 0.12, 0.04], [right + 0.007, BENCH - 0.045, -0.03]);
  still.box(ink, [0.06, 0.012, 0.04], [right - 0.02, BENCH - 0.1, -0.03]);
  still.rod(steel, 0.006, 0.06, [postX, BENCH - 0.09, -0.03]);

  // The string over the pulley and down to the hanger with its weights.
  const colour = kit.solid(kit.color('--chart-2'), { roughness: 0.4 });
  const downX = x1 + PULLEY.r;
  const hook = HOOK;
  const path: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const a = ((8 - i) * Math.PI) / 16;
    path.push(
      new THREE.Vector3(hub[0] + PULLEY.r * Math.cos(a), hub[1] + PULLEY.r * Math.sin(a), 0),
    );
  }
  path.push(new THREE.Vector3(downX, (hub[1] + hook) / 2, 0), new THREE.Vector3(downX, hook, 0));
  const hanging = kit.mesh(
    kit.geometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 40, STRING, 8)),
    colour,
  );
  hanging.name = 'sw-hanging';
  hanging.castShadow = true;
  // Without a tension of its own the lesson shows a few weights, unnamed.
  const F = q.fromTension ? q.tension : 5;
  const sizes = weightsOf(F).map((N) => weightSize(N, weightScale(F)));
  const stack = sizes.reduce((sum, s) => sum + s.height, 0);
  const pan = hook - 0.06 - stack;
  // The hanger: a hook, a stem, a plate that carries the slotted weights.
  const eye = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(0.009, 0.0024, 8, 20, 1.6 * Math.PI)),
    steel,
  );
  eye.position.set(downX, hook - 0.007, 0);
  eye.rotation.z = -0.5 * Math.PI;
  eye.castShadow = true;
  still.rod(steel, 0.0032, hook - 0.014 - pan, [downX, (hook - 0.014 + pan) / 2, 0]);
  still.rod(steel, Math.max(0.012, 0.8 * (sizes[0]?.radius ?? 0)), 0.004, [downX, pan - 0.002, 0]);
  const weights = kit.instanced(slottedWeight(kit), brass, sizes.length);
  weights.name = 'sw-weights';
  weights.castShadow = weights.receiveShadow = true;
  const put = new THREE.Matrix4();
  let y = pan;
  sizes.forEach((s, i) => {
    // Slots turned away from each other, as they are stacked; a hair of light between two weights.
    put.makeRotationY((i % 2 ? 0.75 : -0.35) * Math.PI);
    put.scale(new THREE.Vector3(s.radius, 0.94 * s.height, s.radius));
    weights.setMatrixAt(i, put.setPosition(downX, y, 0));
    y += s.height;
  });
  still.done();
  const bottom = pan - 0.004;
  if (q.fromTension && texts.F) kit.label(texts.F, [downX, bottom - 0.06, 0], 'value');

  // The rule: the string's own length, whatever the scale of the picture.
  addRule(kit, kit.scene, {
    at: [0, BENCH + RULE / 2, 0.07],
    length: W,
    height: RULE,
    metres: q.L,
    locale,
    name: 'sw-rule',
  });

  // The string itself.
  const rings = Math.max(STRING_POINTS, 16 * n + 1);
  const string = addTube(kit, kit.scene, {
    rings,
    radius: STRING,
    material: colour,
    sides: 8,
    name: 'sw-string',
  });

  const seen = q.xP >= 0 && q.xP <= q.L;
  const xP = x0 + q.xP * k;
  const dot = seen ? kit.mesh(kit.sphere(), kit.solid(kit.color('--chart-5'))) : null;
  if (dot) {
    dot.name = 'sw-p';
    dot.scale.setScalar(0.011);
    dot.castShadow = true;
  }
  const pTag = seen ? kit.label(texts.P, [xP, axis, 0], 'strong') : null;

  if (w) {
    addBand(kit, { n, W, H, axis, waveNumber: w.k / k });
    // Past a dozen loops only every other name, or they would run into each other.
    const every = n > 12 ? 2 : 1;
    const knots = nodes(q.L, n);
    const marks = kit.instanced(kit.sphere(), ink, knots.length);
    marks.name = 'sw-nodes';
    const m4 = new THREE.Matrix4().makeScale(0.0075, 0.0075, 0.0075);
    knots.forEach((x, i) => {
      marks.setMatrixAt(i, m4.setPosition(x0 + x * k, axis, 0));
      // At its two ends the string is held: the name stands clear of what holds it.
      const up = i === 0 || i === n ? 0.05 : -0.045;
      if (i % every === 0 || i === n) kit.label(texts.N, [x0 + x * k, axis + up, 0], 'strong');
    });
    antinodes(q.L, n).forEach((x, i) => {
      if (i % every === 0) kit.label(texts.B, [x0 + x * k, axis + H + 0.035, 0], 'muted');
    });
    if (seen) {
      const reach = H * Math.abs(Math.sin(w.k * q.xP));
      addLine(
        kit,
        [
          [xP, axis - reach, 0.004],
          [xP, axis + reach, 0.004],
        ],
        kit.color('--chart-5'),
        'sw-range',
      );
    }
  }

  let t = 0;
  let yP = 0;
  const move = () => {
    const s = o.read();
    t = w ? (s?.[SW.phi] ?? 0) / w.omega : 0;
    const now = w ? 2 * w.A * w.k * Math.sin(w.omega * t) : 0;
    for (let i = 0; i < rings; i++) {
      const x = (i * q.L) / (rings - 1);
      string.set(
        i,
        x0 + (i * W) / (rings - 1),
        axis + (w ? S * k * standing(w, x, t) : 0),
        w ? S * now * Math.cos(w.k * x) : 0,
      );
    }
    string.commit();
    // P: the engine's own y at x_P (as the 2D picture).
    yP = (s?.[SW.y] ?? 0) * S * k;
    dot?.position.set(xP, axis + yP, 0);
    pTag?.position.set(xP + 0.04, axis + yP + 0.022, 0);
  };
  move();

  const points: Vec3[] = [];
  for (const y of [bottom - 0.08, axis + Math.max(H, 0.06) + 0.05])
    for (const z of [-0.06, 0.08])
      for (const x of [x0 - 0.38, downX + 0.075]) points.push([x, y, z]);
  const mid = (x0 - 0.38 + downX + 0.075) / 2;
  return {
    kit,
    bounds: {
      center: [mid, axis - 0.05, 0],
      radius: Math.hypot(downX + 0.075 - mid, 0.3),
      points,
      fitMargin: 1.02,
    },
    setTime: move,
    tick: move,
    state: () => ({ t, yP, rings }),
  };
}

/** A slotted weight of a school's box: radius 1, from y = 0 to 1, its slot towards +x. */
function slottedWeight(kit: SceneKit): THREE.BufferGeometry {
  const slot = 0.16;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 1, slot, 2 * Math.PI - slot);
  shape.lineTo(0, -Math.sin(slot));
  shape.lineTo(0, Math.sin(slot));
  shape.closePath();
  const disc = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: false,
    curveSegments: 18,
  });
  return kit.geometry(disc.rotateX(-Math.PI / 2));
}

/**
 * A fast string as the eye sees it: the band between +2A|sin kx| and −2A|sin kx| in the plane the
 * string swings in, the brighter the longer the string stays at that height (a sine lingers at its
 * two ends).
 */
function addBand(
  kit: SceneKit,
  o: { n: number; W: number; H: number; axis: number; waveNumber: number },
): void {
  const levels = [0, 0.5, 0.8, 0.93, 1];
  const rows = [
    ...levels
      .slice(1)
      .map((s) => -s)
      .reverse(),
    ...levels,
  ];
  // Even in every loop, so that the antinode itself is a column.
  const columns = Math.max(48, (o.n > 10 ? 12 : 24) * o.n);
  const position: number[] = [];
  const color: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color(kit.color('--chart-2'));
  for (let i = 0; i <= columns; i++) {
    const x = (i * o.W) / columns;
    const half = o.H * Math.abs(Math.sin(o.waveNumber * x));
    rows.forEach((s, j) => {
      position.push(x - o.W / 2, o.axis + s * half, -0.005);
      // 1/√(1 − s²), the share of time spent near s, capped at the turning points.
      color.push(c.r, c.g, c.b, Math.min(0.62, 0.16 / Math.sqrt(1.0001 - s * s)));
      if (i < columns && j + 1 < rows.length) {
        const a = i * rows.length + j;
        const b = a + rows.length;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
  }
  const geometry = kit.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  geometry.setIndex(index);
  const mesh = kit.mesh(
    geometry,
    kit.own(
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    ),
  );
  mesh.name = 'sw-loops';
}
