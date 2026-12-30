/**
 * The 3D scene of a structural chromosome mutation (three.js on the biology scene kit): on top the
 * chromosome(s) before, below the same ones changing into the result. A chromosome is a coiled
 * chromatin body with a waist (the centromere); each gene is a segment with its own tint and its
 * letter — the first chromosome from green to pink, the second (translocation) from yellow to
 * vermilion — so a lost, repeated, turned or moved segment is seen by its colours as well. When
 * the change is over, thin links join each gene before to where it is after. `setTime` places the
 * segments along `change.ts`; no three.js object is made per frame.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEUTRAL, type Bio3DScene, type SceneKit } from '@/biology/view3d/kit';
import { storySeconds } from '@/biology/view3d/primitives/story';
import { annotation } from '@/biology/view3d/recipes';
import { mixLinear } from '@/ui/three/color';
import type { Structure } from '../model';
import {
  bendY,
  bendZ,
  letterOut,
  newPose,
  orderNow,
  placePiece,
  planOf,
  rest,
  smooth,
  stepsAt,
  storyOf,
} from './change';
import { GENE_W, ROW_AFTER, ROW_BEFORE, WAIST, structure3d, type Vec3 } from './layout';

export interface ChromosomeTexts {
  before: string;
  after: string;
  centromere: string;
  lost: string;
  copy: string;
  turned: string;
  moved: string;
}

export interface ChromosomeScene extends Bio3DScene {
  /** The lower row's letters, in the order of its instances. */
  lettersBelow: { gene: string; label: THREE.Object3D }[];
  /** The model's change as the scene shows it, and what is on screen now. */
  state(): {
    before: string[];
    after: string[];
    links: number;
    marked: string[];
    now: { order: string; linked: number };
  };
}

/** A gene's tint: its place on its own chromosome before the change. */
const RAMP = [
  ['--chart-3', '--chart-1', '--chart-5'],
  ['--chart-7', '--chart-2', '--chart-4'],
] as const;
function tints(kit: SceneKit, before: readonly string[]): Map<string, THREE.Color> {
  const out = new Map<string, THREE.Color>();
  before.forEach((c, i) => {
    const [a, b, z] = RAMP[i === 0 ? 0 : 1];
    Array.from(c).forEach((g, k) => {
      const u = (2 * k) / Math.max(1, c.length - 1);
      const css =
        u < 1
          ? mixLinear(kit.color(a), kit.color(b), u)
          : mixLinear(kit.color(b), kit.color(z), u - 1);
      out.set(g, new THREE.Color(css));
    });
  });
  return out;
}

/** A coil about x whose radius draws in at both ends. */
class Coil extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly long: number,
    private readonly turns: number,
    private readonly radius: (u: number) => number,
  ) {
    super();
  }
  override getPoint(u: number, target = new THREE.Vector3()) {
    const a = 2 * Math.PI * this.turns * u + Math.PI / 2;
    const r = this.radius(u) * (1 + 0.07 * Math.sin(10 * Math.PI * u));
    return target.set((u - 0.5) * this.long, r * Math.cos(a), r * Math.sin(a));
  }
}

/**
 * One segment of a chromosome along x: a chromatin fibre wound a whole number of turns round a
 * core, so neighbours join and a loose end is closed; the hollows are darker (vertex colours). An
 * illustration of condensed chromatin, not its real path.
 */
function segment(kit: SceneKit, o: { long: number; r: number; end: number; turns: number }) {
  return kit.shared(`chromo-segment|${kit.tier}|${String(o.long)}`, () => {
    const per = 24;
    const sides = kit.tier === 'high' ? 10 : 7;
    const wire = (o.long / o.turns) * 0.62;
    const radius = (u: number) =>
      o.end + (o.r - o.end) * Math.sqrt(Math.max(0, 1 - Math.abs(2 * u - 1) ** 5)) - wire;
    const line = new Coil(o.long, o.turns, radius);
    const coil = new THREE.TubeGeometry(line, o.turns * per, wire, sides, false);
    const profile = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      const r = i === 0 || i === 8 ? 0 : Math.max(0, radius(u) + 0.3 * wire);
      return new THREE.Vector2(r, (u - 0.5) * o.long);
    });
    const core = new THREE.LatheGeometry(profile, sides * 2).rotateZ(-Math.PI / 2);
    const merged = mergeGeometries([coil, core]);
    coil.dispose();
    core.dispose();
    const pos = merged.getAttribute('position');
    const shade = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const rho = Math.hypot(pos.getY(i), pos.getZ(i)) / o.r;
      shade.fill(0.42 + 0.58 * smooth((rho - 0.5) / 0.42), 3 * i, 3 * i + 3);
    }
    merged.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    merged.computeBoundingSphere();
    return merged;
  });
}

/** Radius of a segment where it meets the next one, and of a chromosome's rounded end. */
const CAP_R = 0.42;
const capShape = (kit: SceneKit) =>
  kit.shared('chromo-cap', () => {
    const g = new THREE.SphereGeometry(CAP_R, 16, 10).scale(0.55, 1, 1);
    const n = g.getAttribute('position').count * 3;
    return g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n).fill(1), 3));
  });

/** Distance of a letter from the axis of its segment. */
const LETTER = 0.86;

export function buildChromosomeScene(
  kit: SceneKit,
  o: { structure: Structure; texts: ChromosomeTexts },
): ChromosomeScene {
  const d = structure3d(o.structure);
  const plan = planOf(o.structure);
  const steps = storyOf(plan);
  const end = storySeconds(steps);
  const tint = tints(kit, d.before);
  const faded = new THREE.Color(kit.color('--text-faint'));
  const grey = new THREE.Color(kit.color('--text-muted'));

  // ── The bodies: every gene in one draw call, every centromere in another ──
  const genes = plan.pieces.filter((p) => p.gene !== null);
  const waists = plan.pieces.filter((p) => p.gene === null);
  const lost = genes.filter((p) => p.role === 'lost');
  // No sheen: its light is white on instance colours and would wash the tints out.
  const mat = kit.own(
    new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.5, vertexColors: true }),
  );
  const body = kit.instanced(
    segment(kit, { long: GENE_W, r: 0.5, end: CAP_R, turns: 4 }),
    mat,
    d.top.length + genes.length,
  );
  body.name = 'chromo-genes';
  const waist = kit.instanced(
    segment(kit, { long: WAIST, r: 0.24, end: 0.28, turns: 3 }),
    mat,
    d.topWaists.length + waists.length,
  );
  waist.name = 'chromo-centromeres';

  // The rounded ends of each chromosome (telomeres) go with its first and its last gene.
  const sideOf = (g: string | null) =>
    d.before.some((c) => c[0] === g) ? -1 : d.before.some((c) => c.at(-1) === g) ? 1 : 0;
  const caps = kit.instanced(capShape(kit), mat, 4 * d.before.length);
  caps.name = 'chromo-ends';

  const m4 = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler(0, 0, 0, 'ZYX');
  const size = new THREE.Vector3();
  const pose = newPose();
  const put = (mesh: THREE.InstancedMesh, i: number) => {
    q.setFromEuler(euler.set(0, pose.yaw, pose.turn));
    m4.compose(at.set(pose.x, pose.y, pose.z), q, size.setScalar(pose.scale));
    mesh.setMatrixAt(i, m4);
  };
  /** The rounded end of the gene just put, if it has one; returns the next free cap. */
  const putCap = (gene: string | null, i: number) => {
    const side = sideOf(gene);
    if (side === 0) return i;
    at.add(offset.set((side * GENE_W * pose.scale) / 2, 0, 0).applyQuaternion(q));
    caps.setMatrixAt(i, m4.compose(at, q, size));
    return i + 1;
  };
  let cap = 0;
  d.top.forEach((b, i) => {
    rest(b.at[0], ROW_BEFORE, pose);
    put(body, i);
    const next = putCap(b.gene, cap);
    if (next > cap) caps.setColorAt(cap, tint.get(b.gene) ?? grey);
    cap = next;
    body.setColorAt(i, tint.get(b.gene) ?? grey);
    kit.label(b.gene, [pose.x, pose.y + LETTER, pose.z], 'strong');
  });
  const topCaps = cap;
  genes
    .filter((p) => sideOf(p.gene) !== 0)
    .forEach((p, i) => {
      caps.setColorAt(topCaps + i, tint.get(p.gene ?? '') ?? grey);
    });
  d.topWaists.forEach((w, i) => {
    rest(w.x, ROW_BEFORE, pose);
    put(waist, i);
    if (i === 0) kit.label(o.texts.centromere, [pose.x, pose.y + LETTER + 0.35, pose.z], 'muted');
  });
  for (let i = 0; i < waist.count; i++) waist.setColorAt(i, grey);
  const letters = genes.map((p) => kit.label(p.gene ?? '', [0, 0, 0], 'strong'));

  // ── Breaks, links and the marks of the result ──
  const ink = annotation(kit);
  const cuts = kit.instanced(
    kit.shared('chromo-cut', () => new THREE.TorusGeometry(0.6, 0.035, 8, 36).rotateY(Math.PI / 2)),
    ink,
    Math.max(1, plan.cuts.length),
  );
  cuts.name = 'chromo-cuts';
  const links = kit.instanced(
    kit.shared('chromo-link', () => new THREE.CylinderGeometry(0.022, 0.022, 1, 6)),
    kit.solid(NEUTRAL, { roughness: 0.8 }),
    d.links.length,
  );
  links.name = 'chromo-links';
  d.links.forEach((l, i) => {
    links.setColorAt(i, tint.get(l.gene) ?? grey);
  });
  const marks = plan.marks.map((k) => {
    const y = ROW_AFTER - 1.75;
    const bar = (x: number, dy: number, sx: number, sy: number) =>
      new THREE.BoxGeometry(sx, sy, 0.04).translate(x, y + dy, 0);
    const parts = [
      bar((k.from + k.to) / 2, 0, k.to - k.from - 0.2, 0.045),
      bar(k.from + 0.1, 0.1, 0.045, 0.24),
      bar(k.to - 0.1, 0.1, 0.045, 0.24),
    ];
    const mesh = kit.mesh(kit.geometry(mergeGeometries(parts)), ink);
    for (const g of parts) g.dispose();
    mesh.name = `chromo-mark-${k.role}`;
    return { mesh, label: kit.label(o.texts[k.role], [(k.from + k.to) / 2, y - 0.46, 0], 'plain') };
  });
  const lostLabel = lost.length > 0 ? kit.label(o.texts.lost, [0, 0, 0], 'plain') : null;

  const width = Math.max(...[...d.top, ...d.bottom].map((g) => Math.abs(g.at[0]))) + GENE_W / 2;
  kit.label(o.texts.before, [-width - 0.8, ROW_BEFORE + bendY(-width), bendZ(-width)], 'plain');
  const afterLabel = kit.label(
    o.texts.after,
    [-width - 0.8, ROW_AFTER + bendY(-width), bendZ(-width)],
    'plain',
  );

  const u = [0, 0, 0, 0];
  const colour = new THREE.Color();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const setTime = (time: number) => {
    stepsAt(steps, Math.min(end, Math.max(0, time)), u);
    const [cut = 0, move = 0, join = 0, compare = 0] = u;
    let lostX = 0;
    let lostY = 0;
    let nextCap = topCaps;
    const out = LETTER * letterOut(u);
    for (let i = 0; i < genes.length; i++) {
      const p = genes[i];
      if (!p) continue;
      placePiece(p, o.structure, u, pose);
      put(body, d.top.length + i);
      nextCap = putCap(p.gene, nextCap);
      colour.copy(tint.get(p.gene ?? '') ?? grey).lerp(faded, pose.fade);
      body.setColorAt(d.top.length + i, colour);
      const label = letters[i];
      if (label) {
        label.position.set(pose.x, pose.y - out * pose.scale, pose.z);
        label.visible = p.role !== 'copy' || cut > 0.4;
      }
      if (p.role === 'lost') {
        lostX += pose.x / lost.length;
        lostY += pose.y / lost.length;
      }
    }
    body.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
    for (let i = 0; i < waists.length; i++) {
      const p = waists[i];
      if (!p) continue;
      placePiece(p, o.structure, u, pose);
      put(waist, d.topWaists.length + i);
    }
    waist.instanceMatrix.needsUpdate = true;
    if (lostLabel) {
      lostLabel.position.set(lostX, lostY - 1.3, 0.9);
      lostLabel.visible = move > 0.85;
    }
    // Until the segments have joined, the lower row is not yet the chromosome after.
    afterLabel.visible = join > 0.5;
    const pulse = Math.sin(Math.PI * cut);
    cuts.visible = pulse > 0.02;
    for (let i = 0; i < plan.cuts.length; i++) {
      rest(plan.cuts[i] ?? 0, ROW_AFTER, pose);
      pose.scale = 0.75 + 0.3 * pulse;
      put(cuts, i);
    }
    cuts.instanceMatrix.needsUpdate = true;
    const shown = smooth(compare / 0.6);
    links.visible = shown > 0;
    for (let i = 0; i < d.links.length; i++) {
      const l = d.links[i];
      if (!l) continue;
      a.set(l.from[0], ROW_BEFORE + bendY(l.from[0]) - 0.6, bendZ(l.from[0]));
      b.set(l.to[0], ROW_AFTER + bendY(l.to[0]) + 0.6, bendZ(l.to[0]));
      b.lerpVectors(a, b, Math.max(1e-3, shown));
      const long = a.distanceTo(b);
      q.setFromUnitVectors(up, at.subVectors(b, a).normalize());
      m4.compose(at.addVectors(a, b).multiplyScalar(0.5), q, size.set(1, long, 1));
      links.setMatrixAt(i, m4);
    }
    links.instanceMatrix.needsUpdate = true;
    for (const { mesh, label } of marks) {
      mesh.visible = shown > 0;
      label.visible = shown > 0;
    }
  };
  setTime(end);

  const right = lost.length > 0 ? Math.max(width, 6) : width;
  const points: Vec3[] = [];
  for (const x of [-width - 1.25, right + 0.3])
    for (const y of [ROW_AFTER - 2.45, ROW_BEFORE + 1.25]) points.push([x, y, 0]);
  points.push([0, 0, -1], [0, 0, 1]);
  return {
    kit,
    bounds: {
      center: [(right - width - 1.1) / 2, -0.2, 0],
      radius: width + 1.5,
      points,
      // Turned upright, a letter pushed off another one hangs below the last gene.
      labelInsets: { bottom: 34 },
    },
    setTime,
    lettersBelow: letters.map((label, i) => ({ gene: genes[i]?.gene ?? '', label })),
    state: () => ({
      before: [...d.before],
      after: [...d.after],
      links: d.links.length,
      marked: d.bottom.filter((g) => g.isNew).map((g) => g.gene),
      now: { order: orderNow(plan, u), linked: links.visible ? d.links.length : 0 },
    }),
  };
}
