import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldEntity } from '../../world/World';
import { DecorBatches } from './decorBatches';
import { Finishes } from './finishes';
import { GLASSWARE, STEAM } from './looks';
import { Palette } from './palette';
import { QUALITY } from './quality';

describe("High: steam's mist (finishes.ts, looks.ts STEAM)", () => {
  it('draws a steam puff soft and torn at High (2026-12-14), as built below', () => {
    const mist = new THREE.MeshBasicMaterial({ name: STEAM, transparent: true, opacity: 0.16 });
    const puffs = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), mist, 4);
    const finishes = new Finishes(QUALITY.medium);
    finishes.adopt(puffs);
    expect(mist.defines ?? {}).not.toHaveProperty('WISPS');
    finishes.set(QUALITY.high, null, 0);
    finishes.adopt(puffs);
    expect(mist.defines).toHaveProperty('WISPS');
    expect(mist.opacity).toBe(0.16); // its own opacity stays: only how it fades is shaped
    const shader = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.basic.vertexShader,
      fragmentShader: THREE.ShaderLib.basic.fragmentShader,
    };
    mist.onBeforeCompile(shader as never, {} as never);
    expect(shader.vertexShader).toContain('vWispAt = position * vec3( 2.6, 1.4, 2.6 ) + wispSeed;');
    expect(shader.fragmentShader).toContain('diffuseColor.a *= smoothstep( 0.1, 0.9, facing )');
    finishes.set(QUALITY.medium, null, 0);
    finishes.adopt(puffs);
    expect(mist.defines).not.toHaveProperty('WISPS');
    finishes.dispose();
  });
});

describe('glassware sheen twins on decor batches (finishes.ts + decorBatches.ts)', () => {
  it('disposes each instanced sheen twin and forgets glassware batches when a scene clears', () => {
    const scene = new THREE.Scene();
    const palette = new Palette();
    const finishes = new Finishes(QUALITY.medium);
    const decor = new DecorBatches(
      scene,
      palette,
      () => [],
      (mesh) => finishes.adopt(mesh),
      (mesh) => finishes.release(mesh),
    );
    const geometry = new THREE.CylinderGeometry(0.04, 0.04, 0.1, 12);
    const glass = new THREE.MeshStandardMaterial({
      name: GLASSWARE,
      transparent: true,
      opacity: 0.35,
    });
    const entity = {
      id: 'physics-lab/beaker-1',
      roomId: 'physics-lab',
      item: { id: 'water-beaker-100' },
      pose: { position: [0, 0, 0], rotation: [0, 0, 0, 1] },
      params: {},
    } as unknown as WorldEntity;

    const twins: THREE.InstancedMesh[] = [];
    const disposed = new Set<THREE.InstancedMesh>();

    for (let trip = 0; trip < 3; trip++) {
      decor.addPart('physics-lab', entity, 'glass-part', {
        geometry,
        material: glass,
        casts: false,
      });
      decor.build('physics-lab');
      const [batch] = decor.meshesOf('physics-lab');
      expect(batch).toBeInstanceOf(THREE.InstancedMesh);
      const sheen = finishes.sheenOf(batch!);
      expect(sheen).toBeInstanceOf(THREE.InstancedMesh);
      const twin = sheen as THREE.InstancedMesh;
      twins.push(twin);
      twin.addEventListener('dispose', () => disposed.add(twin));

      decor.clear('physics-lab');
      expect(disposed.has(twin)).toBe(true);
      expect(finishes.glassMeshes().size).toBe(0);
      expect(finishes.sheenOf(batch!)).toBeUndefined();
    }

    expect(disposed.size).toBe(twins.length);
    decor.dispose();
    finishes.dispose();
    palette.dispose();
    geometry.dispose();
    glass.dispose();
  });
});
