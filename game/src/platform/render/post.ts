import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { RoomGrade } from '../../world/definitions';
import { EffectsPass, type SeeThrough } from './effectsPass';
import { type Grade, gradeOf, POST } from './postLook';

/** High's post-processing (Phase G): its look is postLook.ts. */
export { POST };

/**
 * GTAO that leaves out see-through objects: glass and liquids would darken what is behind them
 * as if solid (three's pass leaves out points and lines only).
 */
export class SolidAoPass extends GTAOPass {
  private readonly seeThrough: THREE.Object3D[] = [];
  /**
   * The normals pass's material for each kind of mesh (normalKind): three's one override material
   * took another program at each change of kind along the draw order (instanced, skinned, morphed),
   * working its parameters out again each time — ~0.5 ms a frame at High in the Physics Lab
   * (Phase K profile). The same programs, each kept by its own material; what is drawn is the same.
   */
  private readonly normalFor = new Map<number, THREE.MeshNormalMaterial>();
  /** Meshes given a normals material for the pass, and their own (reused arrays). */
  private readonly swapped: THREE.Mesh[] = [];
  private readonly own: THREE.Material[] = [];

  /** The camera's layers for the walk under way (what three draws of an object). */
  private drawnLayers = 0;

  _overrideVisibility(): void {
    this.drawnLayers = this.camera.layers.mask;
    this.visit(this.scene);
  }

  /**
   * Its own walk, not `scene.traverse` (perf audit 2026-12-16): what is under a hidden object
   * (three draws none of it: a taken item, a person out of sight, a part kept aside, what is under
   * a see-through object hidden here) is not walked, and a mesh on none of the camera's layers
   * keeps its material (three does not draw it). What is drawn, and how, is the same.
   */
  private visit(object: THREE.Object3D): void {
    if (!object.visible) return;
    const mesh = object as Partial<THREE.Mesh> & THREE.Object3D;
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const lineLike =
      (object as Partial<THREE.Points>).isPoints === true ||
      (object as Partial<THREE.Line>).isLine === true;
    if (lineLike || material?.transparent === true) {
      object.visible = false;
      this.seeThrough.push(object);
      return; // nothing under it is drawn now
    }
    // As the override would draw it (a material three may override, shown), with its own kind's.
    const own = mesh.material;
    if (
      mesh.isMesh === true &&
      own &&
      !Array.isArray(own) &&
      own.visible &&
      own.allowOverride &&
      (object.layers.mask & this.drawnLayers) !== 0
    ) {
      const kind = normalKind(object as THREE.Mesh);
      let normals = this.normalFor.get(kind);
      if (!normals) {
        normals = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending });
        normals.allowOverride = false;
        this.normalFor.set(kind, normals);
      }
      this.swapped.push(object as THREE.Mesh);
      this.own.push(own);
      (object as THREE.Mesh).material = normals;
    }
    const children = object.children;
    for (let i = 0; i < children.length; i++) this.visit(children[i] as THREE.Object3D);
  }

  _restoreVisibility(): void {
    for (const object of this.seeThrough) object.visible = true;
    this.seeThrough.length = 0;
    for (let i = 0; i < this.swapped.length; i++) {
      const mesh = this.swapped[i];
      const own = this.own[i];
      if (mesh && own) mesh.material = own;
    }
    this.swapped.length = 0;
    this.own.length = 0;
  }

  override dispose(): void {
    super.dispose();
    for (const material of this.normalFor.values()) material.dispose();
    this.normalFor.clear();
  }

  /**
   * Its normals pass draws the whole scene again: without this, three drew every light's shadow
   * map a second time each frame for it (the profile of a door walk: ~300 ms of shadow passes in
   * the long frames alone). The frame's shadows are drawn already; normals need none. Nor are the
   * scene's matrices updated again: the world pass did that in this same frame (~0.35 ms a frame
   * of matrix work in the Physics Lab, 2535 objects, Phase K profile).
   */
  _renderOverride(renderer: THREE.WebGLRenderer, ...rest: unknown[]): void {
    const auto = renderer.shadowMap.autoUpdate;
    const matrices = this.scene.matrixWorldAutoUpdate;
    renderer.shadowMap.autoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    try {
      BASE_OVERRIDE.call(this, renderer, ...rest);
    } finally {
      renderer.shadowMap.autoUpdate = auto;
      this.scene.matrixWorldAutoUpdate = matrices;
    }
  }
}

/**
 * What of a mesh picks a MeshNormalMaterial's program (three's WebGLPrograms: instancing and its
 * colours and morphs, skinning, batching, morph targets and their count), as a number: no string a
 * mesh a frame.
 */
function normalKind(mesh: THREE.Mesh): number {
  const instanced = mesh as Partial<THREE.InstancedMesh>;
  const batched = mesh as Partial<THREE.BatchedMesh> & { _colorsTexture?: unknown };
  const morph = mesh.geometry.morphAttributes;
  const targets = morph.position ?? morph.normal ?? morph.color;
  return (
    (instanced.isInstancedMesh === true ? 1 : 0) |
    (instanced.isInstancedMesh === true && instanced.instanceColor ? 2 : 0) |
    (instanced.isInstancedMesh === true && instanced.morphTexture ? 4 : 0) |
    ((mesh as Partial<THREE.SkinnedMesh>).isSkinnedMesh === true ? 8 : 0) |
    (batched.isBatchedMesh === true ? 16 : 0) |
    (batched.isBatchedMesh === true && batched._colorsTexture ? 32 : 0) |
    (morph.position ? 64 : 0) |
    (morph.normal ? 128 : 0) |
    (morph.color ? 256 : 0) |
    ((targets?.length ?? 0) << 9)
  );
}

/** three's own normals pass (not in its type declarations). */
const BASE_OVERRIDE = (
  GTAOPass.prototype as unknown as {
    _renderOverride: (this: GTAOPass, renderer: THREE.WebGLRenderer, ...rest: unknown[]) => void;
  }
)._renderOverride;

export interface Post {
  /** What the scene is drawn into first (the shader warm-up draws there too: same programs). */
  readonly target: THREE.WebGLRenderTarget;
  /** A frame, `dt` s after the last; under Max, coloured as a room of `grade` at `daylight` (0…1). */
  render(dt: number, grade?: RoomGrade, daylight?: number): void;
  /** A scene drawn first, behind the world (the city under the hub's glass), or none. */
  setUnder(scene: THREE.Scene | null, camera: THREE.Camera | null): void;
  /**
   * What the see-through pass draws of `objects` on its own (effectsPass.ts `standIns`), to be
   * compiled ahead in an empty scene; none without that pass (N11 wing entry, 2026-12-14).
   */
  standIns(objects: readonly THREE.Object3D[]): THREE.Object3D[];
  setSize(width: number, height: number): void;
  dispose(): void;
}

/** What the chain is made with (quality.ts `grade`, `aoSamples`, `effects`). */
export interface PostOptions {
  readonly grade: boolean;
  readonly aoSamples: number;
  /** The glassware for the see-through pass (effectsPass.ts), or null: no such pass. */
  readonly seeThrough: SeeThrough | null;
}

/**
 * The room's grade (postLook.ts): white balance, saturation
 * and contrast, on the picture as shown (after tone mapping and sRGB), before SMAA.
 */
const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    warmth: { value: 0 },
    saturation: { value: 1 },
    contrast: { value: 1 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float warmth;
uniform float saturation;
uniform float contrast;
varying vec2 vUv;
void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  vec3 balanced = c.rgb * vec3(1.0 + 0.06 * warmth, 1.0, 1.0 - 0.06 * warmth);
  vec3 saturated = mix(vec3(dot(balanced, vec3(0.2126, 0.7152, 0.0722))), balanced, saturation);
  gl_FragColor = vec4(clamp((saturated - 0.5) * contrast + 0.5, 0.0, 1.0), c.a);
}`,
};

/** Under this from neutral, the grade pass is skipped (a neutral lab draws no extra pass). */
const NEUTRAL_EPS = 0.002;

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  options: PostOptions = { grade: false, aoSamples: 16, seeThrough: null },
): Post {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type: THREE.HalfFloatType,
    stencilBuffer: true,
  });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(1); // sizes are the drawing buffer's, in device pixels
  composer.setSize(width, height);
  // The city under the glass (Phase V-2), when there is one in view: drawn first, the world over it.
  const under = new RenderPass(new THREE.Scene(), camera);
  under.enabled = false;
  composer.addPass(under);
  const world = new RenderPass(scene, camera);
  composer.addPass(world);
  const ao = new SolidAoPass(scene, camera, width, height);
  ao.updateGtaoMaterial({
    radius: POST.ao.radius,
    distanceExponent: POST.ao.distanceExponent,
    thickness: POST.ao.thickness,
    scale: POST.ao.scale,
    samples: options.aoSamples,
  });
  if (options.aoSamples !== 16) ao.updatePdMaterial({ samples: options.aoSamples });
  ao.blendIntensity = POST.ao.blend;
  composer.addPass(ao);
  // Right after the AO: it leaves the world pass's picture in the buffer it swapped out.
  const effects = options.seeThrough
    ? new EffectsPass(camera, ao.depthTexture, options.seeThrough, width, height)
    : null;
  if (effects) composer.addPass(effects);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    POST.bloom.strength,
    POST.bloom.radius,
    POST.bloom.threshold,
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const gradePass = new ShaderPass(GRADE_SHADER);
  gradePass.enabled = false;
  if (options.grade) composer.addPass(gradePass);
  composer.addPass(new SMAAPass());
  const to: Grade = { warmth: 0, saturation: 1, contrast: 1 };
  const u = gradePass.uniforms as Record<'warmth' | 'saturation' | 'contrast', { value: number }>;
  return {
    get target() {
      return composer.readBuffer;
    },
    render: (dt, grade = 'neutral', daylight = 1) => {
      if (options.grade) {
        gradeOf(grade, daylight, to);
        // Eased towards the room's (a door crossed): POST.gradeEase s most of the way.
        const k = dt > 0 ? 1 - Math.exp(-dt / POST.gradeEase) : 1;
        u.warmth.value += (to.warmth - u.warmth.value) * k;
        u.saturation.value += (to.saturation - u.saturation.value) * k;
        u.contrast.value += (to.contrast - u.contrast.value) * k;
        gradePass.enabled =
          Math.abs(u.warmth.value) > NEUTRAL_EPS ||
          Math.abs(u.saturation.value - 1) > NEUTRAL_EPS ||
          Math.abs(u.contrast.value - 1) > NEUTRAL_EPS;
      }
      effects?.hide(); // drawn in their own pass, not the world pass
      composer.render(dt);
    },
    setUnder: (s, c) => {
      under.enabled = s !== null && c !== null;
      if (s && c) [under.scene, under.camera] = [s, c];
      world.clear = !under.enabled;
      world.clearDepth = under.enabled;
    },
    standIns: (objects) => effects?.standIns(objects) ?? [],
    setSize: (w, h) => composer.setSize(w, h),
    dispose: () => {
      for (const pass of composer.passes) pass.dispose();
      composer.dispose();
    },
  };
}
