/**
 * Real places for the physics 3D views (#454): a 360° photo behind the scene, the light measured
 * in that photo on every object, its sun as one lamp with shadows,
 * and a ground in metres painted with the photo itself, as it looked from where the camera first
 * stands. The files and the measured light come from `scripts/places/build_places.py`. A place is
 * a backdrop: no number of a lesson ever depends on it, and without its files a lesson keeps the
 * plain stage.
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { effectiveTier, usePerfStore } from '@/perf/perfStore';
import type { QualityTier } from '@/perf/tiers';
import type { SceneKit, Vec3 } from '@/biology/view3d/kit';
import { LAYER } from '@/ui/three/layers';
import { detectGpuRenderer, detectMaxTextureSize } from '@/ui/three/gpuInfo';
import { knownDiscrete } from '@/ui/three/gpuInfo.shared';
import type { RendererLike } from '@/ui/three/renderer';
import facts from './places.json';

export type PlaceId = keyof typeof facts;

/** Height of the camera in a place (m): the eyes of someone standing, like the photo's camera. */
export const EYE = 1.6;

/**
 * Fine detail over the photo's ground, the metres one picture covers (an illustration), and the
 * surfaces of the things that stand in the place.
 */
const GROUND: Record<PlaceId, { detail: string; tile: number; things: string[] }> = {
  field: { detail: 'grass', tile: 2, things: [] },
  workshop: { detail: 'concrete', tile: 3, things: ['wood', 'arm', 'arm-normal'] },
  // An outdoor sports court (acrylic over asphalt): the concrete grain is the closest surface we ship.
  court: { detail: 'concrete', tile: 3, things: [] },
};

const DEG = Math.PI / 180;
/**
 * The side of each photo behind a scene seen from +z: the photo turned about the vertical (rad),
 * chosen by eye among steps of 15°. Field: open grass and sky, no building a tall tower would seem
 * to stand on. Workshop: free floor between the stacked chairs and the vacuum cleaner.
 */
export const LOOK: Record<PlaceId, number> = { field: 156 * DEG, workshop: 20 * DEG, court: 0 };

export interface Place {
  id: PlaceId;
  sky: THREE.Texture;
  skyResolution: '4k' | '8k';
  skyListeners: Set<(texture: THREE.Texture) => void>;
  skyFallback?: Promise<THREE.Texture>;
  /** Nobody uses it any more: its textures are freed. */
  released?: boolean;
  light: THREE.Texture;
  detail: THREE.Texture;
  things: Record<string, THREE.Texture>;
}

const url = (file: string) => `${import.meta.env.BASE_URL}places/${file}`;

export const SKY_BITMAP_OPTIONS: ImageBitmapOptions = {
  imageOrientation: 'flipY',
  premultiplyAlpha: 'none',
};

export function configureSkyBitmapLoader(loader: THREE.ImageBitmapLoader): THREE.ImageBitmapLoader {
  loader.setOptions({ ...SKY_BITMAP_OPTIONS });
  return loader;
}

export function configureSkyTexture(texture: THREE.Texture): THREE.Texture {
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  // The bitmap was flipped while it was decoded.
  texture.flipY = false;
  texture.wrapS = THREE.RepeatWrapping;
  // Both skies are sampled at native scale by the same equirectangular backdrop and ground path.
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Own the off-thread decode result for as long as its texture can be used by the renderer. */
export function textureFromSkyBitmap(bitmap: ImageBitmap): THREE.Texture {
  const texture = new THREE.Texture(bitmap);
  let closed = false;
  texture.addEventListener('dispose', () => {
    if (closed) return;
    closed = true;
    bitmap.close();
  });
  texture.needsUpdate = true;
  return texture;
}

/** Decoded off the page's thread: a picture element is decoded at its upload, on it (#481). */
async function loadBitmap(path: string): Promise<THREE.Texture> {
  const loader = configureSkyBitmapLoader(new THREE.ImageBitmapLoader());
  return textureFromSkyBitmap(await loader.loadAsync(path));
}

/** Require a positively named discrete GPU; a debug override for post-FX cannot qualify it. */
export function shouldUse8kSky(
  tier: QualityTier,
  renderer: string | null | undefined,
  maxTextureSize: number,
): boolean {
  return tier === 'high' && knownDiscrete(renderer) && maxTextureSize >= 8192;
}

/** Keep separate place instances for each source resolution, including a cached 8K fallback. */
export function placeCacheKey(id: PlaceId, use8k: boolean): string {
  return `${id}:${use8k ? 'sky-8k' : 'sky'}`;
}

/** If the optional 8K file cannot load or decode, the normal sky remains available. */
export async function loadSkyTexture(
  id: PlaceId,
  use8k: boolean,
  load: (path: string) => Promise<THREE.Texture> = loadBitmap,
  warn: (message: string, error: unknown) => void = console.warn,
): Promise<THREE.Texture> {
  if (use8k) {
    let texture: THREE.Texture | undefined;
    try {
      texture = configureSkyTexture(await load(url(`${id}/sky-8k.webp`)));
      texture.userData.placeSkyResolution = '8k';
      return texture;
    } catch (error) {
      texture?.dispose();
      warn(`Could not load ${id}/sky-8k.webp; falling back to sky.webp`, error);
    }
  }
  const texture = configureSkyTexture(await load(url(`${id}/sky.webp`)));
  texture.userData.placeSkyResolution = '4k';
  return texture;
}

export interface PlaceAssetLoaders {
  sky: (id: PlaceId, use8k: boolean) => Promise<THREE.Texture>;
  light: (path: string) => Promise<THREE.Texture>;
  surface: (name: string) => Promise<THREE.Texture>;
}

function placeAssetLoaders(): PlaceAssetLoaders {
  const pictures = new THREE.TextureLoader();
  const surface = async (name: string) => {
    const t = await pictures.loadAsync(url(`surfaces/${name}.webp`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (!name.endsWith('-normal')) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    sky: (id, use8k) => loadSkyTexture(id, use8k),
    light: (path) => new HDRLoader().loadAsync(path),
    surface,
  };
}

/** Load a place as one owned group; release every successful sibling if any part fails. */
export async function loadPlace(
  id: PlaceId,
  use8k: boolean,
  loaders: PlaceAssetLoaders = placeAssetLoaders(),
): Promise<Place> {
  const names = GROUND[id].things;
  const settled = await Promise.allSettled([
    loaders.sky(id, use8k),
    loaders.light(url(`${id}/light.hdr`)),
    loaders.surface(GROUND[id].detail),
    ...names.map((name) => loaders.surface(name)),
  ]);
  const failures = settled.filter(
    (entry): entry is PromiseRejectedResult => entry.status === 'rejected',
  );
  if (failures.length) {
    for (const entry of settled) if (entry.status === 'fulfilled') entry.value.dispose();
    throw failures[0]?.reason;
  }
  const [sky, light, detail, ...things] = settled.map((entry) => {
    if (entry.status !== 'fulfilled') throw entry.reason;
    return entry.value;
  });
  if (!sky || !light || !detail) throw new Error(`Incomplete place assets: ${id}`);
  light.mapping = THREE.EquirectangularReflectionMapping;
  const named = Object.fromEntries(things.map((t, k) => [names[k] ?? '', t] as const));
  return {
    id,
    sky,
    skyResolution: sky.userData.placeSkyResolution === '8k' ? '8k' : '4k',
    skyListeners: new Set(),
    light,
    detail,
    things: named,
  };
}

interface PlaceLoad {
  promise: Promise<Place | null>;
  users: number;
}

const loaded = new Map<string, PlaceLoad>();

export function disposePlace(place: Place): void {
  place.released = true;
  const { sky, light, detail, things } = place;
  for (const texture of [sky, light, detail, ...Object.values(things)]) texture.dispose();
  place.skyListeners.clear();
}

/** The place: undefined while its files load, null when they cannot be read (the plain stage). */
export function usePlace(id: PlaceId): Place | null | undefined {
  const tier = usePerfStore(effectiveTier);
  const use8k = shouldUse8kSky(tier, detectGpuRenderer(), detectMaxTextureSize());
  const key = placeCacheKey(id, use8k);
  const request = useMemo(() => ({ id, key, use8k }), [id, key, use8k]);
  const [result, setResult] = useState<{
    request: typeof request;
    place: Place | null | undefined;
  } | null>(null);
  useEffect(() => {
    let gone = false;
    let entry = loaded.get(key);
    if (!entry) {
      const pending = loadPlace(id, use8k).catch((e: unknown) => {
        console.error(e);
        return null;
      });
      entry = { promise: pending, users: 0 };
      loaded.set(key, entry);
      void pending.then((place) => {
        if (place === null && loaded.get(key) === entry) loaded.delete(key);
      });
    }
    entry.users++;
    const active = entry;
    void active.promise.then((p) => {
      if (gone) return;
      setResult({ request, place: p });
    });
    return () => {
      gone = true;
      active.users--;
      if (active.users === 0) {
        // Defer release so React StrictMode's immediate effect remount can reuse this in-flight load.
        void active.promise.then((place) => {
          queueMicrotask(() => {
            if (active.users > 0) return;
            if (loaded.get(key) === active) loaded.delete(key);
            if (place) disposePlace(place);
          });
        });
      }
    };
  }, [id, key, request, use8k]);
  return result?.request === request ? result.place : undefined;
}

/** A direction of the scene as a direction in the photo (`LOOK`; uniform `look`: cos, sin). */
const IN_PHOTO = /* glsl */ `
uniform vec2 look;
vec3 inPhoto(vec3 d) {
  return vec3(look.x * d.x + look.y * d.z, d.y, look.x * d.z - look.y * d.x);
}`;

const GROUND_VERTEX = /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
}`;

const SKY_BACKDROP_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}`;

const SKY_BACKDROP_FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D sky;
uniform float intensity;
uniform mat4 cameraWorld;
uniform mat4 inverseProjection;
varying vec2 vUv;
${IN_PHOTO}
void main() {
  vec4 view = inverseProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 viewDirection = normalize(view.xyz / view.w);
  vec3 worldDirection = normalize((cameraWorld * vec4(viewDirection, 0.0)).xyz);
  vec4 texColor = texture2D(sky, equirectUv(inPhoto(worldDirection)));
  texColor.rgb *= intensity;
  gl_FragColor = texColor;
  #include <colorspace_fragment>
}`;

const rejected8kByRenderer = new WeakMap<RendererLike, WeakSet<Place>>();

function rendererRejected8k(renderer: RendererLike, place: Place): boolean {
  return rejected8kByRenderer.get(renderer)?.has(place) ?? false;
}

function rememberRejected8k(renderer: RendererLike, place: Place): void {
  let places = rejected8kByRenderer.get(renderer);
  if (!places) {
    places = new WeakSet();
    rejected8kByRenderer.set(renderer, places);
  }
  places.add(place);
}

function drainGlErrors(gl: WebGLRenderingContext | WebGL2RenderingContext): number[] {
  const errors: number[] = [];
  for (let i = 0; i < 32; i++) {
    const error = gl.getError();
    if (error === gl.NO_ERROR) break;
    errors.push(error);
  }
  return errors;
}

/** Force the source texture upload and turn WebGL allocation errors into a recoverable failure. */
export function uploadSkyTexture(renderer: RendererLike, texture: THREE.Texture): void {
  if (!renderer.initTexture || !renderer.getContext) return;
  const gl = renderer.getContext();
  if (gl.isContextLost()) throw new Error('WebGL context is lost before sky upload');
  drainGlErrors(gl);
  renderer.initTexture(texture);
  const errors = drainGlErrors(gl);
  if (gl.isContextLost() || errors.length) {
    const names = errors.map((error) => {
      if (error === gl.OUT_OF_MEMORY) return 'OUT_OF_MEMORY';
      if (error === gl.INVALID_VALUE) return 'INVALID_VALUE';
      if (error === gl.CONTEXT_LOST_WEBGL) return 'CONTEXT_LOST_WEBGL';
      return `WebGL error ${error}`;
    });
    throw new Error(
      gl.isContextLost() || errors.includes(gl.CONTEXT_LOST_WEBGL)
        ? 'WebGL context was lost during sky upload'
        : `Sky texture upload failed: ${names.join(', ')}`,
    );
  }
}

function replaceSky(place: Place, texture: THREE.Texture): void {
  const previous = place.sky;
  place.sky = texture;
  place.skyResolution = '4k';
  delete place.skyFallback;
  for (const listener of place.skyListeners) listener(texture);
  previous.dispose();
}

export interface PlaceRenderOptions {
  loadFallbackSky?: (id: PlaceId) => Promise<THREE.Texture>;
  warn?: (message: string, error: unknown) => void;
}

async function preparePlaceSky(
  kit: SceneKit,
  renderer: RendererLike,
  place: Place,
  renderSky: (texture: THREE.Texture) => void,
  options: PlaceRenderOptions,
): Promise<void> {
  if (place.skyResolution !== '8k') return;
  if (!rendererRejected8k(renderer, place)) {
    try {
      uploadSkyTexture(renderer, place.sky);
      return;
    } catch (error) {
      rememberRejected8k(renderer, place);
      (options.warn ?? console.warn)(
        `Could not upload ${place.id}/sky-8k.webp; falling back to sky.webp`,
        error,
      );
    }
  }

  try {
    const loadFallback = options.loadFallbackSky ?? ((id: PlaceId) => loadSkyTexture(id, false));
    const fallback = await (place.skyFallback ??= loadFallback(place.id));
    if (place.released) {
      fallback.dispose();
      return;
    }
    if (place.sky !== fallback) replaceSky(place, fallback);
    if (kit.isDisposed) return;
    renderSky(place.sky);
    uploadSkyTexture(renderer, place.sky);
  } catch (error) {
    throw new Error(`Could not prepare the 4K sky for ${place.id}`, { cause: error });
  }
}

/**
 * From `eye`, where the camera first stands, the ground is the photo. The photo knows nothing
 * behind its trees and houses: as the camera moves away (`moved`), the ground turns into plain
 * grass (or concrete) of the photo's own colour, so nothing is smeared along it.
 */
const GROUND_FRAGMENT = /* glsl */ `
#include <common>
uniform sampler2D sky;
uniform sampler2D detail;
uniform vec3 eye;
uniform vec3 plain;
uniform float tile;
uniform float moved;
uniform vec2 edge;
varying vec3 vAt;
${IN_PHOTO}
void main() {
  vec2 uv = vAt.xz / tile;
  vec3 mean = max(textureLod(detail, uv, 10.0).rgb, 0.01);
  vec3 grain = texture2D(detail, uv).rgb / mean;
  vec3 patches = texture2D(detail, uv * 0.037).rgb / mean;
  float far = length(vAt.xz - eye.xz);
  vec3 photo = texture2D(sky, equirectUv(inPhoto(normalize(vAt - eye)))).rgb;
  photo *= mix(vec3(1.0), grain, 0.3 * smoothstep(1.0, 8.0, far));
  vec3 bare = plain * mix(vec3(1.0), grain, 0.8) * mix(vec3(1.0), patches, 0.5);
  gl_FragColor = vec4(mix(photo, bare, moved), 1.0 - smoothstep(edge.x, edge.y, length(vAt.xz)));
  #include <colorspace_fragment>
}`;

export interface PlaceOptions {
  /** How far the ground reaches before only the photo is left (m). */
  ground: number;
  /** A sphere around what casts shadows; they fade out `reach` from the middle (first view only). */
  shadow: { center: Vec3; radius: number; reach?: number };
}

/** Puts the scene in the place: photo, light, sun and ground (at y = 0). */
export function enterPlace(
  kit: SceneKit,
  place: Place,
  o: PlaceOptions,
  renderOptions: PlaceRenderOptions = {},
): void {
  const { scene } = kit;
  const { sun, shade } = facts[place.id];
  scene.remove(kit.rig);
  scene.background = null;
  scene.userData.customBackdrop = true;
  // The host lights the scene with it instead of the studio (`useThreeHost`, `applyStageLook`).
  scene.userData.environment = place.light;
  const angle = LOOK[place.id];
  // three.js turns the light the other way round: it looks a direction up in the unturned map.
  scene.environmentRotation.y = -angle;
  const look = { value: new THREE.Vector2(Math.cos(angle), Math.sin(angle)) };

  const skyUniform: THREE.IUniform<THREE.Texture> = { value: place.sky };
  const cameraWorldUniform = { value: new THREE.Matrix4() };
  const inverseProjectionUniform = { value: new THREE.Matrix4() };
  const skyMaterial = kit.own(
    new THREE.ShaderMaterial({
      name: 'simlab.place.sky',
      uniforms: {
        sky: skyUniform,
        intensity: { value: 1 },
        look,
        cameraWorld: cameraWorldUniform,
        inverseProjection: inverseProjectionUniform,
      },
      vertexShader: SKY_BACKDROP_VERTEX,
      fragmentShader: SKY_BACKDROP_FRAGMENT,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const skyBackdrop = kit.mesh(
    kit.shared('place-sky', () => new THREE.PlaneGeometry(2, 2)),
    skyMaterial,
  );
  skyBackdrop.name = 'place-sky';
  skyBackdrop.frustumCulled = false;
  skyBackdrop.renderOrder = -10_000;
  skyBackdrop.layers.set(LAYER.BACKDROP);
  skyBackdrop.userData.layer = LAYER.BACKDROP;
  const updateSky = (texture: THREE.Texture) => {
    skyUniform.value = texture;
  };
  skyBackdrop.onBeforeRender = (_renderer, _scene, camera) => {
    cameraWorldUniform.value.copy(camera.matrixWorld);
    inverseProjectionUniform.value.copy(camera.projectionMatrixInverse);
  };
  place.skyListeners.add(updateSky);
  kit.keep({ dispose: () => place.skyListeners.delete(updateSky) });
  kit.prepareWith((renderer) => preparePlaceSky(kit, renderer, place, updateSky, renderOptions));

  const lamp = new THREE.DirectionalLight(new THREE.Color().setRGB(...(sun.irradiance as Vec3)), 1);
  lamp.name = 'place-sun';
  const r = o.shadow.radius;
  lamp.target.position.set(...o.shadow.center);
  lamp.position
    .copy(lamp.target.position)
    .addScaledVector(
      new THREE.Vector3(...(sun.direction as Vec3)).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        -angle,
      ),
      2 * r,
    );
  // Software WebGL pays for every texel with CPU time: no shadow map there. A photo without direct
  // sun (dawn, `shade` 1) has nothing to cast a sharp shadow.
  lamp.castShadow = kit.accents && shade < 1;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0005;
  lamp.shadow.normalBias = r / 1500;
  // `far` reaches the end of the long shadow on the ground, wherever the sun stands.
  Object.assign(lamp.shadow.camera, {
    left: -r,
    right: r,
    top: r,
    bottom: -r,
    near: r / 2,
    far: 8 * r,
  });
  // Post-processing draws the shadows with a camera that does not see the see-through hands.
  lamp.shadow.camera.layers.enableAll();
  scene.add(lamp, lamp.target);
  kit.keep({
    dispose: () => {
      lamp.dispose();
    },
  });

  const disc = kit.geometry(new THREE.CircleGeometry(o.ground, 64).rotateX(-Math.PI / 2));
  const eye = new THREE.Vector3();
  const moved = { value: 0 };
  let placed = false;
  let gliding: (() => boolean) | undefined;
  // The app moved the camera to another place to stand (a resize, the reset button): the photo
  // is seen from the camera until it has arrived there.
  scene.userData.stand = (moving?: () => boolean) => {
    placed = false;
    gliding = moving;
  };
  const photo = kit.mesh(
    disc,
    kit.own(
      new THREE.ShaderMaterial({
        vertexShader: GROUND_VERTEX,
        fragmentShader: GROUND_FRAGMENT,
        uniforms: {
          sky: skyUniform,
          detail: { value: place.detail },
          eye: { value: eye },
          plain: { value: new THREE.Vector3(...(facts[place.id].ground as Vec3)) },
          tile: { value: GROUND[place.id].tile },
          moved,
          look,
          edge: { value: new THREE.Vector2(0.6 * o.ground, o.ground) },
        },
        transparent: true,
        depthWrite: false,
      }),
    ),
  );
  photo.onBeforeRender = (_renderer, _scene, camera) => {
    const at = camera.position;
    if (!placed) {
      placed = !gliding?.();
      eye.set(at.x, EYE, at.z);
    }
    const off = at.distanceTo(eye) / Math.hypot(eye.x, eye.z);
    moved.value = THREE.MathUtils.smoothstep(off, 0.06, 0.3);
  };
  const shadow = kit.own(new THREE.ShadowMaterial({ opacity: 1 - shade }));
  // From the first view the far end of a long shadow would fall on the photo's own houses.
  const reach = { value: o.shadow.reach ?? Math.max(8, 0.4 * r) };
  shadow.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { moved, reach });
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      'varying vec2 vGround;\nvoid main() {\n  vGround = position.xz;',
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        'varying vec2 vGround;\nuniform float moved;\nuniform float reach;\nvoid main() {',
      )
      .replace(
        '#include <tonemapping_fragment>',
        `gl_FragColor.a *= mix(1.0 - smoothstep(0.4 * reach, reach, length(vGround)), 1.0, moved);
        #include <tonemapping_fragment>`,
      );
  };
  const dark = kit.mesh(disc, shadow);
  dark.receiveShadow = true;
  photo.renderOrder = -2;
  dark.renderOrder = -1;
  for (const m of [photo, dark]) {
    m.name = 'place-ground';
    // Drawn on the photo as it is: no second tone curve, no contact shading, not the subject.
    m.userData.layer = LAYER.FX;
    m.userData.place = true;
  }
}
