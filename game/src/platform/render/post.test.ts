import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SolidAoPass } from './post';

// High's ambient occlusion draws the scene again in normals (SolidAoPass): see-through objects
// hidden for it, every other mesh three would draw given its kind's normals material, then all
// put back. Its walk leaves out what three would not draw (perf audit 2026-12-16).

function scene() {
  const s = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const box = new THREE.BoxGeometry();
  const solid = () => new THREE.Mesh(box, new THREE.MeshStandardMaterial());
  const drawn = solid();
  const hiddenGroup = new THREE.Group();
  hiddenGroup.visible = false;
  const underHidden = solid();
  hiddenGroup.add(underHidden);
  const otherLayer = solid();
  otherLayer.layers.set(5);
  const glass = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ transparent: true }));
  const inGlass = solid();
  glass.add(inGlass);
  const deep = new THREE.Group();
  const nested = solid();
  deep.add(new THREE.Group().add(nested));
  s.add(drawn, hiddenGroup, otherLayer, glass, deep);
  const pass = new SolidAoPass(s, camera, 64, 64);
  const walk = pass as unknown as {
    _overrideVisibility(): void;
    _restoreVisibility(): void;
    swapped: THREE.Mesh[];
    seeThrough: THREE.Object3D[];
  };
  return { s, camera, pass, walk, drawn, underHidden, otherLayer, glass, inGlass, nested };
}

describe('the normals pass of High’s ambient occlusion', () => {
  it('gives normals only to what three draws, hides the see-through, puts all back', () => {
    const { walk, drawn, underHidden, otherLayer, glass, inGlass, nested } = scene();
    const own = new Map(
      [drawn, underHidden, otherLayer, glass, inGlass, nested].map((m) => [m, m.material]),
    );
    walk._overrideVisibility();
    expect(walk.swapped).toEqual([drawn, nested]);
    expect(drawn.material).toBeInstanceOf(THREE.MeshNormalMaterial);
    expect(nested.material).toBe(drawn.material); // one material per kind
    // Not drawn by three, so left as they are: under a hidden group, on another layer, in glass.
    for (const m of [underHidden, otherLayer, inGlass]) expect(m.material).toBe(own.get(m));
    expect(walk.seeThrough).toEqual([glass]);
    expect(glass.visible).toBe(false);
    walk._restoreVisibility();
    expect(glass.visible).toBe(true);
    for (const [m, material] of own) expect(m.material).toBe(material);
    expect(walk.swapped).toEqual([]);
  });

  it('a mesh on the camera’s layers among others is drawn, so given normals', () => {
    const { walk, camera, otherLayer } = scene();
    camera.layers.enable(5);
    walk._overrideVisibility();
    expect(walk.swapped).toContain(otherLayer);
    walk._restoreVisibility();
  });
});
