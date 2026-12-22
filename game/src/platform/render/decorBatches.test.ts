import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ItemDefinition } from '../../gameplay/item';
import type { Prop } from '../../gameplay/props';
import { PlacementSchema } from '../../world/definitions';
import { entityFromPlacement, type WorldEntity } from '../../world/World';
import {
  BATCHED_COPIES,
  DecorBatches,
  type DecorMode,
  SMALL_DECOR_M,
  batchable,
  layoutOf,
  smallDecor,
} from './decorBatches';
import { Palette } from './palette';
import { PropCache, type PropPart } from './props';
import { testItem } from './props/testing';

// Decor drawn in batches: per scene and item, one InstancedMesh per part, a matrix per copy;
// copies come and go at once; each scene is built and freed on its own; and everything made for
// them — instance buffers, prop geometries, primitives, materials — is freed in the end, as the
// renderer will (DecorBatches, then its prop cache, primitives and palette).

const DECOR = { tags: ['decor'] };
const column = testItem(
  'hub-column',
  { shape: 'cylinder', size: [0.7, 9, 0.7], color: '#e6e9eb', material: 'satin' },
  { ...DECOR, physical: { massKg: 900, body: 'static' } },
);
// No prop: drawn as its primitive.
const beam = testItem('hub-beam', { size: [26, 0.6, 0.45], material: 'painted' }, DECOR);
const panel = testItem('hub-light', { size: [2.4, 0.08, 0.8], material: 'light' }, DECOR);
const PROP_OF = new Map<string, Prop>([[column.id, 'column']]);

/** What the renderer will wire: the prop cache, its primitives, the palette, the batches. */
function renderer(mode: DecorMode = 'instanced') {
  const scene = new THREE.Group();
  const palette = new Palette();
  const props = new PropCache();
  const primitives = new Map<string, THREE.BufferGeometry>();
  const partsOf = (item: ItemDefinition): readonly PropPart[] => {
    const prop = PROP_OF.get(item.id);
    const parts = prop ? props.get(prop, item.visual.size) : null;
    if (parts) return parts;
    let geometry = primitives.get(item.id);
    if (!geometry) {
      const [w, h, d] = item.visual.size;
      geometry = new THREE.BoxGeometry(w, h, d);
      primitives.set(item.id, geometry);
    }
    return [{ finish: 'body', geometry, casts: true }];
  };
  const decor = new DecorBatches(scene, palette, partsOf, undefined, undefined, mode);
  return { scene, palette, props, primitives, decor };
}

let placed = 0;
const copy = (item: ItemDefinition, x: number, rotationY = 0) =>
  entityFromPlacement(
    'simlab-hub',
    PlacementSchema.parse({ id: `p${++placed}`, item: item.id, position: [x, 0, -3], rotationY }),
    item,
  );

const drawn = (scene: THREE.Object3D) => scene.children as THREE.InstancedMesh[];
const of = (scene: THREE.Object3D, item: ItemDefinition, palette: Palette) =>
  drawn(scene).filter(
    (m) =>
      m.material === palette.surface(item.visual.color, item.visual.material) ||
      (item === column && m.material === palette.finish('stone')),
  );
const pose = ({ pose: p }: WorldEntity) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(...p.position),
    new THREE.Quaternion(...p.rotation),
    new THREE.Vector3(1, 1, 1),
  );
const matrixAt = (mesh: THREE.InstancedMesh, i: number) => mesh.getMatrixAt(i, new THREE.Matrix4());
const expectMatrix = (actual: THREE.Matrix4, expected: THREE.Matrix4) =>
  actual.elements.forEach((v, i) => expect(v).toBeCloseTo(expected.elements[i] ?? NaN, 6));
const disposed = (target: THREE.EventDispatcher<{ dispose: object }>) => {
  const seen = { done: false };
  target.addEventListener('dispose', () => (seen.done = true));
  return seen;
};

describe('decor batches', () => {
  it('draw nothing until the scene is built, then one instanced mesh per part, at the copies’ poses', () => {
    const { scene, palette, props, decor } = renderer();
    const copies = [copy(column, -3.5), copy(column, 3.5, Math.PI / 2), copy(column, 9.5)];
    for (const c of copies) decor.add('simlab-hub', c);
    expect(scene.children).toHaveLength(0);
    decor.build('simlab-hub');
    const parts = props.get('column', column.visual.size) ?? [];
    expect(drawn(scene)).toHaveLength(parts.length); // body and stone
    drawn(scene).forEach((mesh, k) => {
      expect(mesh).toBeInstanceOf(THREE.InstancedMesh);
      expect(mesh.geometry).toBe(parts[k]?.geometry); // shared, not copied
      expect(mesh.count).toBe(3);
      copies.forEach((c, i) => expectMatrix(matrixAt(mesh, i), pose(c)));
      expect(mesh.castShadow).toBe(true);
      expect(mesh.receiveShadow).toBe(true);
    });
    expect(drawn(scene)[0]?.material).toBe(palette.surface('#e6e9eb', 'satin')); // the body
    expect(drawn(scene)[1]?.material).toBe(palette.finish('stone'));
  });

  it('take a copy out at once, the last copy moving into its place', () => {
    const { scene, decor } = renderer();
    const [a, b, c] = [copy(column, -3.5), copy(column, 3.5), copy(column, 9.5)];
    for (const e of [a, b, c]) decor.add('simlab-hub', e);
    decor.build('simlab-hub');
    const before = [...drawn(scene)];
    expect(decor.remove(a.id)).toBe(true);
    expect(drawn(scene)).toEqual(before); // the same meshes, nothing rebuilt
    for (const mesh of drawn(scene)) {
      expect(mesh.count).toBe(2);
      expectMatrix(matrixAt(mesh, 0), pose(c));
      expectMatrix(matrixAt(mesh, 1), pose(b));
    }
    expect(decor.remove(c.id)).toBe(true); // the last one
    for (const mesh of drawn(scene)) expect(mesh.count).toBe(1);
    expect(decor.remove(c.id)).toBe(false);
    expect(decor.remove('simlab-hub/nothing')).toBe(false);
  });

  it('hide a copy where it stands and show it again, hidden through a rebuild (Phú 2026-11-13)', () => {
    const { scene, decor } = renderer();
    const [a, b] = [copy(column, -3.5), copy(column, 3.5)];
    for (const e of [a, b]) decor.add('simlab-hub', e);
    decor.build('simlab-hub');
    const scale = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixScale(m).x;
    expect(decor.hide(a.id, true)).toBe(true);
    for (const mesh of drawn(scene)) {
      expect(scale(matrixAt(mesh, 0))).toBe(0);
      expectMatrix(matrixAt(mesh, 1), pose(b)); // the other copy as it was
    }
    decor.build('simlab-hub'); // rebuilt (a preset changed): still hidden
    for (const mesh of drawn(scene)) expect(scale(matrixAt(mesh, 0))).toBe(0);
    expect(decor.hide(a.id, false)).toBe(true);
    for (const mesh of drawn(scene)) expectMatrix(matrixAt(mesh, 0), pose(a));
    expect(decor.hide('simlab-hub/nothing', true)).toBe(false);
  });

  it('redraw an item when a copy is added after the build, freeing the old meshes', () => {
    const { scene, palette, decor } = renderer();
    decor.add('simlab-hub', copy(beam, 0));
    decor.add('simlab-hub', copy(panel, 0));
    decor.build('simlab-hub');
    const [oldBeam] = of(scene, beam, palette);
    const gone = disposed(oldBeam!);
    const late = copy(beam, 5);
    decor.add('simlab-hub', late);
    const [newBeam] = of(scene, beam, palette);
    expect(gone.done).toBe(true);
    expect(scene.children).not.toContain(oldBeam);
    expect(newBeam?.count).toBe(2);
    expectMatrix(matrixAt(newBeam!, 1), pose(late));
    expect(of(scene, panel, palette)[0]?.count).toBe(1); // the other item untouched
    expect(of(scene, panel, palette)[0]?.castShadow).toBe(false); // lit: never casts
  });

  it('build and free each scene on its own; a built scene without decor draws a later copy', () => {
    const { scene, decor } = renderer();
    const here = copy(column, 0);
    decor.add('simlab-hub', here);
    decor.build('simlab-hub');
    const hub = [...drawn(scene)];
    const there = copy(beam, 18);
    decor.add('physics-lab', there);
    decor.build('physics-lab');
    const lab = drawn(scene).filter((m) => !hub.includes(m));
    expect(lab).toHaveLength(1);
    const freed = disposed(lab[0]!);
    decor.clear('physics-lab');
    expect(freed.done).toBe(true);
    expect(drawn(scene)).toEqual(hub); // the hub's stay as they were
    expect(decor.remove(there.id)).toBe(false); // forgotten with its scene
    expect(decor.remove(here.id)).toBe(true);
    decor.build('teacher-room'); // nothing in it yet
    decor.add('teacher-room', copy(beam, 0));
    expect(drawn(scene).filter((m) => !hub.includes(m))).toHaveLength(1);
  });

  it('free everything made for them in the end: meshes, buffers, geometries, materials', () => {
    const { scene, palette, props, primitives, decor } = renderer();
    const freed = new Map<unknown, boolean>(); // everything drawn with, and whether it was freed
    const track = (thing: unknown) => {
      if (freed.has(thing)) return;
      freed.set(thing, false);
      (thing as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () =>
        freed.set(thing, true),
      );
    };
    scene.addEventListener('childadded', ({ child }) => {
      const mesh = child as THREE.InstancedMesh;
      for (const thing of [mesh, mesh.geometry, mesh.material]) track(thing);
    });
    for (const [room, x] of [
      ['simlab-hub', 0],
      ['physics-lab', 18],
    ] as const) {
      for (const item of [column, beam, panel]) decor.add(room, copy(item, x));
      decor.build(room);
    }
    decor.add('simlab-hub', copy(column, 3)); // the columns redrawn
    decor.build('simlab-hub'); // and the whole hub
    decor.clear('physics-lab');
    decor.dispose();
    props.dispose();
    for (const geometry of primitives.values()) geometry.dispose();
    palette.dispose();
    expect(scene.children).toHaveLength(0);
    expect([...freed].filter(([, done]) => !done)).toEqual([]);
    // 4 meshes per build (column: body and stone; beam; panel), two builds each for the hub,
    // the columns redrawn once; 4 geometries and 4 materials, shared by both scenes.
    const meshes = [...freed.keys()].filter((t) => t instanceof THREE.InstancedMesh);
    expect(meshes).toHaveLength(4 + 4 + 2 + 4);
    expect(freed.size).toBe(14 + 4 + 4);
  });

  // 2026-12-13 (N11 Tier 2, item C): a doorway's frame is drawn while either room it joins is.
  it('batch copies in a shared wall apart, named by both rooms, still lit with their own room', () => {
    const { scene, decor } = renderer();
    const inRoom = copy(beam, 0);
    const inWall = copy(beam, 5);
    decor.add('simlab-hub', inRoom);
    decor.add('simlab-hub', inWall, ['simlab-hub', 'hub-annex']);
    decor.build('simlab-hub');
    expect(drawn(scene)).toHaveLength(2); // the same item, two batches
    const own = drawn(scene).find((m) => !decor.sharedOf(m));
    const wall = drawn(scene).find((m) => decor.sharedOf(m));
    expect(decor.sharedOf(own!)).toBeUndefined();
    expect(decor.sharedOf(wall!)).toEqual(['simlab-hub', 'hub-annex']);
    expect(own?.count).toBe(1);
    expect(wall?.count).toBe(1);
    expectMatrix(matrixAt(wall!, 0), pose(inWall));
    // Its placement's room still lights and darkens it.
    expect(decor.roomOf(wall!)).toBe('simlab-hub');
    expect(decor.remove(inWall.id)).toBe(true);
    expect(wall?.count).toBe(0);
    decor.clear('simlab-hub');
    expect(decor.sharedOf(wall!)).toBeUndefined(); // forgotten with its mesh
  });

  it('accept only decor with nothing to do and nothing of its own to show', () => {
    expect(DecorBatches.accepts(column)).toBe(true);
    expect(DecorBatches.accepts(testItem('plain'))).toBe(false); // not tagged
    const refused: [Record<string, unknown>, Record<string, unknown>][] = [
      [{}, { interactions: ['inspect'] }],
      [{}, { physical: { massKg: 1, body: 'dynamic' } }],
      [{ label: { text: 'SIMLAB' } }, {}],
      [{ screen: 'status' }, {}],
      [{ stream: { length: 0.3, color: '#9fd3ff' } }, {}],
      [{ openBox: { center: [0, 0, -0.2], size: [1, 1, 0.1] } }, {}],
      [{ model: 'desk' }, {}],
      [{}, { dropTower: { landing: [0, 0, 0], ballRadius: 0.02 } }],
    ];
    for (const [visual, fields] of refused) {
      expect(DecorBatches.accepts(testItem('x', visual, { ...DECOR, ...fields }))).toBe(false);
    }
  });
});

// 2026-12-13 (N11 Tier 2, item A): static batching. At Low and Medium the renderer draws decor
// per room and material — one BatchedMesh holding every part of that look, whatever its item —
// instead of one InstancedMesh per part of each item; a copy is hidden, taken out or added in place.
describe('decor in static batches', () => {
  // The same painted grey as the beam (one palette material), in another shape.
  const shelf = testItem('hub-shelf', { size: [2, 0.1, 0.5], material: 'painted' }, DECOR);
  // See-through: no static batch holds it.
  const vase = testItem('hub-vase', { size: [0.3, 0.5, 0.3], material: 'glass' }, DECOR);

  const batchedRenderer = () => renderer('batched');
  const batches = (scene: THREE.Object3D) =>
    scene.children.filter((c): c is THREE.BatchedMesh => c instanceof THREE.BatchedMesh);
  const instanced = (scene: THREE.Object3D) =>
    scene.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh);
  const inRoom = (item: ItemDefinition, roomId: string, x: number) =>
    entityFromPlacement(
      roomId,
      PlacementSchema.parse({ id: `p${++placed}`, item: item.id, position: [x, 0, -3] }),
      item,
    );
  const matricesOf = (decor: DecorBatches, scene: string, item: ItemDefinition) =>
    decor
      .drawnParts(scene)
      .filter((p) => p.item === item)
      .map((p) => p.matrices);
  const scaleOf = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixScale(m).x;

  it('draw one batch per room and material, whatever the item, an instance per copy of each part', () => {
    const { scene, palette, decor } = batchedRenderer();
    const copies = [copy(beam, 0), copy(beam, 4), copy(shelf, 8)];
    for (const c of copies) decor.add('simlab-hub', c);
    decor.add('simlab-hub', copy(panel, 0)); // lit: its own material, never casts
    decor.build('simlab-hub');
    const painted = palette.surface('#808080', 'painted');
    expect(batches(scene)).toHaveLength(2); // the painted beam and shelf together; the panel
    expect(instanced(scene)).toHaveLength(0);
    const [grey] = batches(scene).filter((m) => m.material === painted);
    expect(grey?.instanceCount).toBe(3);
    expect(grey?.castShadow).toBe(true);
    expect(grey?.receiveShadow).toBe(true);
    // Never culled or sorted per instance: no work a frame.
    expect(grey?.perObjectFrustumCulled).toBe(false);
    expect(grey?.sortObjects).toBe(false);
    expect(matricesOf(decor, 'simlab-hub', beam)[0]?.map((m) => m.elements)).toEqual(
      [copies[0]!, copies[1]!].map((c) => pose(c).elements.map((v) => Math.fround(v))),
    );
    expect(batches(scene).find((m) => m.material !== painted)?.castShadow).toBe(false);
    for (const mesh of batches(scene)) expect(decor.roomOf(mesh)).toBe('simlab-hub');
  });

  it('keep an item of many copies instanced: one draw for all, where a batch would draw each', () => {
    const { scene, decor } = batchedRenderer();
    for (let i = 0; i < BATCHED_COPIES + 1; i++) decor.add('simlab-hub', copy(beam, 2 * i));
    for (let i = 0; i < BATCHED_COPIES; i++) decor.add('simlab-hub', copy(shelf, 2 * i));
    decor.build('simlab-hub');
    expect(instanced(scene).map((m) => [m.name, m.count])).toEqual([
      ['decor:hub-beam@simlab-hub', BATCHED_COPIES + 1],
    ]);
    expect(batches(scene).map((m) => m.instanceCount)).toEqual([BATCHED_COPIES]); // the shelves
  });

  // N11 wing entry (2026-12-14): Medium batches only the small items (a shelf's parts), the
  // furniture instanced as before (the overdraw of unsorted batches).
  it('batch only the small items in small mode, the furniture instanced', () => {
    const { scene, palette, decor } = renderer('small');
    const mass = testItem('hub-mass', { size: [0.06, 0.04, 0.06], material: 'painted' }, DECOR);
    const vane = testItem(
      'hub-vane',
      { size: [SMALL_DECOR_M, 0.1, 0.1], material: 'painted' },
      DECOR,
    );
    expect([mass, vane, shelf, beam].map(smallDecor)).toEqual([true, true, false, false]);
    decor.add('simlab-hub', copy(mass, 0));
    decor.add('simlab-hub', copy(mass, 1));
    decor.add('simlab-hub', copy(vane, 2));
    decor.add('simlab-hub', copy(shelf, 4));
    decor.add('simlab-hub', copy(beam, 8));
    decor.build('simlab-hub');
    const painted = palette.surface('#808080', 'painted');
    expect(batches(scene).map((m) => [m.material === painted, m.instanceCount])).toEqual([
      [true, 3], // both masses and the vane: one draw
    ]);
    expect(
      instanced(scene)
        .map((m) => m.name)
        .sort(),
    ).toEqual(['decor:hub-beam@simlab-hub', 'decor:hub-shelf@simlab-hub']);
    decor.mode = 'instanced'; // High: nothing batched
    expect(batches(scene)).toHaveLength(0);
    expect(instanced(scene)).toHaveLength(4);
  });

  it('keep a see-through part instanced', () => {
    const { scene, decor } = batchedRenderer();
    decor.add('simlab-hub', copy(vase, 0));
    decor.add('simlab-hub', copy(beam, 0));
    decor.build('simlab-hub');
    expect(batches(scene)).toHaveLength(1); // the beam
    expect(instanced(scene).map((m) => m.name)).toEqual(['decor:hub-vase@simlab-hub']);
  });

  it('batch each room apart, so a room sleeps or hides with its own; build a room on its own', () => {
    const { scene, decor } = batchedRenderer();
    decor.add('physics-lab', inRoom(beam, 'physics-lab', 0));
    decor.add('physics-lab', inRoom(beam, 'phys-kinematics', 0));
    decor.add('physics-lab', inRoom(shelf, 'phys-kinematics', 2));
    expect(decor.roomsOf('physics-lab').sort()).toEqual(['phys-kinematics', 'physics-lab']);
    decor.buildRoom('physics-lab', 'phys-kinematics'); // a load's slice: this room alone
    expect(batches(scene).map((m) => decor.roomOf(m))).toEqual(['phys-kinematics']);
    expect(batches(scene)[0]?.instanceCount).toBe(2);
    // A copy added to the built room is drawn at once; one in a room not built yet waits.
    decor.add('physics-lab', inRoom(beam, 'phys-kinematics', 4));
    decor.add('physics-lab', inRoom(shelf, 'physics-lab', 4));
    expect(batches(scene)).toHaveLength(1);
    expect(batches(scene)[0]?.instanceCount).toBe(3);
    decor.build('physics-lab'); // the rest; the room built already is not built again
    const kinematics = batches(scene).filter((m) => decor.roomOf(m) === 'phys-kinematics');
    expect(kinematics).toHaveLength(1);
    expect(batches(scene).filter((m) => decor.roomOf(m) === 'physics-lab')).toHaveLength(1);
    expect(decor.meshesOf('physics-lab')).toHaveLength(2);
  });

  it('take a copy out of its batch and put it back in place: hidden, or one part drawn by its view', () => {
    const { scene, palette, decor } = batchedRenderer();
    const [a, b] = [copy(beam, 0), copy(beam, 4)];
    for (const e of [a, b]) decor.add('simlab-hub', e);
    // A viewed entity's body in the beams' look: in their batch.
    const knob = copy(shelf, 8);
    const material = palette.surface('#808080', 'painted');
    const part = { geometry: new THREE.BoxGeometry(0.1, 0.1, 0.1), material, casts: true };
    decor.addPart('simlab-hub', knob, 'body:knob', part);
    decor.build('simlab-hub');
    const [mesh] = batches(scene);
    const before = (mesh as unknown as { _matricesTexture: THREE.DataTexture })._matricesTexture
      .version;
    decor.hide(a.id, true); // an emergency's fall: drawn at no size where it stands
    expect(matricesOf(decor, 'simlab-hub', beam)[0]!.map(scaleOf)).toEqual([0, 1]);
    // Its matrices changed (a shadow drawn with it is drawn again: shadowCache.ts).
    expect(
      (mesh as unknown as { _matricesTexture: THREE.DataTexture })._matricesTexture.version,
    ).toBeGreaterThan(before);
    decor.hide(a.id, false);
    expect(matricesOf(decor, 'simlab-hub', beam)[0]!.map(scaleOf)).toEqual([1, 1]);
    // A body focused or outlined: drawn by its own mesh, out of the batch meanwhile.
    decor.hidePart(knob.id, 'body:knob', true);
    expect(matricesOf(decor, 'simlab-hub', shelf)[0]!.map(scaleOf)).toEqual([0]);
    decor.hidePart(knob.id, 'body:knob', false);
    expect(matricesOf(decor, 'simlab-hub', shelf)[0]!.map((m) => m.elements)).toEqual([
      pose(knob).elements.map((v) => Math.fround(v)),
    ]);
    expect(batches(scene)).toEqual([mesh]); // all in place: nothing drawn again
    part.geometry.dispose();
  });

  it('take a copy out at once and add one in its place, the batch drawn again only when full', () => {
    const { scene, decor } = batchedRenderer();
    const [a, b, c] = [copy(beam, 0), copy(beam, 4), copy(beam, 8)];
    for (const e of [a, b, c]) decor.add('simlab-hub', e);
    decor.build('simlab-hub');
    const [mesh] = batches(scene);
    expect(decor.remove(a.id)).toBe(true);
    expect(batches(scene)).toEqual([mesh]); // in place
    expect(mesh?.instanceCount).toBe(2);
    expect(matricesOf(decor, 'simlab-hub', beam)[0]!.map((m) => m.elements[12])).toEqual([8, 4]);
    const d = copy(beam, 12);
    decor.add('simlab-hub', d); // into the instance a's leaving freed
    expect(batches(scene)).toEqual([mesh]);
    expect(mesh?.instanceCount).toBe(3);
    const e = copy(beam, 16);
    const gone = disposed(mesh!);
    decor.add('simlab-hub', e); // full: drawn again, one bigger
    expect(gone.done).toBe(true);
    expect(batches(scene)).toHaveLength(1);
    expect(batches(scene)[0]?.instanceCount).toBe(4);
    expect(matricesOf(decor, 'simlab-hub', beam)[0]!.map((m) => m.elements[12])).toEqual([
      8, 4, 12, 16,
    ]);
  });

  it('draw again the other way when the preset changes, and free everything in the end', () => {
    const { scene, palette, props, primitives, decor } = batchedRenderer();
    const freed: { done: boolean }[] = [];
    scene.addEventListener('childadded', ({ child }) => freed.push(disposed(child as THREE.Mesh)));
    for (const item of [column, beam, shelf, vase]) decor.add('simlab-hub', copy(item, 0));
    decor.build('simlab-hub');
    const statics = batches(scene).length;
    decor.mode = 'instanced'; // High: one instanced mesh per part of each item
    expect(batches(scene)).toHaveLength(0);
    const parts = (props.get('column', column.visual.size)?.length ?? 0) + 3;
    expect(instanced(scene)).toHaveLength(parts);
    decor.mode = 'batched';
    expect(batches(scene)).toHaveLength(statics);
    expect(instanced(scene)).toHaveLength(1); // the vase
    decor.dispose();
    expect(scene.children).toHaveLength(0);
    expect(freed.length).toBe(statics + 1 + parts + statics + 1); // every mesh ever made (the vase in each)…
    expect(freed.filter((f) => !f.done)).toEqual([]); // …freed
    props.dispose();
    for (const geometry of primitives.values()) geometry.dispose();
    palette.dispose();
  });

  it('batch a shared wall apart from its room', () => {
    const { scene, decor } = batchedRenderer();
    decor.add('simlab-hub', copy(beam, 0));
    decor.add('simlab-hub', copy(beam, 5), ['simlab-hub', 'hub-annex']);
    decor.build('simlab-hub');
    expect(batches(scene)).toHaveLength(2);
    expect(batches(scene).map((m) => decor.sharedOf(m) ?? null)).toContainEqual([
      'simlab-hub',
      'hub-annex',
    ]);
  });

  it('hold only what one BatchedMesh can: a layout alike, one opaque look of no pass of its own', () => {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const plane = new THREE.PlaneGeometry(1, 1);
    expect(layoutOf(box)).toBe(layoutOf(plane)); // position, normal, uv; indexed
    expect(layoutOf(box.toNonIndexed())).not.toBe(layoutOf(box));
    const ranged = box.clone();
    ranged.setDrawRange(0, 6);
    expect(layoutOf(ranged)).toBeNull();
    expect(batchable(new THREE.MeshStandardMaterial())).toBe(true);
    expect(batchable(new THREE.MeshStandardMaterial({ transparent: true }))).toBe(false);
    expect(batchable(Object.assign(new THREE.MeshStandardMaterial(), { name: 'glassware' }))).toBe(
      false,
    );
    expect(batchable([new THREE.MeshStandardMaterial()])).toBe(false);
  });
});
