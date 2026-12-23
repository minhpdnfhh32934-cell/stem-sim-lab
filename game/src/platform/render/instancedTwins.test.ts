import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { Assembly } from './assembly';
import { Finishes, REFLECTING } from './finishes';
import { InstancedTwins } from './instancedTwins';
import { GLASSWARE, LOOKS, STEAM } from './looks';
import { nodeLookOf, setNodeLook } from './nodeLooks';
import { FINISHES, Palette } from './palette';
import { QUALITY } from './quality';

// 2026-12-13 (N11 weak-machine study, docs/phase-n11-perf.md): 16 materials drawn by plain and
// instanced meshes alike made three derive a program again on 841 draws of the Physics Lab a frame.
// Instanced meshes now draw a twin of each shared material (instancedTwins.ts, finishes.ts).

const box = () => new THREE.BoxGeometry(1, 1, 1);
const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const done of cleanup.splice(0)) done();
});

/** A palette and the finishes of `quality`, freed after the test. */
function setUp(quality = QUALITY.medium) {
  const palette = new Palette();
  const finishes = new Finishes(quality);
  cleanup.push(() => {
    finishes.dispose();
    palette.dispose();
  });
  return { palette, finishes };
}

/** How many of three's program kinds each material is drawn with (plain, instanced) under `root`. */
function kindsByMaterial(root: THREE.Object3D): Map<THREE.Material, Set<string>> {
  const kinds = new Map<THREE.Material, Set<string>>();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const m of [o.material as THREE.Material | THREE.Material[]].flat()) {
      if (!kinds.has(m)) kinds.set(m, new Set());
      kinds.get(m)?.add(o instanceof THREE.InstancedMesh ? 'instanced' : 'plain');
    }
  });
  return kinds;
}

describe('instanced twins (instancedTwins.ts)', () => {
  it('makes one twin per source, alike, sharing its notes and defines but not its object', () => {
    const twins = new InstancedTwins();
    const source = new THREE.MeshStandardMaterial({ color: '#b4bcc4', roughness: 0.3 });
    source.userData.finish = 'steel';
    source.defines = { ...source.defines, OWN: '' };
    setNodeLook(source, { kind: 'glass-edge' });
    const twin = twins.of(source);
    expect(twin).not.toBe(source);
    expect(twins.of(source)).toBe(twin); // once
    expect(twin.color.getHexString()).toBe('b4bcc4');
    expect(twin.roughness).toBe(0.3);
    expect(twin.userData).toBe(source.userData); // a charred flag noted on one is on both
    expect(twin.defines).toEqual(source.defines);
    expect(twin.defines).not.toBe(source.defines);
    expect(nodeLookOf(twin)).toEqual({ kind: 'glass-edge' });
    expect(twins.sourceOf(twin)).toBe(source);
    expect(twins.sourceOf(source)).toBeUndefined();
    expect(twins.twinOf(source)).toBe(twin);
    twins.dispose();
  });

  it('carries a colour and a glow changed on the source to the twin each frame', () => {
    const twins = new InstancedTwins();
    const source = new THREE.MeshStandardMaterial({ color: '#59636e' });
    const twin = twins.of(source);
    source.color.set('#202020'); // charred
    source.emissive.set('#334455'); // focused
    source.emissiveIntensity = 0.4; // the darkroom's flow
    twins.sync();
    expect(twin.color.getHexString()).toBe('202020');
    expect(twin.emissive.getHexString()).toBe('334455');
    expect(twin.emissiveIntensity).toBe(0.4);
    twins.dispose();
  });

  it('frees a twin with its source, and every twin at its end', () => {
    const twins = new InstancedTwins();
    const a = new THREE.MeshStandardMaterial();
    const b = new THREE.MeshStandardMaterial();
    const [ta, tb] = [twins.of(a), twins.of(b)];
    const freed = new Set<THREE.Material>();
    for (const t of [ta, tb]) t.addEventListener('dispose', () => freed.add(t));
    a.dispose();
    expect(freed.has(ta)).toBe(true);
    expect(twins.size).toBe(1);
    twins.dispose();
    expect(freed.has(tb)).toBe(true);
    expect(twins.size).toBe(0);
    expect(twins.of(a)).not.toBe(ta); // a new one if asked again
    twins.dispose();
  });
});

describe('finishes give instanced meshes the twins of shared materials (N11)', () => {
  it('an instanced mesh draws the twin, a plain one the source, whatever the order', () => {
    const { palette, finishes } = setUp();
    const steel = palette.finish('steel');
    const root = new THREE.Group();
    const decor = new THREE.InstancedMesh(box(), steel, 3);
    const prop = new THREE.Mesh(box(), steel);
    root.add(decor, prop);
    finishes.adopt(root);
    expect(prop.material).toBe(steel);
    expect(finishes.instanced.sourceOf(decor.material)).toBe(steel);
    finishes.adopt(root); // again: the same twin
    expect(finishes.instanced.size).toBe(1);
    // A plain copy made of the batch (an emergency's fall) gets the source back once adopted.
    const fallen = new THREE.Mesh(box(), decor.material);
    finishes.adopt(fallen);
    expect(fallen.material).toBe(steel);
    expect([...kindsByMaterial(root).values()].every((k) => k.size === 1)).toBe(true);
  });

  // 2026-12-13 (N11 Tier 2): decor's static batches are a third kind of draw (three's `batching`).
  it('a static batch draws a twin of its own, the instanced and plain meshes theirs', () => {
    const { palette, finishes } = setUp();
    const steel = palette.finish('steel');
    const root = new THREE.Group();
    const batch = new THREE.BatchedMesh(1, 24, 36, steel);
    const decor = new THREE.InstancedMesh(box(), steel, 3);
    const prop = new THREE.Mesh(box(), steel);
    root.add(batch, decor, prop);
    finishes.adopt(root);
    expect(prop.material).toBe(steel);
    expect(finishes.batched.sourceOf(batch.material)).toBe(steel);
    expect(finishes.instanced.sourceOf(decor.material)).toBe(steel);
    expect(batch.material).not.toBe(decor.material);
    expect(finishes.sourceOf(batch.material)).toBe(steel);
    finishes.adopt(root); // again: the same twins
    expect(finishes.batched.size).toBe(1);
    expect(finishes.instanced.size).toBe(1);
    // Any look of its own too (a control's trim, drawn plain or instanced elsewhere): a twin…
    const own = new THREE.MeshStandardMaterial();
    const alone = new THREE.BatchedMesh(1, 24, 36, own);
    finishes.adopt(alone);
    expect(finishes.batched.sourceOf(alone.material)).toBe(own);
    // …but for a look with a shader of its own, left as it is.
    const custom = new THREE.MeshStandardMaterial();
    custom.onBeforeCompile = () => undefined;
    const shaded = new THREE.BatchedMesh(1, 24, 36, custom);
    finishes.adopt(shaded);
    expect(shaded.material).toBe(custom);
    shaded.dispose();
    custom.dispose();
    // A focus's glow on the source reaches the twin each frame.
    steel.emissive.set('#123456');
    finishes.update(1 / 60, new THREE.Vector3());
    expect((batch.material as THREE.MeshStandardMaterial).emissive.getHexString()).toBe('123456');
    batch.dispose();
    alone.dispose();
    own.dispose();
  });

  it('twins the entities’ paints and the assemblies’ shared looks; leaves an instanced mesh’s own', () => {
    const { finishes } = setUp();
    const paint = new THREE.MeshStandardMaterial({ color: '#59636e', ...LOOKS.painted });
    paint.userData.look = 'painted';
    const kit = new Assembly();
    const rubber = kit.own(new THREE.MeshStandardMaterial({ color: '#202428', ...LOOKS.rubber }));
    const own = new THREE.MeshStandardMaterial({ color: '#ff0000' }); // a bench's atoms, say
    const mist = new THREE.MeshBasicMaterial({ name: STEAM, transparent: true });
    const meshes = [paint, rubber, own, mist].map((m) => new THREE.InstancedMesh(box(), m, 2));
    for (const mesh of meshes) finishes.adopt(mesh);
    expect(finishes.instanced.sourceOf(meshes[0]!.material)).toBe(paint);
    expect(finishes.instanced.sourceOf(meshes[1]!.material)).toBe(rubber);
    expect(meshes[2]!.material).toBe(own);
    expect(meshes[3]!.material).toBe(mist);
    kit.dispose();
  });

  it('a twin made after the preset changed its source gives back the builder’s glass and metal', () => {
    const { palette, finishes } = setUp(QUALITY.medium);
    const environment = new THREE.Texture();
    finishes.set(QUALITY.medium, environment, 0);
    const glass = palette.finish('glass');
    const steel = palette.finish('steel');
    expect(glass.name).toBe(GLASSWARE);
    // The props first: their sources take Medium's filter and full metal.
    finishes.adopt(
      new THREE.Group().add(new THREE.Mesh(box(), glass), new THREE.Mesh(box(), steel)),
    );
    expect(glass.color.getHex()).toBe(0x000000);
    expect(steel.metalness).toBe(REFLECTING);
    // Then the decor: twins made of the changed sources.
    const glassBatch = new THREE.InstancedMesh(box(), glass, 2);
    const steelBatch = new THREE.InstancedMesh(box(), steel, 2);
    finishes.adopt(new THREE.Group().add(glassBatch, steelBatch));
    const glassTwin = glassBatch.material;
    const steelTwin = steelBatch.material;
    expect(glassTwin).not.toBe(glass);
    expect(glassTwin.blending).toBe(THREE.MultiplyBlending);
    // Low: no filter, no reflection: both as the builder made them.
    finishes.set(QUALITY.low, environment, 0);
    finishes.adopt(glassBatch);
    finishes.adopt(steelBatch);
    expect(glassTwin.color.getHexString()).toBe(FINISHES.glass.color.slice(1));
    expect(glassTwin.opacity).toBe(FINISHES.glass.opacity);
    expect(glassTwin.blending).toBe(THREE.NormalBlending);
    expect(glass.color.getHexString()).toBe(FINISHES.glass.color.slice(1)); // its source too
    expect(steelTwin.metalness).toBe(LOOKS.metal.metalness);
    expect(steelTwin.envMap).toBeNull();
  });

  it('the glassware sheen’s instanced copies draw its twin', () => {
    const { finishes } = setUp(QUALITY.high);
    const glass = new THREE.MeshStandardMaterial({ name: GLASSWARE, transparent: true });
    glass.userData.finish = 'glass';
    const batch = new THREE.InstancedMesh(box(), glass, 2);
    const vessel = new THREE.Mesh(box(), glass);
    finishes.adopt(new THREE.Group().add(batch, vessel));
    const plainSheen = finishes.sheenOf(vessel) as THREE.Mesh;
    const copies = finishes.sheenOf(batch) as THREE.InstancedMesh;
    expect(plainSheen.material).toBe(finishes.sheen);
    expect(finishes.instanced.sourceOf(copies.material as THREE.Material)).toBe(finishes.sheen);
    expect(copies.material).not.toBe(finishes.sheen);
  });

  it('follows a source’s glow on its twin each frame (the darkroom’s spectrum, a focus)', () => {
    const { palette, finishes } = setUp();
    const red = palette.finish('spectrum-red');
    const batch = new THREE.InstancedMesh(box(), red, 2);
    finishes.adopt(batch);
    red.emissiveIntensity = 0.3;
    finishes.update(1 / 60, new THREE.Vector3());
    expect(batch.material.emissiveIntensity).toBe(0.3);
  });
});
