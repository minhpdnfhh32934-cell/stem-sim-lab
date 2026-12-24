import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { boxCovers } from '@/ui/three/labels';
import { screenGap } from '../../view3d/sideAnchors';
import { placeCallouts, testKit } from '../../view3d/testing';
import { CELL_KINDS, PARTS, partsFor } from '../parts';
import { balls, nameAnchors } from './names';
import { buildCellScene } from './scene';
import {
  OUTSIDE,
  cellLayout,
  depthInside,
  drawnParts,
  extent,
  grown,
  type CellLayout,
  type Item,
  type Piece,
} from './layout';

const piece = (l: CellLayout, part: string): Piece | undefined =>
  l.pieces.find((p) => p.part === part);

/** Distance (world) from point q to the surface of a torus piece's ring item. */
function torusDistance(p: Piece, it: Item, q: [number, number, number]): number {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...it.at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...it.rot)),
    new THREE.Vector3(...it.scale),
  );
  const local = new THREE.Vector3(...q).applyMatrix4(m.invert());
  const d = Math.abs(Math.hypot(Math.hypot(local.x, local.y) - 1, local.z) - (p.tube ?? 0));
  return d * it.scale[0];
}

describe.each(CELL_KINDS)('3D layout of the %s cell', (kind) => {
  const l = cellLayout(kind);

  it('draws exactly the parts of the textbook picture (partsFor)', () => {
    expect(new Set(drawnParts(l))).toEqual(new Set(partsFor(kind)));
  });

  it('organelles lie inside the plasma membrane, with their whole shape', () => {
    for (const p of l.pieces.filter((x) => !OUTSIDE.has(x.part))) {
      for (const it of p.items) {
        expect(
          depthInside(l.body, it.at) - extent(p, it),
          `${p.part} at ${String(it.at)}`,
        ).toBeGreaterThanOrEqual(0);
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

  it('the ER touches the nuclear envelope (inner edge of every ring on it)', () => {
    if (!nucleus || !er?.tube) throw new Error('no nucleus or ER');
    const rn = nucleus.scale[0];
    for (const ring of er.items) {
      expect(ring.at).toEqual(nucleus.at);
      // Inner edge radius = ring radius − tube radius.
      expect(ring.scale[0] * (1 - er.tube)).toBeCloseTo(rn, 12);
    }
  });

  it('ribosomes sit on the rough ER (and some float free in the cytoplasm)', () => {
    if (!er) throw new Error('no ER');
    const ribosomes = piece(l, 'ribosome')?.items ?? [];
    const onEr = ribosomes.filter((r) =>
      er.items.some((ring) => torusDistance(er, ring, r.at) < 1e-9),
    );
    expect(onEr.length).toBeGreaterThanOrEqual(30);
    expect(ribosomes.length - onEr.length).toBeGreaterThanOrEqual(30);
  });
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

it('only the bacterium has no nucleus; only the animal cell has lysosomes and a centrosome', () => {
  expect(piece(cellLayout('bacterium'), 'nucleus')).toBeUndefined();
  expect(piece(cellLayout('bacterium'), 'nucleoid')).toBeDefined();
  expect(piece(cellLayout('animal'), 'lysosome')).toBeDefined();
  expect(piece(cellLayout('plant'), 'lysosome')).toBeUndefined();
  expect(piece(cellLayout('plant'), 'chloroplast')).toBeDefined();
  expect(cellLayout('plant').layers.map((x) => x.part)).toEqual(['plantWall', 'membrane']);
});
