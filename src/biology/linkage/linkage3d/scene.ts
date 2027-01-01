/**
 * The 3D scene of the linkage testcross (three.js on the biology scene kit): on a desk, a cell of
 * the BV/bv parent in prophase I — four chromatids, BV parts in the maternal colour (--chart-4) and
 * bv parts in the paternal one (--chart-1) as in the division lessons — whose inner non-sister
 * chromatids cross over when f > 0; the kinds of gamete it can give and four columns as tall as the
 * model's shares, coloured by where B/b and V/v come from; then the tester's bv gamete joins each
 * and the fly of that class stands on its column. `setTime` runs the four steps, allocating nothing (the two
 * recombinant chromatids are painted anew once, at the crossover).
 */
import * as THREE from 'three';
import { NEUTRAL, type Bio3DScene, type SceneKit } from '@/biology/view3d/kit';
import { solid } from '@/biology/view3d/materials';
import { cellShells } from '@/biology/view3d/primitives/cellShells';
import {
  ChromosomeTube,
  TUBE_SHADE_ATTRIBUTE,
  TUBE_SURFACE_ATTRIBUTE,
  rodRadius,
} from '@/biology/view3d/primitives/chromosomeTube';
import { desk, slabGeometry } from '@/biology/view3d/primitives/desk';
import { flies, type FlyLook, type FlySex } from '@/biology/view3d/primitives/fruitFly';
import { withEdgeShade, withRelief, withVertexShade } from '@/ui/three/relief';
import type { Gamete } from '../model';
import {
  CELL,
  CENTROMERE,
  CHROMATID_R,
  COLUMN_MAX,
  COLUMN_W,
  COLUMN_X,
  CROSS_Y,
  F1_AT,
  FLY_SIZE,
  GAMETE_R,
  GAMETE_Z,
  LOCUS_B,
  LOCUS_V,
  PLINTH,
  TESTER_AT,
  TETRAD_X,
  TIP,
  TOTAL,
  SWITCH,
  bending,
  chromatidAt,
  chromatids,
  columns,
  gameteOrigin,
  gametePlaces,
  hasCrossed,
  hatching,
  leaving,
  meeting,
  rising,
  rodBend,
  under,
  type Origin,
  type Vec3,
} from './layout';

export interface LinkageScene extends Bio3DScene {
  setTime(t: number): void;
  state(): {
    crossover: boolean;
    /** The columns' full heights (`share × COLUMN_MAX`) and what of them stands now. */
    heights: number[];
    shown: number[];
    /** The two inner chromatids are joined the other way round now. */
    crossed: boolean;
  };
}

export interface LinkageTexts {
  percent: (share: number) => string;
  crossover: string;
  phenotype: (g: Gamete) => string;
}

/** A gamete's chromosome: the same chromatid, drawn shorter and thicker so it reads small. */
const ROD = { armA: 0.17, armB: 1.03, r: 0.145 } as const;
/** A height in the big cell, on the small rod (from the rod's middle). */
const onRod = (y: number) => (y / TIP) * ((ROD.armA + ROD.armB) / 2);
const NONE = 1e-4;

export function buildLinkageScene(
  kit: SceneKit,
  o: { f: number; parent: FlySex; texts: LinkageTexts },
): LinkageScene {
  const tok = (name: string) => kit.color(name);
  const origin: Record<Origin, string> = {
    maternal: tok('--chart-4'),
    paternal: tok('--chart-1'),
  };
  const { f, texts } = o;
  const crossover = f > 0;
  kit.groundShadows([0.4, 2, 1], 11);
  const grounded = <M extends THREE.Mesh>(m: M): M => {
    m.castShadow = m.receiveShadow = kit.shadows;
    return m;
  };
  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const color = new THREE.Color();
  const put = (
    m: THREE.InstancedMesh,
    i: number,
    [x, y, z]: Vec3 | readonly [number, number, number],
    sx: number,
    sy = sx,
  ) => {
    m.setMatrixAt(i, m4.compose(pos.set(x, y, z), upright, scl.set(sx, sy, sx)));
  };

  desk(kit, { x: 0, back: -5.2, front: 8 });

  // ── The cell on its stand ───────────────────────────────────────────────────────────────
  const [middle, cy, cz] = CELL.at;
  const stand = kit.mesh(
    kit.geometry(
      new THREE.LatheGeometry(
        [
          [1.3, 0],
          [1.75, 0],
          [1.72, 0.12],
          [1.55, 0.3],
          [1.55, 0.44],
          [1.42, 0.47],
          [1.3, 0.3],
        ].map(([x = 0, y = 0]) => new THREE.Vector2(x, y)),
        40,
      ),
    ),
    kit.solid(tok('--place-ink'), { roughness: 0.35 }),
  );
  grounded(stand).position.set(middle, 0, cz);
  const big = cellShells(kit, 1, upright, 3);
  big.put(0, middle, cy, cz, CELL.r);
  big.done();
  const cx = middle + TETRAD_X;

  // ── The four chromatids: real tubes, bent and joined anew every frame ──────────────────────
  const chromatin = kit.own(
    withEdgeShade(
      withVertexShade(
        withRelief(solid(NEUTRAL, kit.tier, { roughness: 0.5, sheen: 0.1 }), {
          frequency: 9,
          height: 0.014,
          attribute: TUBE_SURFACE_ATTRIBUTE,
        }),
        TUBE_SHADE_ATTRIBUTE,
      ),
      { strength: 0.25 },
    ),
  );
  chromatin.vertexColors = true;
  const before = chromatids(0);
  const after = chromatids(f);
  /** Where the crossover lies along a chromatid (0 = its top end). */
  const at = (TIP - CROSS_Y) / (2 * TIP);
  const paint = (tube: ChromosomeTube, top: Origin, bottom: Origin) => {
    tube.setColours([
      { from: 0, to: at, color: origin[top] },
      { from: at, to: 1, color: origin[bottom] },
    ]);
  };
  const tetrad = before.map((_, k) => {
    const tube = new ChromosomeTube({
      armA: TIP - CENTROMERE,
      armB: TIP + CENTROMERE,
      radius: CHROMATID_R,
      sides: Math.max(10, Math.round(kit.seg * 0.8)),
      ringsPerUnit: 8,
      seams: [at],
    });
    kit.geometry(tube.geometry);
    const mesh = kit.mesh(tube.geometry, chromatin);
    mesh.name = `linkage-chromatid-${String(k)}`;
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = kit.shadows;
    mesh.frustumCulled = false;
    const radii = new Float32Array(tube.rings);
    tube.stations.forEach((s, r) => {
      radii[r] = rodRadius(s, TIP - CENTROMERE, TIP + CENTROMERE, CHROMATID_R);
    });
    return { tube, radii, centre: new Float32Array(tube.rings * 3) };
  });

  // ── Gametes: rods painted like the chromatids they come from ─────────────────────────────
  const places = gametePlaces(f);
  const rodOf = (g: Gamete) =>
    kit.shared(`linkage-rod|${g}`, () => {
      const tube = new ChromosomeTube({
        armA: ROD.armA,
        armB: ROD.armB,
        radius: ROD.r,
        sides: Math.max(8, Math.round(kit.seg * 0.6)),
        tipRings: 5,
        waistRings: 4,
        seams: [at],
      });
      const { top, bottom } = gameteOrigin(g);
      paint(tube, top, bottom);
      const centre = new Float32Array(tube.rings * 3);
      const radii = new Float32Array(tube.rings);
      const half = (ROD.armB - ROD.armA) / 2;
      tube.stations.forEach((s, r) => {
        centre[3 * r] = rodBend(half - s);
        centre[3 * r + 1] = half - s;
        radii[r] = rodRadius(s, ROD.armA, ROD.armB, ROD.r);
      });
      tube.write(centre, radii);
      return tube.geometry;
    });
  // Rods 0–3 are the drawn cell's gametes, 4–7 the tester's (all bv).
  const carried = [...places.map((p) => p.gamete), ...places.map((): Gamete => 'bv')];
  const rods = new Map<Gamete, THREE.InstancedMesh>();
  const rodAt = carried.map((g) => {
    const total = carried.filter((c) => c === g).length;
    let mesh = rods.get(g);
    if (!mesh) {
      mesh = kit.instanced(rodOf(g), chromatin, total);
      mesh.name = `linkage-rod-${g}`;
      mesh.castShadow = kit.shadows;
      mesh.count = 0;
      rods.set(g, mesh);
    }
    return { mesh, i: mesh.count++ };
  });

  const rodMeshes = [...rods.values()];

  // ── Bands of the two genes: dark for B and V, light for b and v (the same in both themes) ───
  const bands = kit.instanced(
    kit.shared('linkage-band', () => new THREE.CylinderGeometry(1, 1, 1, 20)),
    kit.solid(NEUTRAL, { roughness: 0.4 }),
    2 * (before.length + carried.length),
  );
  bands.name = 'linkage-band';
  const allele = (dominant: boolean) =>
    color.set(tok(dominant ? '--place-ink' : '--place-paint-white'));
  before.forEach((_, k) => {
    // The upper locus stays with its chromatid; the lower one is painted at the crossover.
    bands.setColorAt(2 * k, allele(k < 2));
  });
  carried.forEach((g, i) => {
    bands.setColorAt(8 + 2 * i, allele(g[0] === 'B'));
    bands.setColorAt(9 + 2 * i, allele(g[1] === 'V'));
  });

  // ── Small cells: the four gametes, then the tester's ────────────────────────────────────
  const small = cellShells(kit, carried.length);

  // ── The crossover: a ring in front of the chromatids, and its name beside them ───────────
  let ring: THREE.Mesh | null = null;
  let ringName: THREE.Object3D | null = null;
  if (crossover) {
    ring = kit.mesh(
      kit.shared('linkage-chiasma', () => new THREE.TorusGeometry(0.62, 0.045, 10, 40)),
      kit.solid(tok('--text'), { roughness: 0.4 }),
    );
    ring.name = 'linkage-crossover';
    ring.position.set(cx, cy + CROSS_Y, cz + 0.75);
    ringName = kit.label(texts.crossover, [cx + 3.15, cy + CROSS_Y, cz + 0.3], 'plain');
  }

  // ── Columns: as tall as the share, the lower half coloured by V/v, the upper by B/b ────────
  const cols = columns(f);
  const feet = grounded(
    kit.instanced(
      kit.geometry(slabGeometry(COLUMN_W + 0.36, COLUMN_W + 0.36, PLINTH, 0.18)),
      kit.solid(tok('--place-ink'), { roughness: 0.4 }),
      cols.length,
    ),
  );
  const halves = grounded(
    kit.instanced(
      kit.geometry(slabGeometry(COLUMN_W, COLUMN_W, 1, 0.14)),
      kit.solid(NEUTRAL, { roughness: 0.38, clearcoat: 0.3 }),
      2 * cols.length,
    ),
  );
  halves.name = 'linkage-columns';
  cols.forEach((c, i) => {
    const og = gameteOrigin(c.gamete);
    put(feet, i, [c.x, 0, 0], 1);
    halves.setColorAt(2 * i, color.set(origin[og.bottom]));
    halves.setColorAt(2 * i + 1, color.set(origin[og.top]));
  });

  // ── Flies: the two parents, then the class each column counts ─────────────────────────────
  const look = (sex: FlySex, grey: boolean, long: boolean): FlyLook => ({
    sex,
    wings: long ? 'long' : 'vestigial',
    body: tok(grey ? '--place-fly' : '--place-fly-black'),
    eyes: tok('--place-paint'),
  });
  const [f1, tester] =
    o.parent === 'male' ? (['male', 'female'] as const) : (['female', 'male'] as const);
  const swarm = flies(kit, [
    look(f1, true, true),
    look(tester, false, false),
    ...cols.map((c) => look('female', c.gamete[0] === 'B', c.gamete[1] === 'V')),
  ]);

  // ── Names ───────────────────────────────────────────────────────────────────────────────
  const sign = (sex: FlySex) => (sex === 'male' ? '♂' : '♀');
  kit.label(`${sign(f1)} F1 BV/bv`, [F1_AT[0], 0, F1_AT[2] + 1.6], 'strong');
  kit.label(`${sign(tester)} bv/bv`, [TESTER_AT[0], 0, TESTER_AT[2] + 1.6], 'strong');
  kit.label('×', [(F1_AT[0] + TESTER_AT[0]) / 2, 0.4, F1_AT[2]], 'strong');
  for (const [text, x, y] of [
    ['B', -2.12, LOCUS_B],
    ['V', -2.12, LOCUS_V],
    ['b', 2.12, LOCUS_B],
    ['v', 2.12, LOCUS_V],
  ] as const)
    kit.label(text, [cx + x, cy + y, cz], 'plain');
  const colNames = cols.map((c) => {
    // The gamete's name, then the offspring's once the tester's bv has joined it.
    const at: Vec3 = [under(c.x, GAMETE_Z + 1.3), 0, GAMETE_Z + 1.3];
    const name = kit.label(c.gamete, at, 'strong');
    const pair = kit.label(`${c.gamete}/bv`, at, 'strong');
    // "thân xám, cánh dài" on two lines ("vestigial wings" is broken too): never wider than the
    // space between two columns. The chip hangs from its upper edge, below the gamete's name.
    const lines = texts
      .phenotype(c.gamete)
      .split(', ')
      .map((l) => (l.length > 11 ? l.replace(' ', '\n') : l));
    const kind = kit.label(
      lines.join('\n'),
      [under(c.x, GAMETE_Z + 2.1), 0, GAMETE_Z + 2.1],
      'plain',
    );
    kind.center.set(0.5, 0);
    kind.element.style.whiteSpace = 'pre';
    kind.element.style.textAlign = 'center';
    kind.element.style.lineHeight = '1.15';
    kind.element.style.padding = '1px 4px';
    const share = kit.label(texts.percent(c.share), [c.x, 0, 0], 'strong');
    // The last of the cell's gametes of this kind (none: with the last of all).
    const k = places.map((g) => g.gamete).lastIndexOf(c.gamete);
    return { name, pair, kind, share, joins: k < 0 ? places.length - 1 : k };
  });

  // ── The four steps ────────────────────────────────────────────────────────────────────────
  let now = TOTAL;
  let joined = false;
  const shown = cols.map(() => 0);
  const p: Vec3 = [0, 0, 0];
  const pose = { at: [0, 0, 0] as Vec3, yaw: 0, scale: 1, open: 0, beat: 0 };
  const standing = (i: number, x: number, y: number, z: number, yaw: number, scale: number) => {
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
  /** The recombinant chromatids (and their lower genes) as they are joined now. */
  const join = (crossed: boolean) => {
    joined = crossed;
    (crossed ? after : before).forEach((c, k) => {
      const t = tetrad[k];
      if (t) paint(t.tube, c.top, c.bottom);
      bands.setColorAt(2 * k + 1, allele(c.bottom === 'maternal'));
    });
    if (bands.instanceColor) bands.instanceColor.needsUpdate = true;
  };
  /** A small rod with its two bands: rod i at `at`, its size (0 = not there). */
  const rod = (i: number, x: number, y: number, z: number, size: number) => {
    const r = rodAt[i];
    if (!r) return;
    p[0] = x;
    p[1] = y;
    p[2] = z;
    put(r.mesh, r.i, p, size);
    for (let j = 0; j < 2; j++) {
      const locus = onRod(j === 0 ? LOCUS_B : LOCUS_V);
      p[0] = x + rodBend(locus) * size;
      p[1] = y + locus * size;
      put(bands, 8 + 2 * i + j, p, 0.166 * size, 0.13 * size);
    }
  };
  const setTime = (t: number) => {
    now = Math.min(TOTAL, Math.max(0, t));
    const crossed = hasCrossed(now, f);
    if (crossed !== joined) join(crossed);
    for (let k = 0; k < tetrad.length; k++) {
      const c = tetrad[k];
      if (!c) continue;
      for (let r = 0; r < c.tube.rings; r++) {
        chromatidAt(k, CENTROMERE - (c.tube.stations[r] ?? 0), now, f, p);
        c.centre[3 * r] = p[0];
        c.centre[3 * r + 1] = p[1];
        c.centre[3 * r + 2] = p[2];
      }
      c.tube.write(c.centre, c.radii);
      for (let j = 0; j < 2; j++) {
        chromatidAt(k, j === 0 ? LOCUS_B : LOCUS_V, now, f, p);
        p[0] += cx;
        p[1] += cy;
        p[2] += cz;
        put(bands, 2 * k + j, p, CHROMATID_R * 1.1, 0.24);
      }
    }
    if (ring) {
      const b = bending(now, f);
      ring.visible = b > 0.5;
      const d = (now - SWITCH) / 0.3;
      ring.scale.setScalar(1 + 0.45 * Math.exp(-d * d));
      // The gametes pass where its name stands.
      const passing = leaving(now, 0) > 0 && leaving(now, places.length - 1) < 1;
      if (ringName) ringName.visible = ring.visible && !passing;
    }

    for (let k = 0; k < places.length; k++) {
      const place = places[k];
      if (!place) continue;
      const u = leaving(now, k);
      const v = meeting(now, k);
      const [gx, gy, gz] = place.at;
      // Out of the cell in an arc over the desk; two chromosomes side by side after fertilisation.
      const x0 = cx + (before[k]?.x ?? 0);
      const lift = 6 * u * (1 - u);
      const x = x0 + (gx - 0.23 * v - x0) * u;
      const y = cy + (gy - cy) * u + 0.35 * lift;
      const z = cz + (gz - cz) * u + 0.5 * lift;
      const size = u > 0 ? 1.7 - 0.7 * u : NONE;
      rod(k, x, y, z, size);
      // Its cell closes around it while it is still in the big one.
      small.put(k, x + 0.23 * v, y, z, u > 0 ? GAMETE_R * size * Math.min(1, 8 * u) : NONE);
      const tx = TESTER_AT[0] + (gx + 0.23 - TESTER_AT[0]) * v;
      const ty = 0.7 + (gy - 0.7) * v + 5 * v * (1 - v);
      const tz = TESTER_AT[2] + (gz - TESTER_AT[2]) * v;
      rod(4 + k, tx, ty, tz, v > 0 ? 1 : NONE);
      small.put(4 + k, tx, ty, tz, v > 0 && v < 0.97 ? 0.9 * GAMETE_R : NONE);
    }
    small.done();
    for (const m of rodMeshes) m.instanceMatrix.needsUpdate = true;
    bands.instanceMatrix.needsUpdate = true;

    const up = rising(now);
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const names = colNames[i];
      if (!c || !names) continue;
      const h = c.height * up;
      shown[i] = h;
      p[0] = c.x;
      p[2] = 0;
      const half = Math.max(NONE, h / 2);
      const wide = h > 0 ? 1 : NONE;
      p[1] = PLINTH;
      put(halves, 2 * i, p, wide, half);
      p[1] = PLINTH + half;
      put(halves, 2 * i + 1, p, wide, half);
      // No fly for a class that never appears, and no name before its 0 % is shown.
      const fly = c.share > 0 ? hatching(now, i) : 0;
      standing(2 + i, c.x, PLINTH + h, 0, -0.55, FLY_SIZE * fly);
      names.share.position.y = PLINTH + h + 0.7 + 0.8 * fly;
      // The number is the full column's: not said of one that is still rising.
      names.share.visible = up >= 1;
      names.kind.visible = hatching(now, i) > 0.5;
      names.pair.visible = meeting(now, names.joins) > 0.5;
      names.name.visible = !names.pair.visible && (c.share > 0 || names.share.visible);
    }
    halves.instanceMatrix.needsUpdate = true;
    standing(0, F1_AT[0], 0, F1_AT[2], -0.45, 1.25);
    standing(1, TESTER_AT[0], 0, TESTER_AT[2], Math.PI + 0.45, 1.25);
    swarm.done();
  };
  join(false);
  setTime(TOTAL);

  // The tallest column (complete linkage: one half) with its fly and share: the view never moves
  // when the share changes.
  const top = PLINTH + COLUMN_MAX / 2 + 2;
  const points: Vec3[] = [
    [middle - CELL.r, cy, cz],
    [middle, cy + CELL.r, cz],
    [COLUMN_X.BV, top, 0],
    [COLUMN_X.bV, top, 0],
    [COLUMN_X.bV + 0.4, 0, GAMETE_Z + 3.4],
    [F1_AT[0] - 1.3, 0, F1_AT[2] + 1.8],
  ];
  return {
    kit,
    bounds: {
      center: [0.3, 2.6, 0],
      radius: 9,
      points,
      // The phenotypes hang below the last point, on two rows when neighbours do not fit side by
      // side: as high as the text size of the page.
      get labelInsets() {
        return { bottom: 54 * (Number(tok('--font-scale')) || 1) };
      },
    },
    setTime,
    state: () => ({
      crossover,
      heights: cols.map((c) => c.height),
      shown: [...shown],
      crossed: joined,
    }),
  };
}
