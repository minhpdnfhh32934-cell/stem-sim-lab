import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EffectsPass } from './effectsPass';
import { Finishes } from './finishes';
import { GLASSWARE_LOOK } from './looks';
import { Particles } from './particles';
import { QUALITY } from './quality';

const still = { opacity: 1, grow: 0, lift: 0, drag: 0 };
const materialOf = (pool: Particles) => pool.points.material as THREE.ShaderMaterial;

describe("Max's see-through pass (effectsPass.ts)", () => {
  it('makes every pool soft and premultiplied while it lives, and gives them back', () => {
    const smoke = new Particles(4, '#888888', false, still);
    const flame = new Particles(4, '#ffaa00', true, still);
    const finishes = new Finishes(QUALITY.high);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial(GLASSWARE_LOOK),
    );
    finishes.adopt(glass);
    expect([...finishes.glassMeshes()]).toEqual([glass]);
    const depth = new THREE.DepthTexture(64, 32);
    const pass = new EffectsPass(
      new THREE.PerspectiveCamera(60, 2, 0.05, 200),
      depth,
      { glass: finishes.glassMeshes, showGlass: finishes.showGlass, stirred: () => [] },
      64,
      32,
    );
    for (const pool of [smoke, flame]) {
      const m = materialOf(pool);
      expect(m.defines).toHaveProperty('SOFT');
      expect(m.uniforms.tSceneDepth?.value).toBe(depth);
      expect(m.uniforms.uPointScale?.value).toBe(0.5); // drawn at half the resolution
      expect(m.blending).toBe(THREE.CustomBlending);
      expect(m.blendSrc).toBe(THREE.OneFactor);
    }
    // Smoke laid over (premultiplied), flames added; only flames are ADD.
    expect(materialOf(smoke).blendDst).toBe(THREE.OneMinusSrcAlphaFactor);
    expect(materialOf(flame).blendDst).toBe(THREE.OneFactor);
    expect(materialOf(flame).defines).toHaveProperty('ADD');
    expect(materialOf(smoke).defines).not.toHaveProperty('ADD');
    // A pool made while the pass lives starts soft.
    const late = new Particles(4, '#ffffff', false, still);
    expect(materialOf(late).defines).toHaveProperty('SOFT');

    pass.hide(); // the world pass draws neither
    expect((glass.material as THREE.Material).visible).toBe(false);
    for (const pool of [smoke, flame, late]) expect(materialOf(pool).visible).toBe(false);

    pass.dispose(); // High again: each drawn as before
    expect((glass.material as THREE.Material).visible).toBe(true);
    for (const pool of [smoke, flame, late]) {
      const m = materialOf(pool);
      expect(m.visible).toBe(true);
      expect(m.defines).not.toHaveProperty('SOFT');
      expect(m.uniforms.uPointScale?.value).toBe(1);
    }
    expect(materialOf(smoke).blending).toBe(THREE.NormalBlending);
    expect(materialOf(flame).blending).toBe(THREE.AdditiveBlending);
    for (const pool of [smoke, flame, late]) pool.dispose();
    finishes.dispose();
  });
});

// N11 wing entry (2026-12-14): the pass draws each glass mesh as a scene of its own, so unlit: its
// programs are none of the world pass's, and were linked in the frame a lab's glass came into view.
describe('the see-through pass’s stand-ins, to compile ahead', () => {
  it('copies each glass mesh in the see-through material on its side, with what is drawn with it', () => {
    const finishes = new Finishes(QUALITY.high);
    const look = (side: THREE.Side) => new THREE.MeshStandardMaterial({ ...GLASSWARE_LOOK, side });
    const front = new THREE.Mesh(new THREE.BoxGeometry(), look(THREE.FrontSide));
    const both = new THREE.InstancedMesh(new THREE.BoxGeometry(), look(THREE.DoubleSide), 3);
    finishes.adopt(front);
    finishes.adopt(both);
    const plain = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    const smoke = new Particles(4, '#888888', false, still);
    const pass = new EffectsPass(
      new THREE.PerspectiveCamera(60, 2, 0.05, 200),
      new THREE.DepthTexture(64, 32),
      { glass: finishes.glassMeshes, showGlass: finishes.showGlass, stirred: () => [] },
      64,
      32,
    );
    expect(pass.standIns([plain])).toEqual([]); // no glass: nothing of the pass's own
    const out = pass.standIns([plain, front, both]);
    const see = (o: THREE.Object3D) => (o as THREE.Mesh).material instanceof THREE.ShaderMaterial;
    const ofFront = out.find((o) => see(o) && (o as THREE.Mesh).geometry === front.geometry) as
      THREE.Mesh | undefined;
    const ofBoth = out.find((o) => see(o) && (o as THREE.Mesh).geometry === both.geometry) as
      THREE.Mesh | undefined;
    if (!ofFront || !ofBoth) throw new Error('no copy of the glass');
    const copies: THREE.Object3D[] = [ofFront, ofBoth];
    expect(ofFront.material).toBeInstanceOf(THREE.ShaderMaterial);
    expect((ofFront.material as THREE.Material).side).toBe(THREE.FrontSide);
    expect((ofBoth.material as THREE.Material).side).toBe(THREE.DoubleSide);
    expect(ofBoth).toBeInstanceOf(THREE.InstancedMesh); // drawn instanced: compiled so
    // The same shaders, so the same programs as the pass's own material.
    const shaders = (m: THREE.Material | THREE.Material[]) => {
      const s = m as THREE.ShaderMaterial;
      return [s.vertexShader, s.fragmentShader];
    };
    expect(shaders(ofFront.material)).toEqual(shaders(ofBoth.material));
    // The glass itself is left as it is.
    expect(front.material).toBeInstanceOf(THREE.MeshStandardMaterial);
    // Each mesh's children (High's sheen pass) as they are drawn with it, in their own material.
    const children = [front, both].flatMap((m) => m.children);
    expect(children.length).toBeGreaterThan(0);
    for (const child of children) {
      expect(
        out.some(
          (o) => o !== child && (o as THREE.Mesh).material === (child as THREE.Mesh).material,
        ),
      ).toBe(true);
    }
    // The depth copy and the particles' overlay (full-screen quads), and every particle pool.
    const quads = out.filter(
      (o) =>
        o instanceof THREE.Mesh &&
        o.material instanceof THREE.ShaderMaterial &&
        !(o instanceof THREE.InstancedMesh) &&
        'uv' in (o.geometry as THREE.BufferGeometry).attributes &&
        !copies.includes(o),
    );
    expect(quads.length).toBeGreaterThanOrEqual(2);
    expect(out.some((o) => o instanceof THREE.Points && o.material === smoke.points.material)).toBe(
      true,
    );
    // Asked again, the same materials (kept by the pass, freed with it).
    const again = pass.standIns([front]);
    expect((again[0] as THREE.Mesh).material).toBe(ofFront.material);
    pass.dispose();
    smoke.dispose();
    finishes.dispose();
  });
});

describe('the see-through pass draws the glass in view in one render (perf audit 2026-12-16)', () => {
  it('one render of the glass in view, in order, each on its side; all given back', () => {
    const finishes = new Finishes(QUALITY.high);
    const glassAt = (z: number, side: THREE.Side = THREE.FrontSide) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.1, 0.1),
        new THREE.MeshStandardMaterial({ ...GLASSWARE_LOOK, side }),
      );
      mesh.position.set(0, 0, z);
      finishes.adopt(mesh);
      mesh.updateMatrixWorld(true);
      return mesh;
    };
    const front = glassAt(-2);
    const twoSided = glassAt(-3, THREE.DoubleSide);
    const behind = glassAt(5); // behind the eye: out of view
    const hidden = glassAt(-2);
    hidden.visible = false;
    const asleep = glassAt(-2);
    asleep.layers.set(7); // a room not drawn: its meshes on another layer
    const camera = new THREE.PerspectiveCamera(60, 2, 0.05, 200);
    camera.updateMatrixWorld();
    const pass = new EffectsPass(
      camera,
      new THREE.DepthTexture(64, 32),
      { glass: finishes.glassMeshes, showGlass: finishes.showGlass, stirred: () => [] },
      64,
      32,
    );
    const own = new Map([front, twoSided, behind, hidden, asleep].map((m) => [m, m.material]));
    /** What each render drew: its root's children then (the glass), their materials and sides. */
    const renders: { glass: THREE.Object3D[]; sides: THREE.Side[]; sorted: boolean }[] = [];
    const renderer = {
      autoClear: true,
      sortObjects: true,
      getClearColor: (c: THREE.Color) => c,
      getClearAlpha: () => 1,
      setClearColor: () => undefined,
      setRenderTarget: () => undefined,
      clear: () => undefined,
      render: (root: THREE.Object3D) => {
        if (!(root as THREE.Scene).isScene) return; // a full-screen quad, the particles
        renders.push({
          glass: [...root.children],
          sides: root.children.map((m) => ((m as THREE.Mesh).material as THREE.Material).side),
          sorted: renderer.sortObjects,
        });
      },
    } as unknown as THREE.WebGLRenderer;
    const target = new THREE.WebGLRenderTarget(64, 32);
    pass.render(renderer, target, target);
    expect(renders).toHaveLength(1);
    expect(renders[0]?.glass).toEqual([front, twoSided]); // as met; the others not in view
    expect(renders[0]?.sides).toEqual([THREE.FrontSide, THREE.DoubleSide]);
    expect(renders[0]?.sorted).toBe(false); // the order of one render each, not three's sort
    expect(renderer.sortObjects).toBe(true);
    for (const [mesh, material] of own) expect(mesh.material).toBe(material);
    expect(front.children.some((c) => c.name === 'glass-sheen')).toBe(true); // drawn with it
    pass.dispose();
  });
});
