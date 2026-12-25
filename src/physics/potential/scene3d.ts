/**
 * The 3D scene of "Điện thế" (three.js, on the biology scene kit): the two plates (+ --chart-4,
 * − --chart-1, as in 2D), field lines from + to −, the equipotential planes through M and N
 * (see-through, labelled with V), the path, and the charge where the engine has it (moved by
 * `setTime` / `tick` from `read()`, never rebuilt) with the force qE on it.
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { addArrow, addLine, type Vec3 } from '../view3d/arrow';
import { PT } from './engine';
import { BALL, F_ARROW, chargePicture } from './model';
import { chargeAt, type Potential3D } from './potential3d';

/** Seen almost side-on, a little from above: the planes y = const show as bands. */
export const POTENTIAL_VIEW: Vec3 = [0.35, 0.35, 1];

export interface PotentialTexts {
  plus: string;
  minus: string;
  E: string;
  /** "V_M = …", "V_N = …". */
  planes: Record<'M' | 'N', string>;
  F: string;
}

export interface PotentialScene extends Bio3DScene {
  state(): { charge: Vec3; planes: number };
}

export function buildPotentialScene(
  kit: SceneKit,
  o: { model: Potential3D; texts: PotentialTexts; read: () => Float64Array | null },
): PotentialScene {
  const { model: m, texts } = o;
  const { d } = m.q;
  const w = m.x1 - m.x0;
  const cx = (m.x0 + m.x1) / 2;
  const box = kit.shared('box', () => new THREE.BoxGeometry(1, 1, 1));
  const plus = kit.color('--chart-4');
  const minus = kit.color('--chart-1');
  const muted = kit.color('--text-muted');

  // The plates: + on top (V = U), − below (V = 0).
  for (const [y, color, text] of [
    [d, plus, texts.plus],
    [0, minus, texts.minus],
  ] as const) {
    const p = kit.mesh(box, kit.solid(color, { roughness: 0.4 }));
    p.scale.set(w, d * 0.06, 2 * m.depth);
    p.position.set(cx, y + (y > 0 ? 0.03 : -0.03) * d, 0);
    kit.label(text, [m.x0 - 0.05 * d, y, m.depth], 'strong');
  }

  // Field lines from + to − (illustration of a uniform field).
  if (m.q.U !== 0) {
    const g = new THREE.Group();
    g.name = 'pot-field';
    kit.scene.add(g);
    for (const fx of [0.2, 0.5, 0.8])
      for (const fz of [-0.6, 0.6]) {
        const top = m.q.U > 0 ? d : 0;
        addArrow(
          kit,
          {
            from: [m.x0 + fx * w, top, fz * m.depth],
            dir: [0, m.q.U > 0 ? -1 : 1, 0],
            length: d,
            radius: d * 0.008,
            color: muted,
          },
          g,
        );
      }
    kit.label(texts.E, [m.x0 - 0.05 * d, 0.5 * d, m.depth], 'plain');
  }

  // Equipotential planes through M and N.
  const sheet = kit.glass(kit.color('--chart-2'), { opacity: 0.18, side: THREE.DoubleSide });
  const plane = kit.shared('plane', () => new THREE.PlaneGeometry(1, 1));
  m.planes.forEach((pl) => {
    const mesh = kit.mesh(plane, sheet);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.set(w, 2 * m.depth, 1);
    mesh.position.set(cx, pl.y, 0);
    mesh.name = `pot-plane-${pl.name}`;
    kit.label(texts.planes[pl.name], [m.x1 - 0.05 * d, pl.y + 0.06 * d, -m.depth], 'plain');
  });

  // The path, then M, N (and P).
  addLine(kit, m.path, kit.color('--accent'), 'pot-path');
  const r = BALL * d;
  const point = kit.solid(kit.color('--chart-5'));
  // N's name to the right of its point: the path ends there, coming from the left.
  for (const [pt, name, dx, dy] of [
    [m.q.M, 'M', -0.06, 0.08],
    [m.q.N, 'N', 0.17, 0],
  ] as const) {
    const s = kit.mesh(kit.sphere(), point);
    s.scale.setScalar(r * 0.6);
    s.position.set(pt.x, pt.y, 0);
    kit.label(name, [pt.x + dx * d, pt.y + dy * d, 0], 'strong');
  }
  if (m.path.length === 3) kit.label('P', [m.q.P.x + 0.06 * d, m.q.P.y + 0.06 * d, 0], 'strong');

  // The charge and the force qE on it (moved, never rebuilt).
  const charge = new THREE.Group();
  charge.name = 'pot-charge';
  kit.scene.add(charge);
  const colour = m.q.q > 0 ? plus : m.q.q < 0 ? minus : kit.color('--text-faint');
  const ball = kit.mesh(kit.sphere(), kit.solid(colour), charge);
  ball.scale.setScalar(r);
  const up = m.force?.[1] ?? 0;
  const length = F_ARROW * d;
  const force = m.force
    ? addArrow(
        kit,
        {
          from: [0, 0, 0],
          dir: m.force,
          length,
          radius: d * 0.012,
          color: kit.color('--chart-3'),
          name: 'pot-force',
        },
        charge,
      )
    : null;
  const fLabel = m.force ? kit.label(texts.F, [0, 0, 0], 'strong') : null;
  // Every frame while playing: no allocation.
  const place = () => {
    const s = o.read();
    const x = s?.[PT.x] ?? m.q.M.x;
    const at = chargePicture(d, s?.[PT.y] ?? m.q.M.y, r, up);
    charge.position.set(x, at.y, 0);
    if (force) force.position.y = at.from - at.y;
    // Beside the arrow's free end: never on the ball, nor alone on a plate.
    const free = at.from < at.y === up < 0 ? at.from + up * length : at.from;
    fLabel?.position.set(x + 0.1 * d, free, 0);
  };
  place();

  return {
    kit,
    bounds: {
      center: [cx, d / 2, 0],
      radius: Math.hypot(w / 2, d * 0.7, m.depth),
      points: [m.x0, m.x1].flatMap((x) =>
        // More above than below: the title of the stage would lie over the back corner of the plate.
        [-0.1 * d, 1.35 * d].flatMap((y) => [-m.depth, m.depth].map((z): Vec3 => [x, y, z])),
      ),
    },
    setTime: place,
    tick: place,
    state: () => ({ charge: chargeAt(o.read(), m), planes: m.planes.length }),
  };
}
