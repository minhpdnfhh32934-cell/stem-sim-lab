/**
 * The 3D scene of "Định luật" and "Ngẫu nhiên" (three.js, on the 3D scene kit; metres): the SAMPLE
 * nuclei, drawn hugely enlarged on a lattice in an open lead container on a laboratory bench, with
 * a counter tube beside it. How many are left at t is the lesson's; the ones left are --chart-4,
 * the daughters smaller and grey. For a short while after its own moment a nucleus flashes and
 * sends something away. Everything is a function of t, so the time bar runs it forwards and
 * backwards and a paused picture stands still. No allocation after the build.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { mixLinear } from '@/ui/three/color';
import { withEdgeShade } from '@/ui/three/relief';
import { jitter } from '../../common/jitter';
import { addStand, glowing, printedFace } from '../../thermal/labware';
import { surface } from '../../view3d/dynamicsProps';
import { enterPlace, type Place } from '../../view3d/place';
import { addBench, addCable, Parts } from '../../view3d/props';
import { SAMPLE, decayOrder } from '../nuclear3d';

export const BENCH = 0.9;
/** Metres from one nucleus of the lattice to the next, and nuclei along a side. */
export const GAP = 0.032;
export const SIDE = Math.ceil(Math.cbrt(SAMPLE));
/** Radius of a nucleus and of its daughter (m): the daughter is drawn small, to see past it. */
export const NUCLEUS = 0.34 * GAP;
const DAUGHTER = 0.17 * GAP;
const HALF = ((SIDE - 1) / 2) * GAP + NUCLEUS;
/** Thickness of the lead, the room between it and the nuclei, and the middle of the block (m). */
const LEAD = 0.03;
const ROOM = 0.014;
const FLOOR = 0.004;
const MIDDLE = BENCH + FLOOR + LEAD + ROOM + HALF;
/** Where the count stands above the middle of the block. */
export const DECAY_TAG = MIDDLE + 1.42 * HALF;
/** How far what a nucleus sends away is followed (m), at most. */
const FLIGHT = 0.11;

/** Where nucleus i lies. */
export const siteOf = (i: number): Vec3 => [
  ((i % SIDE) - (SIDE - 1) / 2) * GAP,
  MIDDLE + (Math.floor(i / (SIDE * SIDE)) - (SIDE - 1) / 2) * GAP,
  ((Math.floor(i / SIDE) % SIDE) - (SIDE - 1) / 2) * GAP,
];

export interface DecayScene extends Bio3DScene {
  /** `flying`: nuclei that have just decayed, drawn with their flash. */
  state(): { left: number; flying: number };
}

export function buildDecayScene(
  kit: SceneKit,
  o: {
    seed: number;
    place: Place | null;
    /** Nuclei left at t: the law's, or the random run's. */
    leftAt: (t: number) => number;
    /** When the first, the second … nucleus decays, and how long its flash is shown after that. */
    times: readonly number[];
    flash: number;
    text: (left: number) => string;
  },
): DecayScene {
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 14,
      shadow: { center: [0, BENCH + 0.12, 0], radius: 0.5, reach: 5 },
    });
  addBench(kit, o.place?.things.wood ?? null, { width: 1.5, depth: 0.62, height: BENCH });
  const lamp = addCounter(kit);

  const order = decayOrder(o.seed);
  const sites = new Float32Array(3 * SAMPLE);
  const ways = new Float32Array(3 * SAMPLE);
  const reach = new Float32Array(SAMPLE);
  const turns: THREE.Quaternion[] = [];
  const wall = HALF + ROOM;
  order.forEach((i, rank) => {
    const s = siteOf(i);
    sites.set(s, 3 * rank);
    // An even spread of directions; the way ends at the lead, or after FLIGHT.
    const z = 2 * jitter(rank, 4) - 1;
    const a = 2 * Math.PI * jitter(rank, 5);
    const c = Math.sqrt(1 - z * z);
    const way: Vec3 = [c * Math.cos(a), z, c * Math.sin(a)];
    ways.set(way, 3 * rank);
    const toWall = (at: number, along: number) => (along < 0 ? (wall + at) / -along : Infinity);
    reach[rank] = Math.min(
      FLIGHT,
      toWall(s[0], way[0]),
      toWall(s[1] - MIDDLE, way[1]),
      toWall(s[2], way[2]),
    );
    turns.push(new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...way)));
  });

  const ball = kit.geometry(clusterShape(kit.tier === 'high' ? 3 : 1));
  const liveMat = kit.own(
    new THREE.MeshStandardMaterial({ color: kit.color('--chart-4'), roughness: 0.38 }),
  );
  const goneMat = kit.own(
    new THREE.MeshStandardMaterial({ color: kit.color('--text-faint'), roughness: 0.6 }),
  );
  for (const m of [liveMat, goneMat]) withEdgeShade(m, { strength: 0.45, power: 2.2 });
  const live = kit.instanced(ball, liveMat, SAMPLE);
  const gone = kit.instanced(ball, goneMat, SAMPLE);
  live.name = 'decay-left';
  gone.name = 'decay-gone';
  live.castShadow = gone.castShadow = true;

  // The flash around a nucleus, and what leaves it with its trail.
  const yellow = kit.color('--chart-7');
  const light = glowing(kit, yellow, { kelvin: 6000, roughness: 0.4, metalness: 0 });
  light.material.emissive.set(yellow);
  light.glow(kit.hdr ? 1.8 : 0.9);
  const soft = kit.own(
    new THREE.MeshStandardMaterial({
      color: yellow,
      emissive: yellow,
      emissiveIntensity: kit.hdr ? 1.3 : 0.9,
      transparent: true,
      depthWrite: false,
    }),
  );
  // Thick in the middle, nothing at the rim: a glow, not a bubble.
  soft.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'diffuseColor.a *= pow(abs(dot(normal, normalize(vViewPosition))), 2.5);\n#include <opaque_fragment>',
    );
  };
  soft.customProgramCacheKey = () => 'simlab-decay-glow';
  const halo = kit.instanced(kit.sphere(0.5), soft, SAMPLE);
  halo.renderOrder = 3;
  halo.name = 'decay-flash';
  const sent = kit.instanced(kit.sphere(0.4), light.material, SAMPLE);
  sent.name = 'decay-sent';
  const trail = kit.instanced(
    kit.geometry(new THREE.ConeGeometry(1, 1, 6).rotateX(Math.PI).translate(0, -0.5, 0)),
    light.material,
    SAMPLE,
  );
  trail.name = 'decay-trail';

  const m4 = new THREE.Matrix4();
  const one = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const v = new THREE.Vector3();
  const label = kit.label('', [0, DECAY_TAG, 0], 'strong');
  label.center.set(0.5, 1);

  let left = -1;
  let flying = 0;
  const setTime = (t: number) => {
    const n = Math.max(0, Math.min(SAMPLE, o.leftAt(t)));
    let a = 0;
    let b = 0;
    let f = 0;
    for (let rank = 0; rank < SAMPLE; rank++) {
      const k = 3 * rank;
      v.set(sites[k] ?? 0, sites[k + 1] ?? 0, sites[k + 2] ?? 0);
      // The first SAMPLE − left nuclei of `order` have decayed.
      if (rank >= SAMPLE - n) {
        live.setMatrixAt(a++, m4.compose(v, turns[rank] ?? one, size.setScalar(NUCLEUS)));
        continue;
      }
      const age = Math.max(0, t - (o.times[rank] ?? 0)) / o.flash;
      const fresh = age < 1;
      // It shrinks to its daughter while it flashes.
      const r = fresh ? DAUGHTER + (NUCLEUS - DAUGHTER) * (1 - age) ** 3 : DAUGHTER;
      gone.setMatrixAt(b++, m4.compose(v, turns[rank] ?? one, size.setScalar(r)));
      if (!fresh) continue;
      const glow = NUCLEUS * (1 + 1.3 * Math.sin(Math.PI * Math.min(1, 2.2 * age)));
      halo.setMatrixAt(f, m4.compose(v, one, size.setScalar(age < 0.45 ? glow : 0)));
      const far = NUCLEUS + ((reach[rank] ?? 0) - NUCLEUS) * age;
      const thin = Math.min(1, 4 * (1 - age));
      v.x += far * (ways[k] ?? 0);
      v.y += far * (ways[k + 1] ?? 0);
      v.z += far * (ways[k + 2] ?? 0);
      sent.setMatrixAt(f, m4.compose(v, one, size.setScalar(0.0032 * thin)));
      const long = Math.min(0.036, Math.max(0, far - NUCLEUS));
      size.set(0.0021 * thin, Math.max(1e-6, long), 0.0021 * thin);
      trail.setMatrixAt(f, m4.compose(v, turns[rank] ?? one, size));
      f++;
    }
    live.count = a;
    gone.count = b;
    halo.count = sent.count = trail.count = flying = f;
    for (const m of [live, gone, halo, sent, trail]) m.instanceMatrix.needsUpdate = true;
    lamp(f > 0);
    if (n !== left) label.element.textContent = o.text(n);
    left = n;
  };
  setTime(0);

  const points: Vec3[] = [];
  for (const x of [-wall - LEAD, COUNTER.x + 0.075])
    for (const y of [BENCH, DECAY_TAG])
      for (const z of [-wall - LEAD, wall]) points.push([x, y, z]);
  return {
    kit,
    bounds: {
      center: [0.06, MIDDLE, 0],
      radius: 0.3,
      points,
      labelInsets: { top: 27 },
      fitEye: BENCH + 0.34,
      fitMargin: 1.03,
    },
    setTime,
    state: () => ({ left, flying }),
  };
}

const UP = new THREE.Vector3(0, 1, 0);
/** The counter's box, right of the container. */
const COUNTER = { x: 0.32, z: -0.02 };

/**
 * The lead container (floor, back and left wall of bricks, open towards the view), the sign, the
 * counter tube on its stand and its box; returns the box's lamp switch.
 */
function addCounter(kit: SceneKit): (on: boolean) => void {
  const parts = new Parts(kit, kit.scene);
  const steel = surface(kit, 'steel');
  const ink = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.25 });
  const lead = kit.solid(mixLinear(kit.color('--place-steel'), kit.color('--place-ink'), 0.68), {
    roughness: 0.62,
    metalness: 0.45,
  });
  const inner = HALF + ROOM;
  const y0 = BENCH + FLOOR;
  parts.box(
    lead,
    [2 * inner + LEAD, LEAD, 2 * inner + LEAD],
    [-LEAD / 2, y0 + LEAD / 2, -LEAD / 2],
  );
  // Bricks in courses, every other one shifted by half a brick.
  const courses = 4;
  const tall = (2 * HALF + ROOM) / courses;
  const joint = 0.0014;
  const width = 2 * inner + LEAD;
  for (let c = 0; c < courses; c++) {
    const y = y0 + LEAD + (c + 0.5) * tall;
    const cuts = c % 2 ? [0, 1 / 6, 1 / 2, 5 / 6, 1] : [0, 1 / 3, 2 / 3, 1];
    for (let k = 1; k < cuts.length; k++) {
      const [from, to] = [cuts[k - 1] ?? 0, cuts[k] ?? 1];
      const long = (to - from) * width - joint;
      const mid = -inner - LEAD + ((from + to) / 2) * width;
      parts.box(lead, [long, tall - joint, LEAD], [mid, y, -inner - LEAD / 2]);
      if (k > 1 || c % 2 === 0)
        parts.box(lead, [LEAD, tall - joint, long], [-inner - LEAD / 2, y, mid]);
    }
  }

  // The tube looks at the nuclei; its cable goes to the box.
  const tubeX = inner + 0.075;
  const lying: Vec3 = [0, 0, Math.PI / 2];
  parts.rod(steel, 0.0135, 0.1, [tubeX, MIDDLE, 0], lying);
  parts.rod(ink, 0.0155, 0.012, [tubeX - 0.05, MIDDLE, 0], lying);
  parts.rod(ink, 0.0145, 0.03, [tubeX + 0.055, MIDDLE, 0], lying);
  addStand(kit, parts, {
    at: [tubeX + 0.01, BENCH, -0.13],
    height: 0.27,
    to: [tubeX + 0.01, MIDDLE, 0],
    grip: 0.0135,
  });
  const yellow = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.45, clearcoat: 0.4 });
  const [w, h, d] = [0.13, 0.085, 0.08];
  parts.box(yellow, [w, h, d], [COUNTER.x, BENCH + 0.006 + h / 2, COUNTER.z]);
  for (const x of [-0.05, 0.05])
    parts.rod(ink, 0.008, 0.008, [COUNTER.x + x, BENCH + 0.004, COUNTER.z + 0.028]);
  // A carrying handle over the box.
  for (const x of [-0.045, 0.045])
    parts.rod(ink, 0.0035, 0.022, [COUNTER.x + x, BENCH + h + 0.016, COUNTER.z]);
  parts.rod(ink, 0.0045, 0.098, [COUNTER.x, BENCH + h + 0.028, COUNTER.z], lying);
  const front = COUNTER.z + d / 2;
  parts.rod(
    steel,
    0.009,
    0.008,
    [COUNTER.x + 0.042, BENCH + 0.03, front + 0.003],
    [Math.PI / 2, 0, 0],
  );
  parts.done();
  addCable(
    kit,
    kit.scene,
    [tubeX + 0.07, MIDDLE, 0],
    [COUNTER.x - 0.02, BENCH + h + 0.004, COUNTER.z - 0.02],
    -0.05,
  );
  // The warning sign for ionising radiation, on the box.
  const sign = kit.mesh(
    kit.geometry(new THREE.PlaneGeometry(0.062, 0.062)),
    printedFace(kit, [256, 256], '--place-paint-yellow', trefoil(kit)),
  );
  sign.position.set(COUNTER.x - 0.024, BENCH + 0.006 + h / 2, front + 0.0006);

  const lamp = glowing(kit, kit.color('--place-paint'), {
    kelvin: 1400,
    roughness: 0.3,
    metalness: 0,
  });
  const bead = kit.mesh(kit.sphere(0.5), lamp.material);
  bead.scale.setScalar(0.0055);
  bead.position.set(COUNTER.x + 0.042, BENCH + 0.064, front + 0.002);
  return (on) => {
    lamp.glow(on ? 1 : 0);
  };
}

/** The trefoil: a disc and three blades of 60°, in the sign's standard proportions 1 : 1,5 : 5. */
const trefoil = (kit: SceneKit) => (ctx: CanvasRenderingContext2D) => {
  const [c, r] = [128, 22];
  ctx.fillStyle = kit.color('--place-ink');
  ctx.beginPath();
  ctx.arc(c, c, r, 0, 2 * Math.PI);
  ctx.fill();
  for (let k = 0; k < 3; k++) {
    const from = Math.PI / 2 - Math.PI / 6 + (2 * Math.PI * k) / 3 + Math.PI;
    ctx.beginPath();
    ctx.arc(c, c, 5 * r, from, from + Math.PI / 3);
    ctx.arc(c, c, 1.5 * r, from + Math.PI / 3, from, true);
    ctx.fill();
  }
};

/**
 * A nucleus from afar: the outside of thirteen balls in one lump (one in the middle, twelve around
 * it), as one surface. How many nucleons there are is not what this picture shows.
 */
function clusterShape(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const phi = (1 + Math.sqrt(5)) / 2;
  const [far, r] = [0.55, 0.45];
  const balls: THREE.Vector3[] = [];
  for (const s of [-1, 1])
    for (const t of [-phi, phi])
      balls.push(
        new THREE.Vector3(0, s, t).setLength(far),
        new THREE.Vector3(s, t, 0).setLength(far),
        new THREE.Vector3(t, 0, s).setLength(far),
      );
  const at = g.attributes.position as THREE.BufferAttribute;
  const normal = g.attributes.normal as THREE.BufferAttribute;
  const d = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    d.fromBufferAttribute(at, i).normalize();
    let out = r;
    let from: THREE.Vector3 | null = null;
    for (const b of balls) {
      const along = d.dot(b);
      const inside = r * r - far * far + along * along;
      if (inside < 0) continue;
      const hit = along + Math.sqrt(inside);
      if (hit > out) [out, from] = [hit, b];
    }
    at.setXYZ(i, d.x * out, d.y * out, d.z * out);
    d.multiplyScalar(out);
    if (from) d.sub(from);
    d.normalize();
    normal.setXYZ(i, d.x, d.y, d.z);
  }
  return g;
}
