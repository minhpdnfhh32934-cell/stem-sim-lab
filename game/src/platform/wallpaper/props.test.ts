import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { paperDart, rubikCube } from './props';

/*
 * Minh's cube and paper dart (Phú 2026-11-30): the cube comes out mixed and is solved a layer at a
 * time, every cubie on the grid between turns; the sheet folds from flat into a dart.
 */

describe("Minh's props", () => {
  it('solve the cube a quarter turn at a time, back to every cubie at home', () => {
    const cube = rubikCube();
    const homes: [number, number, number][] = [];
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) if (x || y || z) homes.push([x, y, z]);
    const moved = (k: number) => {
      cube.solve(k);
      return homes.filter((h, i) => cube.place(i).at.join() !== h.join()).length;
    };
    // Mixed as it comes out; solved at the end.
    expect(moved(0)).toBeGreaterThan(12);
    expect(moved(1)).toBe(0);
    for (const [i] of homes.entries()) {
      expect(cube.place(i).turned.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
    }
    // Between turns every cubie is still a cubie of the grid, turned by quarter turns only.
    for (let k = 0; k <= 1; k += 1 / 64) {
      cube.solve(k);
      for (const [i] of homes.entries()) {
        const { at, turned } = cube.place(i);
        expect(at.every((c) => c === -1 || c === 0 || c === 1)).toBe(true);
        expect(at.some((c) => c !== 0)).toBe(true);
        // Its turn sends the axes onto axes.
        const x = new THREE.Vector3(1, 0, 0).applyQuaternion(turned);
        expect(Math.max(Math.abs(x.x), Math.abs(x.y), Math.abs(x.z))).toBeCloseTo(1, 5);
      }
    }
    cube.dispose();
  });

  it('fold the sheet from flat A4 into a dart: keel below, wings out on top', () => {
    const paper = paperDart();
    const mesh = paper.group.children[0] as THREE.Mesh;
    const points = () => {
      const p = mesh.geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(p, i),
      );
    };
    paper.fold(0);
    const flat = points();
    expect(flat.every((p) => Math.abs(p.y) < 1e-9)).toBe(true);
    const span = (ps: THREE.Vector3[], k: 'x' | 'y' | 'z') =>
      Math.max(...ps.map((p) => p[k])) - Math.min(...ps.map((p) => p[k]));
    expect(span(flat, 'x')).toBeCloseTo(0.21, 6);
    expect(span(flat, 'z')).toBeCloseTo(0.297, 6);
    paper.fold(1);
    const dart = points();
    // Still as long, narrower; nothing below the crease, the wing tips out to either side.
    expect(Math.abs(span(dart, 'z') - 0.297)).toBeLessThan(0.01);
    expect(Math.min(...dart.map((p) => p.y))).toBeGreaterThan(-0.002);
    const tipL = paper.corner('rear', -1, new THREE.Vector3());
    const tipR = paper.corner('rear', 1, new THREE.Vector3());
    expect(tipL.x).toBeLessThan(-0.06);
    expect(tipR.x).toBeCloseTo(-tipL.x, 9);
    // The wing tips level with the top of the keel, a little above it (the wings tilt up a touch).
    expect(tipL.y).toBeGreaterThan(0.02);
    expect(tipL.y).toBeLessThan(0.05);
    // The folded-in corner lies on the wing, between the keel and the tip.
    const front = paper.corner('front', -1, new THREE.Vector3());
    expect(front.x).toBeLessThan(-0.01);
    expect(front.x).toBeGreaterThan(tipL.x);
    paper.dispose();
  });
});
