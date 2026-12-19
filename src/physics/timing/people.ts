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

async function loadAsset(
  loader: GLTFLoader,
  name: string,
  contact: PersonMetadata['contact'],
): Promise<RulerPersonAsset> {
  const base = new URL(import.meta.env.BASE_URL, document.baseURI);
  const url = new URL(`places/people/${name}.glb`, base).href;
  const gltf = await loader.loadAsync(url);
  try {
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

function disposeMaterial(material: THREE.Material): void {
  const materialSlots = material as unknown as Record<string, unknown>;
  const textureSlots = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'lightMap',
    'bumpMap',
    'displacementMap',
    'alphaMap',
    'envMap',
  ];
  for (const slot of textureSlots) {
    const texture: unknown = materialSlots[slot];
    if (texture instanceof THREE.Texture) texture.dispose();
  }
  material.dispose();
}

export function disposeGroup(group: THREE.Object3D): void {
  group.removeFromParent();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry: unknown = object.geometry;
    if (geometry instanceof THREE.BufferGeometry) geometry.dispose();
    const rawMaterials: unknown = object.material;
    const materials: unknown[] = Array.isArray(rawMaterials) ? rawMaterials : [rawMaterials];
    for (const material of materials) {
      if (material instanceof THREE.Material) {
        const typedMaterial = material as unknown as THREE.Material;
        disposeMaterial(typedMaterial);
      }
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
  });
  scene.add(model);
  return model;
}

export async function loadRulerPeople(): Promise<RulerPeopleAssets> {
  return loadRulerPeopleAssets();
}

/** Registers successful asynchronous loads with the scene kit, including late results after teardown. */
