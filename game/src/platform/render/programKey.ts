import type * as THREE from 'three';

/** The parts of an object (besides its material) that pick its shader program. */
interface Drawn {
  readonly material?: unknown;
  readonly geometry?: THREE.BufferGeometry;
  readonly isInstancedMesh?: boolean;
  readonly isBatchedMesh?: boolean;
  readonly isSkinnedMesh?: boolean;
  readonly isPoints?: boolean;
  readonly instanceColor?: unknown;
  readonly morphTexture?: unknown;
  readonly _colorsTexture?: unknown;
}

/**
 * What decides the shader programs an object draws with, as a string: its materials, and what of
 * the object and its geometry three reads when it picks a program (WebGLPrograms.getParameters,
 * WebGLRenderer's setProgram, r186) — instancing with its colours and morphs, batching, skinning,
 * the geometry's 4-component colours, tangents, normals, morphs, and points' uvs. More than three
 * tells apart, never less: two objects with one key draw with the same programs in one scene, so
 * compiling one of them compiles both. recheck on a three upgrade.
 */
export function programKey(object: THREE.Object3D): string {
  const o = object as Drawn;
  const { material, geometry } = o;
  let key = '';
  for (const m of Array.isArray(material) ? (material as unknown[]) : [material]) {
    key += `${(m as { id?: number } | undefined)?.id ?? '-'},`;
  }
  key += o.isInstancedMesh ? `|i${o.instanceColor ? 'c' : ''}${o.morphTexture ? 'm' : ''}` : '|';
  key += o.isBatchedMesh ? `b${o._colorsTexture ? 'c' : ''}` : '';
  key += o.isSkinnedMesh ? 's' : '';
  key += o.isPoints ? 'p' : '';
  if (geometry) {
    const { attributes, morphAttributes } = geometry;
    key += attributes.color?.itemSize === 4 ? 'a' : '';
    key += attributes.tangent ? 't' : '';
    key += attributes.normal ? 'n' : '';
    key += o.isPoints && attributes.uv ? 'u' : '';
    for (const name of Object.keys(morphAttributes)) key += `~${name}`;
  }
  return key;
}

/**
 * One object for each distinct `programKey` among `objects`, in their order: what compiling all
 * of them compiles. A hall of ~1400 objects draws with a few hundred materials.
 */
export function distinctPrograms(objects: readonly THREE.Object3D[]): THREE.Object3D[] {
  const seen = new Set<string>();
  const out: THREE.Object3D[] = [];
  for (const object of objects) {
    const key = programKey(object);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(object);
  }
  return out;
}
