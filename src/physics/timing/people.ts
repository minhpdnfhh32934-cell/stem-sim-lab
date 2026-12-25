import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Vec3 } from '@/biology/view3d/kit';

export interface RulerPersonAsset {
  model: THREE.Group;
  contactPoint: Vec3;
}

export interface RulerPeopleAssets {
  dropper: RulerPersonAsset;
  catcher: RulerPersonAsset;
  /** Gives back people shared with other scenes; without it they are the scene's to free. */
  giveBack?: () => void;
}

interface PersonMetadata {
  contact: 'pinch' | 'catch';
  contactPoint: Vec3;
}

function metadata(value: unknown, contact: PersonMetadata['contact']): PersonMetadata {
  if (typeof value !== 'object' || value === null || !('contactPoint' in value))
    throw new Error('The ruler-person contact point is missing.');
  const point = value.contactPoint;
  if (
    !Array.isArray(point) ||
    point.length !== 3 ||
    !point.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  )
    throw new Error('The ruler-person contact point is invalid.');
  if (!('contact' in value) || value.contact !== contact)
    throw new Error('The ruler-person contact type is invalid.');
  return { contact, contactPoint: point as Vec3 };
}

function isImageBitmap(value: unknown): value is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap;
}

function imageDecoded(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0 && value.every(imageDecoded);
  if (!value || typeof value !== 'object') return false;
  if (isImageBitmap(value)) return value.width > 0 && value.height > 0;
  if (typeof HTMLImageElement !== 'undefined' && value instanceof HTMLImageElement)
    return value.complete && value.naturalWidth > 0 && value.naturalHeight > 0;
  if (typeof HTMLCanvasElement !== 'undefined' && value instanceof HTMLCanvasElement)
    return value.width > 0 && value.height > 0;
  if (typeof OffscreenCanvas !== 'undefined' && value instanceof OffscreenCanvas)
    return value.width > 0 && value.height > 0;
  return false;
}

function materialTextures(value: unknown): THREE.Texture[] {
  if (!(value instanceof THREE.Material)) return [];
  const slots = value as unknown as Record<string, unknown>;
  return Object.values(slots).filter(
    (slot): slot is THREE.Texture => slot instanceof THREE.Texture,
  );
}

/** glTF material texture → the three.js slot GLTFLoader fills (it leaves null when an image fails). */
const DECLARED_MAPS = [
  ['baseColorTexture', 'map'],
  ['metallicRoughnessTexture', 'roughnessMap'],
  ['normalTexture', 'normalMap'],
  ['occlusionTexture', 'aoMap'],
  ['emissiveTexture', 'emissiveMap'],
] as const;

interface DeclaredMaterial {
  readonly pbrMetallicRoughness?: Record<string, unknown>;
  readonly [key: string]: unknown;
}

interface LoadedGltf {
  readonly scene: THREE.Group;
  readonly parser?: {
    readonly json?: { readonly materials?: readonly DeclaredMaterial[] };
    readonly associations?: Map<unknown, { readonly materials?: number }>;
  };
}

/** Every map the file declares for a material must be on it: a failed image leaves its slot empty. */
function ensureDeclaredMaps(gltf: LoadedGltf): void {
  const declared = gltf.parser?.json?.materials ?? [];
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const rawMaterials: unknown = object.material;
    const materials: unknown[] = Array.isArray(rawMaterials) ? rawMaterials : [rawMaterials];
    for (const material of materials) {
      if (!(material instanceof THREE.Material)) continue;
      const index = gltf.parser?.associations?.get(material)?.materials;
      const definition = index === undefined ? undefined : declared[index];
      if (!definition) continue;
      const slots = material as unknown as Record<string, unknown>;
      for (const [key, slot] of DECLARED_MAPS) {
        const wanted = definition[key] ?? definition.pbrMetallicRoughness?.[key];
        if (wanted !== undefined && !(slots[slot] instanceof THREE.Texture))
          throw new Error(
            `A ruler-person texture on ${material.name || 'an unnamed material'} did not load.`,
          );
      }
    }
  });
}

function ensureTexturesDecoded(group: THREE.Object3D): void {
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const rawMaterials: unknown = object.material;
    const materials: unknown[] = Array.isArray(rawMaterials) ? rawMaterials : [rawMaterials];
    for (const material of materials) {
      if (!(material instanceof THREE.Material)) continue;
      for (const texture of materialTextures(material)) {
        if (!imageDecoded(texture.source.data))
          throw new Error(
            `A ruler-person texture on ${material.name || 'an unnamed material'} did not decode.`,
          );
      }
    }
  });
}

async function loadAsset(
  loader: GLTFLoader,
  name: string,
  contact: PersonMetadata['contact'],
): Promise<RulerPersonAsset> {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const url = new URL(`places/people/${name}.glb`, base).href;
  const gltf: LoadedGltf = await loader.loadAsync(url);
  try {
    ensureDeclaredMaps(gltf);
    ensureTexturesDecoded(gltf.scene);
    const response = await fetch(new URL(`places/people/${name}.json`, base));
    if (!response.ok) throw new Error(`The ruler-person metadata returned ${response.status}.`);
    return {
      model: gltf.scene,
      contactPoint: metadata(await response.json(), contact).contactPoint,
    };
  } catch (error) {
    disposeGroup(gltf.scene);
    throw error;
  }
}

async function loadRulerPeopleAssets(): Promise<RulerPeopleAssets> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader();
  const loaded = await Promise.allSettled([
    loadAsset(loader, 'rocketbox-male-adult-04', 'pinch'),
    loadAsset(loader, 'rocketbox-female-adult-08', 'catch'),
  ]);
  const failures = loaded.filter((result) => result.status === 'rejected');
  if (failures.length > 0) {
    for (const result of loaded)
      if (result.status === 'fulfilled') disposeGroup(result.value.model);
    throw failures[0]?.status === 'rejected'
      ? failures[0].reason
      : new Error('People failed to load.');
  }
  const [dropper, catcher] = loaded;
  if (dropper.status !== 'fulfilled' || catcher.status !== 'fulfilled')
    throw new Error('Both ruler people must load together.');
  return { dropper: dropper.value, catcher: catcher.value };
}

export function disposeGroup(group: THREE.Object3D): void {
  group.removeFromParent();
  const geometries = new Set<unknown>();
  const disposedMaterials = new Set<unknown>();
  const textures = new Set<unknown>();
  const bitmaps = new Set<ImageBitmap>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry: unknown = object.geometry;
    if (geometry instanceof THREE.BufferGeometry && !geometries.has(geometry)) {
      geometries.add(geometry);
      geometry.dispose();
    }
    const rawMaterials: unknown = object.material;
    const materialList: unknown[] = Array.isArray(rawMaterials) ? rawMaterials : [rawMaterials];
    for (const material of materialList) {
      if (!(material instanceof THREE.Material) || disposedMaterials.has(material)) continue;
      disposedMaterials.add(material);
      for (const texture of materialTextures(material)) {
        if (textures.has(texture)) continue;
        textures.add(texture);
        const image = texture.source.data;
        texture.dispose();
        if (isImageBitmap(image) && !bitmaps.has(image)) {
          bitmaps.add(image);
          image.close();
        }
      }
      material.dispose();
    }
  });
}

export function placeRulerPerson(
  asset: RulerPersonAsset,
  name: 'dropper' | 'catcher',
  target: Vec3,
  scene: THREE.Scene,
): THREE.Group {
  const model = asset.model;
  model.name = `ruler-person-${name}`;
  model.position.set(
    target[0] - asset.contactPoint[0],
    target[1] - asset.contactPoint[1],
    target[2] - asset.contactPoint[2],
  );
  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.castShadow = true;
    object.receiveShadow = true;
    // Hair is cut out of its cards: soften the cut's edge where the picture is multisampled.
    const material: unknown = object.material;
    if (material instanceof THREE.Material && material.alphaTest > 0)
      material.alphaToCoverage = true;
  });
  scene.add(model);
  return model;
}

/** The hand's other state (the model's one morph target): let go of the ruler, or closed on it. */
export function changeGrip(person: THREE.Object3D, changed: boolean): void {
  person.traverse((object) => {
    if (object instanceof THREE.Mesh && object.morphTargetInfluences?.length)
      object.morphTargetInfluences[0] = changed ? 1 : 0;
  });
}

/** The pair every scene copies: a slider builds the lesson's scene anew at each step. */
interface SharedPair {
  loading: Promise<RulerPeopleAssets>;
  loaded: RulerPeopleAssets | null;
  users: number;
}
let shared: SharedPair | null = null;

/** The two people are here: a scene built now has them from its first picture. */
export function rulerPeopleLoaded(): boolean {
  return Boolean(shared?.loaded);
}

function share(pair: SharedPair, { dropper, catcher }: RulerPeopleAssets): RulerPeopleAssets {
  // The copies have geometry, materials and pictures in common, and a grip of their own.
  const copy = (person: RulerPersonAsset) => ({ ...person, model: person.model.clone() });
  return {
    dropper: copy(dropper),
    catcher: copy(catcher),
    giveBack: () => {
      pair.users--;
      // A moment later: a scene that was never drawn is freed right before the next one is built.
      queueMicrotask(() => {
        if (pair.users > 0 || shared !== pair) return;
        shared = null;
        disposeGroup(dropper.model);
        disposeGroup(catcher.model);
      });
    },
  };
}

function startLoading(): SharedPair {
  const pair: SharedPair = { loading: loadRulerPeopleAssets(), loaded: null, users: 0 };
  pair.loading.then(
    (assets) => {
      pair.loaded = assets;
    },
    () => {
      // The next scene tries again.
      if (shared === pair) shared = null;
    },
  );
  return pair;
}

/** The people for one scene, at once when they are loaded. The last scene to give them back frees them. */
export function loadRulerPeople(): RulerPeopleAssets | Promise<RulerPeopleAssets> {
  const pair = (shared ??= startLoading());
  pair.users++;
  return pair.loaded
    ? share(pair, pair.loaded)
    : pair.loading.then((assets) => share(pair, assets));
}
