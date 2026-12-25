import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { expectAllFreed, testKit } from '@/biology/view3d/testing';
import { atom3d, type Vec3 } from './atom3d';
import { DEFAULT_VIEW } from '@/ui/three/frame';
import { drawStats } from '@/ui/three/drawStats';
import { VIEW_FOV } from '@/ui/three/camera';
import { buildAtomScene, cloudRadius, ELECTRON_R, GLOW_R, outline, STIR_FOR } from './scene3d';
import { N_MAX, Z_MAX } from './composition';

const len = (p: readonly number[]) => Math.hypot(...p);

describe('atom composition 3D', () => {
  it('draws exactly Z protons, N neutrons and the electrons asked for', () => {
    for (const [z, n, e] of [
      [1, 0, 1],
      [1, 0, 0],
      [6, 6, 6],
      [26, 30, 23],
      [Z_MAX, N_MAX, Z_MAX + 3],
    ] as const) {
      const a = atom3d(z, n, e);
      expect(a.nucleons).toHaveLength(z + n);
      expect(a.proton.filter(Boolean)).toHaveLength(z);
      expect(a.electrons).toHaveLength(e);
    }
  });

  it('keeps nucleons inside the nucleus and electrons outside it, within reach', () => {
    const a = atom3d(26, 30, 26);
    for (const p of a.nucleons) expect(len(p)).toBeLessThanOrEqual(a.R + 1e-9);
    for (const p of a.electrons) {
      expect(len(p)).toBeGreaterThan(a.R + 1);
      expect(len(p)).toBeLessThanOrEqual(a.reach + 1e-9);
    }
  });

  it('frames the nucleus and the electrons drawn, not the empty shell around them', () => {
    const a = atom3d(1, 0, 1);
    const pts = outline(a);
    const far = Math.max(...pts.map(len));
    expect(far).toBeLessThan(a.reach + 0.5);
    for (const e of a.electrons) expect(far).toBeGreaterThanOrEqual(len(e));
    // No electron: only the nucleus is framed.
    expect(Math.max(...outline(atom3d(1, 0, 0)).map(len))).toBeCloseTo(atom3d(1, 0, 0).R + 0.5);
  });

  it('spreads the electrons: none touches another, none covers another in the opening view', () => {
    const l = len(DEFAULT_VIEW);
    const flat = (p: readonly number[]) => {
      const d = DEFAULT_VIEW.reduce((s, v, k) => s + (v / l) * (p[k] ?? 0), 0);
      return p.map((v, k) => v - (d * (DEFAULT_VIEW[k] ?? 0)) / l);
    };
    const gap = (a: readonly number[], b: readonly number[]) =>
      len(a.map((v, k) => v - (b[k] ?? 0)));
    for (let e = 2; e <= Z_MAX + 3; e++) {
      const { electrons } = atom3d(Math.min(e, Z_MAX), Math.min(e, N_MAX), e);
      electrons.forEach((a, i) => {
        for (const b of electrons.slice(0, i)) {
          expect(gap(a, b)).toBeGreaterThan(6 * ELECTRON_R);
          if (e <= 12)
            expect(gap(flat(a), flat(b)), `${String(e)} electrons`).toBeGreaterThan(2 * ELECTRON_R);
        }
      });
    }
  });

  it('scene counts match the model and everything is freed', () => {
    const { kit, track, start } = testKit();
    const s = buildAtomScene(kit, { atom: atom3d(11, 12, 10) });
    expect(s.state()).toEqual({ protons: 11, neutrons: 12, electrons: 10 });
    const count = (name: string) =>
      (kit.scene.getObjectByName(name) as { count?: number } | undefined)?.count;
    expect(count('atom-protons')).toBe(11);
    expect(count('atom-neutrons')).toBe(12);
    expect(count('atom-electrons')).toBe(10);
    expectAllFreed(kit, track, start);
  });

  it('each proton shows one "+" on the side turned to the camera, wherever that is', () => {
    const { kit, track, start } = testKit();
    const atom = atom3d(6, 6, 6);
    buildAtomScene(kit, { atom });
    const plus = kit.scene.getObjectByName('atom-plus') as THREE.InstancedMesh;
    const protons = atom.nucleons.filter((_, i) => atom.proton[i]);
    expect(plus.count).toBe(protons.length);
    const camera = new THREE.PerspectiveCamera();
    const eyes: Vec3[] = [
      [0, 0, 12],
      [-9, 5, -3],
    ];
    for (const eye of eyes) {
      camera.position.set(...eye);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      const none = null as never;
      kit.scene.onBeforeRender(none, kit.scene, camera, none, none, none);
      const m = new THREE.Matrix4();
      const facing = camera.getWorldDirection(new THREE.Vector3()).negate();
      protons.forEach((p, i) => {
        plus.getMatrixAt(i, m);
        const sign = new THREE.Vector3().setFromMatrixPosition(m);
        const ball = new THREE.Vector3(...p);
        // Just off the ball (radius ½), on the straight line to the eye, its face to the camera.
        expect(sign.distanceTo(ball)).toBeCloseTo(0.51);
        expect(ball.distanceTo(camera.position) - sign.distanceTo(camera.position)).toBeCloseTo(
          0.51,
        );
        expect(new THREE.Vector3().setFromMatrixColumn(m, 2).dot(facing)).toBeCloseTo(1);
      });
    }
    expectAllFreed(kit, track, start);
  });

  it('stirs a little at first, each particle near its place, then rests there for good', () => {
    const { kit, track, start } = testKit();
    const atom = atom3d(6, 6, 6);
    let rests = 0;
    const s = buildAtomScene(kit, { atom, onRest: () => rests++ });
    const dots = kit.scene.getObjectByName('atom-electrons') as THREE.InstancedMesh;
    const glow = kit.scene.getObjectByName('atom-glow') as THREE.Points;
    const m = new THREE.Matrix4();
    const off = () =>
      atom.electrons.map((p, i) => {
        dots.getMatrixAt(i, m);
        const now = new THREE.Vector3().setFromMatrixPosition(m);
        // The glow goes with its electron; no electron ever enters the nucleus.
        const g = new THREE.Vector3().fromBufferAttribute(
          glow.geometry.getAttribute('position'),
          i,
        );
        expect(g.distanceTo(now)).toBeLessThan(1e-5);
        expect(now.length()).toBeGreaterThan(atom.R + GLOW_R);
        return now.distanceTo(new THREE.Vector3(...p));
      });
    expect(Math.max(...off())).toBeLessThan(1e-6);
    for (let t = 0; t < STIR_FOR / 2; t += 0.05) s.tick?.(0.05);
    expect(Math.max(...off())).toBeGreaterThan(0.05);
    expect(Math.max(...off())).toBeLessThan(ELECTRON_R * 3);
    expect(rests).toBe(0);
    for (let t = 0; t < STIR_FOR; t += 0.05) s.tick?.(0.05);
    expect(Math.max(...off())).toBeLessThan(1e-6);
    expect(rests).toBe(1);
    expectAllFreed(kit, track, start);
  });

  it('every electron lies in the cloud, not beside it, from any side', () => {
    for (const [z, n] of [
      [1, 0],
      [2, 2],
      [6, 6],
      [Z_MAX, N_MAX],
    ] as const) {
      const { kit, track, start } = testKit();
      const atom = atom3d(z, n, z);
      buildAtomScene(kit, { atom });
      const cloud = kit.scene.getObjectByName('atom-cloud') as THREE.Points;
      const puffs = cloud.geometry.getAttribute('position');
      const size =
        (cloud.material as THREE.PointsMaterial).size * Math.tan((VIEW_FOV * Math.PI) / 360);
      for (const p of atom.electrons) expect(Math.hypot(...p)).toBeLessThan(cloudRadius(atom));
      // Along each axis of sight: how much of the cloud stands where an electron is seen.
      for (const [a, b] of [
        [0, 1],
        [1, 2],
        [0, 2],
      ] as const) {
        const depth = (x: number, y: number) => {
          let sum = 0;
          for (let k = 0; k < puffs.count; k++) {
            const d = Math.hypot(puffs.getComponent(k, a) - x, puffs.getComponent(k, b) - y);
            const t = Math.min(1, d / (size / 2));
            sum += (1 - t) ** 2 * (1 + 2 * t);
          }
          return sum;
        };
        const middle = depth(0, 0);
        for (const p of atom.electrons)
          expect(depth(p[a], p[b]), `Z = ${String(z)}`).toBeGreaterThan(0.25 * middle);
      }
      expectAllFreed(kit, track, start);
    }
  });

  it('an ion without electrons has no cloud, the heaviest atom keeps to the draw budget', () => {
    const { kit, track, start } = testKit();
    buildAtomScene(kit, { atom: atom3d(1, 0, 0) });
    for (const name of ['atom-electrons', 'atom-glow', 'atom-cloud'])
      expect(kit.scene.getObjectByName(name)).toBeUndefined();
    expectAllFreed(kit, track, start);
    const big = testKit();
    buildAtomScene(big.kit, { atom: atom3d(Z_MAX, N_MAX, Z_MAX + 3) });
    const stats = drawStats(big.kit.scene);
    expect(stats.calls).toBeLessThanOrEqual(6);
    expect(stats.triangles).toBeLessThan(60_000);
    expectAllFreed(big.kit, big.track, big.start);
  });

  it('hydrogen-1 has no neutron mesh', () => {
    const { kit, track, start } = testKit();
    const s = buildAtomScene(kit, { atom: atom3d(1, 0, 1) });
    expect(s.state()).toEqual({ protons: 1, neutrons: 0, electrons: 1 });
    expect(kit.scene.getObjectByName('atom-neutrons')).toBeUndefined();
    expectAllFreed(kit, track, start);
  });
});
