import * as THREE from 'three';
import type { Bio3DScene, SceneKit, Vec3 } from '@/biology/view3d/kit';
import { addMovingArrow, tagBeyond } from '@/physics/view3d/arrow';
import { addMovingLine } from '@/physics/view3d/movingLine';
import { enterPlace, type Place } from '@/physics/view3d/place';
import { Parts } from '@/physics/view3d/props';
import { vectorScale } from '@/physics/render/draw';
import { plain, sym } from '@/physics/common/symbols';
import { fmtQty } from '@/physics/common/tex';
import { kiteBalanceInput, kiteForces, kiteLayout, kitePointer, kiteTail } from './model';
import {
  KITE_BALANCE_LENGTH,
  KITE_LENGTH,
  KITE_TAIL_LENGTH,
  KITE_WIDTH,
  KITE_SPAR_RADIUS,
} from './variants';

export interface KiteBalanceScene extends Bio3DScene {
  state(): {
    pointer: Vec3;
    stringLength: number;
    kiteCentre: Vec3;
    lowestY: number;
    angleText: string;
  };
}

/** The two halves of the sail; light shines through the cloth, so its lower side is not dark. */
function trianglePair(kit: SceneKit, parent: THREE.Object3D) {
  const points = [
    [0, KITE_WIDTH / 2, 0],
    [KITE_LENGTH / 2, 0, 0],
    [0, -KITE_WIDTH / 2, 0],
    [-KITE_LENGTH / 2, 0, 0],
  ];
  const left = kit.geometry(new THREE.BufferGeometry());
  left.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        ...(points[0] ?? []),
        ...(points[3] ?? []),
        ...(points[2] ?? []),
        ...(points[0] ?? []),
        ...(points[2] ?? []),
        ...(points[3] ?? []),
      ],
      3,
    ),
  );
  left.computeVertexNormals();
  const right = kit.geometry(new THREE.BufferGeometry());
  right.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        ...(points[0] ?? []),
        ...(points[1] ?? []),
        ...(points[2] ?? []),
        ...(points[0] ?? []),
        ...(points[2] ?? []),
        ...(points[1] ?? []),
      ],
      3,
    ),
  );
  right.computeVertexNormals();
  const clothA = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-paint-yellow'),
      emissive: kit.color('--place-paint-yellow'),
      emissiveIntensity: 0.35,
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
  );
  const clothB = kit.own(
    new THREE.MeshStandardMaterial({
      color: kit.color('--place-paint'),
      emissive: kit.color('--place-paint'),
      emissiveIntensity: 0.35,
      roughness: 0.7,
      side: THREE.DoubleSide,
    }),
  );
  const panelA = kit.mesh(left, clothA, parent);
  const panelB = kit.mesh(right, clothB, parent);
  panelA.name = 'kite-balance-cloth-left';
  panelB.name = 'kite-balance-cloth-right';
}

export function buildKiteBalanceScene(
  kit: SceneKit,
  o: {
    p: { m?: number; T?: number; theta?: number; g?: number };
    place: Place | null;
    locale: 'vi' | 'en';
  },
): KiteBalanceScene {
  const q = kiteBalanceInput(o.p);
  const f = kiteForces(q);
  const L = kiteLayout(q);
  const centre: Vec3 = L.centre;
  const tangent: Vec3 = L.tangent;
  const normal: Vec3 = L.normal;
  if (o.place)
    enterPlace(kit, o.place, {
      ground: 18,
      shadow: {
        center: [centre[0] / 2, centre[1] / 2, 0],
        radius: Math.hypot(centre[0] / 2, centre[1] / 2),
        reach: 10,
      },
    });

  const parts = new Parts(kit, kit.scene);
  const steel = kit.solid(kit.color('--place-steel'), { roughness: 0.34, metalness: 0.72 });
  const ink = kit.solid(kit.color('--place-ink'), { roughness: 0.42, metalness: 0.35 });
  // A ground stake, a mounted tube balance, hooks, ring and a pointer whose position is proportional to T,
  // all in the plane of the string (z = 0); the scale is on the near side of the tube.
  parts.rod(steel, 0.03, 0.8, [0, 0.4, 0]);
  parts.box(steel, [0.14, 0.035, 0.14], [0, 0.018, 0]);
  const balanceMid: Vec3 = [
    (L.stake[0] + L.balanceEnd[0]) / 2,
    (L.stake[1] + L.balanceEnd[1]) / 2,
    0,
  ];
  parts.rod(steel, 0.026, KITE_BALANCE_LENGTH, balanceMid, [0, 0, q.theta - Math.PI / 2]);
  const pointerAt = kitePointer(q.T);
  const pointer: Vec3 = [
    L.stake[0] + pointerAt * Math.cos(q.theta),
    L.stake[1] + pointerAt * Math.sin(q.theta),
    0.045,
  ];
  parts.rod(ink, 0.007, 0.11, pointer, [0, 0, q.theta]);
  for (const fraction of [0.2, 0.5, 0.8]) {
    const d = fraction * KITE_BALANCE_LENGTH;
    parts.rod(
      ink,
      0.004,
      0.065,
      [d * Math.cos(q.theta), 0.75 + d * Math.sin(q.theta), 0.045],
      [0, 0, q.theta],
    );
  }
  parts.done();
  const ringMaterial = kit.solid(kit.color('--place-ink'), { roughness: 0.5, metalness: 0.42 });
  for (const [name, at] of [
    ['stake-hook', L.stake],
    ['balance-ring', L.balanceEnd],
  ] as const) {
    const ring = kit.mesh(kit.geometry(new THREE.TorusGeometry(0.04, 0.008, 8, 20)), ringMaterial);
    ring.name = `kite-${name}`;
    ring.position.set(...at);
  }
  const readingLabel = kit.label(`T = ${fmtQty(o.locale, q.T, 'N')}`, [0.12, 0.4, 0.05], 'value');
  readingLabel.name = 'kite-balance-reading';
  readingLabel.center.x = 0;

  // The taut string, two bridle legs and a thin line width that remains visible on the stage.
  const string = addMovingLine(kit, 2, kit.color('--place-ink'), { name: 'kite-string' });
  string.set(0, ...L.balanceEnd);
  string.set(1, ...L.bridle);
  string.commit();
  const bridlePoints: [Vec3, Vec3][] = [
    [
      [
        centre[0] + (KITE_LENGTH / 2) * tangent[0],
        centre[1] + (KITE_LENGTH / 2) * tangent[1],
        centre[2],
      ],
      L.bridle,
    ],
    [
      [
        centre[0] - (KITE_LENGTH / 2) * tangent[0],
        centre[1] - (KITE_LENGTH / 2) * tangent[1],
        centre[2],
      ],
      L.bridle,
    ],
  ];
  bridlePoints.forEach(([from, to], index) => {
    const cord = addMovingLine(kit, 2, kit.color('--place-ink'), {
      name: `kite-bridle-${index + 1}`,
    });
    cord.set(0, ...from);
    cord.set(1, ...to);
    cord.commit();
  });

  // A diamond sail, true 1.0 m × 0.8 m, with two crossed 4 mm spars.
  const sail = new THREE.Group();
  sail.name = 'kite-diamond';
  sail.position.set(...centre);
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...tangent),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(...normal),
  );
  sail.quaternion.setFromRotationMatrix(basis);
  kit.scene.add(sail);
  trianglePair(kit, sail);
  const sparParts = new Parts(kit, sail);
  const sparMaterial = kit.solid(kit.color('--place-steel'), { roughness: 0.28, metalness: 0.82 });
  sparParts.rod(sparMaterial, KITE_SPAR_RADIUS, KITE_LENGTH, [0, 0, 0.002], [0, 0, Math.PI / 2]);
  sparParts.rod(sparMaterial, KITE_SPAR_RADIUS, KITE_WIDTH, [0, 0, 0.004]);
  sparParts.done();

  // The tail and its five cloth bows.
  const tailStart: Vec3 = [
    centre[0] - tangent[0] * (KITE_LENGTH / 2),
    centre[1] - tangent[1] * (KITE_LENGTH / 2),
    0,
  ];
  const tailAt = (t: number) => kiteTail(q, t);
  const tail = addMovingLine(kit, 13, kit.color('--place-ink'), { name: 'kite-tail' });
  for (let i = 0; i < 13; i += 1) tail.set(i, ...tailAt(i / 12));
  tail.commit();
  const bows = new Parts(kit, kit.scene);
  const bowMaterial = kit.solid(kit.color('--place-paint-yellow'), { roughness: 0.8 });
  for (let i = 1; i <= 5; i += 1) {
    const at = tailAt(i / 5);
    for (const turn of [0.6, -0.6]) bows.box(bowMaterial, [0.03, 0.16, 0.02], at, [0, 0, turn]);
  }
  bows.done();

  // A post with three short streamers that all point along +x.
  const streamerPost = new Parts(kit, kit.scene);
  streamerPost.rod(steel, 0.018, 2.1, [-0.65, 1.05, 0.68]);
  streamerPost.done();
  for (const [index, y] of [1.85, 1.98, 2.11].entries()) {
    const streamer = addMovingLine(kit, 3, kit.color('--place-paint'), {
      name: `wind-streamer-${index + 1}`,
    });
    streamer.set(0, -0.65, y, 0.68);
    streamer.set(1, -0.5, y - 0.035, 0.68);
    streamer.set(2, -0.35, y - 0.07, 0.68);
    streamer.commit();
  }

  // One angle arc, centred at the stake's balance hook, with one label.
  const arc = addMovingLine(kit, 25, kit.color('--place-paint'), { name: 'kite-angle-arc' });
  for (let i = 0; i < 25; i += 1) {
    const angle = (q.theta * i) / 24;
    arc.set(i, L.stake[0] + 0.8 * Math.cos(angle), L.stake[1] + 0.8 * Math.sin(angle), 0.025);
  }
  arc.commit();
  kit.label(
    `θ = ${fmtQty(o.locale, q.theta, 'deg')}`,
    [1.02 * Math.cos(q.theta / 2), 0.75 + 1.02 * Math.sin(q.theta / 2), 0.04],
    'value',
  ).name = 'kite-angle-label';

  const arrowScale = vectorScale(Math.max(f.weight, q.T, f.airForce), 9, 0.2);
  const addForce = (
    name: string,
    label: string,
    color: string,
    dx: number,
    dy: number,
    side: 'left' | 'right',
    width = 1,
  ) => {
    const force = addMovingArrow(kit, {
      radius: 0.022,
      color,
      name,
      overlay: o.place !== null,
    });
    const [x, y, z] = centre;
    force.set(x, y, z, dx * arrowScale, dy * arrowScale, 0, width);
    const tag = kit.label(label, [0, 0, 0], 'strong');
    tag.name = `${name}-label`;
    tagBeyond(tag, x, y, z, dx * arrowScale, dy * arrowScale);
    // F_L and R, and T and the weight, can point almost the same way: their names keep to two sides.
    tag.center.x = side === 'left' ? 1.1 : -0.1;
    // A short drag arrow ends beside a short weight arrow: its name stands above the line.
    if (dy === 0) tag.center.y = 0.9;
  };
  addForce(
    'kite-weight',
    plain(sym(o.locale).weight),
    kit.color('--chart-3'),
    0,
    -f.weight,
    'right',
  );
  addForce(
    'kite-string-force',
    'T',
    kit.color('--chart-3'),
    -q.T * Math.cos(q.theta),
    -q.T * Math.sin(q.theta),
    'left',
  );
  addForce('kite-lift', 'F_L', kit.color('--chart-4'), 0, f.lift, 'left');
  addForce('kite-drag', 'F_D', kit.color('--chart-4'), f.drag, 0, 'right');
  addForce('kite-air-resultant', 'R', kit.color('--chart-1'), f.drag, f.lift, 'right', 0.55);

  const minX = Math.min(-1.0, centre[0] - 1.55);
  const maxX = Math.max(tailStart[0] + KITE_TAIL_LENGTH + 0.2, centre[0] + 1.3);
  const maxY = Math.max(2.35, centre[1] + f.lift * arrowScale + 0.25);
  const points: Vec3[] = [];
  for (const x of [minX, maxX])
    for (const y of [0, maxY]) for (const z of [-0.8, 0.8]) points.push([x, y, z]);
  const state = {
    pointer,
    stringLength: Math.hypot(L.bridle[0] - L.balanceEnd[0], L.bridle[1] - L.balanceEnd[1]),
    kiteCentre: centre,
    lowestY: Math.min(0, tailAt(1)[1] - 0.08, centre[1] - (Math.abs(tangent[1]) * KITE_LENGTH) / 2),
    angleText: `θ = ${fmtQty(o.locale, q.theta, 'deg')}`,
  };
  return {
    kit,
    bounds: {
      center: [(minX + maxX) / 2, maxY / 2, 0],
      radius: Math.hypot((maxX - minX) / 2, maxY / 2, 0.8),
      points,
    },
    state: () => ({ ...state }),
  };
}
