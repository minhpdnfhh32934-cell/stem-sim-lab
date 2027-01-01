/**
 * The 3D pictures of "Từ tế bào đến DNA", one scene per level (only the level on screen exists:
 * a new level is a new scene, and the old one is freed). Each level is laid out in its own unit,
 * `levelInfo().unitNm` (the picture is about 10 units wide), from the sizes of `levels.ts`, so
 * the key size of each level and its scale bar are to scale; everything else is illustration
 * (captions in `card.ts`). Reuses the biology kit's shells, proteins, cut-open bodies and the DNA
 * helix recipe of "DNA → mRNA → Protein"; the cell is the cut-open one of "Tế bào nhân sơ và nhân
 * thực". Static: nothing moves, nothing is allocated per frame.
 */
import * as THREE from 'three';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { RADIUS, RISE, TWIST } from '../../central/dogma3d/bdna';
import {
  Writer,
  baseWidth,
  helixShapes,
  readDogmaPalette,
  rungs,
  strandMesh,
} from '../../central/dogma3d/helix';
import type { Bio3DScene, Callout, SceneFrame, SceneKit, Vec3 } from '../../view3d/kit';
import { structureColor } from '../../view3d/palette';
import { coat, tint } from '../../view3d/primitives/coat';
import {
  Patches,
  cutShell,
  dishAt,
  dishSurface,
  seenOverWall,
  type Rim,
  type Body,
  type Dish,
} from '../../view3d/primitives/cutaway';
import { tubeSet } from '../../view3d/primitives/organelles';
import { annotation, membrane, proteinGeometry } from '../../view3d/recipes';
import { SCREEN_UP, clearestSpot, onScreen } from '../../view3d/sideAnchors';
import { OUT, world, zoomCell } from '../cell3d/layout';
import { bowlOutline, nameAnchors, nameRoom } from '../cell3d/names';
import { cutFrame, drawCellModel } from '../cell3d/scene';
import {
  COMPLEMENT,
  CORE_RADIUS_NM,
  DRAWN,
  HELIX_LENGTH_NM,
  HELIX_NAMED,
  LEVEL_PARTS,
  SIZE,
  WRAP_PITCH_NM,
  WRAP_RADIUS_NM,
  baseAt,
  levelInfo,
  zoomSpot,
  type LevelInfo,
  type ZoomLevel,
  type ZoomPart,
} from './levels';

export interface ZoomSceneOptions {
  level: number;
  /** The scale bar's text ("5 µm", localized). */
  barText: string;
  /** Part names to write ("Hiện tên"), or null: none. */
  names: Readonly<Partial<Record<ZoomPart, string>>> | null;
}

/** The framing that zooms into level `index`'s spot (unique per level, see `ZoomView`). */
export const zoomFrame = (index: number): string => `zoom-${String(index)}`;

/** A small seeded generator (positions of illustrative parts never change between builds). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The colour role of proteins that hold DNA (scaffold, histones). */
const PROTEIN = '--chart-5';

const token = (kit: SceneKit) => (name: string) => kit.color(name);

/** How far over the cut a part is seen before it is named: not on a line along the very edge. */
const OVER_CUT = 0.05;

/** What a level's builder hands back. */
interface Built {
  /** Points around the subject: what the camera frames, and what names and ruler stand clear of. */
  outline: Vec3[];
  /** Where the names point. */
  anchors: Partial<Record<ZoomPart, Vec3>>;
  /** A ball cut open through its middle: the two sides of its wall, and the wall's own name. */
  cut?: { rims: readonly Rim[]; wall: ZoomPart };
}

/** The corners of a box around the origin. */
const corners = (hx: number, hy: number, hz: number): Vec3[] =>
  [-hx, hx].flatMap((x) => [-hy, hy].flatMap((y) => [-hz, hz].map((z): Vec3 => [x, y, z])));

/** How far under the subject the ruler lies and, under it, its text (scene units). */
const BAR_GAP = 0.8;
const BAR_LABEL = 0.9;
/** At least this far under what is seen of the subject: near things look larger. */
const BAR_CLEAR = 0.3;

/**
 * A ruler exactly `barNm` long (to scale), with end ticks and its text (a page label), under the
 * subject from wherever that is seen: level on the screen and as far away as the subject's middle
 * (the origin), so that it can be laid against the picture. Returns its corners, text included,
 * and what moves all of it to where the camera is now.
 */
function scaleBar(kit: SceneKit, info: LevelInfo, outline: readonly Vec3[], text: string) {
  const half = info.barNm / info.unitNm / 2;
  const r = 0.035;
  const bar = new THREE.Group();
  kit.scene.add(bar);
  const rod = (x: number, length: number, turn: number) => {
    const mesh = kit.mesh(kit.cylinder(8), annotation(kit), bar);
    mesh.scale.set(r, length, r);
    mesh.rotation.z = turn;
    mesh.position.x = x;
  };
  rod(0, 2 * half, -Math.PI / 2);
  for (const x of [-half, half]) rod(x, 0.3, 0);
  // Not in the group: the kit takes a label off the page only when it leaves the scene itself.
  const label = kit.label(text, [0, 0, 0], 'strong');
  // The label is about 0.7 units high and centred on its point: clear of the bar.
  const ends = [-half, half].flatMap((x) =>
    [0.15, -BAR_LABEL - 0.35].map((y) => ({ x, y, at: [0, 0, 0] as Vec3 })),
  );
  const v = new THREE.Vector3();
  const follow = (camera: THREE.Camera) => {
    const seen = camera.matrixWorldInverse;
    const { x, z: middle } = v.set(0, 0, 0).applyMatrix4(seen);
    let y = Infinity;
    for (const p of outline) {
      v.fromArray(p).applyMatrix4(seen);
      // A point nearer than half way fills more than the picture: no matter where it is seen.
      const lower = (v.y * middle) / Math.min(v.z, middle / 2);
      y = Math.min(y, v.y - BAR_GAP, lower - BAR_CLEAR);
    }
    bar.position.set(x, y, middle).applyMatrix4(camera.matrixWorld);
    bar.quaternion.setFromRotationMatrix(camera.matrixWorld);
    bar.updateMatrixWorld();
    bar.localToWorld(label.position.set(0, -BAR_LABEL, 0));
    for (const e of ends) bar.localToWorld(v.set(e.x, e.y, 0)).toArray(e.at);
  };
  return { corners: ends.map((e) => e.at), follow };
}

/** The ring around the spot the next level enlarges (the one highlight of the picture). */
function spotRing(kit: SceneKit, center: Vec3, radius: number): void {
  const geo = kit.geometry(new THREE.TorusGeometry(1, 0.035, 8, 64));
  // A plain line, not the kit's glow: its bloom would lift the whole light picture into a haze.
  // Always in front: it says where the zoom goes, also when the spot is inside something.
  const mat = kit.own(
    new THREE.MeshBasicMaterial({
      color: kit.color('--m3d-highlight'),
      toneMapped: false,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  const ring = kit.mesh(geo, mat);
  ring.renderOrder = 10;
  ring.position.set(...center);
  ring.scale.setScalar(radius);
  ring.lookAt(
    center[0] + DEFAULT_VIEW[0],
    center[1] + DEFAULT_VIEW[1],
    center[2] + DEFAULT_VIEW[2],
  );
}

// ── Level 1: the cell ─────────────────────────────────────────────────────────────────────────

/** The anchors that exist, under their names on this level. */
const known = (o: Partial<Record<ZoomPart, Vec3 | undefined>>): Built['anchors'] =>
  Object.fromEntries(Object.entries(o).filter(([, at]) => at));

/**
 * The cut-open animal cell of "Tế bào nhân sơ và nhân thực" with its nucleus in the middle, cell
 * and nucleus to scale (the other organelles are illustration).
 */
function buildCell(kit: SceneKit, u: number): Built {
  const l = zoomCell(SIZE.nucleusNm / DRAWN.cellNm);
  // The layout's cell is as wide as the level's field (10 units; test).
  if (Math.abs(DRAWN.cellNm / 2 / u - l.body.half[0]) > 1e-9) throw new Error('cell size');
  drawCellModel(kit, l);
  const at = nameAnchors(l, ['nucleus', 'mitochondrion']);
  return {
    outline: bowlOutline(l.body),
    anchors: known({ membrane: at.membrane, nucleus: at.nucleus, mitochondrion: at.mitochondrion }),
    cut: {
      rims: l.layers.flatMap(({ grow, thick, cut }): Rim[] => [
        [l.body.half[0] + grow - thick, cut + OVER_CUT],
        [l.body.half[0] + grow, cut + OVER_CUT],
      ]),
      wall: 'membrane',
    },
  };
}

// ── Level 2: the nucleus ──────────────────────────────────────────────────────────────────────

/** A pore through the double envelope: a ring on each side and a dark way between (along z). */
function poreThrough(sides: number, half: number): THREE.BufferGeometry {
  const p = new Patches().add(
    new THREE.CylinderGeometry(0.68, 0.68, 2 * half, sides).rotateX(Math.PI / 2),
    0.3,
  );
  for (const z of [-half, half])
    p.add(new THREE.TorusGeometry(0.8, 0.28, 6, sides).translate(0, 0, z));
  return p.build();
}

function buildNucleus(kit: SceneKit, u: number): Built {
  const R = SIZE.nucleusNm / 2 / u;
  const body: Body = { shape: 'sphere', half: [R, R, R] };
  const wall = 0.3;
  const dish: Dish = { lip: 1.3, depth: 1.3 };
  const cols = kit.tier === 'high' ? 128 : 88;
  // Everything here is laid out in the open nucleus's own axes: x right, y up, z out of the cut.
  const g = cutFrame(kit);
  const skin = coat(kit, tint(kit, '--chart-1', 0.3, 0.75), {
    shaded: true,
    relief: { frequency: 2.2, height: 0.03 },
  });
  const envelope = cutShell(body, {
    outer: 0,
    inner: -wall,
    cut: 0,
    lip: dish.lip + 0.3,
    cols,
    rows: Math.round(cols / 8),
    bilayer: true,
  });
  kit.mesh(kit.geometry(envelope), skin, g).name = 'envelope';

  // Chromatin: long threads winding through the whole nucleus (illustration: number, path,
  // thickness); the first two pass the spot that the next level enlarges.
  const rand = seeded(11);
  const paths: Vec3[][] = [
    [
      [-1.6, -2.6, -1.9],
      [-0.7, -2.1, -1.2],
      [0.1, -1.6, -0.75],
      [0.75, -1.05, -0.5],
      [1.15, -0.75, -0.45],
      [1.6, -0.4, -0.55],
      [2.2, 0.2, -0.9],
      [2.4, 1.0, -1.2],
      [1.9, 1.7, -1.4],
      [1.1, 2.0, -1.1],
      [0.3, 1.8, -1.0],
    ],
    [
      [2.7, -2.3, -1.6],
      [2.1, -1.9, -1.0],
      [1.6, -1.3, -0.7],
      [1.2, -0.95, -0.75],
      [0.95, -0.35, -0.7],
      [1.15, 0.35, -0.95],
      [0.7, 1.0, -1.3],
      [-0.1, 0.9, -1.5],
      [-0.4, 0.1, -1.3],
      [-1.1, -0.4, -1.0],
      [-1.9, -0.5, -1.2],
    ],
  ];
  const nucleolusAt: Vec3 = [-1.75, 1.35, -1.15];
  const rNucleolus = 1.15;
  const c = new THREE.Vector3();
  const way = new THREE.Vector3();
  const turn = new THREE.Vector3();
  const more = 11;
  for (let k = 0; k < more; k++) {
    const a = ((k + 0.4) / more) * Math.PI * 2;
    const far = 1.6 + 1.5 * ((k * 0.618) % 1);
    c.set(far * Math.cos(a), far * Math.sin(a), -1.1);
    way.set(-Math.sin(a), Math.cos(a), 0.3);
    const path: Vec3[] = [];
    for (let i = 0; i < 18; i++) {
      path.push([c.x, c.y, c.z]);
      // Winding on with a slowly turning direction, back to the middle at the wall.
      way.add(turn.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.25));
      way.addScaledVector(c, c.x * c.x + c.y * c.y > 9 ? -0.35 : -0.02);
      // Around the nucleolus, not through it.
      turn.set(c.x - nucleolusAt[0], c.y - nucleolusAt[1], c.z - nucleolusAt[2]);
      if (turn.length() < rNucleolus + 0.7) way.add(turn.setLength(1.2));
      c.addScaledVector(way.normalize(), 0.55);
      // Lifted off the floor, and never over the cut.
      const floor = dishAt(body, dish, c.x, c.y) + 0.45;
      if (c.z < floor) way.z = Math.abs(way.z);
      c.z = Math.min(-0.35, Math.max(floor, c.z));
      const wide = Math.hypot(c.x, c.y);
      if (wide > R - 1.15) c.multiplyScalar((R - 1.15) / wide);
    }
    paths.push(path);
  }
  const thick = 0.095;
  const threads = tubeSet(paths, thick, {
    radial: kit.tier === 'high' ? 9 : 6,
    perPoint: 4,
    caps: true,
    // Deeper threads lie in the shade; neighbours differ a little.
    shade: (_x, _y, z, k) => (0.62 + 0.38 * smooth((z + 2.3) / 1.7)) * (k % 3 === 1 ? 0.86 : 1),
  });
  const chromatin = coat(kit, tint(kit, '--chart-1', 0.05, 0.9), { shaded: true });
  kit.mesh(kit.geometry(threads), chromatin, g).name = 'chromatin';

  const nucleolus = kit.mesh(
    kit.sphere(2),
    coat(kit, tint(kit, '--m3d-nucleolus', 0.08, 0.95), { relief: { frequency: 5, height: 0.05 } }),
    g,
  );
  nucleolus.scale.setScalar(rNucleolus);
  nucleolus.position.set(...nucleolusAt);

  // The nucleoplasm, with soft shadows under the nucleolus and the threads.
  const feet = [
    { at: nucleolusAt, r: rNucleolus },
    ...paths.flat().map((at) => ({ at, r: thick })),
  ];
  const floor = dishSurface(body, dish, {
    rows: Math.round(cols / 3),
    cols,
    rim: -wall / 2,
    shade: ([x, y, z]) => {
      let light = 1;
      for (const { at, r } of feet) {
        const reach = 0.3 + 0.5 * r;
        const dx = x - at[0] + 0.25 * r;
        const dy = y - at[1] + 0.3 * r;
        const d2 = dx * dx + dy * dy;
        // Most threads are out of reach of this spot: told without a root (a million pairs).
        if (d2 >= (reach + 0.9 * r) ** 2) continue;
        const d = Math.sqrt(d2) - 0.9 * r;
        light *= 1 - (0.3 * Math.min(1, 1 - d / reach) ** 2) / (1 + 2 * Math.max(0, at[2] - r - z));
      }
      return Math.max(0.55, light);
    },
  });
  const plasm = coat(kit, tint(kit, '--chart-1', 0.7, 0.95), {
    shaded: true,
    roughness: 0.75,
    relief: { frequency: 2.4, height: 0.04 },
  });
  kit.mesh(kit.geometry(floor), plasm, g);

  // Pores: a ring of them seen from inside, over the nucleoplasm, and the rest outside
  // (illustration: number and size).
  const ring = 18;
  const pores = Array.from({ length: ring }, (_, i) => {
    const a = ((i + 0.5) / ring) * Math.PI * 2;
    return polarAt(a, -0.13 + 0.035 * Math.sin(i * 2.4));
  });
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 38; i++) pores.push(polarAt(golden * i, -0.41 - (0.57 * (i + 0.5)) / 38));
  const mesh = kit.instanced(
    kit.geometry(poreThrough(kit.tier === 'high' ? 18 : 11, (wall / 2 + 0.03) / 0.25)),
    coat(kit, tint(kit, '--chart-1', 0.12, 0.8), { shaded: true }),
    pores.length,
    g,
  );
  mesh.name = 'pore';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const z = new THREE.Vector3(0, 0, 1);
  const p = new THREE.Vector3();
  const size = new THREE.Vector3().setScalar(0.25);
  pores.forEach((d, i) => {
    q.setFromUnitVectors(z, p.set(...d));
    mesh.setMatrixAt(i, m.compose(p.multiplyScalar(R - wall / 2), q, size));
  });
  mesh.instanceMatrix.needsUpdate = true;

  // Names: a pore on the far wall, seen from inside; a thread that nothing covers.
  const inside = pores
    .slice(0, ring)
    .filter((d) => d[1] > 0.3)
    .map((d) => world([d[0] * (R - wall), d[1] * (R - wall), d[2] * (R - wall)]));
  const ball = { at: world(nucleolusAt), r: rNucleolus };
  const poreAt = clearestSpot(inside, [ball]);
  const chromatinAt = clearestSpot(
    paths.flat().map((at) => world(at)),
    [ball, ...inside.map((at) => ({ at, r: 0.3 }))],
  );
  return {
    outline: bowlOutline(body),
    anchors: known({
      envelope: world([0.72 * (R - wall / 2), 0.694 * (R - wall / 2), 0]),
      nucleolus: ball.at,
      pore: poreAt ?? undefined,
      chromatin: chromatinAt ?? undefined,
    }),
    cut: {
      rims: [
        [R - wall, OVER_CUT],
        [R, OVER_CUT],
      ],
      wall: 'envelope',
    },
  };
}

/** 0 … 1 with soft ends. */
function smooth(t: number): number {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/** The unit direction at `a` around z and height z. */
const polarAt = (a: number, z: number): Vec3 => {
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
};

// ── Level 3: the metaphase chromosome ─────────────────────────────────────────────────────────

const SPLAY = DRAWN.splay;

/** Width of a chromatid at s from the centromere, as a share of its arms' (its constriction). */
const waist = (s: number) => 1 - 0.36 * Math.exp(-((s / 0.5) ** 2));
/** Middle line of a sister at s: the two touch at the centromere and part towards the tips. */
const apart = (s: number, radius: number) =>
  radius * 0.93 * waist(s) + Math.sqrt(s * s + 0.04) * SPLAY;

/**
 * One chromatid: a round-ended rod exactly as wide as the printed size over its lumps, narrower at
 * the centromere. The lumps are packed loops seen from outside (the next level shows one ring of
 * them); their number and size are illustration.
 */
function chromatidGeometry(
  side: -1 | 1,
  armA: number,
  armB: number,
  radius: number,
  high: boolean,
): THREE.BufferGeometry {
  /** Along the rod: place, radius, and the outward direction (across, along). */
  const line: [s: number, r: number, across: number, along: number][] = [];
  const caps = high ? 14 : 9;
  const body = high ? 130 : 80;
  const [from, to] = [-(armA - radius), armB - radius];
  for (let i = 0; i < caps; i++) {
    const a = (Math.PI / 2) * (1 - i / caps);
    line.push([from - radius * Math.sin(a), radius * Math.cos(a), Math.cos(a), -Math.sin(a)]);
  }
  for (let i = 0; i <= body; i++) {
    const s = from + ((to - from) * i) / body;
    line.push([s, radius * waist(s), 1, 0]);
  }
  for (let i = 1; i <= caps; i++) {
    const a = (Math.PI / 2) * (i / caps);
    line.push([to + radius * Math.sin(a), radius * Math.cos(a), Math.cos(a), Math.sin(a)]);
  }
  // Lumps spread evenly over the surface, a little out of line (the same on every build).
  const rand = seeded(side + 5);
  const lumps: Vec3[] = [];
  const room = 0.15;
  let turn = 0;
  let filled = 0;
  line.forEach(([s, r, across], i) => {
    const [s0, r0] = line[i - 1] ?? [s, r];
    filled += (Math.PI * (r + r0) * Math.hypot(s - s0, r - r0)) / room;
    for (; filled >= 1; filled--) {
      turn += Math.PI * (3 - Math.sqrt(5)) + 0.7 * (rand() - 0.5);
      lumps.push([r * Math.cos(turn), s + 0.3 * (rand() - 0.5) * across, r * Math.sin(turn)]);
    }
  });
  const size = 0.33;
  const deep = 0.17;
  const cols = high ? 96 : 60;
  /** The lumps in reach of each ring of points. */
  const close = line.map(([s]) => lumps.filter((lump) => Math.abs(lump[1] - s) < size));
  return new Patches()
    .grid(
      line.length - 1,
      cols,
      (i, j) => {
        const [s, r, across, along] = line[i] ?? [0, 0, 1, 0];
        const phi = (j / cols) * 2 * Math.PI;
        const [c, d] = [Math.cos(phi), Math.sin(phi)];
        let near = Infinity;
        for (const [x, y, z] of close[i] ?? [])
          near = Math.min(near, (x - r * c) ** 2 + (y - s) ** 2 + (z - r * d) ** 2);
        // 1 on top of a lump … 0 in the groove between two.
        const top = Math.sqrt(Math.max(0, 1 - near / (size * size)));
        const under = deep * (1 - top);
        const wide = r - under * across;
        // Darker in the grooves, where the sisters touch and at the centromere.
        const facing = Math.max(0, -side * c);
        const shade =
          (0.6 + 0.4 * top) *
          (1 - (0.45 * facing * facing) / (1 + (s / 1.4) ** 2)) *
          (1 - 0.16 * Math.exp(-((s / 0.5) ** 2)));
        return [side * apart(s, radius) + wide * c, s - under * along, wide * d, shade];
      },
      { wrap: true, flip: true },
    )
    .build();
}

function buildChromosome(kit: SceneKit, u: number): Built {
  const armA = DRAWN.armNm[0] / u;
  const armB = DRAWN.armNm[1] / u;
  const radius = SIZE.chromatidNm / 2 / u;
  const mat = coat(kit, tint(kit, '--chart-1', 0.08, 0.9), { shaded: true, roughness: 0.5 });
  for (const side of [-1, 1] as const)
    kit.mesh(kit.geometry(chromatidGeometry(side, armA, armB, radius, kit.tier === 'high')), mat);
  const ends = [-armA, armB].flatMap((y) => {
    const x = radius * 1.92 + Math.abs(y) * SPLAY;
    return corners(x, 0, radius).map((c): Vec3 => [c[0], y, c[2]]);
  });
  return {
    outline: ends,
    // On one of the sisters; and the narrow place where the two are joined.
    anchors: {
      chromatid: [-apart(armB * 0.7, radius), armB * 0.7, radius],
      centromere: [0, 0, radius * 0.3],
    },
  };
}

// ── Level 4: loops of the 10 nm fibre on the scaffold ─────────────────────────────────────────

function buildFibre(kit: SceneKit, u: number): Built {
  const R = SIZE.chromatidNm / 2 / u;
  const r = SIZE.fibreNm / 2 / u;
  const core = 0.3;
  const ringGap = 2.2;
  const paths: Vec3[][] = [];
  const n = DRAWN.loopsPerRing;
  for (let k = 0; k < DRAWN.loopRings; k++) {
    const y0 = (k - (DRAWN.loopRings - 1) / 2) * ringGap;
    for (let j = 0; j < n; j++) {
      const phi = ((j + (k % 2) * 0.5) / n) * Math.PI * 2;
      const path: Vec3[] = [];
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        // Out along one side of the petal and back along the other (a loop from the scaffold).
        const reach = core + (R - core - r) * Math.sin(Math.PI * t);
        const a = phi + 0.11 * Math.sin(2 * Math.PI * t);
        path.push([
          Math.cos(a) * reach,
          y0 + 0.35 * Math.sin(2 * Math.PI * t + j),
          Math.sin(a) * reach,
        ]);
      }
      paths.push(path);
    }
  }
  // Darker towards the scaffold and on the far side: the depth of the brush reads.
  const loops = tubeSet(paths, r, {
    radial: kit.tier === 'high' ? 8 : 6,
    perPoint: 4,
    shade: (x, _y, z) =>
      0.5 + 0.5 * smooth(Math.hypot(x, z) / (0.75 * R)) * (0.8 + 0.2 * smooth((z / R + 1) / 1.4)),
  });
  kit.mesh(
    kit.geometry(loops),
    coat(kit, tint(kit, '--chart-1', 0.08, 0.9), { shaded: true, roughness: 0.45 }),
  );
  const height = (DRAWN.loopRings - 1) * ringGap + 1.6;
  const scaffold = kit.mesh(
    kit.cylinder(),
    coat(kit, tint(kit, PROTEIN, 0.18, 0.75), { relief: { frequency: 6, height: 0.05 } }),
  );
  scaffold.scale.set(core, height, core);
  // The chromatid's width (700 nm): a faint see-through cylinder around the loops.
  const outline = membrane(kit, kit.cylinder(56, true), {
    radius: R,
    opacity: 0.12,
    color: structureColor(token(kit), 'nucleus'),
  });
  outline.scale.set(R, height, R);
  const axis = Array.from({ length: 9 }, (_, i): Vec3 => [0, (i / 8 - 0.5) * height, 0]);
  const fibreAt = clearestSpot(
    paths.flat(),
    axis.map((at) => ({ at, r: core })),
  );
  return {
    outline: [-height / 2, height / 2].flatMap((y) =>
      Array.from({ length: 16 }, (_, i): Vec3 => {
        const a = (i / 8) * Math.PI;
        return [R * Math.cos(a), y, R * Math.sin(a)];
      }),
    ),
    // The scaffold is bare above the topmost loops.
    anchors: { ...(fibreAt ? { fibre: fibreAt } : {}), scaffold: [0, height / 2 - 0.3, 0] },
  };
}

// ── Level 5: nucleosomes ──────────────────────────────────────────────────────────────────────

/**
 * One strand of the double helix wound around `path` (scene units): half the DNA's width in all
 * from the axis, one turn per pitch, starting at `phase`. The groove side is darker.
 */
function strandAlong(
  path: readonly Vec3[],
  phase: number,
  u: number,
  sides: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    path.map((q) => new THREE.Vector3(...q)),
    false,
    'centripetal',
  );
  curve.arcLengthDivisions = 1200;
  const thick = (SIZE.dnaNm / 2 / u) * 0.46;
  const off = SIZE.dnaNm / 2 / u - thick;
  const turns = (curve.getLength() * u) / SIZE.pitchNm;
  const steps = Math.round(turns * 11);
  const { tangents, normals, binormals } = curve.computeFrenetFrames(steps);
  const axis = new THREE.Vector3();
  const middle = (i: number, out: THREE.Vector3) => {
    const [t, n, b] = [tangents[i], normals[i], binormals[i]];
    curve.getPointAt(Math.min(1, Math.max(0, i / steps)), axis);
    // Right-handed around the way it runs, like B-DNA.
    const a = phase + (i / steps) * turns * 2 * Math.PI;
    return t && n && b
      ? out
          .copy(axis)
          .addScaledVector(n, off * Math.cos(a))
          .addScaledVector(b, off * Math.sin(a))
      : out.copy(axis);
  };
  const c = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const outward = new THREE.Vector3();
  const side = new THREE.Vector3();
  return new Patches()
    .grid(
      steps,
      sides,
      (i, j) => {
        middle(i, c);
        outward.copy(c).sub(axis).normalize();
        if (i < steps) middle(i + 1, ahead).sub(c);
        else
          middle(i - 1, ahead)
            .sub(c)
            .negate();
        side.crossVectors(ahead.normalize(), outward).normalize();
        const a = (j / sides) * 2 * Math.PI;
        const [up, across] = [thick * Math.cos(a), thick * Math.sin(a)];
        return [
          c.x + up * outward.x + across * side.x,
          c.y + up * outward.y + across * side.y,
          c.z + up * outward.z + across * side.z,
          0.8 + 0.2 * Math.cos(a),
        ];
      },
      { wrap: true, flip: true },
    )
    .build();
}

function buildNucleosomes(kit: SceneKit, u: number): Built {
  const step = SIZE.fibreNm + DRAWN.linkerNm;
  const nn = DRAWN.nucleosomes;
  const turns = DRAWN.wrapTurns;
  const height = turns * WRAP_PITCH_NM;
  const centres = Array.from({ length: nn }, (_, k) => (k - (nn - 1) / 2) * step);
  // Histone core: eight lumps in two layers (illustration: where each sits).
  const blob = proteinGeometry(kit, 5);
  const hist = kit.instanced(
    blob,
    coat(kit, '#ffffff', { relief: { frequency: 5, height: 0.05 } }),
    nn * SIZE.histones,
  );
  // Two tones by turns, so the lumps read apart (illustration: not which histone is which).
  const tones = [tint(kit, PROTEIN, 0.12, 0.8), tint(kit, PROTEIN, 0.4, 0.8)].map(
    (c) => new THREE.Color(c),
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const lump = (CORE_RADIUS_NM * 0.62) / u;
  let id = 0;
  for (const cx of centres)
    for (let h = 0; h < SIZE.histones; h++) {
      const layer = h < SIZE.histones / 2 ? -1 : 1;
      const a =
        ((h % (SIZE.histones / 2)) / (SIZE.histones / 2)) * Math.PI * 2 + (layer > 0 ? 0.6 : 0);
      p.set(
        (cx + Math.cos(a) * CORE_RADIUS_NM * 0.45) / u,
        (Math.sin(a) * CORE_RADIUS_NM * 0.45) / u,
        (layer * height) / 4 / u,
      );
      q.setFromEuler(e.set(h, 2 * h, 0));
      s.setScalar(lump);
      const tone = tones[(h + (layer > 0 ? 1 : 0)) % 2];
      if (tone) hist.setColorAt(id, tone);
      hist.setMatrixAt(id++, m.compose(p, q, s));
    }
  hist.instanceMatrix.needsUpdate = true;
  // DNA: one tube from the left edge, around each core (left-handed), linker to the next.
  const path: Vec3[] = [];
  const per = 16;
  const sweep = turns * Math.PI * 2;
  const half = (nn * SIZE.fibreNm + (nn - 1) * DRAWN.linkerNm) / 2;
  path.push([-half / u, (-WRAP_RADIUS_NM * 0.9) / u, -height / 2 / u]);
  for (const cx of centres) {
    const steps = Math.ceil(turns * per);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = sweep * (1 - t);
      const zz = -height / 2 + t * height;
      path.push([
        (cx + Math.cos(a) * WRAP_RADIUS_NM) / u,
        (Math.sin(a) * WRAP_RADIUS_NM) / u,
        zz / u,
      ]);
    }
  }
  path.push([half / u, 0, height / 2 / u]);
  // The double helix along that way: two strands, together as wide as DNA, with its own pitch.
  for (const [k, name] of ['--dna3d-coding', '--dna3d-template'].entries())
    kit.mesh(
      kit.geometry(strandAlong(path, k * Math.PI, u, kit.tier === 'high' ? 8 : 6)),
      coat(kit, kit.color(name), { shaded: true, roughness: 0.42 }),
    );
  const c1 = centres[1] ?? 0;
  // On the DNA itself: the top of the turn nearest the view, and half way along the linker.
  const front = height / 2 - (Math.PI / 2 / sweep) * height;
  const k = 1 + 2 * (Math.ceil(turns * per) + 1);
  const link = new THREE.CatmullRomCurve3(
    path.slice(k - 2, k + 2).map((q) => new THREE.Vector3(...q)),
    false,
    'centripetal',
  );
  const edge = SIZE.fibreNm / 2 / u;
  return {
    outline: corners(half / u, edge, (height + SIZE.dnaNm) / 2 / u),
    anchors: {
      histones: [c1 / u, 0, height / 2 / u],
      wrappedDna: [c1 / u, WRAP_RADIUS_NM / u, front / u],
      linker: link.getPoint(0.5).toArray(),
    },
  };
}

// ── Level 6: the B-DNA double helix ───────────────────────────────────────────────────────────

function buildHelix(kit: SceneKit, u: number): Built {
  const pal = readDogmaPalette(token(kit));
  // The helix recipe works in nm: one group scaled to the level's unit.
  const g = new THREE.Group();
  g.scale.setScalar(1 / u);
  kit.scene.add(g);
  const n = DRAWN.helixBp;
  const shapes = helixShapes(kit, kit.tier);
  const halves = rungs(kit, shapes, 2 * n, g);
  const axis = { y: 0, z: 0 };
  const coding = strandMesh(kit, 'coding', n, axis, g);
  const template = strandMesh(kit, 'template', n, axis, g);
  const w = new Writer();
  const back: Vec3 = [0, 0, 0];
  const tip: Vec3 = [0, 0, 0];
  const color = new THREE.Color();
  const x0 = -HELIX_LENGTH_NM / 2;
  const pose = (i: number, strand: 0 | 1, out: Vec3) => {
    const a = i * TWIST + strand * Math.PI;
    out[0] = x0 + i * RISE;
    out[1] = RADIUS * Math.cos(a);
    out[2] = RADIUS * Math.sin(a);
  };
  for (let i = 0; i < n; i++) {
    const b = baseAt(i);
    const pairs = [b, COMPLEMENT[b]] as const;
    for (const strand of [0, 1] as const) {
      pose(i, strand, back);
      tip[0] = back[0];
      tip[1] = 0;
      tip[2] = 0;
      const base = pairs[strand];
      w.half(halves, 2 * i + strand, back, tip, baseWidth(base));
      halves.setColorAt(2 * i + strand, color.set(pal.bases[base]));
      (strand === 0 ? coding : template).tube.set(i, back);
    }
  }
  halves.count = 2 * n;
  halves.instanceMatrix.needsUpdate = true;
  if (halves.instanceColor) halves.instanceColor.needsUpdate = true;
  for (const [strand, s] of [
    [0, coding],
    [1, template],
  ] as const) {
    s.tube.count = n;
    pose(-1, strand, back);
    s.tube.set(-1, back);
    pose(n, strand, back);
    s.tube.set(n, back);
    s.tube.build();
    s.tube.show(0, n - 1);
  }
  const hx = HELIX_LENGTH_NM / 2 / u;
  return {
    outline: corners(hx, RADIUS / u, RADIUS / u),
    // Pair k's coding nucleotide sits at angle k · TWIST around x; the rung's middle is on the axis.
    anchors: {
      backbone: [(x0 + HELIX_NAMED.backbone * RISE) / u, RADIUS / u, 0],
      basePair: [(x0 + HELIX_NAMED.basePair * RISE) / u, 0, 0],
    },
  };
}

const BUILDERS: Record<ZoomLevel, (kit: SceneKit, unitNm: number) => Built> = {
  cell: buildCell,
  nucleus: buildNucleus,
  chromosome: buildChromosome,
  fibre: buildFibre,
  nucleosome: buildNucleosomes,
  dna: buildHelix,
};

/** Builds the scene of one level: subject, scale bar, the next level's spot, part names. */
export function buildZoomScene(kit: SceneKit, o: ZoomSceneOptions): Bio3DScene {
  const info = levelInfo(o.level);
  const u = info.unitNm;
  const b = BUILDERS[info.id](kit, u);
  const up = (p: Vec3) => p[0] * SCREEN_UP[0] + p[1] * SCREEN_UP[1] + p[2] * SCREEN_UP[2];
  const bar = scaleBar(kit, info, b.outline, o.barText);
  // Where it is as the view opens: far enough away that nothing looks larger for being near.
  const opening = new THREE.PerspectiveCamera();
  opening.position.set(...DEFAULT_VIEW).setLength(1000);
  opening.lookAt(0, 0, 0);
  opening.updateMatrixWorld();
  bar.follow(opening);
  // Before each picture, with the camera that takes it.
  kit.scene.onBeforeRender = (_renderer, _scene, camera) => {
    bar.follow(camera);
  };
  const spot = zoomSpot(info.id);
  const frames: Record<string, SceneFrame> = {};
  if (spot) {
    const c: Vec3 = [spot.center[0] / u, spot.center[1] / u, spot.center[2] / u];
    const r = spot.radiusNm / u;
    spotRing(kit, c, r * 1.15);
    frames[zoomFrame(info.index)] = { bounds: { center: c, radius: r * 1.2 } };
  }
  // Names ("Hiện tên"): beside the picture, each with a line to its part (drawn by the page).
  const names = o.names;
  const callouts = LEVEL_PARTS[info.id].flatMap((part): Callout[] => {
    const point = b.anchors[part];
    return point && names?.[part] ? [{ id: part, point }] : [];
  });
  // The wall of a cut-open body hides what is inside from its closed side: only what is seen over
  // it keeps its name.
  const { cut } = b;
  const out = new THREE.Vector3(...OUT);
  // The scale bar and its label belong to the framed subject (its corners move with the camera).
  const points = [...b.outline, ...bar.corners];
  const ups = points.map(up);
  const center = onScreen([0, 0, 0], 0, (Math.max(...ups) + Math.min(...ups)) / 2);
  return {
    kit,
    bounds: {
      center,
      radius: Math.max(
        ...points.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2])),
      ),
      points,
      ...(names ? { labelInsets: nameRoom(names) } : {}),
    },
    frames,
    ...(names
      ? {
          callouts: (camera) =>
            cut
              ? callouts.filter(
                  (c) => c.id === cut.wall || seenOverWall(c.point, camera.position, out, cut.rims),
                )
              : callouts,
          calloutObstacles: () => ({ avoid: [b.outline, bar.corners], keep: true }),
        }
      : {}),
    state: () => ({
      level: info.id,
      barNm: info.barNm,
      unitNm: u,
      named: callouts.map((c) => c.id),
      spot: spot !== null,
      anchors: b.anchors,
    }),
  };
}
