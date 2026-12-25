/**
 * What the wave benches share (travelling wave, standing wave, ripple tank): a moving tube drawn
 * from the model's curve, a printed rule that reads the lesson's own distances whatever the scale of
 * the picture, and foam that swallows a wave. Metres of the picture.
 */
import * as THREE from 'three';
import { formatNumber } from '@/app/i18n';
import type { Locale } from '@/app/i18n/types';
import { NEUTRAL, type SceneKit, type Vec3 } from '@/biology/view3d/kit';
import { addBench, canvasOf, printed } from '@/physics/view3d/props';
import { withRelief } from '@/ui/three/relief';
import { ruleMarks } from './waveScale';

/**
 * A white rule standing on its edge, `length` long in the picture, its face towards the viewer:
 * its zero at the left end, its numbers the lesson's own distances (`metres` over the whole length).
 * Only its front is printed: on its back the same picture would count from the wrong end.
 */
export function addRule(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { at: Vec3; length: number; height: number; metres: number; locale: Locale; name?: string },
): THREE.Mesh {
  const marks = ruleMarks(o.metres);
  // A margin at each end, so that the first and the last number stay whole.
  const margin = 0.6 * o.height;
  const full = o.length + 2 * margin;
  const h = 96;
  const w = Math.min(4096, Math.round((full / o.height) * h));
  const at = (metres: number) => ((margin + (metres / o.metres) * o.length) / full) * w;
  const ctx = canvasOf(w, h);
  if (ctx) {
    ctx.fillStyle = kit.color('--place-ruler');
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = kit.color('--place-ink');
  }
  if (ctx && marks.values.length > 0) {
    for (let i = 0; i * marks.step <= 10 * o.metres * (1 + 1e-9); i++) {
      const long = i % 10 === 0 ? 0.4 : i % 5 === 0 ? 0.3 : 0.18;
      const line = i % 10 === 0 ? 5 : 3;
      ctx.fillRect(at((i * marks.step) / 10) - line / 2, 0, line, long * h);
    }
    ctx.font = `700 ${String(0.5 * h)}px Inter, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    // The unit stands by the zero: past the last number there may be no room for it.
    const unit = ` ${marks.unit}`;
    const zero = at(0) + ctx.measureText('0').width / 2;
    const free = zero + ctx.measureText(`${unit} `).width;
    marks.values.forEach((value, i) => {
      const text = formatNumber(o.locale, value);
      const x = at(i * marks.step);
      // On a short rule it takes the place of the next number.
      if (i === 0 || x - ctx.measureText(text).width / 2 >= free) ctx.fillText(text, x, 0.9 * h);
    });
    ctx.textAlign = 'left';
    ctx.fillText(unit, zero, 0.9 * h);
  }
  const face = printed(kit, ctx);
  const mesh = kit.mesh(
    kit.shared('rule', ruleBox),
    kit.own(
      new THREE.MeshStandardMaterial({
        color: face ? NEUTRAL : kit.color('--place-ruler'),
        map: face,
        roughness: 0.6,
      }),
    ),
    parent,
  );
  mesh.name = o.name ?? 'rule';
  mesh.scale.set(full, o.height, 0.006);
  mesh.position.set(...o.at);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A unit box whose picture is on its front (+z) alone: the other faces take its blank corner. */
function ruleBox(): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const normal = box.getAttribute('normal');
  const uv = box.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) if (normal.getZ(i) < 0.5) uv.setXY(i, 0, 0);
  return box;
}

export interface Tube {
  mesh: THREE.Mesh;
  /** Ring `i` round the point (x, y) of the curve, whose slope there is dy/dx. */
  set(i: number, x: number, y: number, slope: number): void;
  commit(): void;
}

/** A round tube along a curve of the x–y plane, rewritten ring by ring, nothing allocated. */
export function addTube(
  kit: SceneKit,
  parent: THREE.Object3D,
  o: { rings: number; radius: number; material: THREE.Material; sides?: number; name: string },
): Tube {
  const sides = o.sides ?? 10;
  const n = o.rings * (sides + 1);
  const position = new THREE.BufferAttribute(new Float32Array(3 * n), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(3 * n), 3);
  position.usage = normal.usage = THREE.DynamicDrawUsage;
  const index: number[] = [];
  for (let i = 0; i + 1 < o.rings; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geometry = kit.geometry(new THREE.BufferGeometry());
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setIndex(index);
  const mesh = kit.mesh(geometry, o.material, parent);
  mesh.name = o.name;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const cos = Array.from({ length: sides + 1 }, (_, j) => Math.cos((2 * Math.PI * j) / sides));
  const sin = Array.from({ length: sides + 1 }, (_, j) => Math.sin((2 * Math.PI * j) / sides));
  return {
    mesh,
    set(i, x, y, slope) {
      const l = Math.hypot(1, slope);
      const nx = -slope / l;
      const ny = 1 / l;
      for (let j = 0; j <= sides; j++) {
        const c = cos[j] ?? 0;
        const s = sin[j] ?? 0;
        const at = i * (sides + 1) + j;
        normal.setXYZ(at, c * nx, c * ny, s);
        position.setXYZ(at, x + o.radius * c * nx, y + o.radius * c * ny, o.radius * s);
      }
    },
    commit() {
      position.needsUpdate = true;
      normal.needsUpdate = true;
    },
  };
}

/** A box with its edges rounded off, so that they catch the light. */
export function addRounded(
  kit: SceneKit,
  parent: THREE.Object3D,
  material: THREE.Material,
  size: Vec3,
  at: Vec3,
  radius = 0.006,
): THREE.Mesh {
  const [w, h, d] = [size[0] / 2 - radius, size[1] / 2 - radius, size[2] - 2 * radius];
  const shape = new THREE.Shape([
    new THREE.Vector2(-w, -h),
    new THREE.Vector2(w, -h),
    new THREE.Vector2(w, h),
    new THREE.Vector2(-w, h),
  ]);
  // Not three's RoundedBoxGeometry: it leaves a second geometry behind that nobody can free.
  const slab = kit.geometry(
    new THREE.ExtrudeGeometry(shape, {
      depth: d,
      bevelSize: radius,
      bevelThickness: radius,
      bevelSegments: 3,
    }),
  );
  slab.translate(0, 0, -d / 2);
  const mesh = kit.mesh(slab, material, parent);
  mesh.position.set(...at);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * A bench whose front edge lies only `front` before the apparatus (z = 0), so that what hangs beside
 * it is seen past its corner.
 */
export function addBenchBehind(
  kit: SceneKit,
  wood: THREE.Texture | null,
  o: { width: number; depth: number; height: number; x: number; front: number },
): void {
  const had = kit.scene.children.length;
  addBench(kit, wood, o);
  for (const part of kit.scene.children.slice(had)) part.position.z += o.front - o.depth / 2;
}

/** Foam rubber: it swallows a wave, so that nothing comes back. */
export const foam = (kit: SceneKit): THREE.MeshStandardMaterial =>
  kit.shared('foam', () =>
    withRelief(new THREE.MeshStandardMaterial({ color: kit.color('--place-foam'), roughness: 1 }), {
      frequency: 260,
      height: 0.0022,
    }),
  );
