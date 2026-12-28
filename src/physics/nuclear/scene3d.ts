/**
 * The nuclear 3D scene of "Cấu trúc" (three.js, on the 3D scene kit; 1 world unit = 1 fm): the
 * nucleons of `nucleus3d` lying against one another (protons --chart-4 with a printed +, neutrons
 * --chart-1), darker the deeper they lie, and, for scale, the see-through ball of the largest
 * nucleus of Bảng 21.1. `tick` lets them tremble a little at first and after a tap on the picture
 * (`pick`; illustration, no allocation).
 */
import * as THREE from 'three';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { withEdgeShade } from '@/ui/three/relief';
import { jitter } from '../common/jitter';
import { printedFace } from '../thermal/labware';
import type { Nucleus3D } from './nuclear3d';

const FM = 1e-15;

/** Lines of names above a subject: from one to the next in heights of a chip, and in px. */
const LINE = 1.12;
const LINE_PX = 27;
/**
 * How far a nucleon trembles about its place, as a share of its radius, and for how long (s) after
 * the nucleus is shown or tapped (illustration): then the picture rests, as this part has no time bar.
 */
const TREMBLE = 0.07;
export const TREMBLE_FOR = 4;

export interface NucleusScene extends Bio3DScene {
  state(): { protons: number; neutrons: number; R: number };
}

export function buildNucleusScene(
  kit: SceneKit,
  o: {
    nucleus: Nucleus3D;
    reference: { R: number; text: string };
    texts: string[];
    /** The trembling is over: no more frames are needed. */
    onRest?: () => void;
  },
): NucleusScene {
  const { nucleus: n } = o;
  const counts = { protons: 0, neutrons: 0 };
  const m4 = new THREE.Matrix4();
  const size = new THREE.Vector3().setScalar(n.r / FM);
  const v = new THREE.Vector3();
  const shade = new THREE.Color();
  // The charge printed on a proton, four times around it; a neutron carries none.
  const protonMat = printedFace(kit, [512, 256], '--chart-4', (ctx) => {
    ctx.fillStyle = kit.color('--place-paint-white');
    for (let k = 0; k < 4; k++) {
      const x = 64 + 128 * k;
      ctx.fillRect(x - 21, 128 - 6, 42, 12);
      ctx.fillRect(x - 6, 128 - 21, 12, 42);
    }
  });
  const neutronMat = kit.own(new THREE.MeshStandardMaterial({ color: kit.color('--chart-1') }));
  for (const m of [protonMat, neutronMat]) {
    m.roughness = 0.34;
    withEdgeShade(m, { strength: 0.5, power: 2.2 });
  }
  // A big nucleus has many small balls: fewer sides each, but on the High tier.
  const ball = kit.sphere(n.at.length > 60 && kit.tier !== 'high' ? 0.56 : 1);
  const groups = [true, false].map((isProton) => {
    const own = n.at.flatMap((_, i) => (n.proton[i] === isProton ? [i] : []));
    const at = own.map((i) => {
      const p = n.at[i] ?? [0, 0, 0];
      return new THREE.Vector3(p[0] / FM, p[1] / FM, p[2] / FM);
    });
    const turns = own.map((i) =>
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          0.9 * (jitter(i, 1) - 0.5),
          6.283 * jitter(i, 2),
          0.9 * (jitter(i, 3) - 0.5),
        ),
      ),
    );
    counts[isProton ? 'protons' : 'neutrons'] = own.length;
    if (own.length === 0) return null;
    const mesh = kit.instanced(ball, isProton ? protonMat : neutronMat, own.length);
    mesh.name = isProton ? 'nuc-protons' : 'nuc-neutrons';
    // Light reaches the ones on top; between them the ball is dark.
    const reach = Math.max(1e-9, (n.R - n.r) / FM);
    at.forEach((p, k) => {
      mesh.setColorAt(
        k,
        shade.setScalar(n.at.length < 5 ? 1 : 0.3 + 0.7 * (p.length() / reach) ** 3),
      );
    });
    return { mesh, own, at, turns };
  });
  let clock = 0;
  const draw = () => {
    // It swells and fades: at rest before and after.
    const far = ((TREMBLE * n.r) / FM) * Math.sin((Math.PI * clock) / TREMBLE_FOR);
    for (const g of groups) {
      if (!g) continue;
      for (let k = 0; k < g.own.length; k++) {
        const i = g.own[k] ?? 0;
        const p = g.at[k];
        if (!p) continue;
        v.set(
          p.x + far * Math.sin(7.3 * clock + 6.28 * jitter(i, 7)),
          p.y + far * Math.sin(8.1 * clock + 6.28 * jitter(i, 8)),
          p.z + far * Math.sin(6.7 * clock + 6.28 * jitter(i, 9)),
        );
        g.mesh.setMatrixAt(k, m4.compose(v, g.turns[k] ?? IDENTITY, size));
      }
      g.mesh.instanceMatrix.needsUpdate = true;
    }
  };
  draw();

  // The largest nucleus of the table, for scale.
  const Rref = o.reference.R / FM;
  const ref = kit.mesh(
    // One ball the learner zooms into: round also from near.
    kit.sphere(kit.tier === 'high' ? 4 : 1.5),
    kit.glass(kit.color('--text-muted'), {
      opacity: 0.05,
      rim: { color: kit.color('--text-muted'), power: 3, strength: 0.1, alpha: 0.5 },
    }),
  );
  ref.scale.setScalar(Rref);
  ref.name = 'nuc-reference';
  // Seen a little from above, the ball's lower edge shows further down than its lowest point.
  kit.label(o.reference.text, [0, -1.35 * Rref, 0], 'muted').center.set(0.5, 0);
  // The lines stand on one another in their own heights, the last one just clear of the ball.
  const n0 = o.texts.length;
  o.texts.forEach((t, k) => {
    const tag = kit.label(t, [0, 1.06 * Rref, 0], k === 0 ? 'strong' : 'plain');
    tag.center.set(0.5, LINE * (n0 - k));
  });
  return {
    kit,
    bounds: {
      center: [0, 0, 0],
      radius: 1.06 * Rref,
      labelInsets: { top: LINE_PX * n0, bottom: LINE_PX },
    },
    tick: (dt) => {
      if (clock >= TREMBLE_FOR) return;
      clock = Math.min(TREMBLE_FOR, clock + Math.min(dt, 0.05));
      draw();
      if (clock === TREMBLE_FOR) o.onRest?.();
    },
    // Nothing to choose here: a tap wakes a nucleus at rest.
    pick: () => {
      if (clock === TREMBLE_FOR) clock = 0;
      return null;
    },
    state: () => ({ ...counts, R: n.R }),
  };
}

const IDENTITY = new THREE.Quaternion();
