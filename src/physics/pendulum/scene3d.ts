/**
 * The 3D scene of "Con lắc đơn" (three.js on the biology scene kit; 1 world unit = 1 m): the
 * support, the string and the bob at the engine's angle (`sim.renderState`), the swing arc
 * between the turning points, the small-angle bob (a see-through ghost, when the lesson shows it,
 * as in 2D), and the velocity v, the weight P and the tension T at the 2D picture's scales.
 * `setTime` / `tick` move the bob and re-aim the arrows without allocating.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, tagBeyond, type Vec3 } from '../view3d/arrow';
import { addMovingLine } from '../view3d/movingLine';
import { PE, type PendulumInput } from './engine';
import { bobAt, pendulum3d } from './pendulum3d';
import { maxAngle } from './scenes';

export interface PendulumScene extends Bio3DScene {
  state(): { th: number; bob: Vec3; small: Vec3 | null };
}

export function buildPendulumScene(
  kit: SceneKit,
  o: {
    q: PendulumInput;
    showSmall: boolean;
    texts: { v: string; P: string; T: string };
    read: () => Float64Array | null;
  },
): PendulumScene {
  const { q } = o;
  const L = q.L;
  const { arc, kv, kf } = pendulum3d(q);
  const faint = kit.color('--text-faint');

  // The support beam above the pivot and the vertical through it.
  const beam = kit.mesh(
    kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1)),
    kit.solid(kit.color('--text-muted'), { roughness: 0.8 }),
  );
  beam.scale.set(0.6 * L, 0.04 * L, 0.2 * L);
  beam.position.set(0, 0.02 * L, 0);
  // Dashed like the 2D picture: only the string is a solid line.
  const dashed = (points: Vec3[], name: string) => {
    const line = addLine(kit, points, faint, name);
    line.material.dashed = true;
    line.material.dashSize = line.material.gapSize = 0.03 * L;
    line.computeLineDistances();
  };
  dashed(
    [
      [0, 0, 0],
      [0, -1.1 * L, 0],
    ],
    'pendulum-vertical',
  );
  if (arc.length) dashed(arc, 'pendulum-arc');

  // The small-angle model's bob (when shown), the string and the bob.
  const r = 0.06 * L;
  const smallLine = o.showSmall
    ? addMovingLine(kit, 2, kit.color('--chart-1'), { opacity: 0.5 })
    : null;
  const ghost = o.showSmall
    ? kit.mesh(kit.sphere(), kit.glass(kit.color('--chart-1'), { opacity: 0.35 }))
    : null;
  if (ghost) {
    ghost.name = 'pendulum-small';
    ghost.scale.setScalar(r);
  }
  const string = addMovingLine(kit, 2, kit.color('--text'));
  const bob = kit.mesh(kit.sphere(), kit.solid(kit.color('--chart-2'), { roughness: 0.4 }));
  bob.name = 'pendulum-bob';
  bob.scale.setScalar(r);
  const thick = 0.012 * L;
  const v = addMovingArrow(kit, {
    radius: thick,
    color: kit.color('--chart-1'),
    name: 'pendulum-v',
  });
  const P = addMovingArrow(kit, {
    radius: thick,
    color: kit.color('--chart-3'),
    name: 'pendulum-P',
  });
  const T = addMovingArrow(kit, {
    radius: thick,
    color: kit.color('--chart-3'),
    name: 'pendulum-T',
  });
  const vTag = kit.label(o.texts.v, [0, 0, 0], 'strong');
  const PTag = kit.label(o.texts.P, [0, 0, 0], 'strong');
  const TTag = kit.label(o.texts.T, [0, 0, 0], 'strong');
  // A name stands past its arrow's tip, and past the bob where the arrow is shorter than that.
  const name = (tag: typeof vTag, x: number, y: number, dx: number, dy: number) => {
    const f = Math.max(1, (1.3 * r) / (Math.hypot(dx, dy) || 1));
    tagBeyond(tag, x, y, 0, dx * f, dy * f);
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
    string.set(1, x, y, 0);
    string.commit();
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
    v.set(x, y, 0, vx, vy, 0);
    name(vTag, x, y, vx, vy);
    vTag.visible = v.group.visible;
    const w = q.m * q.g * kf;
    P.set(x, y, 0, 0, -w, 0);
    name(PTag, x, y, 0, -w);
    const tx = -Math.sin(th) * tension * kf;
    const ty = Math.cos(th) * tension * kf;
    T.set(x, y, 0, tx, ty, 0);
    name(TTag, x, y, tx, ty);
    TTag.visible = T.group.visible;
  };
  place();

  // The beam, and the bob with the tip of its weight all along the swing (the whole circle when it
  // goes over the top); the name of P, 24 px more, stands beside the caption and not on it.
  const tm = maxAngle(q) ?? Math.PI;
  const [high, low] = [Math.max(0.04 * L, r - L * Math.cos(tm)), -L - q.m * q.g * kf];
  const points: Vec3[] = [];
  for (const px of [-1, 1]) {
    points.push([px * (L + r), 0, 0]);
    for (const pz of [-0.1, 0.1]) points.push([px * 0.3 * L, 0.04 * L, pz * L]);
  }
  for (let i = 0; i <= 24; i++) {
    const [x, y] = bobAt(q, tm * (i / 12 - 1));
    points.push([x, y + r, 0], [x, y - q.m * q.g * kf, 0]);
  }
  return {
    kit,
    bounds: {
      center: [0, (high + low) / 2, 0],
      radius: Math.hypot(L + r, (high - low) / 2),
      points,
      fitMargin: 1,
    },
    setTime: place,
    tick: place,
    state: () => ({ th: now.th, bob: [...now.bob], small: now.small && [...now.small] }),
  };
}
