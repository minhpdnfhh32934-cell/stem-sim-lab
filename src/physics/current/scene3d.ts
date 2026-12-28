/**
 * The 3D scene of "Cường độ dòng điện" (three.js, on the 3D scene kit; metres). On the bench a
 * small closed circuit: cells, switch, the copper wire between two posts, an ammeter whose pointer
 * stands at the lesson's I, a lamp. Above it a piece of that wire four diameters long, enlarged and
 * cut open: ions in place (instanced), free electrons (instanced) placed by `current3d` from the
 * engine's drift distance (moved by `setTime` / `tick`, never rebuilt), a few of them with the way
 * they have just come as a trail, the cross-section S, and
 * the arrows of the current I and of the drift v. The trembling of ions and electrons about these
 * places is illustration: it averages to nothing and stops with the lesson.
 */
import * as THREE from 'three';
import type { Locale } from '@/app/i18n/types';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { prefersReducedMotion } from '@/ui/three/availability';
import { jitter } from '../common/jitter';
import { addArrow, type Vec3 } from '../view3d/arrow';
import {
  Built,
  METER,
  addBattery,
  addLamp,
  addLead,
  addMeter,
  addPosts,
  addSwitch,
  benchMaterials,
  meterRange,
  signedBall,
  LEAD,
  type Socket,
} from '../view3d/electricBench';
import { enterPlace, type Place } from '../view3d/place';
import { addBench } from '../view3d/props';
import {
  ELECTRONS,
  MODEL_D,
  electronX,
  electronYZ,
  enlargement,
  ionSpots,
  trailLength,
  trailed,
  wireLength,
} from './current3d';
import { WR } from './engine';

/** From the front, a step to the left: the section S shows as a disc, not as a line. */
export const CURRENT_VIEW: Vec3 = [-0.22, 0, 1];

export const BENCH = 0.75;
/** The enlarged piece: height of its axis above the bench, its place behind the circuit (m). */
const HIGH = 0.3;
const BACK = -0.1;
const R = MODEL_D / 2;
/** Thickness of the opened copper wall, and how far its solid ends reach over the piece (m). */
const WALL = 0.007;
const END = 0.02;
const COLLAR = 0.05;
/** The wall that is left: from the front of the foot round the back to the top (rad). */
const CUT = { from: Math.PI / 4, over: (190 * Math.PI) / 180 };
/** The wire between the posts is drawn at its real thickness, but never thinner than this (m). */
export const THINNEST = 0.0012;

export interface CurrentTexts {
  I: string;
  v: string;
  S: string;
  /** "phóng to 80 lần" */
  scale: string;
  /** The ammeter's reading. */
  reading: string;
}

export interface CurrentScene extends Bio3DScene {
  /** firstX: where electron 0 is drawn along the piece (m of the real wire), without trembling. */
  state(): {
    s: number;
    firstX: number;
    /** Longest trail drawn (m of the real wire). */
    trail: number;
    electrons: number;
    ions: number;
    ammeter: number;
  };
}

export function buildCurrentScene(
  kit: SceneKit,
  o: {
    d: number;
    I: number;
    /** The model's drift speed (m/s). */
    v: number;
    /** The drift is drawn this many times slower than real (`slowdown`). */
    slow: number;
    texts: CurrentTexts;
    locale: Locale;
    place: Place | null;
    read: () => Float64Array | null;
  },
): CurrentScene {
  const { d, texts, place, slow } = o;
  const Lw = wireLength(d);
  const k = enlargement(d);
  const L = k * Lw;
  if (place)
    enterPlace(kit, place, { ground: 12, shadow: { center: [0, BENCH + 0.15, 0], radius: 1 } });
  addBench(kit, place?.things.wood ?? null, { width: 1.5, depth: 0.7, height: BENCH });

  /** Everything on the bench: x along it, y above its top. */
  const top = new THREE.Group();
  top.position.y = BENCH;
  kit.scene.add(top);
  const mat = benchMaterials(kit);
  const b = new Built(kit, top);

  // ---- The real circuit: + of the cells → switch → wire → ammeter → lamp → −.
  const cells = addBattery(b, mat, [-0.43, 0, 0.08], 0.12);
  const key = addSwitch(b, mat, [-0.26, 0, 0.17]);
  const posts = addPosts(b, mat, [0, 0, 0.17], 0.24);
  const ammeter = addMeter(kit, b, mat, top, {
    at: [0.29, 0, 0.06],
    turn: -0.28,
    unit: 'A',
    full: meterRange(o.I),
    locale: o.locale,
    name: 'cur-ammeter',
  });
  ammeter.set(o.I);
  const lamp = addLamp(kit, b, mat, top, [0.46, 0, 0.15]);
  b.from();
  const thick = Math.max(d, THINNEST) / 2;
  b.bar(mat.copper, thick, [-0.12, posts.clamp, 0.17], [0.12, posts.clamp, 0.17], 12);
  const low = 0.006;
  const rest = (colour: THREE.Material, from: Socket, to: Socket, via: Vec3[]) => {
    addLead(b, colour, from, to, via, LEAD, 0);
  };
  addLead(b, mat.red, cells.plus, key.left, [[-0.33, low, 0.21]]);
  rest(mat.red, key.right, posts.left, [[-0.17, low, 0.235]]);
  rest(mat.red, posts.right, ammeter.plus, [[0.18, low, 0.235]]);
  rest(mat.dark, ammeter.minus, lamp.left, [[0.385, low, 0.225]]);
  rest(mat.dark, lamp.right, cells.minus, [
    [0.5, low, 0.25],
    [0.3, low, 0.292],
    [0, low, 0.3],
    [-0.3, low, 0.29],
    [-0.46, low, 0.25],
    [-0.52, low, 0.18],
  ]);

  // ---- The enlarged piece on its two stands.
  b.from([0, HIGH, BACK]);
  /** A tube along x; `turn` of three.js runs from the front (+z) down round the back. */
  const tube = (r: number, h: number, open: boolean, from = 0, over = 2 * Math.PI) =>
    new THREE.CylinderGeometry(
      r,
      r,
      h,
      Math.round((kit.tier === 'high' ? 64 : 36) * (over / 2 / Math.PI)),
      1,
      open,
      from,
      over,
    ).rotateZ(-Math.PI / 2);
  b.add(mat.copper, tube(R, L, true, CUT.from, CUT.over));
  for (const a of [CUT.from, CUT.from + CUT.over])
    b.box(
      mat.copper,
      [L, WALL, 0.0012],
      [0, -Math.sin(a) * (R - WALL / 2), Math.cos(a) * (R - WALL / 2)],
      0,
      [a + Math.PI / 2, 0, 0],
    );
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - END + COLLAR / 2);
    b.add(mat.copper, tube(R, COLLAR, false), [x, 0, 0]);
    // A ring round each end, on a steel rod with a heavy foot.
    b.rod(mat.dark, R + 0.004, 0.014, [x, 0, 0], [0, 0, Math.PI / 2], R + 0.004, 40);
    b.rod(mat.metal, 0.007, HIGH - R, [x, -R - (HIGH - R) / 2, 0]);
    b.box(mat.dark, [0.05, 0.016, 0.13], [x, -HIGH + 0.008, 0], 0.004);
  }
  // Two thin lines from the wire between the posts, where the piece begins and ends (as long for
  // its thickness as the drawn wire makes it), to the ends of the enlarged piece.
  b.from();
  const half = wireLength(2 * thick) / 2;
  for (const s of [-1, 1])
    b.bar(
      mat.dark,
      0.0007,
      [s * half, posts.clamp + 0.004, 0.17],
      [s * (L / 2 - END), HIGH - R, BACK + 0.02],
      6,
    );
  b.done();
  // Inside, the copper is in the shade: ions and electrons stand out from it.
  const inside = kit.mesh(
    kit.geometry(tube(R - WALL, L, true, CUT.from, CUT.over)),
    kit.own(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(kit.color('--place-coil')).lerp(
          new THREE.Color(kit.color('--place-ink')),
          0.62,
        ),
        roughness: 0.6,
        metalness: 0.2,
        side: THREE.BackSide,
      }),
    ),
    top,
  );
  inside.position.set(0, HIGH, BACK);
  inside.receiveShadow = true;

  // ---- Ions in their places, free electrons moved by the engine's drift distance.
  const spots = ionSpots(L, R - WALL);
  const balls = (plus: boolean, count: number, name: string) => {
    const mesh = kit.instanced(
      signedBall(kit, plus, kit.color(plus ? '--chart-4' : '--chart-1')),
      kit.shared('signed', () => new THREE.MeshStandardMaterial({ vertexColors: true })),
      count,
      top,
    );
    mesh.name = name;
    return mesh;
  };
  const ions = balls(true, spots.length, 'cur-ions');
  const electrons = balls(false, ELECTRONS, 'cur-electrons');
  const one = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const ionSize = new THREE.Vector3().setScalar(0.0105);
  const eSize = new THREE.Vector3().setScalar(0.0086);
  const across = Array.from({ length: ELECTRONS }, (_, j) => electronYZ(j, R - WALL));
  // Three slow turns of its own for each particle, so that the crowd never moves as one.
  const phases = (count: number, salt: number) =>
    Array.from({ length: count * 3 }, (_, i) => 2 * Math.PI * jitter(i, salt));
  const [ionPhase, ePhase] = [phases(spots.length, 5), phases(ELECTRONS, 6)];
  // The way six of them have just come: a thin even line (a pointed one would be an arrow).
  const marked = trailed(R - WALL);
  const trails = kit.instanced(
    kit.shared('trail', () =>
      new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
    ),
    kit.own(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(kit.color('--chart-1')).lerp(
          new THREE.Color(kit.color('--place-label')),
          0.45,
        ),
        toneMapped: false,
      }),
    ),
    marked.length,
    top,
  );
  trails.name = 'cur-trails';
  const tail = new THREE.Vector3();
  let longest = 0;
  let still = prefersReducedMotion();
  let beat = 0;
  const tremble = (all: number[], i: number, size: number, pace: number) => {
    if (still) return;
    pos.x += size * Math.sin(pace * beat + (all[3 * i] ?? 0));
    pos.y += size * Math.sin(1.27 * pace * beat + (all[3 * i + 1] ?? 0));
    pos.z += size * Math.sin(0.83 * pace * beat + (all[3 * i + 2] ?? 0));
  };
  let s = 0;
  // Every frame while playing: no allocation.
  const place3 = () => {
    s = o.read()?.[WR.s] ?? 0;
    longest = 0;
    for (let i = 0; i < marked.length; i++) {
      const j = marked[i] ?? 0;
      const yz = across[j];
      const x = electronX(j, s / slow, Lw);
      const long = trailLength(x, s / slow, o.v / slow, Lw);
      longest = Math.max(longest, long);
      pos.set(k * x - L / 2, HIGH + (yz?.[0] ?? 0), BACK + (yz?.[1] ?? 0));
      const thick = long > 0 ? 0.002 : 0;
      trails.setMatrixAt(i, m4.compose(pos, one, tail.set(k * long, thick, thick)));
    }
    trails.instanceMatrix.needsUpdate = true;
    for (let j = 0; j < ELECTRONS; j++) {
      const yz = across[j];
      pos.set(k * electronX(j, s / slow, Lw) - L / 2, HIGH + (yz?.[0] ?? 0), BACK + (yz?.[1] ?? 0));
      // Smaller and slower than the drift of an ordinary wire: the common motion must win.
      tremble(ePhase, j, 0.0012, 4);
      electrons.setMatrixAt(j, m4.compose(pos, one, eSize));
    }
    electrons.instanceMatrix.needsUpdate = true;
  };
  const shakeIons = () => {
    spots.forEach((p, i) => {
      pos.set(p[0] - L / 2, HIGH + p[1], BACK + p[2]);
      tremble(ionPhase, i, 0.0009, 19);
      ions.setMatrixAt(i, m4.compose(pos, one, ionSize));
    });
    ions.instanceMatrix.needsUpdate = true;
  };
  place3();
  shakeIons();

  // ---- The cross-section S in the middle, the current to the right, the drift to the left.
  const disc = kit.mesh(
    kit.shared('disc', () => new THREE.CircleGeometry(1, 40)),
    kit.glass(kit.color('--chart-3'), { opacity: 0.38, side: THREE.DoubleSide }),
    top,
  );
  disc.rotation.y = Math.PI / 2;
  disc.position.set(0, HIGH, BACK);
  disc.scale.setScalar(R);
  disc.name = 'cur-section';
  const rim = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(R, 0.0014, 6, 56).rotateY(Math.PI / 2)),
    kit.solid(kit.color('--chart-3'), { roughness: 0.4 }),
    top,
  );
  rim.position.copy(disc.position);
  const at = (x: number, y: number, z = 0): Vec3 => [x, BENCH + y, z];
  kit.label(texts.S, at(0, HIGH + R + 0.006, BACK), 'strong').center.set(0.5, 1);
  const over = HIGH + R + 0.026;
  const under = HIGH - R - 0.022;
  addArrow(kit, {
    from: at(0.06, over, BACK),
    dir: [1, 0, 0],
    length: 0.17,
    radius: 0.0045,
    color: kit.color('--chart-3'),
    name: 'cur-I',
  });
  kit.label(texts.I, at(0.235, over, BACK), 'strong').center.set(-0.15, 0.5);
  addArrow(kit, {
    from: at(-0.06, under, BACK + 0.06),
    dir: [-1, 0, 0],
    length: 0.13,
    radius: 0.0045,
    color: kit.color('--chart-1'),
    name: 'cur-v',
  });
  kit.label(texts.v, at(-0.195, under, BACK + 0.06), 'strong').center.set(1.15, 0.5);
  kit.label(texts.scale, at(0, 0.125, 0.02), 'value');
  // On the bench before the meter: both its sockets stay in sight.
  kit.label(texts.reading, at(0.3, 0, 0.06 + METER.d + 0.03), 'plain').center.set(0.5, 0);

  const points: Vec3[] = [
    at(-0.54, 0, 0.12),
    at(0.52, 0, 0.12),
    at(-0.4, over + 0.03, BACK),
    at(0.4, over + 0.03, BACK),
    at(0, 0, 0.3),
  ];
  return {
    kit,
    bounds: {
      center: at(0, 0.2),
      radius: Math.hypot(0.54, 0.22),
      points,
      fitMargin: 1.02,
      fitEye: BENCH + 0.5,
    },
    setTime: place3,
    tick: (dt) => {
      beat += dt;
      // The learner may ask for less motion while the picture is open: the ions then go to rest.
      const rested = still;
      still = prefersReducedMotion();
      place3();
      if (!still || !rested) shakeIons();
    },
    state: () => ({
      s,
      firstX: electronX(0, s / slow, Lw),
      trail: longest,
      electrons: ELECTRONS,
      ions: spots.length,
      ammeter: ammeter.reading(),
    }),
  };
}
