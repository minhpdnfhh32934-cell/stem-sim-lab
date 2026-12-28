/**
 * The 3D scene of "Chuyển động tròn đều" (three.js on the biology scene kit; 1 world unit = 1 m):
 * a circle of radius r in a horizontal plane turned by a machine of its size — a turntable on the
 * bench, a playground roundabout, or the arm of a fairground ride — with a printed dial of angles
 * around it. The body is where the lesson's engine puts it (`sim.renderState`), the machine turns
 * by the engine's angle, and what pulls the body towards the centre is in sight (a cord or an arm).
 * Its velocity v (tangent) and its centripetal acceleration a_ht (towards the centre) are drawn at
 * the 2D picture's scales. `setTime` / `tick` move the parts without allocating.
 *
 * What moves is in the group `circle-rig`, whose origin is the model's centre. Names stay in the
 * scene itself: the kit takes only its own children's text off the page.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { addPlate, printedMaterial, printedTexture } from '../view3d/labParts';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addBench } from '../view3d/props';
import { BENCH, YAW, circle3d, digitsFor, machine3d, toWorld } from './circular3d';
import { CE } from './engine';
import type { Circular } from './model';

export interface CircularScene extends Bio3DScene {
  /** The body's place from the centre of the circle and its arrows' directions (world axes). */
  state(): { at: Vec3; v: Vec3; a: Vec3 };
}

const SEGMENTS = 96;
const QUARTER: Vec3 = [Math.PI / 2, 0, 0];

/** Lays a picture drawn from above on a level disc or ring: the page's right is the model's x. */
function flat(kit: SceneKit, parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material) {
  const mesh = kit.mesh(kit.geometry(g), m, parent);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/** The fixed ring around the circle: a mark every 10° and the angle every 30°, from the model's x. */
function addDial(
  kit: SceneKit,
  o: { inner: number; outer: number; y: number; paper: string; ink: string; lane?: number },
) {
  const px = 2048;
  const map = printedTexture(kit, px, px, (ctx) => {
    const c = px / 2;
    const at = (radius: number) => (radius / o.outer) * c;
    ctx.fillStyle = kit.color(o.paper);
    ctx.fillRect(0, 0, px, px);
    ctx.strokeStyle = ctx.fillStyle = kit.color(o.ink);
    // The numbers have the strip outside a track's lane, the middle of a narrow dial.
    const from = o.lane ?? o.inner;
    const wide = o.outer - from;
    const middle = (from + o.outer) / 2;
    ctx.font = `700 ${String(Math.round(at(digitsFor(wide))))}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let deg = 0; deg < 360; deg += 10) {
      const a = (deg * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = -Math.sin(a);
      if (deg % 30 === 0) {
        ctx.save();
        ctx.translate(c + at(middle) * cos, c + at(middle) * sin);
        ctx.rotate(-YAW);
        ctx.fillText(`${String(deg)}°`, 0, 0, at(0.94 * wide));
        ctx.restore();
      }
      const long = (deg % 30 === 0 ? 0.16 : 0.1) * wide;
      ctx.lineWidth = deg % 30 === 0 ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(c + at(o.inner) * cos, c + at(o.inner) * sin);
      ctx.lineTo(c + at(o.inner + long) * cos, c + at(o.inner + long) * sin);
      ctx.stroke();
    }
    if (o.lane === undefined) return;
    // The edges of the lane.
    ctx.lineWidth = 6;
    for (const radius of [o.inner + 0.02 * o.outer, o.lane]) {
      ctx.beginPath();
      ctx.arc(c, c, at(radius), 0, 2 * Math.PI);
      ctx.stroke();
    }
  });
  const face = printedMaterial(kit, map, o.paper);
  // Dull as asphalt: a glare of the sun would wash the angles out.
  face.roughness = 1;
  const dial = flat(kit, kit.scene, new THREE.RingGeometry(o.inner, o.outer, SEGMENTS), face);
  dial.name = 'circle-dial';
  dial.position.y = o.y;
  return dial;
}

/** The turning disc: sectors that show it turns, the mark of its rim, the circle the body keeps. */
function addDisc(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { edge: number; thick: number; side: THREE.Material; sun: boolean },
) {
  const px = 1024;
  const map = printedTexture(kit, px, px, (ctx) => {
    const c = px / 2;
    ctx.fillStyle = kit.color('--place-ruler');
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = kit.color('--place-ink');
    // Outdoors a darker paper with quieter sectors: the sun would burn a pale one out, and a shadow
    // that crosses the sectors would break into pieces.
    ctx.globalAlpha = 0.4;
    if (o.sun) ctx.fillRect(0, 0, px, px);
    ctx.globalAlpha = o.sun ? 0.22 : 0.24;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.arc(c, c, c, (i * Math.PI) / 4, ((i + 0.5) * Math.PI) / 4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // The painted mark on the rim, under the body.
    ctx.fillStyle = kit.color('--place-paint');
    ctx.beginPath();
    ctx.moveTo(px, c - 0.05 * px);
    ctx.lineTo(0.9 * px, c);
    ctx.lineTo(px, c + 0.05 * px);
    ctx.fill();
  });
  const rim = kit.mesh(kit.cylinder(64), o.side, parent);
  rim.scale.set(o.edge, o.thick, o.edge);
  rim.position.y = -o.thick / 2 - 0.0005;
  rim.castShadow = rim.receiveShadow = true;
  const face = flat(
    kit,
    parent,
    new THREE.CircleGeometry(o.edge, SEGMENTS),
    printedMaterial(kit, map, '--place-ruler'),
  );
  face.name = 'circle-disc';
}

/** The hand wheel on the middle post: low and near the centre, never in front of the ball. */
function addWheel(kit: SceneKit, parent: THREE.Object3D, spun: Parts, r: number, y: number) {
  const yellow = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.4 });
  const wheel = kit.mesh(
    kit.geometry(new THREE.TorusGeometry(0.17 * r, 0.014 * r, 10, 48)),
    yellow,
    parent,
  );
  wheel.name = 'circle-wheel';
  wheel.rotation.x = Math.PI / 2;
  wheel.position.y = y;
  wheel.castShadow = wheel.receiveShadow = true;
  for (const turn of [0, Math.PI / 2])
    spun.rod(yellow, 0.01 * r, 0.34 * r, [0, y, 0], [Math.PI / 2, 0, turn]);
}

/** A small kart, its nose along +x, its middle at the group's origin; `roll` turns its wheels. */
function addKart(kit: SceneKit, parent: THREE.Object3D, length: number, ground: number) {
  const S = length;
  const paint = kit.solid(kit.color('--chart-2'), { roughness: 0.35, metalness: 0.15 });
  const ink = surface(kit, 'ink');
  const steel = surface(kit, 'steel');
  const box = (material: THREE.Material, size: Vec3, at: Vec3) => {
    const m = kit.mesh(kit.roundedBox(12), material, parent);
    m.scale.set((size[0] * S) / 2, (size[1] * S) / 2, (size[2] * S) / 2);
    m.position.set(at[0] * S, at[1] * S, at[2] * S);
    m.castShadow = m.receiveShadow = true;
  };
  box(paint, [0.98, 0.13, 0.36], [0, -0.03, 0]);
  box(paint, [0.3, 0.15, 0.4], [0.36, 0.03, 0]);
  box(paint, [0.5, 0.12, 0.09], [-0.06, 0.05, 0.2]);
  box(paint, [0.5, 0.12, 0.09], [-0.06, 0.05, -0.2]);
  box(ink, [0.2, 0.08, 0.24], [-0.12, 0.07, 0]);
  box(ink, [0.08, 0.3, 0.24], [-0.25, 0.17, 0]);
  const parts = new Parts(kit, parent);
  parts.rod(steel, 0.012 * S, 0.24 * S, [0.17 * S, 0.12 * S, 0], [0, 0, 0.9]);
  parts.rod(ink, 0.075 * S, 0.018 * S, [0.09 * S, 0.19 * S, 0], [0, 0, 0.9]);
  parts.done();
  const wheel = 0.12 * S;
  const axles = [0.31, -0.31].map((x) => {
    const axle = new THREE.Group();
    axle.position.set(x * S, wheel - ground, 0);
    parent.add(axle);
    const w = new Parts(kit, axle);
    w.rod(steel, 0.018 * S, 0.6 * S, [0, 0, 0], QUARTER);
    for (const z of [-0.27 * S, 0.27 * S]) {
      w.rod(ink, wheel, 0.1 * S, [0, 0, z], QUARTER);
      w.rod(steel, 0.55 * wheel, 0.106 * S, [0, 0, z], QUARTER);
      // A dark spoke on each hub: a wheel that rolls is seen to roll.
      w.box(ink, [0.9 * wheel, 0.2 * wheel, 0.11 * S], [0, 0, z]);
    }
    w.done();
    return axle;
  });
  return (distance: number) => {
    for (const axle of axles) axle.rotation.z = -distance / wheel;
  };
}

export function buildCircularScene(
  kit: SceneKit,
  o: {
    c: Circular;
    place: Place | null;
    texts: { v: string; a: string; omega: string };
    read: () => Float64Array | null;
  },
): CircularScene {
  const { c } = o;
  const { r, kv, ka } = circle3d(c);
  const M = machine3d(r);
  const { machine, body: size, deck, plane, disc, dial } = M;
  const steel = surface(kit, 'steel');
  const ink = surface(kit, 'ink');
  const brass = surface(kit, 'brass');
  const paint = surface(kit, 'paint');
  if (o.place)
    enterPlace(kit, o.place, {
      ground: machine === 'turntable' ? 12 : 70,
      shadow: { center: [0, plane, 0], radius: 1.45 * r + 0.3 },
    });
  const rig = new THREE.Group();
  rig.name = 'circle-rig';
  rig.position.y = plane;
  kit.scene.add(rig);
  // Everything that turns with the engine's angle; its origin is on the upper face of the disc.
  const turning = new THREE.Group();
  turning.name = 'circle-machine';
  turning.position.y = -size;
  rig.add(turning);
  const still = new Parts(kit, kit.scene);
  const spun = new Parts(kit, turning);
  const body = new THREE.Group();
  body.name = 'circle-body';
  rig.add(body);
  let roll: ((distance: number) => void) | null = null;

  if (machine === 'ride') {
    addDial(kit, {
      inner: 0.9 * r - 0.3,
      outer: dial,
      lane: M.lane,
      y: deck,
      paper: '--place-ink',
      ink: '--place-paint-white',
    });
    const k = M.kart / 2;
    // The pylon with its motor, the arm that holds the kart, its tie and the counterweight.
    still.rod(ink, 0.75 * k, 0.16 * k, [0, 0.08 * k, 0]);
    still.rod(paint, 0.42 * k, 1.1 * k, [0, 0.7 * k, 0]);
    // Not thinner than the eye can follow from where the whole track fits.
    const beam = Math.max(0.055 * k, 0.009 * r);
    const inner = r - 0.26 * M.kart;
    for (const z of [-0.14 * k, 0.14 * k]) {
      spun.box(steel, [inner + 0.3 * r, beam, beam], [(inner - 0.3 * r) / 2, size, z]);
    }
    // Past the slider's 10 m the bays grow instead: a satellite's circle would need millions.
    const bays = Math.min(20, Math.max(6, Math.round(inner / 0.5)));
    const step = (inner - 0.3 * k) / bays;
    for (let i = 0; i < bays; i++)
      spun.rod(
        steel,
        0.36 * beam,
        Math.hypot(step, 0.28 * k),
        [0.3 * k + (i + 0.5) * step, size, 0],
        [Math.PI / 2, 0, (i % 2 ? 1 : -1) * Math.atan2(step, 0.28 * k)],
      );
    // Low enough on a small track to look over it at the kart on the far side.
    const top = Math.min(2.4 * k, size + 0.17 * r);
    spun.rod(paint, 0.13 * k, top - size, [0, (top + size) / 2, 0]);
    spun.rod(brass, 0.2 * k, 0.12 * k, [0, top, 0]);
    for (const [x, y0] of [
      [0.86 * inner, size],
      [-0.27 * r, size],
    ] as const)
      spun.rod(
        steel,
        0.4 * beam,
        Math.hypot(x, top - y0),
        [x / 2, (top + y0) / 2, 0],
        [0, 0, Math.atan2(x, top - y0)],
      );
    spun.box(paint, [0.5 * k, 0.5 * k, 0.6 * k], [-0.3 * r, size, 0]);
    roll = addKart(kit, body, M.kart, size);
  } else {
    const bench = machine === 'turntable';
    addDial(kit, {
      inner: disc + 0.012 * r,
      outer: dial,
      y: deck - 0.012 * r,
      paper: bench ? '--place-label' : '--place-ink',
      ink: bench ? '--place-ink' : '--place-paint-white',
    });
    addDisc(kit, turning, {
      edge: disc,
      thick: bench ? 0.045 * r : 0.05 * r,
      side: bench ? steel : paint,
      sun: !bench,
    });
    // The post at the centre, its bearing and the ring the cord is tied to.
    const post = bench ? 3.2 * size : 0.17 * r;
    spun.rod(bench ? steel : paint, 0.05 * r, post, [0, post / 2, 0]);
    spun.rod(brass, 0.072 * r, 0.03 * r, [0, post, 0]);
    spun.rod(brass, 0.062 * r, 0.5 * size, [0, size, 0]);
    const cord = kit.solid(kit.color('--place-ink'), { roughness: 0.8 });
    spun.rod(
      cord,
      bench ? 0.007 * r : 0.011 * r,
      r - 0.9 * size,
      [(r - 0.9 * size) / 2, size, 0],
      [0, 0, Math.PI / 2],
    );
    const ball = kit.mesh(
      kit.sphere(1.5),
      kit.solid(kit.color('--chart-2'), { roughness: 0.28, metalness: 0.2 }),
      body,
    );
    ball.scale.setScalar(size);
    const eye = kit.mesh(kit.cylinder(), brass, body);
    eye.scale.set(0.24 * size, 0.3 * size, 0.24 * size);
    eye.position.x = -1.02 * size;
    eye.rotation.z = Math.PI / 2;
    ball.castShadow = eye.castShadow = true;
    if (bench) {
      addBench(kit, o.place?.things.wood ?? null, {
        width: Math.max(1.2, 2 * dial + 0.5),
        depth: Math.max(0.6, 2 * dial + 0.1),
        height: BENCH,
      });
      // The motor under the disc, its three feet and the ring that carries the dial.
      const under = deck - 0.045 * r;
      still.rod(ink, 0.5 * r, under - BENCH - 0.008, [0, (under + BENCH + 0.008) / 2, 0]);
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) * Math.PI) / 4;
        const y = deck - 0.015 * r;
        still.rod(steel, 0.02 * r, y - BENCH, [
          1.24 * r * Math.cos(a),
          (y + BENCH) / 2,
          1.24 * r * Math.sin(a),
        ]);
      }
    } else {
      addWheel(kit, turning, spun, r, post);
      // The low round platform it is let into: its rim, with the angles, is level with the disc.
      const high = deck - 0.014 * r;
      const slab = kit.mesh(kit.cylinder(64), steel);
      slab.name = 'circle-platform';
      slab.scale.set(dial, high, dial);
      slab.position.y = high / 2;
      slab.castShadow = slab.receiveShadow = true;
    }
  }
  // The speed it is set to, on a little board on two legs in front, to the right: before the middle
  // it would take the circle's room.
  const wide = (machine === 'ride' ? 0.32 : 0.5) * r;
  const tall = (machine === 'ride' ? 0.06 : 0.11) * r;
  const foot = machine === 'turntable' ? BENCH : 0;
  // The track fills the picture's width: its board stands further round to the front.
  const round = machine === 'ride' ? 0.6 : 0.95;
  const right = (dial + 0.28 * r) * Math.sin(round);
  const front = (dial + 0.28 * r) * Math.cos(round);
  const lean = 0.6;
  const board = 0.012 * r;
  const y = foot + 0.75 * tall;
  const sign = new THREE.Group();
  sign.rotation.y = YAW;
  kit.scene.add(sign);
  const stand = new Parts(kit, sign);
  stand.box(ink, [1.06 * wide, 1.2 * tall, board], [right, y, front], [-lean, 0, 0]);
  for (const x of [-0.4 * wide, 0.4 * wide])
    stand.rod(steel, 0.09 * tall, y - foot, [right + x, (y + foot) / 2, front - 0.6 * board]);
  for (const parts of [still, spun, stand]) parts.done();
  const plate = addPlate(kit, sign, o.texts.omega, wide, tall);
  plate.rotation.x = -lean;
  const off = 0.55 * board;
  plate.position.set(right, y + off * Math.sin(lean), front + off * Math.cos(lean));

  const ring: Vec3[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    const a = (2 * Math.PI * i) / SEGMENTS;
    const [x, , z] = toWorld(r * Math.cos(a), r * Math.sin(a));
    ring.push([x, 0.002 * r - size, z]);
  }
  const guide = kit.color(machine === 'ride' ? '--place-paint-yellow' : '--place-ink');
  rig.add(addLine(kit, ring, guide, 'circle-path'));

  const arrow = (name: string, token: string) =>
    addMovingArrow(kit, { radius: 0.014 * r, color: kit.color(token), name, overlay: true }, rig);
  const vArrow = arrow('circle-v', '--chart-1');
  const aArrow = arrow('circle-a', '--chart-4');
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong');
  const aTag = kit.label(o.texts.a, [0, 0, 0], 'strong');

  const now = { at: [r, 0, 0] as Vec3, v: [0, 0, 0] as Vec3, a: [0, 0, 0] as Vec3 };
  const place = () => {
    const s = o.read();
    const phi = s?.[CE.phi] ?? c.phi0;
    // `toWorld`, without its arrays: this runs every frame.
    const x = s?.[CE.x] ?? r * Math.cos(phi);
    const z = -(s?.[CE.y] ?? r * Math.sin(phi));
    const vx = s?.[CE.vx] ?? 0;
    const vz = -(s?.[CE.vy] ?? 0);
    const ax = s?.[CE.ax] ?? 0;
    const az = -(s?.[CE.ay] ?? 0);
    now.at[0] = x;
    now.at[2] = z;
    now.v[0] = vx;
    now.v[2] = vz;
    now.a[0] = ax;
    now.a[2] = az;
    body.position.set(x, 0, z);
    turning.rotation.y = phi;
    body.rotation.y = roll ? phi + (c.dir * Math.PI) / 2 : phi;
    roll?.(r * phi * c.dir);
    vArrow.set(x, 0, z, vx * kv, 0, vz * kv);
    // v's name just beyond its tip, a little above the plane; a_ht's beside its tip, on the side
    // away from v: on the radius it would cover the arrow's head.
    vTag.position.set(x + vx * kv * 1.3, plane + 0.05 * r, z + vz * kv * 1.3);
    aArrow.set(x, 0, z, ax * ka, 0, az * ka);
    aTag.position.set(x + ax * ka - vx * kv * 0.75, plane, z + az * ka - vz * kv * 0.75);
  };
  place();

  // The edge of the dial and the top of the machine; outdoors and on the bench its low side shows in
  // the margin below, on the plain stage the caption would cover it.
  const points = Array.from({ length: 24 }, (_, i): Vec3[] => {
    const a = (2 * Math.PI * i) / 24;
    const [x, , z] = toWorld(dial * Math.cos(a), dial * Math.sin(a));
    return o.place ? [[x, deck, z]] : [deck, foot].map((y): Vec3 => [x, y, z]);
  }).flat();
  const height = machine === 'ride' ? 1.25 * M.kart : 0.24 * r + deck - foot;
  points.push([0, foot + height, 0]);
  // The board stands beside the dial: its right corners.
  sign.updateMatrixWorld();
  for (const s of [-0.6, 0.6])
    points.push(
      sign
        .localToWorld(
          new THREE.Vector3(
            right + 0.53 * wide,
            y + s * tall * Math.cos(lean),
            front - s * tall * Math.sin(lean),
          ),
        )
        .toArray(),
    );
  return {
    kit,
    bounds: {
      center: [0, plane, 0],
      radius: dial,
      points,
      fitMargin: o.place ? 1.02 : 1.1,
      // Seen from so far above that the circle looks like one, and that at its far side the body
      // stands clear of the hub and its acceleration is still an arrow.
      fitEye: plane + (machine === 'ride' ? 1.36 : 1.78) * r,
      lookDown: 0.67,
    },
    setTime: place,
    tick: place,
    state: () => ({ at: [...now.at], v: [...now.v], a: [...now.a] }),
  };
}
