/**
 * The 3D scene of the sex-linked cross (three.js on the biology scene kit): on a desk, the two
 * parent flies with a cell each, a Punnett board with the eggs and the sperm at its edges, and in
 * every square the child's cell and the fly it becomes. A chromosome keeps the colour of the parent
 * it came from (mother --chart-4, father --chart-1, as in the division lessons); X is a long rod
 * whose band shows the allele (A dark, a light), Y a short hook without one. The eyes show the
 * trait, the size and the abdomen of a fly its sex. `setTime` runs the four steps, allocating
 * nothing.
 */
import * as THREE from 'three';
import { NEUTRAL, type Bio3DScene, type SceneKit } from '@/biology/view3d/kit';
import { solid } from '@/biology/view3d/materials';
import { cellShells } from '@/biology/view3d/primitives/cellShells';
import {
  ChromosomeTube,
  TUBE_SURFACE_ATTRIBUTE,
  rodRadius,
} from '@/biology/view3d/primitives/chromosomeTube';
import { desk, slabGeometry } from '@/biology/view3d/primitives/desk';
import { flies, type FlyLook } from '@/biology/view3d/primitives/fruitFly';
import { mixLinear } from '@/ui/three/color';
import { withEdgeShade, withRelief } from '@/ui/three/relief';
import type { Father, Mother } from '../model';
import { gameteText, genotype, motherGametes } from '../model';
import {
  BOARD_TOP,
  CELL_R,
  CHILD_CELL,
  CHILD_FLY,
  COLS,
  EGG_X,
  PAIR,
  PARENTS,
  PARENT_Z,
  ROWS,
  SPERM_Z,
  TILE,
  TILE_TOP,
  TOTAL,
  bodies,
  cells,
  eggPlace,
  gameteAt,
  grown,
  intoChild,
  intoGametes,
  spermPlace,
  type Vec3,
} from './layout';

export interface SexLinkedScene extends Bio3DScene {
  setTime(t: number): void;
  state(): {
    cells: { alleles: string; sex: string; dominant: boolean }[];
    /** How many children's flies stand on the board now. */
    grown: number;
  };
}

export interface SexLinkedTexts {
  red: string;
  white: string;
  mother: string;
  father: string;
  quarter: string;
  eggs: string;
  sperm: string;
}

/** Cells and chromosomes lean back towards the viewer, who looks down on the desk. */
const LEAN = -0.62;
const RADIUS = 0.17;
const X_ARMS = [0.32, 1.18] as const;
const Y_ARMS = [0.36, 0.66] as const;
/** The gene's band, from the middle of X towards the end of its long arm. */
const BAND_Y = -0.22;
const EGG_R = 0.98;
/** A sperm's head: just wide and long enough for one chromosome. */
const HEAD: readonly [number, number] = [0.46, 0.95];
/** Drawn at no size: a chromosome, a cell or a tail that is not there yet. */
const NONE = 1e-4;

/** X: a long rod, slightly bent, its centromere near one end. Y: short, its long arm a hook. */
function chromosomeGeometry(kit: SceneKit, kind: 'X' | 'Y'): THREE.BufferGeometry {
  return kit.shared(`sexchrom|${kind}`, () => {
    const [armA, armB] = kind === 'X' ? X_ARMS : Y_ARMS;
    const tube = new ChromosomeTube({
      armA,
      armB,
      radius: RADIUS,
      sides: Math.max(8, Math.round(kit.seg * 0.75)),
      tipRings: 5,
      waistRings: 6,
    });
    const centre = new Float32Array(tube.rings * 3);
    const radii = new Float32Array(tube.rings);
    tube.stations.forEach((s, r) => {
      if (kind === 'X') {
        const d = s - (armB - armA) / 2;
        centre[3 * r] = 0.09 * Math.cos((Math.PI * d) / (armA + armB)) - 0.05;
        centre[3 * r + 1] = -d;
      } else {
        const bend = 0.19;
        const turn = Math.max(0, s - 0.2) / bend;
        centre[3 * r] = bend * (1 - Math.cos(turn));
        centre[3 * r + 1] = -Math.min(s, 0.2) - bend * Math.sin(turn);
      }
      radii[r] = rodRadius(s, armA, armB, RADIUS);
    });
    tube.write(centre, radii);
    return tube.geometry;
  });
}

export function buildSexLinkedScene(
  kit: SceneKit,
  o: { mother: Mother; father: Father; texts: SexLinkedTexts },
): SexLinkedScene {
  const tok = (name: string) => kit.color(name);
  kit.groundShadows([2, 0, -0.5], 11);
  const grounded = <M extends THREE.Mesh>(m: M): M => {
    m.castShadow = m.receiveShadow = kit.shadows;
    return m;
  };
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const color = new THREE.Color();

  // ── Desk and board: the header strips carry a tint of the parent whose gametes lie on them ──
  desk(kit, { x: 2, back: PARENT_Z - 1.9, front: 6 });
  const paper = tok('--place-label');
  const origin = { maternal: tok('--chart-4'), paternal: tok('--chart-1') };
  const x0 = EGG_X - 1.35;
  const x1 = COLS[1] + TILE.w / 2 + 0.25;
  const z0 = SPERM_Z - 1.15;
  const z1 = ROWS[1] + TILE.d / 2 + 0.25;
  const slab = (w: number, d: number, h: number, r: number, x: number, z: number, c: string) => {
    const m = kit.mesh(kit.geometry(slabGeometry(w, d, h, r)), kit.solid(c, { roughness: 0.55 }));
    grounded(m).position.set(x, 0, z);
  };
  slab(
    x1 - x0,
    z1 - z0,
    BOARD_TOP - 0.04,
    0.35,
    (x0 + x1) / 2,
    (z0 + z1) / 2,
    mixLinear(paper, tok('--place-ink'), 0.84),
  );
  // The eggs' strip runs up beside the sperm's: its heading stands there.
  const [zTop, zEnd] = [SPERM_Z - 1, ROWS[1] + TILE.d / 2];
  slab(
    2.3,
    zEnd - zTop,
    BOARD_TOP,
    0.25,
    EGG_X,
    (zTop + zEnd) / 2,
    mixLinear(paper, origin.maternal, 0.55),
  );
  slab(
    COLS[1] - COLS[0] + TILE.w,
    2,
    BOARD_TOP,
    0.25,
    (COLS[0] + COLS[1]) / 2,
    SPERM_Z,
    mixLinear(paper, origin.paternal, 0.5),
  );
  const all = cells(o.mother, o.father);
  const tiles = grounded(
    kit.instanced(
      kit.geometry(slabGeometry(TILE.w, TILE.d, TILE_TOP, 0.25)),
      // A little darker than an allele a or a white eye, which must stand out on it.
      kit.solid(mixLinear(paper, tok('--place-ink'), 0.45), { roughness: 0.5 }),
      all.length,
    ),
  );
  all.forEach((c, k) => {
    tiles.setMatrixAt(k, m4.makeTranslation(c.at[0], 0, c.at[2]));
  });

  // ── Chromosomes ─────────────────────────────────────────────────────────────────────────
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), LEAN);
  const list = bodies(o.mother, o.father);
  const chromatin = kit.own(
    withEdgeShade(
      withRelief(solid(NEUTRAL, kit.tier, { roughness: 0.5, sheen: 0.1 }), {
        frequency: 13,
        height: 0.012,
        attribute: TUBE_SURFACE_ATTRIBUTE,
      }),
      { strength: 0.25 },
    ),
  );
  const kinds = (['X', 'Y'] as const).map((kind) => {
    const own = list.filter((b) => b.kind === kind);
    const mesh = kit.instanced(chromosomeGeometry(kit, kind), chromatin, own.length);
    mesh.name = `sexlinked-${kind}`;
    mesh.castShadow = kit.shadows;
    own.forEach((b, i) => {
      mesh.setColorAt(i, color.set(origin[b.from]));
    });
    return { own, mesh, kind };
  });
  // The caption says "A dark, a light": the same in both themes.
  const alleleColor = { A: tok('--place-ink'), a: tok('--place-paint-white') };
  const genes = list.filter((b) => b.kind === 'X');
  const bands = kit.instanced(
    kit.shared('sexchrom-band', () => new THREE.CylinderGeometry(0.19, 0.19, 0.2, 20)),
    kit.solid(NEUTRAL, { roughness: 0.4 }),
    genes.length,
  );
  bands.name = 'sexlinked-band';
  genes.forEach((b, i) => {
    bands.setColorAt(i, color.set(alleleColor[b.allele ?? 'a']));
  });

  // ── Cells: parents 0–1, eggs 2–3, sperm 4–5, children 6–9, then eggs and sperm on their way ──
  const shells = cellShells(kit, 6 + 3 * all.length, lean);
  // A sperm's tail trails behind it, towards the father it came from.
  const tails = kit.instanced(
    kit.shared('sperm-tail', () => {
      const path = Array.from(
        { length: 8 },
        (_, i) => new THREE.Vector3(0.13 * Math.sin(i * 0.95), 0.92 + 0.15 * i, 0),
      );
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 28, 0.045, 6);
    }),
    kit.solid(mixLinear(shells.outline, paper, 0.45), { roughness: 0.5 }),
    2 + all.length,
  );
  tails.name = 'sperm-tail';
  const sperm = (shell: number, tail: number, x: number, y: number, z: number, size: number) => {
    shells.put(shell, x, y, z, HEAD[0] * size, HEAD[1] * size);
    tails.setMatrixAt(tail, m4.compose(pos.set(x, y, z), lean, scl.setScalar(size)));
  };

  // ── Flies: the mother, the father, then the children ──────────────────────────────────────
  const fly = (sex: 'female' | 'male', dominant: boolean): FlyLook => ({
    sex,
    wings: 'long',
    body: tok('--place-fly'),
    // A true red, never the orange of a chromosome from the mother.
    eyes: tok(dominant ? '--place-paint' : '--place-paint-white'),
  });
  const swarm = flies(kit, [
    fly('female', o.mother.includes('A')),
    fly('male', o.father === 'A'),
    ...all.map((c) => fly(c.sex, c.dominant)),
  ]);

  // ── Names ───────────────────────────────────────────────────────────────────────────────
  const { mother: mum, father: dad } = PARENTS;
  const parentName = (p: typeof mum | typeof dad, text: string) =>
    kit.label(text, [(p.fly[0] + p.cell[0]) / 2, 0, PARENT_Z + 1.45], 'strong');
  parentName(mum, `${o.texts.mother} ${genotype(o.mother, false)}`);
  parentName(dad, `${o.texts.father} ${genotype(o.father, true)}`);
  const gameteLabels = [
    ...motherGametes(o.mother).map((g, i) =>
      kit.label(gameteText(g), [EGG_X, BOARD_TOP, (ROWS[i] ?? 0) + 1], 'plain'),
    ),
    ...([o.father, 'Y'] as const).map((g, j) =>
      kit.label(gameteText(g), [(COLS[j] ?? 0) + 0.95, BOARD_TOP, SPERM_Z + 0.35], 'plain'),
    ),
  ];
  kit.label(o.texts.eggs, [EGG_X, BOARD_TOP, SPERM_Z], 'plain');
  kit.label(o.texts.sperm, [(COLS[0] + COLS[1]) / 2, BOARD_TOP, SPERM_Z - 0.25], 'plain');
  const childLabels = all.map((c) =>
    kit.label(
      `${c.sex === 'male' ? o.texts.father : o.texts.mother} ${genotype(c.alleles, c.sex === 'male')} · ${c.dominant ? o.texts.red : o.texts.white} · ${o.texts.quarter}`,
      [c.at[0] + CHILD_CELL[0] + 0.45, c.at[1], c.at[2] + 0.85],
      'plain',
    ),
  );

  // ── The four steps ────────────────────────────────────────────────────────────────────────
  const eggs = [eggPlace(0), eggPlace(1)];
  const sperms = [spermPlace(0), spermPlace(1)];
  /** The four gametes' chromosomes: the mother's two, then the father's. */
  const leaving = list.filter((b) => b.move === 'gamete');
  const p: Vec3 = [0, 0, 0];
  let now = TOTAL;
  let standing = 0;
  const pose = { at: [0, 0, 0] as Vec3, yaw: 0, scale: 1, open: 0, beat: 0 };
  const stand = (i: number, x: number, y: number, z: number, yaw: number, scale: number) => {
    pose.at[0] = x;
    pose.at[1] = y;
    pose.at[2] = z;
    pose.yaw = yaw;
    pose.scale = scale;
    // Now and then a wing-beat (each fly at its own moment); at the end every wing is folded.
    const w = now >= TOTAL ? 0 : Math.max(0, Math.sin(now * 2.1 + 1.7 * i) - 0.72) / 0.28;
    pose.open = 0.5 * w;
    pose.beat = 0.35 * w * Math.sin(now * 60 + i);
    swarm.pose(i, pose);
  };
  /** Height of the arc a gamete takes over the board to its square. */
  const lift = (u: number) => 3.6 * u * (1 - u);
  const setTime = (t: number) => {
    now = Math.min(TOTAL, Math.max(0, t));
    const g = intoGametes(now);
    for (const { own, mesh, kind } of kinds) {
      for (let i = 0; i < own.length; i++) {
        const b = own[i];
        if (!b) continue;
        const u = b.move === 'none' ? 0 : b.move === 'gamete' ? g : intoChild(now, b.move.child);
        // Only a chromosome that has set out is drawn on its way.
        const size = u > 0 || b.move === 'none' ? 1 : NONE;
        if (b.move === 'gamete') gameteAt(b, u, p);
        else
          for (let j = 0; j < 3; j++) {
            const from = b.start[j] ?? 0;
            p[j] = from + ((b.end[j] ?? 0) - from) * u + (j === 1 ? lift(u) : 0);
          }
        const [x, y, z] = p;
        m4.compose(pos.set(x, y, z), lean, scl.setScalar(size));
        mesh.setMatrixAt(i, m4);
        if (kind === 'X') {
          pos.set(0.03, BAND_Y, 0).multiplyScalar(size).applyQuaternion(lean);
          m4.setPosition(x + pos.x, y + pos.y, z + pos.z);
          bands.setMatrixAt(i, m4);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    bands.instanceMatrix.needsUpdate = true;

    shells.put(0, mum.cell[0], mum.cell[1], mum.cell[2], CELL_R);
    shells.put(1, dad.cell[0], dad.cell[1], dad.cell[2], CELL_R);
    // A gamete closes around its chromosome inside the parent's cell, then carries it to the board.
    const made = Math.max(NONE, Math.min(1, 6 * g));
    for (let k = 0; k < leaving.length; k++) {
      const b = leaving[k];
      if (!b) continue;
      gameteAt(b, g, p);
      if (k < 2) shells.put(2 + k, p[0], p[1], p[2], EGG_R * made);
      else sperm(2 + k, k - 2, p[0], p[1], p[2], made);
    }
    standing = 0;
    for (let k = 0; k < all.length; k++) {
      const c = all[k];
      const e = eggs[k >> 1];
      const s = sperms[k & 1];
      if (!c || !e || !s) continue;
      const u = intoChild(now, k);
      // The two gametes travel whole and become one cell where they meet.
      const met = Math.max(NONE, Math.min(1, 10 * u - 9));
      const alone = u > 0 && met < 0.5 ? 1 : NONE;
      const x = c.at[0] + CHILD_CELL[0];
      const y = c.at[1] + CHILD_CELL[1];
      const z = c.at[2] + CHILD_CELL[2];
      shells.put(6 + k, x, y, z, CELL_R * met);
      shells.put(
        10 + k,
        e[0] + (x - PAIR - e[0]) * u,
        e[1] + (y - e[1]) * u + lift(u),
        e[2] + (z - e[2]) * u,
        EGG_R * alone,
      );
      sperm(
        14 + k,
        2 + k,
        s[0] + (x + PAIR - s[0]) * u,
        s[1] + (y - s[1]) * u + lift(u),
        s[2] + (z - s[2]) * u,
        alone,
      );
      // The fly grows out of its cell onto its own half of the square.
      const size = grown(now, k);
      stand(
        2 + k,
        x + (c.at[0] + CHILD_FLY[0] - x) * size,
        c.at[1],
        c.at[2] + CHILD_FLY[2],
        -0.5,
        1.12 * size,
      );
      if (size > 0.5) standing++;
      const label = childLabels[k];
      if (label) label.visible = size > 0.5;
    }
    shells.done();
    tails.instanceMatrix.needsUpdate = true;
    stand(0, mum.fly[0], mum.fly[1], mum.fly[2], -0.45, 1.3);
    stand(1, dad.fly[0], dad.fly[1], dad.fly[2], Math.PI + 0.45, 1.3);
    swarm.done();
    for (const l of gameteLabels) l.visible = g > 0.95;
  };
  setTime(TOTAL);

  const points: Vec3[] = [
    [mum.fly[0] - 1.7, 0, PARENT_Z],
    [x1, 0, PARENT_Z],
    [mum.fly[0], 1.9, PARENT_Z - 0.6],
    [dad.fly[0], 1.9, PARENT_Z - 0.6],
    [x0, 0, z1 + 0.2],
    [x1, 0, z1 + 0.2],
  ];
  return {
    kit,
    bounds: { center: [2, 0.5, -0.5], radius: 10, points },
    setTime,
    state: () => ({
      cells: all.map((c) => ({ alleles: c.alleles, sex: c.sex, dominant: c.dominant })),
      grown: standing,
    }),
  };
}
