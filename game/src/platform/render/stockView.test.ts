import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Game } from '../../game/Game';
import type { StockSlot } from '../../gameplay/storage/stock';
import { DecorBatches } from './decorBatches';
import { Outlines } from './outlines';
import { Palette } from './palette';
import { testItem } from './props/testing';
import { StockView } from './stockView';

// The cabinets' stock drawn with the decor: one instanced mesh per item and room however many
// pieces it holds, one copy per piece in stock, standing in the slot's last places (the front
// empties first), following a take and a putting back at once, forgotten with its scene.

const ball = testItem('ball', { shape: 'box', size: [0.06, 0.06, 0.06], material: 'satin' });
const slot: StockSlot = {
  key: 'lab/cabinet-c|C4|ball',
  shelf: {
    id: 'C4',
    cabinet: 'C',
    kind: 'cabinet',
    cabinetId: 'lab/cabinet-c',
    roomId: 'lab',
    position: [0, 1, 0],
    yaw: 0,
    frame: { top: 0, x0: -0.7, x1: 0.7, z0: -0.17, z1: 0.16, clear: 0.47 },
    front: 0.25,
  },
  item: ball,
  pieces: [1, 2, 3, 4].map((i) => ({
    entityId: `lab/ball-${i}`,
    roomId: 'lab',
    placement: { id: `ball-${i}`, item: 'ball', position: [0, 0, 0], rotationY: 0, params: {} },
    item: ball,
  })),
  positions: [0, 1, 2, 3].map((i): [number, number, number] => [i * 0.1, 1, 0]),
  rotation: [0, 0, 0, 1],
  center: [0.15, 1, 0],
  halfExtents: [0.2, 0.06, 0.16],
  fits: true,
};

function setup() {
  const out = new Set<string>(); // pieces taken out
  const has = (id: string) => slot.pieces.some((p) => p.entityId === id);
  const game = {
    stock: {
      slotsIn: () => [slot],
      slotOf: (id: string) => (has(id) ? slot : undefined),
      isStored: (id: string) => has(id) && !out.has(id),
      stored: (s: StockSlot) => s.pieces.filter((p) => !out.has(p.entityId)).length,
    },
    scenes: { residentIds: ['lab-scene'] },
  } as unknown as Game;
  const scene = new THREE.Group();
  const geometry = new THREE.BoxGeometry(0.06, 0.06, 0.06);
  const partsOf = () => [{ finish: 'body' as const, geometry, casts: true }];
  const decor = new DecorBatches(scene, new Palette(), partsOf);
  const view = new StockView(decor, game, () => 'lab-scene', partsOf);
  const mesh = () => scene.children[0] as THREE.InstancedMesh | undefined;
  const xs = () => {
    const m = mesh();
    const matrix = new THREE.Matrix4();
    return m
      ? Array.from(
          { length: m.count },
          (_, i) => +m.getMatrixAt(i, matrix).elements[12].toFixed(3),
        ).sort()
      : [];
  };
  return { out, decor, view, scene, mesh, xs };
}

describe('the stock drawn', () => {
  it('is one instanced mesh holding a copy per piece in stock', () => {
    const { decor, view, scene, mesh } = setup();
    view.fill('lab-scene');
    decor.build('lab-scene');
    expect(scene.children).toHaveLength(1);
    expect(mesh()?.count).toBe(4);
  });

  it('empties from the front as pieces are taken, and fills again as they go back', () => {
    const { out, decor, view, xs } = setup();
    view.fill('lab-scene');
    decor.build('lab-scene');
    out.add('lab/ball-1');
    view.changed(slot.key);
    expect(xs()).toEqual([0.1, 0.2, 0.3]);
    out.add('lab/ball-2');
    view.changed(slot.key);
    expect(xs()).toEqual([0.2, 0.3]);
    out.delete('lab/ball-1');
    view.changed(slot.key);
    expect(xs()).toEqual([0.1, 0.2, 0.3]);
  });

  it('is drawn again from the stock when its scene comes back', () => {
    const { out, decor, view, scene, mesh } = setup();
    view.fill('lab-scene');
    decor.build('lab-scene');
    decor.clear('lab-scene');
    view.forget('lab-scene');
    expect(scene.children).toHaveLength(0);
    out.add('lab/ball-4');
    view.fill('lab-scene');
    decor.build('lab-scene');
    expect(mesh()?.count).toBe(3);
  });

  it('outlines a stored piece at its shelf place, moves to the next when taken, and drops when pruned', () => {
    const { out, decor, view } = setup();
    const outlines = new Outlines();
    view.fill('lab-scene');
    decor.build('lab-scene');
    outlines.sync(['lab/ball-1'], (id) => view.outlineMesh(id), ['lab/ball-1']);
    expect(outlines.ids).toEqual(['lab/ball-1']);
    const first = view.outlineMesh('lab/ball-1');
    expect(first?.position.x).toBeCloseTo(0, 6);
    expect(first?.children.map((c) => c.name)).toEqual([
      'outline-mask',
      'outline',
      'outline-inner',
    ]);
    // Taken from the front: its anchor goes, and the next piece in stock is outlined at the new front.
    out.add('lab/ball-1');
    outlines.forget('lab/ball-1');
    view.changed(slot.key);
    expect(view.outlineMesh('lab/ball-1')).toBeNull();
    outlines.sync(['lab/ball-2'], (id) => view.outlineMesh(id), ['lab/ball-2']);
    view.pruneOutlines(['lab/ball-2']);
    expect(outlines.ids).toEqual(['lab/ball-2']);
    expect(view.outlineMesh('lab/ball-2')?.position.x).toBeCloseTo(0.1, 6);
    expect(view.anchors.children).toHaveLength(1);
    // Cabinet closed / no longer outlined: anchor removed.
    outlines.sync([], (id) => view.outlineMesh(id));
    view.pruneOutlines([]);
    expect(outlines.ids).toEqual([]);
    expect(view.anchors.children).toHaveLength(0);
    outlines.dispose();
    view.dispose();
  });

  it('drops outline anchors when its scene is forgotten', () => {
    const { decor, view } = setup();
    const outlines = new Outlines();
    view.fill('lab-scene');
    decor.build('lab-scene');
    outlines.sync(['lab/ball-1'], (id) => view.outlineMesh(id), ['lab/ball-1']);
    expect(view.anchors.children).toHaveLength(1);
    const dropped = view.forget('lab-scene');
    for (const id of dropped) outlines.forget(id);
    expect(dropped).toEqual(['lab/ball-1']);
    expect(view.anchors.children).toHaveLength(0);
    expect(outlines.ids).toEqual([]);
    outlines.dispose();
    view.dispose();
  });
});
