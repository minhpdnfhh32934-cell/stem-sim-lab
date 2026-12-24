/**
 * The 3D scene of "Định luật II Kepler" (three.js on the biology scene kit; 1 world unit = the
 * semi-major axis a): the orbit in a horizontal plane, the Sun at the focus, the N slices swept
 * in equal times (this turn's finished ones marked, the present one filling up to the planet, as
 * in 2D), and the planet with its velocity where the lesson's engine puts it (`sim.renderState`),
 * joined to the Sun. `setTime` moves them, nothing is built again.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addLine, addMovingArrow, type Vec3 } from '../view3d/arrow';
import { addMovingLine } from '../view3d/movingLine';
import {
  SLICE_STEPS,
  nameSide,
  slices,
  sliceAt,
  sliceShare,
  toWorld,
  velocityScale,
} from './kepler3d';
import { KE } from './engine';
import { A, arc, perihelion, semiMinor, stateAt, type Orbit } from './model';

export interface KeplerScene extends Bio3DScene {
  /** `swept`: the area filled so far in the present slice (a²); `arrow`: v⃗ as drawn. */
  state(): { slice: number; at: Vec3; swept: number; arrow: Vec3 };
}

export function buildKeplerScene(
  kit: SceneKit,
  o: { o: Orbit; texts: { sun: string; planet: string }; read: () => Float64Array | null },
): KeplerScene {
  const orb = o.o;
  const faint = kit.color('--text-faint');
  // The slices: one fan each (Sun + the arc), on the orbit's plane.
  const swept = kit.glass(kit.color('--stage-accent'), { opacity: 0.35, side: THREE.DoubleSide });
  const done = kit.glass(kit.color('--chart-1'), { opacity: 0.24, side: THREE.DoubleSide });
  const coming = kit.glass(kit.color('--chart-1'), { opacity: 0.07, side: THREE.DoubleSide });
  const index: number[] = [];
  for (let i = 1; i <= SLICE_STEPS; i++) index.push(0, i, i + 1);
  const addFan = (pos: Float32Array, material: THREE.Material, name: string) => {
    const geo = kit.geometry(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    const fan = kit.mesh(geo, material);
    fan.name = name;
    return fan;
  };
  const fans = slices(orb).map((pts, k) => {
    const pos = new Float32Array((pts.length + 1) * 3);
    pts.forEach((p, i) => {
      pos.set(toWorld(p.x, p.y), 3 * (i + 1));
    });
    const fan = addFan(pos, coming, `kepler-slice-${String(k)}`);
    const end = pts.at(-1) ?? { x: 0, y: 0 };
    addLine(kit, [[0, 0, 0], toWorld(end.x, end.y)], faint);
    return { fan, pos };
  });
  // The part of the present slice swept so far: its arc's points, the last one at the planet.
  const sweepPos = new Float32Array((SLICE_STEPS + 2) * 3);
  const sweep = addFan(sweepPos, swept, 'kepler-swept');
  sweep.position.y = 0.002;
  sweep.frustumCulled = false;
  const sweepAt = sweep.geometry.getAttribute('position');
  addLine(
    kit,
    arc(orb, 0, orb.T, 240).map((p) => toWorld(p.x, p.y)),
    kit.color('--text-muted'),
    'kepler-orbit',
  );

  // The Sun at the focus, the planet and the line joining them.
  const sun = kit.mesh(kit.sphere(), kit.solid(kit.color('--chart-2'), { roughness: 0.5 }));
  sun.name = 'kepler-sun';
  sun.scale.setScalar(0.06 * A);
  // Down and to the left: the planet comes nearest on the right.
  kit.label(o.texts.sun, [0, 0, 0]).center.set(0.95, -0.5);
  const planet = kit.mesh(kit.sphere(), kit.solid(kit.color('--chart-3'), { roughness: 0.4 }));
  planet.name = 'kepler-planet';
  planet.scale.setScalar(0.04 * A);
  const planetTag = kit.label(o.texts.planet, [0, 0, 0]);
  const join = addMovingLine(kit, 2, kit.color('--text'));
  const velocity = addMovingArrow(kit, {
    radius: 0.012 * A,
    color: kit.color('--chart-1'),
    name: 'kepler-velocity',
  });
  const vTag = kit.label('v', [0, 0, 0], 'strong');
  const perSpeed = velocityScale(orb);
  const start = stateAt(orb, 0);

  const now = { slice: -1, at: toWorld(perihelion(orb), 0), arrow: toWorld(0, 0), steps: 0 };
  /** Puts a name at a point of the orbit's plane, on the side the direction (dx, dy) shows. */
  const beside = (tag: typeof vTag, x: number, y: number, dx: number, dy: number) => {
    const l = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    tag.position.set(x, 0, -y);
    tag.center.set(0.5 - (0.65 * dx) / l, 0.5 + (0.65 * dy) / l);
  };
  let lastT = 0;
  const place = (t: number) => {
    lastT = t;
    const s = o.read();
    const x = s?.[KE.x] ?? start.x;
    const y = s?.[KE.y] ?? start.y;
    now.at = toWorld(x, y);
    planet.position.set(...now.at);
    join.set(1, ...now.at);
    join.commit();
    const k = sliceAt(orb, t);
    if (k !== now.slice) {
      fans.forEach(({ fan }, i) => {
        fan.material = i < k ? done : coming;
      });
      now.slice = k;
    }
    // Whole steps of the arc, then the planet itself.
    now.steps = Math.min(SLICE_STEPS - 1, Math.floor(sliceShare(orb, t, k) * SLICE_STEPS));
    sweepPos.set(fans[k]?.pos ?? sweepPos);
    sweepPos.set(now.at, 3 * (now.steps + 2));
    sweepAt.needsUpdate = true;
    sweep.geometry.setDrawRange(0, 3 * (now.steps + 1));
    // Up on the screen is away from the viewer.
    const vx = (s?.[KE.vx] ?? start.vx) * perSpeed;
    const vy = (s?.[KE.vy] ?? start.vy) * perSpeed;
    now.arrow = toWorld(vx, vy);
    velocity.set(...now.at, ...now.arrow);
    beside(vTag, x + vx, y + vy, vx, vy);
    const side = nameSide(orb, x, y, vx, vy);
    beside(planetTag, x + 0.05 * side.x, y + 0.05 * side.y, side.x, side.y);
  };
  place(0);

  // The ellipse spans x ∈ [−a(1+e), a(1−e)] (the Sun at the origin) and z ∈ [−b, b].
  const b = semiMinor(orb);
  const x0 = -A * (1 + orb.e);
  const x1 = A * (1 - orb.e);
  const points: Vec3[] = [];
  for (const x of [x0 - 0.1, x1 + 0.1]) for (const z of [-b - 0.1, b + 0.1]) points.push([x, 0, z]);
  return {
    kit,
    bounds: {
      center: [(x0 + x1) / 2, 0, 0],
      radius: Math.hypot((x1 - x0) / 2, b) + 0.1,
      points,
      labelInsets: { top: 18, right: 90, bottom: 18, left: 90 },
    },
    setTime: place,
    tick: () => {
      place(lastT);
    },
    state: () => {
      // Twice the area of each drawn triangle Sun – point – point, read back from the picture.
      let twice = 0;
      const at = (i: number, k: number) => sweepPos[3 * i + k] ?? 0;
      for (let i = 1; i <= now.steps + 1; i++)
        twice += at(i, 2) * at(i + 1, 0) - at(i, 0) * at(i + 1, 2);
      return { slice: now.slice, at: [...now.at], swept: twice / 2, arrow: [...now.arrow] };
    },
  };
}
