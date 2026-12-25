import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { VIEW_FOV } from '@/ui/three/camera';
import { DEFAULT_VIEW, addInsets, fitPointsDistance } from '@/ui/three/frame';
import { boxCovers } from '@/ui/three/labels';
import { dishAt } from '../../view3d/primitives/cutaway';
import { onScreen, screenGap } from '../../view3d/sideAnchors';
import { placeCallouts, testKit } from '../../view3d/testing';
import { CELL_KINDS, PARTS, partsFor } from '../parts';
import { balls, nameAnchors } from './names';
import { buildCellScene } from './scene';
import {
  FOLD_SACS,
  OUTSIDE,
  cellLayout,
  depthInside,
  drawnParts,
  extent,
  foldPath,
  grown,
  local,
  type CellLayout,
  type Item,
  type Piece,
} from './layout';

const piece = (l: CellLayout, part: string): Piece | undefined =>
  l.pieces.find((p) => p.part === part);

/** q in the item's own frame (before its scale, turn and place). */
const inFrame = (it: Item, q: readonly [number, number, number]) =>
  new THREE.Vector3(...q).applyMatrix4(
    new THREE.Matrix4()
      .compose(
        new THREE.Vector3(...it.at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...it.rot)),
        new THREE.Vector3(...it.scale),
      )
      .invert(),
  );

/** How far q is from the surface of the nearest sac of a fold, as a share of the sac (0: on it). */
function offSac(p: Piece, it: Item, q: readonly [number, number, number]): number {
  const f = p.fold;
  if (!f) throw new Error('no fold');
  const v = inFrame(it, q);
  const a = (Math.atan2(v.y, v.x) + 2 * Math.PI) % (2 * Math.PI);
  if (a < f.from || a > f.to) return Infinity;
  return Math.min(
    ...Array.from({ length: FOLD_SACS }, (_, k) => {
      const out = (Math.hypot(v.x, v.y) - f.inner - f.half - k * f.pitch) / f.half;
      return Math.abs(Math.hypot(out, v.z / f.width) - 1);
    }),
  );
}

describe.each(CELL_KINDS)('3D layout of the %s cell', (kind) => {
  const l = cellLayout(kind);

  it('draws exactly the parts of the textbook picture (partsFor)', () => {
    expect(new Set(drawnParts(l))).toEqual(new Set(partsFor(kind)));
  });

  it('organelles lie inside the plasma membrane, with their whole shape', () => {
    for (const p of l.pieces.filter((x) => !OUTSIDE.has(x.part))) {
      for (const it of p.items) {
        const name = `${p.part} at ${String(it.at)}`;
        if (p.thread) {
          // A long thin loop: every point of it, with the thread's own thickness.
          for (const q of p.thread.line) {
            const at = new THREE.Vector3(...q)
              .applyEuler(new THREE.Euler(...it.rot))
              .add(new THREE.Vector3(...it.at));
            expect(depthInside(l.body, at.toArray()), name).toBeGreaterThan(p.thread.radius);
          }
          continue;
        }
        expect(depthInside(l.body, it.at) - extent(p, it), name).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('flagellum and pili lie outside the outermost layer', () => {
    const outer = grown(l.body, Math.max(...l.layers.map((x) => x.grow)));
    for (const p of l.pieces.filter((x) => OUTSIDE.has(x.part))) {
      for (const it of p.items) {
        const margin = p.shape === 'helix' ? 0 : extent(p, it);
        expect(depthInside(outer, it.at) + margin, p.part).toBeLessThanOrEqual(1e-9);
      }
    }
  });

  it('is the same picture on every build (seeded)', () => {
    expect(cellLayout(kind)).toEqual(l);
  });
});

describe.each(['animal', 'plant'] as const)('the %s cell: ER and ribosomes', (kind) => {
  const l = cellLayout(kind);
  const nucleus = piece(l, 'nucleus')?.items[0];
  const er = piece(l, 'er');

  it('the ER is one folded sheet that starts on the nuclear envelope and never enters it', () => {
    const fold = er?.fold;
    if (!nucleus || !fold) throw new Error('no nucleus or ER');
    expect(er.items.map((it) => it.at)).toEqual([nucleus.at]);
    const path = foldPath(fold, 24);
    const out = path.map((s) => Math.hypot(...s.at) - fold.half);
    expect(Math.min(...out)).toBeCloseTo(nucleus.scale[0], 9);
    // One sheet: no gap along it; its sacs lie over each other without touching.
    path.slice(1).forEach((s, i) => {
      const o = path[i];
      if (o) expect(Math.hypot(s.at[0] - o.at[0], s.at[1] - o.at[1])).toBeLessThan(0.3);
    });
    expect(fold.pitch).toBeGreaterThan(2 * fold.half);
  });

  it('ribosomes sit on the rough ER (and some float free in the cytoplasm)', () => {
    if (!er?.fold) throw new Error('no ER');
    const [it0] = er.items;
    const ribosomes = piece(l, 'ribosome')?.items ?? [];
    const onEr = ribosomes.filter((r) => it0 && offSac(er, it0, r.at) < 1e-9);
    expect(onEr.length).toBeGreaterThanOrEqual(30);
    expect(ribosomes.length - onEr.length).toBeGreaterThanOrEqual(30);
  });

  it('no organelle hides the nucleus as the view opens, no mitochondrion runs through another', () => {
    if (!nucleus) throw new Error('no nucleus');
    const rn = nucleus.scale[0];
    for (const p of l.pieces) {
      // The ER lies on the nucleus; ribosomes and threads are too thin to hide it.
      if (['nucleus', 'er', 'ribosome', 'cytoskeleton'].includes(p.part)) continue;
      for (const b of balls(p))
        expect(
          screenGap(nucleus.at, [{ at: b.at, r: rn + b.r }], true),
          `${p.part} at ${String(b.at)}`,
          // (An edge may touch the rim: the centrosome's does, a little.)
        ).toBeGreaterThan(-0.1);
    }
    const mito = piece(l, 'mitochondrion');
    if (!mito) throw new Error('no mitochondria');
    expect(mito.items).toHaveLength(6);
    const each = mito.items.map((it) => ({ at: it.at, r: extent(mito, it) }));
    each.forEach((a, i) => {
      for (const b of each.slice(0, i))
        expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2])).toBeGreaterThan(
          a.r + b.r,
        );
    });
  });

  it('threads of the cytoskeleton run beside the organelles, never through one', () => {
    const rods = piece(l, 'cytoskeleton')?.items ?? [];
    expect(rods).toHaveLength(10);
    const solid = l.pieces.filter(
      (p) => !['cytoskeleton', 'ribosome', 'vacuole', 'golgi', 'chloroplast'].includes(p.part),
    );
    const organelles = solid.flatMap(balls);
    const sacs = l.pieces.filter((p) => ['vacuole', 'golgi', 'chloroplast'].includes(p.part));
    for (const rod of rods)
      for (let i = 0; i <= 48; i++) {
        const q = new THREE.Vector3(0, rod.scale[1] * (i / 48 - 0.5), 0)
          .applyEuler(new THREE.Euler(...rod.rot))
          .add(new THREE.Vector3(...rod.at));
        for (const b of organelles)
          expect(q.distanceTo(new THREE.Vector3(...b.at))).toBeGreaterThan(b.r);
        for (const it of sacs.flatMap((p) => p.items)) {
          const v = inFrame(it, [q.x, q.y, q.z]);
          expect(v.length()).toBeGreaterThan(1);
        }
      }
  });
});

it('pili stand on the outer membrane', () => {
  const l = cellLayout('bacterium');
  const outer = grown(l.body, Math.max(...l.layers.map((x) => x.grow)));
  for (const it of piece(l, 'pili')?.items ?? [])
    expect(Math.abs(depthInside(outer, it.at) + it.scale[1] / 2)).toBeLessThan(0.01);
});

it('a ribosome’s line ends at the grain’s edge, not on it (the dot would hide it)', () => {
  for (const kind of CELL_KINDS) {
    const l = cellLayout(kind);
    const at = nameAnchors(l).ribosome;
    if (!at) throw new Error(kind);
    const near = Math.min(
      ...(piece(l, 'ribosome')?.items ?? []).map((r) =>
        Math.hypot(r.at[0] - at[0], r.at[1] - at[1], r.at[2] - at[2]),
      ),
    );
    expect(near).toBeGreaterThan(0.12);
    expect(near).toBeLessThan(0.25);
  }
});

describe('names beside the cell', () => {
  it.each(CELL_KINDS.flatMap((k) => (['vi', 'en'] as const).map((l) => [k, l] as const)))(
    '%s (%s): every name in view beside the cell, on no name and no part of it',
    (kind, locale) => {
      const { kit } = testKit('medium');
      const names = Object.fromEntries(partsFor(kind).map((p) => [p, PARTS[p].name[locale]]));
      const sc = buildCellScene(kit, { kind, names });
      const { placed, avoid, width } = placeCallouts(sc, names, { cap: sc.calloutCap ?? 0 });
      expect(placed.map((p) => p.id).sort()).toEqual([...partsFor(kind)].sort());
      placed.forEach((p, i) => {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + p.w).toBeLessThanOrEqual(width);
        const box = (q: typeof p) => ({
          left: q.x,
          top: q.y,
          right: q.x + q.w,
          bottom: q.y + q.h,
        });
        for (const r of [...avoid, ...placed.slice(0, i).map(box)])
          expect(boxCovers(p, p, r), p.id).toBe(false);
      });
      kit.dispose();
    },
  );

  it.each(CELL_KINDS)('%s: a line ends on its own part, covered by no other', (kind) => {
    const l = cellLayout(kind);
    const at = nameAnchors(l);
    for (const p of l.pieces) {
      const point = at[p.part];
      if (!point) throw new Error(p.part);
      const others = l.pieces.filter((o) => o !== p).flatMap(balls);
      expect(screenGap(point, others, true), p.part).toBeGreaterThan(0);
    }
    const inside = at[l.fill];
    if (!inside) throw new Error('fill');
    expect(screenGap(inside, l.pieces.flatMap(balls))).toBeGreaterThan(0.15);
  });
});

it.each(CELL_KINDS)('%s: as the view opens, the spot under each name is its own part', (kind) => {
  const { kit } = testKit('medium');
  const names = Object.fromEntries(partsFor(kind).map((p) => [p, PARTS[p].name.vi]));
  const sc = buildCellScene(kit, { kind, names });
  kit.scene.updateMatrixWorld(true);
  const { center, points = [], labelInsets } = sc.bounds;
  const room = addInsets({ top: 60, right: 0, bottom: 52, left: 0 }, labelInsets);
  const dist = fitPointsDistance(points, center, DEFAULT_VIEW, VIEW_FOV, 1040, 820, room);
  const eye = new THREE.Vector3(...DEFAULT_VIEW).setLength(dist).add(new THREE.Vector3(...center));
  const pick = (to: THREE.Vector3) =>
    sc.pick?.(new THREE.Raycaster(eye, to.clone().sub(eye).normalize()));
  const wrong: string[] = [];
  for (const [part, at] of Object.entries(nameAnchors(cellLayout(kind)))) {
    const seen = pick(new THREE.Vector3(...at));
    if (part !== 'ribosome') {
      if (seen !== part) wrong.push(`${part}: ${String(seen)}`);
      continue;
    }
    // The dot stands beside its grain (it would hide it), never on a wall.
    if (seen === 'membrane') wrong.push(`${part}: ${seen}`);
    const beside = [-0.175, 0.175].map((x) => pick(new THREE.Vector3(...onScreen(at, x, 0))));
    if (!beside.includes('ribosome')) wrong.push(`no grain beside the dot: ${String(beside)}`);
  }
  expect(wrong).toEqual([]);
  kit.dispose();
});

it('the bacterium’s DNA is one closed loop that lies on the cytoplasm, never under it', () => {
  const l = cellLayout('bacterium');
  const dna = piece(l, 'nucleoid');
  const it0 = dna?.items[0];
  if (!dna?.thread || !it0) throw new Error('no DNA');
  const { line, radius } = dna.thread;
  const curve = new THREE.CatmullRomCurve3(
    line.map((v) => new THREE.Vector3(...v)),
    true,
    'centripetal',
  );
  for (const q of curve.getPoints(2000)) {
    q.applyEuler(new THREE.Euler(...it0.rot)).add(new THREE.Vector3(...it0.at));
    const [x, y, z] = local(q.toArray(), l.body.yaw);
    expect(z - radius).toBeGreaterThan(dishAt(l.body, l.dish, x, y));
  }
});

it('only the bacterium has no nucleus; only the animal cell has lysosomes and a centrosome', () => {
  expect(piece(cellLayout('bacterium'), 'nucleus')).toBeUndefined();
  expect(piece(cellLayout('bacterium'), 'nucleoid')).toBeDefined();
  expect(piece(cellLayout('animal'), 'lysosome')).toBeDefined();
  expect(piece(cellLayout('plant'), 'lysosome')).toBeUndefined();
  expect(piece(cellLayout('plant'), 'chloroplast')).toBeDefined();
  expect(cellLayout('plant').layers.map((x) => x.part)).toEqual(['plantWall', 'membrane']);
});
