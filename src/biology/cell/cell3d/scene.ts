/**
 * The 3D picture of "Tế bào nhân sơ và nhân thực" (#37 §15): the layout of `layout.ts` as a school's
 * cut-open cell model. Walls and membranes are half shells whose cut shows their thickness, the
 * cytoplasm is a dished body the organelles stand in, and the large organelles are cut open too
 * (`primitives/organelles.ts`). A tap picks the part in front. Transport vesicles travel, organelles
 * sway a little and the flagellum turns (`tick`): illustration, only while the view runs. Nothing is
 * allocated per frame; every geometry and material belongs to the kit (freed with it).
 */
import * as THREE from 'three';
import { VIEW_FOV } from '@/ui/three/camera';
import { deepen, mixLinear } from '@/ui/three/color';
import { DEFAULT_VIEW, addInsets, fitPoints } from '@/ui/three/frame';
import { visibleHits } from '@/ui/three/pick';
import type { Bio3DScene, SceneKit } from '../../view3d/kit';
import { coat, markPart, tint, type CoatOptions } from '../../view3d/primitives/coat';
import { Patches, cutShell, dishAt, dishSurface } from '../../view3d/primitives/cutaway';
import {
  centrioleGeometry,
  chloroGrana,
  chloroShell,
  chloroStroma,
  golgiSac,
  mitoCristae,
  mitoMatrix,
  mitoShell,
  onSkin,
  onWedgeFace,
  poreGeometry,
  tubeNet,
  tubeSet,
  wedgeFaces,
  wedgeSkin,
} from '../../view3d/primitives/organelles';
import { shell } from '../../view3d/recipes';
import type { CellKind, PartId } from '../parts';
import { balls, nameAnchors, nameOrder, nameRoom, nameSeen, outlines, standing } from './names';
import {
  OUT,
  RIGHT,
  UP,
  cellLayout,
  drawnParts,
  foldPath,
  local,
  type CellLayout,
  type Fold,
  type Item,
  type Piece,
  type Vec3,
} from './layout';

export interface CellSceneOptions {
  kind: CellKind;
  /** Part names to write ("Hiện tên"), or null: none. */
  names: Readonly<Partial<Record<PartId, string>>> | null;
}

/** Walls, membranes and the cytoplasm: what holds the organelles. */
export const CONTAINERS: ReadonlySet<PartId> = new Set([
  'membrane',
  'cytoplasm',
  'prokCytoplasm',
  'plantWall',
  'bacterialWall',
  'outerMembrane',
]);

/**
 * One colour role per part: the 2D picture's token (`../draw.ts`; test), so that a part keeps its
 * colour from 3D to 2D. Organelles keep it at full strength (telling them apart is the lesson);
 * walls, membranes, the cytoplasm and the nucleus are quieter (`QUIET`).
 */
const TOKEN: Record<PartId, string> = {
  outerMembrane: '--chart-6',
  bacterialWall: '--chart-2',
  plantWall: '--subject-biology',
  membrane: '--subject-biology',
  prokCytoplasm: '--chart-2',
  cytoplasm: '--chart-2',
  nucleoid: '--chart-1',
  plasmid: '--chart-5',
  ribosome: '--text',
  nucleus: '--chart-1',
  er: '--chart-5',
  golgi: '--chart-2',
  lysosome: '--chart-7',
  peroxysome: '--chart-6',
  vacuole: '--chart-6',
  mitochondrion: '--chart-4',
  chloroplast: '--chart-3',
  cytoskeleton: '--text-faint',
  centrosome: '--chart-3',
  flagellum: '--chart-4',
  pili: '--text-muted',
};

/** Structures: how far each goes towards the stage colour, and the strength its colour keeps. */
const QUIET: Partial<Record<PartId, readonly [number, number]>> = {
  outerMembrane: [0.15, 0.7],
  bacterialWall: [0.3, 0.5],
  plantWall: [0.05, 0.85],
  membrane: [0.32, 0.75],
  prokCytoplasm: [0.62, 0.62],
  cytoplasm: [0.62, 0.62],
  nucleus: [0.3, 0.75],
};

/** The colour of a part (the 2D picture's); structures are quieter. */
export function pieceColor(kit: SceneKit, part: PartId): string {
  const quiet = QUIET[part];
  return quiet ? tint(kit, TOKEN[part], ...quiet) : kit.color(TOKEN[part]);
}

/** Segments by tier: around a large outline, and across small shapes. */
const detail = (kit: SceneKit) =>
  kit.tier === 'high'
    ? { ring: 128, down: 18, small: 28, bead: [12, 9] as const }
    : kit.tier === 'medium'
      ? { ring: 80, down: 10, small: 16, bead: [7, 5] as const }
      : { ring: 48, down: 8, small: 12, bead: [7, 5] as const };

/**
 * Soft shadows the organelles cast on the cytoplasm around their feet, a little to the side away
 * from the key light (baked into the surface: a depth cue on every graphics card).
 */
function contactShade(l: CellLayout): (p: Vec3) => number {
  const foot = (x: number, y: number, z: number, r: number) => {
    const reach = 0.16 + 0.55 * r;
    return { x, y, z, r, reach, far: reach + 0.92 * r };
  };
  const feet = l.pieces.flatMap((p) =>
    // Threads and grains are too thin to throw a shadow worth its time.
    ['flagellum', 'pili', 'cytoskeleton', 'ribosome'].includes(p.part)
      ? []
      : balls(p).map((b) => {
          const [x, y, z] = local(b.at, l.body.yaw);
          return foot(x - 0.22 * b.r, y - 0.3 * b.r, z, b.r);
        }),
  );
  for (const k of l.smoothEr?.knots ?? []) {
    const [x, y, z] = local(k);
    feet.push(foot(x, y, z, 0.16));
  }
  return ([x, y, z]) => {
    let light = 1;
    for (const f of feet) {
      const dx = x - f.x;
      const dy = y - f.y;
      const dd = dx * dx + dy * dy;
      if (dd >= f.far * f.far) continue;
      const d = Math.sqrt(dd) - 0.92 * f.r;
      const lift = Math.max(0, f.z - f.r - z);
      const k = Math.min(1, 1 - d / f.reach) / (1 + 5 * lift);
      light *= 1 - 0.42 * k * k * Math.min(1, 0.35 + 1.4 * f.r);
    }
    return Math.max(0.5, light);
  };
}

/**
 * The flagellum: a hook out of the pole, then a left-handed helix around the x axis, thinner to its
 * end: turned as `tick` turns it, its wave runs away from the cell.
 */
function flagellumGeometry(kit: SceneKit, length: number, radius: number): THREE.BufferGeometry {
  const turns = 2;
  const steps = kit.tier === 'high' ? 150 : 96;
  const sides = 8;
  const at = (u: number, out: THREE.Vector3) => {
    const a = u * turns * Math.PI * 2;
    const r = radius * Math.min(1, Math.max(0, (u - 0.04) * 6));
    return out.set(u * length, r * Math.cos(a), -r * Math.sin(a));
  };
  const c = new THREE.Vector3();
  const next = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const body = new Patches().grid(
    steps,
    sides,
    (i, j) => {
      const u = i / steps;
      at(u, c);
      at(u + 1e-3, next)
        .sub(c)
        .normalize();
      side.crossVectors(next, up.set(0, 0, 1)).normalize();
      up.crossVectors(side, next);
      const a = (-j / sides) * Math.PI * 2;
      const r = 0.075 * (1 - 0.55 * u) * (u > 0.995 ? 0.2 : 1);
      c.addScaledVector(side, r * Math.cos(a)).addScaledVector(up, r * Math.sin(a));
      return [c.x, c.y, c.z];
    },
    { wrap: true },
  );
  // Its rod through the layers, with a ring in the outer membrane and one in the wall.
  for (const [x, long, r] of [
    [-0.2, 0.46, 0.075],
    [-0.16, 0.12, 0.25],
    [-0.4, 0.12, 0.21],
  ] as const)
    body.add(
      new THREE.CylinderGeometry(r, r, long, 18).rotateZ(Math.PI / 2).translate(x, 0, 0),
      0.8,
    );
  return kit.geometry(body.build());
}

/** The folded sheet of the ER, at its own size (`foldPath`), flat-sided and with rounded edges. */
function foldGeometry(kit: SceneKit, fold: Fold): THREE.BufferGeometry {
  const path = foldPath(fold, kit.seg * 2);
  const round = 12;
  const geo = new Patches().grid(
    path.length - 1,
    round,
    (i, j) => {
      const s = path[i] ?? { at: [0, 0], dir: [1, 0], size: 0 };
      const q = (j / round) * Math.PI * 2;
      const off = s.size * fold.half * Math.cos(q);
      return [
        s.at[0] + off * s.dir[1],
        s.at[1] - off * s.dir[0],
        s.size * fold.width * Math.sin(q),
        // Deeper between the sheets than along their edges.
        0.74 + 0.26 * Math.max(0, Math.sin(q)) ** 0.7,
      ];
    },
    { wrap: true, flip: true },
  );
  return kit.geometry(geo.build());
}

/** Chromatin on the cut faces of the nucleus: a few wandering threads (illustration). */
function chromatinPaths(): Vec3[][] {
  const out: Vec3[][] = [];
  for (const side of [1, -1] as const)
    for (let k = 0; k < 5; k++) {
      const path: Vec3[] = [];
      for (let i = 0; i < 9; i++) {
        const up = -1.15 + (2.3 * (k + 0.5)) / 5 + 0.16 * Math.sin(i * 1.25 + k * 2.3 + side);
        const r = 0.42 + 0.054 * i;
        path.push(onWedgeFace(side, r, up, 0.012));
      }
      out.push(path);
    }
  return out;
}

/** A group whose x, y, z are the open cell's right, up and out of the cut (`yaw`: `Body.yaw`). */
export function cutFrame(kit: SceneKit, yaw = 0): THREE.Group {
  const g = new THREE.Group();
  g.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(
      new THREE.Vector3(...RIGHT),
      new THREE.Vector3(...UP),
      new THREE.Vector3(...OUT),
    ),
  );
  g.rotateZ(yaw);
  kit.scene.add(g);
  return g;
}

/** The drawn cell: what belongs to which part, and its slow motion. */
export interface CellModel {
  partOf: Map<THREE.Object3D, PartId>;
  materials: Map<PartId, THREE.MeshStandardMaterial[]>;
  pickables: THREE.Object3D[];
  tick: (dt: number) => void;
}

/** Draws a layout (also the first level of "Từ tế bào đến DNA"). */
export function drawCellModel(kit: SceneKit, l: CellLayout): CellModel {
  const n = detail(kit);
  const partOf = new Map<THREE.Object3D, PartId>();
  const materials = new Map<PartId, THREE.MeshStandardMaterial[]>();
  const pickables: THREE.Object3D[] = [];
  const own = (part: PartId, obj: THREE.Object3D, mat: THREE.MeshStandardMaterial) => {
    partOf.set(obj, part);
    pickables.push(obj);
    materials.set(part, [...(materials.get(part) ?? []), mat]);
  };
  const radius = Math.max(...l.body.half);
  const stage = kit.color('--bg-stage');
  const pale = (color: string, by: number) => mixLinear(color, stage, by);
  const deep = (color: string, by: number) => deepen(color, by, 1, 1);

  // The open cell in its own axes: walls and membranes (outermost first), then the cytoplasm.
  const cell = cutFrame(kit, l.body.yaw);
  for (const layer of l.layers) {
    const bilayer = layer.part === 'membrane' || layer.part === 'outerMembrane';
    const geo = cutShell(l.body, {
      outer: layer.grow,
      inner: layer.grow - layer.thick,
      cut: layer.cut,
      lip: 0.2 + (layer.part === 'membrane' ? l.dish.lip : 0.25),
      cols: n.ring,
      rows: n.down,
      bilayer,
    });
    const mat = coat(kit, pieceColor(kit, layer.part), {
      shaded: true,
      roughness: 0.55,
      relief: bilayer ? { frequency: 5, height: 0.02 } : { frequency: 2.6, height: 0.045 },
    });
    const wall = kit.mesh(kit.geometry(geo), mat, cell);
    wall.name = layer.part;
    own(layer.part, wall, mat);
  }
  {
    const geo = dishSurface(l.body, l.dish, {
      rows: Math.round(n.ring / 3),
      cols: n.ring,
      rim: -(l.layers.at(-1)?.thick ?? 0) / 2,
      shade: contactShade(l),
    });
    const mat = coat(kit, pieceColor(kit, l.fill), {
      shaded: true,
      roughness: 0.7,
      relief: { frequency: 3.4, height: 0.035 },
    });
    own(l.fill, kit.mesh(kit.geometry(geo), mat, cell), mat);
  }

  // ── Organelles: one instanced draw per shape of a part ──
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const v = new THREE.Vector3();
  const out = new THREE.Vector3(...OUT);
  const bead = kit.geometry(new THREE.SphereGeometry(1, ...n.bead));
  const turnOf = (it: Item) => new THREE.Quaternion().setFromEuler(e.set(...it.rot));

  /** Copies of `geo` at the piece's items; `like`: the places of another draw of the same thing. */
  const copies = (
    part: PartId,
    geo: THREE.BufferGeometry,
    mat: THREE.MeshStandardMaterial,
    items: readonly Item[],
    like?: THREE.InstancedMesh,
  ): THREE.InstancedMesh => {
    const mesh = kit.instanced(geo, mat, items.length);
    if (like) mesh.instanceMatrix = like.instanceMatrix;
    else
      items.forEach((it, k) => {
        mesh.setMatrixAt(k, m4.compose(p.set(...it.at), turnOf(it), s.set(...it.scale)));
      });
    own(part, mesh, mat);
    return mesh;
  };

  /** Things that sway a little on their place while the view runs. */
  const swaying: { mesh: THREE.InstancedMesh; items: Item[]; turns: THREE.Quaternion[] }[] = [];
  const sway = (mesh: THREE.InstancedMesh, items: Item[]) => {
    swaying.push({ mesh, items, turns: items.map(turnOf) });
  };

  const shaded = (color: string, more: CoatOptions = {}) =>
    coat(kit, color, { shaded: true, ...more });
  let flagellum: { mesh: THREE.Mesh; turn: THREE.Quaternion } | null = null;

  const draw = (piece: Piece) => {
    const { part, items } = piece;
    const color = pieceColor(kit, part);
    const first = items[0];
    if (!first) return;
    switch (part) {
      case 'nucleus': {
        const group = new THREE.Group();
        group.position.set(...first.at);
        group.quaternion.copy(turnOf(first));
        group.scale.set(...first.scale);
        kit.scene.add(group);
        const add = (geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial) => {
          own(part, kit.mesh(kit.geometry(geo), mat, group), mat);
        };
        add(
          wedgeSkin(n.small * 2, n.small),
          shaded(color, { relief: { frequency: 9, height: 0.012 } }),
        );
        add(wedgeFaces(n.small), shaded(tint(kit, '--chart-1', 0.66, 0.95), { roughness: 0.75 }));
        add(
          new THREE.SphereGeometry(0.34, n.small, n.small).translate(0.03, 0.12, 0.06),
          coat(kit, tint(kit, '--m3d-nucleolus', 0.08, 0.95), {
            relief: { frequency: 14, height: 0.02 },
          }),
        );
        add(
          tubeSet(chromatinPaths(), 0.026, { radial: 5, perPoint: 3, caps: true }),
          coat(kit, tint(kit, '--chart-1', 0, 0.8)),
        );
        // Pores all over what is left of the envelope.
        const golden = Math.PI * (3 - Math.sqrt(5));
        const pores = Array.from({ length: 74 }, (_, i): Vec3 => {
          const y = 1 - (2 * (i + 0.5)) / 74;
          const r = Math.sqrt(1 - y * y);
          return [Math.cos(golden * i) * r, y, Math.sin(golden * i) * r];
        }).filter((v) => onSkin(v, 0.16) && Math.abs(v[1]) < 0.96);
        const mat = shaded(tint(kit, '--chart-1', 0.1, 0.8));
        const mesh = kit.instanced(kit.geometry(poreGeometry(kit.tier)), mat, pores.length, group);
        const z = new THREE.Vector3(0, 0, 1);
        pores.forEach((v, k) => {
          p.set(...v);
          mesh.setMatrixAt(k, m4.compose(p, q.setFromUnitVectors(z, p), s.setScalar(0.078)));
        });
        own(part, mesh, mat);
        return;
      }
      case 'er': {
        const mat = shaded(color, { roughness: 0.45 });
        if (piece.fold) {
          const mesh = kit.mesh(foldGeometry(kit, piece.fold), mat);
          mesh.position.set(...first.at);
          mesh.quaternion.copy(turnOf(first));
          own(part, mesh, mat);
        }
        if (l.smoothEr) {
          const { knots, joins, radius: r } = l.smoothEr;
          const tubes = shaded(pale(color, 0.16), { roughness: 0.42 });
          own(part, kit.mesh(kit.geometry(tubeNet(knots, joins, r, OUT)), tubes), tubes);
        }
        return;
      }
      case 'ribosome':
        copies(part, bead, coat(kit, pale(color, 0.12)), items);
        return;
      case 'golgi': {
        const sac = kit.geometry(golgiSac(n.small + 6, 3.6));
        copies(part, sac, coat(kit, color, { roughness: 0.42 }), items);
        return;
      }
      case 'mitochondrion': {
        const shape = mitoShell(n.small + 6, Math.round(n.small / 2));
        const wall = copies(part, kit.geometry(shape), shaded(color), items);
        const inside = shaded(pale(color, 0.6), { roughness: 0.7 });
        copies(part, kit.geometry(mitoMatrix(n.small + 6)), inside, items, wall);
        const folds = kit.geometry(mitoCristae(n.small * 5));
        copies(part, folds, shaded(deep(color, 0.05)), items, wall);
        sway(wall, items);
        return;
      }
      case 'chloroplast': {
        const shape = chloroShell(n.small + 6, Math.round(n.small / 2));
        const wall = copies(part, kit.geometry(shape), shaded(color), items);
        const inside = shaded(pale(color, 0.55), { roughness: 0.7 });
        copies(part, kit.geometry(chloroStroma(n.small + 6)), inside, items, wall);
        const grana = kit.geometry(chloroGrana(kit.tier === 'high' ? 16 : 6));
        copies(part, grana, shaded(deep(color, 0.16)), items, wall);
        sway(wall, items);
        return;
      }
      case 'lysosome':
      case 'peroxysome': {
        // A ball with one membrane, a quarter cut out: its contents show.
        const skin = kit.geometry(wedgeSkin(n.small, Math.round(n.small / 2), 0.86));
        const wall = copies(part, skin, shaded(color), items);
        const faces = kit.geometry(wedgeFaces(Math.round(n.small / 2), 0.86));
        copies(part, faces, shaded(pale(color, 0.55), { roughness: 0.75 }), items, wall);
        const inner = new Patches();
        if (part === 'peroxysome')
          inner.add(new THREE.OctahedronGeometry(0.36, 0).translate(0, 0, 0.12));
        else
          for (const [x, y, z, r] of [
            [0.3, 0.34, 0.42, 0.13],
            [-0.36, 0.1, 0.42, 0.16],
            [0.2, -0.22, 0.28, 0.17],
            [-0.22, -0.46, 0.36, 0.12],
            [0.52, -0.02, 0.56, 0.1],
            [-0.12, 0.52, 0.28, 0.1],
          ] as const)
            inner.add(new THREE.SphereGeometry(r, 8, 6).translate(x, y, z));
        copies(part, kit.geometry(inner.build()), shaded(deep(color, 0.22)), items, wall);
        sway(wall, items);
        return;
      }
      case 'centrosome': {
        const barrel = centrioleGeometry(kit.tier === 'high' ? 10 : 7);
        copies(part, kit.geometry(barrel), shaded(color), items);
        return;
      }
      case 'cytoskeleton': {
        // A few thin fibres side by side, of unlike length.
        const strands = new Patches();
        for (const [x, z, y, h] of [
          [-0.55, 0, 0, 1],
          [0.5, 0.25, 0.07, 0.86],
          [0.05, 0.85, -0.09, 0.82],
        ] as const)
          strands.add(new THREE.CylinderGeometry(0.45, 0.45, h, 7).translate(x, y, z));
        copies(part, kit.geometry(strands.build()), shaded(color), items);
        return;
      }
      case 'vacuole': {
        // A bag of sap with one membrane: clear enough to be a bag of water, full enough to be seen.
        const geo = kit.geometry(new THREE.SphereGeometry(1, n.small * 2, n.small));
        const g = shell(kit, geo, color, {
          radius: Math.max(...first.scale),
          opacity: 0.62,
          rim: 0.8,
          ink: { color: deep(color, 0.2), amount: 0.7, power: 2.2, fill: 0.1 },
        });
        g.position.set(...first.at);
        g.quaternion.copy(turnOf(first));
        g.scale.set(...first.scale);
        for (const m of g.children)
          if (m instanceof THREE.Mesh && m.material instanceof THREE.MeshStandardMaterial)
            own(part, m, m.material);
        return;
      }
      case 'nucleoid': {
        if (!piece.thread) return;
        const { line, radius: r } = piece.thread;
        const thread = kit.geometry(tubeSet([line], r, { radial: 6, perPoint: 3, closed: true }));
        const mat = coat(kit, color, { roughness: 0.4 });
        const mesh = kit.mesh(thread, mat);
        mesh.position.set(...first.at);
        mesh.quaternion.copy(turnOf(first));
        own(part, mesh, mat);
        // The region it fills, tinted on the cytoplasm: no membrane around it.
        const [x0, y0] = local(first.at, l.body.yaw);
        const zone = new Patches().grid(
          5,
          40,
          (i, j) => {
            const a = (j / 40) * Math.PI * 2;
            const [x, y] = [x0 + 2.05 * (1 - i / 5) * Math.cos(a), y0 + (1 - i / 5) * Math.sin(a)];
            return [x, y, dishAt(l.body, l.dish, x, y) + 0.03, 0.9];
          },
          { wrap: true },
        );
        const soft = shaded(mixLinear(color, pieceColor(kit, l.fill), 0.6), { roughness: 0.75 });
        own(part, kit.mesh(kit.geometry(zone.build()), soft, cell), soft);
        return;
      }
      case 'plasmid':
        copies(
          part,
          kit.geometry(new THREE.TorusGeometry(1, piece.tube ?? 0.15, 8, 40)),
          coat(kit, color),
          items,
        );
        return;
      case 'flagellum': {
        const mat = shaded(color);
        const mesh = kit.mesh(flagellumGeometry(kit, first.scale[0], first.scale[1]), mat);
        mesh.position.set(...first.at);
        mesh.quaternion.copy(turnOf(first));
        flagellum = { mesh, turn: mesh.quaternion.clone() };
        own(part, mesh, mat);
        return;
      }
      default: {
        // Pili: hairs, thinner at the end.
        const hair = kit.geometry(new THREE.CylinderGeometry(0.55, 1, 1, 6));
        copies(part, hair, coat(kit, color), items);
      }
    }
  };
  l.pieces.forEach(draw);

  // Proteins of the cell membrane: lumps through it, on its outer side and at the cut.
  if (l.kind === 'animal') {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const lumps: Item[] = [];
    for (let i = 0; i < 60; i++) {
      const z = -(i + 0.5) / 60;
      const r = Math.sqrt(1 - z * z);
      const d = new THREE.Vector3(Math.cos(golden * i) * r, Math.sin(golden * i) * r, z);
      d.applyQuaternion(cell.quaternion);
      e.setFromQuaternion(q.setFromUnitVectors(p.set(0, 1, 0), d));
      const at = d.multiplyScalar(radius).toArray();
      lumps.push({ at, scale: [0.13, 0.1, 0.13], rot: [e.x, e.y, e.z] });
    }
    copies('membrane', bead, coat(kit, deep(pieceColor(kit, 'membrane'), 0.12)), lumps);
  }

  // Transport vesicles, on their way between the ER, the Golgi apparatus and the membrane.
  const ways = l.ways ?? [];
  const each = 3;
  const vesicles = ways.length
    ? copies(
        'golgi',
        kit.sphere(0.75),
        coat(kit, pale(pieceColor(kit, 'golgi'), 0.1), { roughness: 0.4 }),
        Array.from({ length: ways.length * each }, () => ({
          at: [0, 0, 0] as Vec3,
          scale: [1, 1, 1] as Vec3,
          rot: [0, 0, 0] as Vec3,
        })),
      )
    : null;
  // They move: their picking bounds hold the whole cell.
  if (vesicles) vesicles.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius * 1.3);
  const placeVesicles = (t: number) => {
    if (!vesicles) return;
    for (let i = 0; i < ways.length * each; i++) {
      const w = Math.floor(i / each);
      const way = ways[w];
      if (!way) continue;
      const u = (t * 0.13 + ((i % each) + 0.35 + 0.21 * w) / each) % 1;
      p.set(0, 0, 0);
      p.addScaledVector(v.fromArray(way[0]), (1 - u) * (1 - u));
      p.addScaledVector(v.fromArray(way[1]), 2 * u * (1 - u));
      p.addScaledVector(v.fromArray(way[2]), u * u);
      // It swells off the sac it leaves and sinks into the membrane that takes it up.
      s.setScalar(0.145 * THREE.MathUtils.smoothstep(Math.min(u, 1 - u), -0.02, 0.2));
      vesicles.setMatrixAt(i, m4.compose(p, q.identity(), s));
    }
    vesicles.instanceMatrix.needsUpdate = true;
  };
  placeVesicles(0);

  let clock = 0;
  const tick = (dt: number) => {
    clock += dt;
    placeVesicles(clock);
    for (let g = 0; g < swaying.length; g++) {
      const group = swaying[g];
      if (!group) continue;
      for (let k = 0; k < group.items.length; k++) {
        const it = group.items[k];
        const turn = group.turns[k];
        if (!it || !turn) continue;
        const phase = 2.4 * k + g;
        // From rest: the first frame is the still picture.
        const a = 0.075 * (Math.sin(1.1 * clock + phase) - Math.sin(phase));
        const up = 0.03 * (Math.sin(1.4 * clock + 2 * phase) - Math.sin(2 * phase));
        q.setFromAxisAngle(out, a).multiply(turn);
        p.fromArray(it.at).addScaledVector(out, up);
        group.mesh.setMatrixAt(k, m4.compose(p, q, s.fromArray(it.scale)));
      }
      group.mesh.instanceMatrix.needsUpdate = true;
    }
    // A flagellum turns like a screw, counter-clockwise seen from outside the cell.
    if (flagellum)
      flagellum.mesh.quaternion
        .copy(flagellum.turn)
        .multiply(q.setFromAxisAngle(p.set(1, 0, 0), 2.2 * clock));
  };

  return { partOf, materials, pickables, tick };
}

export function buildCellScene(kit: SceneKit, o: CellSceneOptions): Bio3DScene {
  const l = cellLayout(o.kind);
  const { partOf, materials, pickables, tick } = drawCellModel(kit, l);

  // Names ("Hiện tên"), only of parts this cell really has: beside the cell, each with a line to
  // its part (drawn by the page, `callouts`).
  const at = o.names ? nameAnchors(l) : {};
  const callouts = nameOrder(l).flatMap((part) => {
    const point = at[part];
    return point && o.names?.[part] ? [{ id: part, point }] : [];
  });
  const around = outlines(l);
  const things = standing(l);
  // While the parts move, every frame asks again; the answer changes only with the camera's place.
  const viewer = new THREE.Vector3(NaN);
  let seen = callouts;

  let selected: PartId | null = null;
  const select = (id: string | null) => {
    selected = drawnParts(l).find((part) => part === id) ?? null;
    markPart(kit, materials, selected);
  };

  // The middle of what is seen as the view opens (a bowl and a tail are lopsided), with the
  // room the view's buttons, caption and names usually take.
  const points = around.flat();
  const room = o.names ? nameRoom(o.names) : {};
  const center = fitPoints(
    points,
    [0, 0, 0],
    DEFAULT_VIEW,
    VIEW_FOV,
    1040,
    820,
    addInsets({ top: 60, right: 0, bottom: 52, left: 0 }, room),
  ).target;
  return {
    kit,
    bounds: {
      center,
      radius: Math.max(
        ...points.map((a) => Math.hypot(a[0] - center[0], a[1] - center[1], a[2] - center[2])),
      ),
      points,
      ...(o.names ? { labelInsets: room } : {}),
    },
    ...(o.names
      ? {
          // A wall or another part hides what stands behind it: only what is seen keeps its name.
          callouts: ({ position }) => {
            if (!viewer.equals(position)) {
              const from = viewer.copy(position).toArray();
              seen = callouts.filter((c) => nameSeen(l, things, c.id, c.point, from));
            }
            return seen;
          },
          calloutObstacles: () => ({ avoid: around, keep: true }),
          calloutCap: callouts.length,
        }
      : {}),
    tick,
    // The cell is open and its parts are solid: what is in front is what was meant.
    pick: (ray) => {
      const hit = visibleHits(ray, pickables)[0];
      return hit ? (partOf.get(hit.object) ?? null) : null;
    },
    select,
    state: () => ({
      kind: o.kind,
      parts: drawnParts(l),
      named: callouts.map((c) => c.id),
      selected,
    }),
  };
}
