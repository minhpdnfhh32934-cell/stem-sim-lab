/**
 * The 3D scene of the lac operon (three.js on the biology scene kit, the helix recipe of the DNA
 * lesson): one double helix whose base pairs carry the colour of their region, a see-through sleeve
 * and a name per region, the bracket of the operon; the repressor (the colour of its gene lacI)
 * that grips O or floats free, the allolactose that spreads it, lactose in the medium, RNA
 * polymerase around the pairs it opens, the mRNA growing behind it and the three enzymes, each in
 * the colour of its gene. `setTime` moves everything along the story of `layout.ts`, whose end is
 * the model's result; no three.js object is made per frame.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Bio3DScene, SceneKit } from '@/biology/view3d/kit';
import { annotation, proteinMaterial, proteinShell } from '@/biology/view3d/recipes';
import { BLOB_SEED } from '../../central/dogma3d/machines';
import { BAR, SLAB, Writer, helixShapes, rungs, strandMesh } from '../../central/dogma3d/helix';
import type { OperonInput, OperonResult } from '../model';
import {
  BASE_PAIRS,
  DNA_END,
  GENES,
  LACTOSE_SHOWN,
  MRNA_BASES,
  MRNA_FIRST,
  POL_AWAY,
  REGIONS,
  axisY,
  axisZ,
  enzymeAt,
  lactoseAt,
  middle,
  momentAt,
  mrnaLength,
  mrnaPoint,
  newMoment,
  opening,
  placement,
  region,
  regionOfPair,
  storyOf,
  strandPoint,
  type Region,
  type RegionId,
  type Vec3,
} from './layout';
import { HINGE_Y, POCKET, enzymeShape, repressorHalf, sugarGeometry } from './proteins';
import { storySeconds } from '../../view3d/primitives/story';

export interface OperonTexts {
  lacI: string;
  operon: string;
  repressor: string;
  polymerase: string;
  allolactose: string;
  lactose: string;
  mrna: string;
  broken: string;
}

export interface OperonScene extends Bio3DScene {
  /** The model's result as the scene shows it, and what is on screen now. */
  state(): {
    repressorOnOperator: boolean | null;
    polymeraseOnGenes: boolean;
    allolactoseBound: boolean;
    lactoseFree: number;
    mrna: boolean;
    broken: RegionId[];
    now: { polymeraseX: number; mrnaBases: number; enzymes: number; repressorY: number | null };
  };
}

/** A region's colour; a gene and the protein it codes for share one. */
export const REGION_TOKEN: Record<RegionId, string> = {
  lacI: '--chart-4',
  gap: '--dna3d-coding',
  P: '--chart-6',
  O: '--chart-7',
  lacZ: '--chart-1',
  lacY: '--chart-3',
  lacA: '--chart-5',
};
const SUGAR = '--chart-2';
/** Height of the operon's bracket under the DNA. */
const BRACKET_Y = -2.75;
/** Top of the picture: a floating repressor, the enzymes' names. */
const TOP = 6.7;
/** Opacity of a region's sleeve. */
const SLEEVE = 0.14;

export function buildOperonScene(
  kit: SceneKit,
  o: { input: OperonInput; result: OperonResult; texts: OperonTexts },
): OperonScene {
  const { scene } = kit;
  const pl = placement(o.input, o.result);
  const steps = storyOf(o.result);
  const mo = newMoment();
  const shapes = helixShapes(kit, kit.tier);
  const w = new Writer();
  const p: Vec3 = [0, 0, 0];
  const q: Vec3 = [0, 0, 0];

  // ── DNA ──
  const strands = ([0, 1] as const).map((s) => {
    const m = strandMesh(kit, s === 0 ? 'coding' : 'template', BASE_PAIRS, { y: 0, z: 0 });
    m.mesh.name = `operon-strand-${String(s)}`;
    m.tube.count = BASE_PAIRS;
    return m;
  });
  const pairs = rungs(kit, shapes, 2 * BASE_PAIRS);
  pairs.name = 'operon-pairs';
  const c = new THREE.Color();
  for (let i = 0; i < BASE_PAIRS; i++) {
    const id = regionOfPair(i);
    c.set(kit.color(pl.broken.includes(id) ? '--text-muted' : REGION_TOKEN[id]));
    pairs.setColorAt(2 * i, c);
    pairs.setColorAt(2 * i + 1, c);
  }
  /** Damaged pairs stand askew: a changed sequence, not a cut strand (illustration). */
  const askew = Array.from({ length: BASE_PAIRS }, (_, i) =>
    pl.broken.includes(regionOfPair(i)) ? (i % 2 === 0 ? 0.55 : -0.35) : 0,
  );
  let drawnX = NaN;
  let drawnBubble = NaN;
  const drawDna = () => {
    // The DNA changes only where the polymerase opens it.
    const { x, bubble } = mo.pol;
    if (bubble === drawnBubble && (bubble === 0 || x === drawnX)) return;
    drawnX = x;
    drawnBubble = bubble;
    for (let i = 0; i < BASE_PAIRS; i++) {
      const open = opening(i, mo.pol.x, mo.pol.bubble);
      strandPoint(i, 0, open, p);
      strandPoint(i, 1, open, q);
      strands[0]?.tube.set(i, p);
      strands[1]?.tube.set(i, q);
      // Each base reaches the pair's middle; an open pair's bases let go of each other.
      const reach = 0.5 - 0.26 * open;
      const mx = (q[0] - p[0]) * reach;
      const my = (q[1] - p[1]) * reach;
      const mz = (q[2] - p[2]) * reach;
      const a = askew[i] ?? 0;
      tip[0] = p[0] + mx + a * 0.4;
      tip[1] = p[1] + my * (1 - Math.abs(a) * 0.5);
      tip[2] = p[2] + mz * (1 - Math.abs(a) * 0.5);
      w.half(pairs, 2 * i, p, tip, i % 2 === 0 ? SLAB : BAR);
      tip[0] = q[0] - mx + a * 0.4;
      tip[1] = q[1] - my * (1 - Math.abs(a) * 0.5);
      tip[2] = q[2] - mz * (1 - Math.abs(a) * 0.5);
      w.half(pairs, 2 * i + 1, q, tip, i % 2 === 0 ? BAR : SLAB);
    }
    pairs.instanceMatrix.needsUpdate = true;
    for (const s of strands) {
      s.tube.extrapolateStart();
      s.tube.extrapolateEnd();
      s.tube.build();
      s.tube.show(0, BASE_PAIRS - 1);
    }
  };
  const tip: Vec3 = [0, 0, 0];

  // ── Regions: a sleeve and a name each ──
  const sleeves: { r: Region; mat: THREE.MeshStandardMaterial }[] = [];
  for (const r of REGIONS) {
    if (r.id === 'gap') continue;
    const broken = pl.broken.includes(r.id);
    const color = kit.color(broken ? '--text-muted' : REGION_TOKEN[r.id]);
    const n = 6;
    const line = new THREE.CatmullRomCurve3(
      Array.from({ length: n + 1 }, (_, k) => {
        const x = r.from + 0.07 + ((r.to - r.from - 0.14) * k) / n;
        return new THREE.Vector3(x, axisY(x), axisZ(x));
      }),
    );
    const mat = kit.own(
      kit.glass(color, { opacity: SLEEVE, rim: { color, strength: 0.2, alpha: 0.4 } }).clone(),
    );
    const m = kit.mesh(
      kit.geometry(new THREE.TubeGeometry(line, 12, 1.42, Math.max(20, kit.seg), false)),
      mat,
    );
    m.name = `operon-region-${r.id}`;
    m.renderOrder = 2;
    sleeves.push({ r, mat });
    const mid = (r.from + r.to) / 2;
    const name = r.id === 'lacI' ? o.texts.lacI : r.id;
    kit.label(broken ? `${name}: ${o.texts.broken}` : name, [mid, axisY(mid) - 1.95, 0], 'strong');
  }
  const from = region('P').from + 0.05;
  const to = region('lacA').to - 0.05;
  const bar = (x: number, y: number, sx: number, sy: number) =>
    new THREE.BoxGeometry(sx, sy, 0.05).translate(x, y, 0);
  const parts = [
    bar((from + to) / 2, BRACKET_Y, to - from, 0.05),
    bar(from, BRACKET_Y + 0.14, 0.05, 0.33),
    bar(to, BRACKET_Y + 0.14, 0.05, 0.33),
  ];
  const bracket = kit.mesh(kit.geometry(mergeGeometries(parts)), annotation(kit));
  for (const g of parts) g.dispose();
  bracket.name = 'operon-bracket';
  kit.label(o.texts.operon, [(from + to) / 2, BRACKET_Y - 0.4, 0], 'plain');

  // ── The repressor and the sugars ──
  const rep = pl.repressor ? new THREE.Group() : null;
  const halves: THREE.Mesh[] = [];
  let repLabel: THREE.Object3D | null = null;
  if (rep) {
    rep.name = 'operon-repressor';
    scene.add(rep);
    const mat = proteinMaterial(kit, { color: kit.color(REGION_TOKEN.lacI) });
    for (const side of [1, -1]) {
      const h = kit.mesh(repressorHalf(kit), mat, rep);
      h.position.y = HINGE_Y;
      h.scale.x = side;
      halves.push(h);
    }
    repLabel = kit.label(o.texts.repressor, [0, 0, 0], 'plain');
  }
  const sugarMat = kit.solid(kit.color(SUGAR), { roughness: 0.35, clearcoat: 0.5 });
  const allo = pl.allolactoseBound ? kit.mesh(sugarGeometry(kit, 'allolactose'), sugarMat) : null;
  const alloLabel = allo ? kit.label(o.texts.allolactose, [0, 0, 0], 'plain') : null;
  if (allo) allo.name = 'operon-allolactose';
  const free =
    pl.lactoseFree > 0
      ? kit.instanced(sugarGeometry(kit, 'lactose'), sugarMat, LACTOSE_SHOWN)
      : null;
  const lactoseLabel = free ? kit.label(o.texts.lactose, [0, 0, 0], 'plain') : null;
  if (free) {
    free.name = 'operon-lactose';
    free.count = pl.lactoseFree;
  }

  // ── RNA polymerase, the mRNA and the enzymes ──
  const pol = proteinShell(kit, {
    seed: BLOB_SEED.polymerase,
    color: kit.color('--dna3d-polymerase'),
    opacity: 0.5,
  });
  pol.name = 'operon-polymerase';
  pol.scale.set(1.5, 1.8, 1.7);
  const polLabel = kit.label(o.texts.polymerase, [0, 0, 0], 'plain');

  const mrna = pl.mrna ? strandMesh(kit, 'mrna', MRNA_BASES, null) : null;
  const mrnaBases = mrna ? rungs(kit, shapes, MRNA_BASES, scene, 'mrna') : null;
  const mrnaLabel = mrna ? kit.label(o.texts.mrna, [0, 0, 0], 'plain') : null;
  if (mrna && mrnaBases) {
    mrna.mesh.name = 'operon-mrna';
    mrnaBases.name = 'operon-mrna-bases';
    for (let k = 0; k < MRNA_BASES; k++)
      mrnaBases.setColorAt(k, c.set(kit.color(REGION_TOKEN[regionOfPair(MRNA_FIRST + k)])));
  }
  let made = 0;
  const drawMrna = () => {
    if (!mrna || !mrnaBases) return;
    const x = mo.transcribedTo;
    made = mrnaLength(x);
    mrnaBases.count = made;
    // A backbone needs two points: the first base stands alone.
    mrna.mesh.visible = made >= 2;
    if (mrnaLabel) mrnaLabel.visible = made >= 6;
    if (x === null) return;
    mrna.tube.count = made;
    for (let k = 0; k < made; k++) {
      mrnaPoint(k, x, p);
      mrna.tube.set(k, p);
      q[0] = p[0];
      q[1] = p[1] - 0.62;
      q[2] = p[2];
      w.slab(mrnaBases, k, p, q, k % 2 === 0 ? SLAB : BAR);
    }
    mrnaBases.instanceMatrix.needsUpdate = true;
    mrnaPoint(0, x, p);
    mrnaLabel?.position.set(p[0] - 0.75, p[1] + 0.25, p[2]);
    if (made < 2) return;
    mrna.tube.extrapolateStart();
    mrna.tube.extrapolateEnd();
    mrna.tube.build();
    mrna.tube.show(0, made - 1);
  };

  const enzymes = pl.enzymes.map((name, k) => {
    const m = kit.mesh(
      enzymeShape(kit, k),
      proteinMaterial(kit, { color: kit.color(REGION_TOKEN[GENES[k] ?? 'lacZ']) }),
    );
    m.name = `operon-enzyme-${String(k)}`;
    m.rotation.set(0.25, -0.35 + 0.3 * k, 0.1);
    return { m, label: kit.label(name, [0, 0, 0], 'plain') };
  });

  const m4 = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  const end = storySeconds(steps);
  const onP = middle('P');

  const setTime = (time: number) => {
    const t = Math.min(end, Math.max(0, time));
    momentAt(steps, o.result, t, mo);
    drawDna();
    if (rep) {
      const { x, y, z, open, openLeft } = mo.rep;
      rep.position.set(x, y, z);
      halves[0]?.rotation.set(0, 0, 0.42 * open);
      halves[1]?.rotation.set(0, 0, -0.42 * openLeft);
      repLabel?.position.set(x, y + 3.95, z);
      if (allo) {
        lactoseAt(LACTOSE_SHOWN - 1, t, p);
        const u = mo.docked;
        allo.position.set(
          p[0] + (x + POCKET[0] - p[0]) * u,
          p[1] + (y + POCKET[1] - p[1]) * u + 0.5 * Math.sin(Math.PI * u),
          p[2] + (z + POCKET[2] - p[2]) * u + 1.5 * Math.sin(Math.PI * u),
        );
        allo.rotation.set(0.3 * (1 - u), 2.4 * (1 - u), 0.2);
        alloLabel?.position.set(allo.position.x + 1.5, allo.position.y + 0.15, allo.position.z);
      }
    }
    if (free) {
      for (let i = 0; i < pl.lactoseFree; i++) {
        lactoseAt(i, t, p);
        euler.set(0.4 * Math.sin(0.5 * t + i), 0.5 * Math.sin(0.4 * t + 2 * i), 0.9 * i + 0.15 * t);
        free.setMatrixAt(i, m4.compose(at.fromArray(p), turn.setFromEuler(euler), one));
        if (i === 1) lactoseLabel?.position.set(p[0], p[1] + 0.75, p[2]);
      }
      free.instanceMatrix.needsUpdate = true;
    }
    pol.position.set(mo.pol.x, mo.pol.y, mo.pol.z);
    // Its name: above it while it floats, on the side away from O on P, above it along the genes.
    const onto = Math.min(1, (mo.pol.x - POL_AWAY[0]) / (onP - POL_AWAY[0]));
    const gone = Math.min(1, Math.max(0, (mo.pol.x - onP) / 3));
    polLabel.position.set(
      mo.pol.x - 2.6 * onto + 3.1 * gone,
      mo.pol.y + 2.1 - 0.55 * onto + 0.6 * gone,
      mo.pol.z,
    );
    drawMrna();
    for (let k = 0; k < sleeves.length; k++) {
      // A gene's sleeve lights up as far as it has been transcribed.
      const sleeve = sleeves[k];
      if (!sleeve) continue;
      const { r, mat } = sleeve;
      const done =
        mo.transcribedTo === null || !GENES.includes(r.id)
          ? 0
          : Math.min(1, Math.max(0, (mo.transcribedTo - r.from) / (r.to - r.from - 1.1)));
      mat.opacity = SLEEVE + 0.16 * done;
    }
    for (let k = 0; k < enzymes.length; k++) {
      const enzyme = enzymes[k];
      if (!enzyme) continue;
      const { m, label } = enzyme;
      const u = mo.enzymes[k] ?? 0;
      enzymeAt(k, u, p);
      m.visible = u > 0;
      label.visible = u > 0.5;
      m.scale.setScalar(Math.max(1e-3, u));
      m.position.fromArray(p);
      label.position.set(p[0], p[1] + 1.35, p[2]);
    }
  };
  setTime(end);

  const points: Vec3[] = [];
  for (const x of [-0.6, DNA_END + 0.6])
    for (const y of [BRACKET_Y - 0.7, 2.2]) points.push([x, y, 1.2], [x, y, -1.2]);
  // One framing for every setting: the camera stands still when the learner changes one.
  points.push([1.2, TOP, 0], [DNA_END - 1.2, TOP, 0]);
  return {
    kit,
    bounds: { center: [DNA_END / 2, (TOP + BRACKET_Y) / 2, 0], radius: DNA_END / 2 + 1, points },
    setTime,
    state: () => ({
      repressorOnOperator: pl.repressor ? pl.repressor.onOperator : null,
      polymeraseOnGenes: pl.polymerase.onGenes,
      allolactoseBound: pl.allolactoseBound,
      lactoseFree: pl.lactoseFree,
      mrna: pl.mrna,
      broken: [...pl.broken],
      now: {
        polymeraseX: pol.position.x,
        mrnaBases: made,
        enzymes: enzymes.filter(({ m }) => m.visible).length,
        repressorY: rep ? rep.position.y : null,
      },
    }),
  };
}
