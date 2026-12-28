/**
 * The 3D scene of "Con lắc đơn" (three.js on the biology scene kit; 1 world unit = 1 m): a brass
 * bob on a thread under a retort stand on the bench, under the workshop's gantry or under the jib
 * of a tower, as its length needs, with a protractor behind the pivot. The bob is at the engine's
 * angle (`sim.renderState`); with it the swing arc between the turning points, the small-angle bob
 * (a see-through ghost, when the lesson shows it, as in 2D), and the velocity v, the weight P and
 * the tension T. `setTime` / `tick` move the bob and re-aim the arrows without allocating.
 *
 * What moves is in the group `pendulum-rig`, whose origin is the pivot, so its positions are the
 * model's. Names stay in the scene itself: the kit takes only its own children's text off the page.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, tagBeyond, type Vec3 } from '../view3d/arrow';
import { surface } from '../view3d/dynamicsProps';
import { addGantry } from '../view3d/gantry';
import { addStand, printedMaterial, printedTexture } from '../view3d/labParts';
import { addMovingLine } from '../view3d/movingLine';
import { enterPlace, type Place } from '../view3d/place';
import { Parts, addBench } from '../view3d/props';
import { addTower, towerWidth } from '../view3d/tower';
import { PE, type PendulumInput } from './engine';
import { BENCH, bobAt, pendulum3d } from './pendulum3d';
import { stringStaysTaut } from './scenes';

export interface PendulumScene extends Bio3DScene {
  state(): { th: number; bob: Vec3; small: Vec3 | null };
}

/** The protractor behind the pivot: 0° straight down, both ways from it. */
function addProtractor(kit: SceneKit, parent: THREE.Object3D, R: number, full: boolean) {
  const px = 1024;
  const map = printedTexture(kit, px, px, (ctx) => {
    const c = px / 2;
    ctx.fillStyle = kit.color('--place-label');
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = ctx.strokeStyle = kit.color('--place-ink');
    ctx.font = `700 ${String(0.078 * px)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const to = full ? 180 : 90;
    for (let deg = -to; deg <= to; deg += 5) {
      const a = (deg * Math.PI) / 180;
      const long = deg % 30 === 0 ? 0.09 : deg % 10 === 0 ? 0.06 : 0.035;
      ctx.lineWidth = deg % 10 === 0 ? 6 : 3;
      ctx.beginPath();
      ctx.moveTo(c + 0.49 * px * Math.sin(a), c + 0.49 * px * Math.cos(a));
      ctx.lineTo(c + (0.49 - long) * px * Math.sin(a), c + (0.49 - long) * px * Math.cos(a));
      ctx.stroke();
      if (deg % 30) continue;
      // The 90° of a half protractor stand just under its straight edge.
      const at = !full && Math.abs(deg) === 90 ? a * 0.92 : a;
      ctx.fillText(
        `${String(Math.abs(deg))}°`,
        c + 0.345 * px * Math.sin(at),
        c + 0.345 * px * Math.cos(at),
      );
    }
  });
  const plate = kit.mesh(
    kit.geometry(
      full ? new THREE.CircleGeometry(R, 64) : new THREE.CircleGeometry(R, 48, Math.PI, Math.PI),
    ),
    printedMaterial(kit, map, '--place-label'),
    parent,
  );
  plate.name = 'protractor';
  plate.castShadow = plate.receiveShadow = true;
  return plate;
}

export function buildPendulumScene(
  kit: SceneKit,
  o: {
    q: PendulumInput;
    place: Place | null;
    showSmall: boolean;
    texts: { v: string; P: string; T: string };
    read: () => Float64Array | null;
  },
): PendulumScene {
  const { q } = o;
  const L = q.L;
  const { arc, kv, kf, support, r, full, pivot, reach, over } = pendulum3d(q);
  const top = pivot + over + r;
  const steel = surface(kit, 'steel');
  const brass = surface(kit, 'brass');
  if (o.place)
    enterPlace(kit, o.place, {
      ground: support === 'tower' ? 60 : 12,
      shadow: {
        center: [0, support === 'bench' ? BENCH + 0.5 * L : 0.4 * pivot, 0],
        radius: (support === 'bench' ? 1.1 : 1.5) * L + 0.35,
      },
    });

  const rig = new THREE.Group();
  rig.name = 'pendulum-rig';
  rig.position.y = pivot;
  kit.scene.add(rig);

  // What holds it. The bob swings in front of everything (z = 0), also when it goes over the top.
  const still = new Parts(kit, kit.scene);
  const points: Vec3[] = [];
  // Everything of the support stays behind the bob.
  const back = -(r + 0.012 + 0.03 * Math.min(1, L));
  const face = Math.min(1.6, 0.22 * L);
  if (support === 'bench') {
    addBench(kit, o.place?.things.wood ?? null, { width: 1.5, depth: 0.7, height: BENCH });
    const k = Math.min(1.3, Math.max(0.45, 1.3 * L));
    const x = -Math.max(0.1 * k, 0.24 * L);
    addStand(kit, still, {
      foot: [x, BENCH, back - 0.05 * k],
      top: pivot + 0.035 * k,
      arm: pivot,
      to: [0, back],
      size: k,
    });
    still.rod(brass, 0.004 * k, -back + 0.006, [0, pivot, back / 2], [Math.PI / 2, 0, 0]);
    points.push([x - 0.06 * k, BENCH, 0], [-x, BENCH, 0], [x, pivot + 0.035 * k, 0]);
  } else if (support === 'gantry') {
    const frame = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.55 });
    const behind = new THREE.Group();
    behind.position.z = back - 0.1;
    kit.scene.add(behind);
    const parts = new Parts(kit, behind);
    const span = 2 * reach + 0.7;
    addGantry(parts, { height: pivot - 0.08, span, frame });
    parts.done();
    still.box(steel, [0.16, 0.13, 0.012], [0, pivot, back - 0.03]);
    still.rod(steel, 0.014, -back + 0.05, [0, pivot, back / 2 - 0.02], [Math.PI / 2, 0, 0]);
    for (const x of [-span / 2 - 0.12, span / 2 + 0.12])
      points.push([x, 0, 0], [x, pivot + 0.1, 0]);
  } else {
    // A lattice jib from a tower at the side, held by its tie rods.
    const side = reach + r + 0.7;
    const w = towerWidth(pivot);
    // Its bars grow with the length: from where a long pendulum fits, thin ones break into dots.
    const u = Math.max(1, 0.22 * L);
    // The front of its nearer bars (0.13 u before the middle, 0.05 u thick) stays behind the bob.
    const z = back - 0.035 - 0.155 * u;
    const deck = pivot + 0.3 * u;
    addTower(kit, deck, deck / Math.max(3, Math.round(deck / 1.5)), {
      reach: side,
      stop: side - 0.2,
    }).position.z = z;
    const paint = surface(kit, 'paint');
    const jib = side + 0.35;
    const mid = jib / 2 - side;
    const bar = 0.05 * u;
    const deep = 0.24 * u;
    for (const dz of [-0.13 * u, 0.13 * u]) still.box(paint, [jib, bar, bar], [mid, pivot, z + dz]);
    still.box(paint, [jib, bar, bar], [mid, pivot + deep, z]);
    const bays = Math.ceil(jib / (0.45 * u));
    const step = jib / bays;
    const lean = Math.atan2(step / 2, deep);
    for (let i = 0; i < 2 * bays; i++)
      still.rod(
        paint,
        0.3 * bar,
        Math.hypot(step / 2, deep),
        [-side + (i + 0.5) * (step / 2), pivot + deep / 2, z],
        [0, 0, i % 2 ? lean : -lean],
      );
    // The mast over the deck and the two ties to the jib.
    const mast = 0.14 * pivot;
    still.box(paint, [1.8 * bar, mast, 1.8 * bar], [-side - w / 2, deck + mast / 2, z]);
    const ink = surface(kit, 'ink');
    for (const end of [-0.25 * side, 0.25]) {
      const dx = end + side + w / 2;
      const dy = deck + mast - pivot - deep;
      still.rod(
        ink,
        0.45 * bar,
        Math.hypot(dx, dy),
        [(end - side - w / 2) / 2, pivot + deep + dy / 2, z],
        [0, 0, Math.atan2(dx, dy)],
      );
    }
    still.box(steel, [0.18 * u, 0.16 * u, 0.02], [0, pivot, z + 0.13 * u + 0.5 * bar]);
    still.rod(steel, 0.45 * bar, -z, [0, pivot, z / 2], [Math.PI / 2, 0, 0]);
    points.push([-side - w, 0, z], [-side - w / 2, deck + mast, z], [reach + r, 0, 0]);
  }
  still.done();
  // On the pin right behind the thread, not back at the support: seen from the side and from above,
  // the thread would cross the mark of another angle.
  addProtractor(kit, rig, face, full).position.z = -0.003 * L;
  const cap = kit.mesh(kit.cylinder(), brass, rig);
  cap.scale.set(0.022 * L ** 0.7, 0.012 * L ** 0.7, 0.022 * L ** 0.7);
  cap.rotation.x = Math.PI / 2;

  // Dashed like the 2D picture: only the thread is a solid line.
  const guide = kit.color('--place-ink');
  const dashed = (line: Vec3[], name: string) => {
    const l = addLine(kit, line, guide, name);
    l.material.dashed = true;
    l.material.dashSize = l.material.gapSize = 0.02 * L;
    l.computeLineDistances();
    rig.add(l);
  };
  // From the edge of the protractor on: its 0° stays readable.
  dashed(
    [
      [0, -1.03 * face, 0],
      [0, -1.08 * L, 0],
    ],
    'pendulum-vertical',
  );
  if (arc.length) dashed(arc, 'pendulum-arc');

  // The small-angle model's bob (when shown), the thread, and the bob with its hook.
  const smallLine = o.showSmall
    ? addMovingLine(kit, 2, kit.color('--chart-1'), { opacity: 0.6 })
    : null;
  const ghost = o.showSmall
    ? kit.mesh(kit.sphere(), kit.glass(kit.color('--chart-1'), { opacity: 0.4 }), rig)
    : null;
  if (smallLine) rig.add(smallLine.line);
  if (ghost) {
    ghost.name = 'pendulum-small';
    ghost.scale.setScalar(r);
  }
  const swing = new THREE.Group();
  swing.name = 'pendulum-swing';
  rig.add(swing);
  // The model's light string, taut in every run it accepts, also over the top.
  const thread = addLine(
    kit,
    [
      [0, 0, 0],
      [0, 1.42 * r - L, 0],
    ],
    guide,
    'pendulum-thread',
  );
  swing.add(thread);
  const bob = new THREE.Group();
  bob.name = 'pendulum-bob';
  rig.add(bob);
  const ball = kit.mesh(
    kit.sphere(1.5),
    kit.solid(kit.color('--place-brass'), { roughness: 0.24, metalness: 0.8 }),
    bob,
  );
  ball.scale.setScalar(r);
  const neck = kit.mesh(kit.cylinder(), brass, bob);
  neck.scale.set(0.2 * r, 0.24 * r, 0.2 * r);
  neck.position.y = 1.06 * r;
  const hook = kit.mesh(
    kit.shared('bob-hook', () => new THREE.TorusGeometry(0.15, 0.045, 8, 20)),
    steel,
    bob,
  );
  hook.scale.setScalar(r);
  hook.position.y = 1.3 * r;
  for (const m of [ball, neck, hook, cap]) m.castShadow = m.receiveShadow = true;

  const arrow = (name: string, token: string) =>
    addMovingArrow(kit, { radius: 0.0104 * L, color: kit.color(token), name, overlay: true }, rig);
  const v = arrow('pendulum-v', '--chart-1');
  const P = arrow('pendulum-P', '--chart-3');
  const T = arrow('pendulum-T', '--chart-3');
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong');
  const PTag = kit.label(o.texts.P, [0, 0, 0], 'strong');
  const TTag = kit.label(o.texts.T, [0, 0, 0], 'strong');
  // An arrow starts at the bob's surface, or its first part would lie over the ball; its name
  // stands past its tip.
  const aim = (to: typeof v, tag: typeof vTag, x: number, y: number, dx: number, dy: number) => {
    const len = Math.hypot(dx, dy) || 1;
    to.set(x + (dx * r) / len, y + (dy * r) / len, 0, dx, dy, 0);
    const f = Math.max(len + r, 1.6 * r) / len;
    tagBeyond(tag, x, pivot + y, 0, dx * f, dy * f);
  };

  const now = { th: q.theta0, bob: bobAt(q, q.theta0), small: null as Vec3 | null };
  const place = () => {
    const s = o.read();
    const th = s?.[PE.th] ?? q.theta0;
    const om = s?.[PE.om] ?? 0;
    const tension = s?.[PE.T] ?? q.m * q.g * Math.cos(th);
    const [x, y] = bobAt(q, th);
    now.th = th;
    now.bob = [x, y, 0];
    bob.position.set(x, y, 0);
    bob.rotation.z = swing.rotation.z = th;
    if (ghost && smallLine) {
      const [sx, sy] = bobAt(q, s?.[PE.thS] ?? q.theta0);
      ghost.position.set(sx, sy, 0);
      smallLine.set(1, sx, sy, 0);
      smallLine.commit();
      now.small = [sx, sy, 0];
    }
    // v is tangent (L ω (cos θ, sin θ)); P is down; T points from the bob to the pivot.
    const vx = L * om * Math.cos(th) * kv;
    const vy = L * om * Math.sin(th) * kv;
    aim(v, vTag, x, y, vx, vy);
    vTag.visible = v.group.visible;
    aim(P, PTag, x, y, 0, -q.m * q.g * kf);
    // Drawn aside from the thread, which is under a bob that is over the pivot.
    PTag.center.x = 0.5 - (0.85 * x) / L;
    const tx = -Math.sin(th) * tension * kf;
    const ty = Math.cos(th) * tension * kf;
    aim(T, TTag, x, y, tx, ty);
    TTag.visible = T.group.visible;
  };
  place();

  // The whole swing with the tip of the weight below it (the whole circle when it goes over).
  const low = pivot - L - r - q.m * q.g * kf;
  for (const x of [-1, 1]) {
    points.push([x * (reach + r), pivot, 0]);
    points.push([x * (reach + r), Math.min(pivot, pivot + over - L * 0.2), 0]);
  }
  points.push(
    [0, over ? top + 0.03 * L : pivot, 0],
    [0, low, 0],
    [0, pivot + face * (full ? 1 : 0.12), 0],
  );
  const ys = points.map((p) => p[1]);
  const xs = points.map((p) => p[0]);
  const middle: Vec3 = [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
    0,
  ];
  return {
    kit,
    bounds: {
      center: middle,
      radius: Math.max(...points.map((p) => Math.hypot(p[0] - middle[0], p[1] - middle[1]))),
      points,
      fitMargin: 1.005,
      // A start the model refuses: room for the notice that says so, which is over the picture.
      ...(stringStaysTaut(q) ? {} : { labelInsets: { top: 104 } }),
      // Someone bends down to a short pendulum on the bench.
      ...(support === 'bench' ? { fitEye: Math.min(1.6, pivot - 0.45 * L + 0.12) } : {}),
    },
    setTime: place,
    tick: place,
    state: () => ({ th: now.th, bob: [...now.bob], small: now.small && [...now.small] }),
  };
}
