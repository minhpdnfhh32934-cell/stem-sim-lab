/**
 * The surface of the opaque parts of the cut-open cell and virus models: a softly lit, slightly wet
 * solid whose outline darkens a little, so a muted colour still reads as a full body on the pale
 * stage. The grey shade a geometry carries (`color`, `Patches`) is multiplied in: layers at a cut
 * and soft contact shadows. Look only.
 */
import * as THREE from 'three';
import { muted } from '@/ui/three/color';
import { withEdgeShade, withRelief, type ReliefOptions } from '@/ui/three/relief';
import type { SceneKit } from '../kit';

export interface CoatOptions {
  roughness?: number;
  /** Fine random bumps in the geometry's own units. */
  relief?: ReliefOptions;
  /** The geometry carries a shade per vertex. */
  shaded?: boolean;
}

export function coat(
  kit: SceneKit,
  color: string,
  o: CoatOptions = {},
): THREE.MeshStandardMaterial {
  const base: THREE.MeshStandardMaterialParameters = {
    color,
    roughness: o.roughness ?? 0.5,
    metalness: 0,
    vertexColors: o.shaded ?? false,
  };
  const m =
    kit.tier === 'high'
      ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: 0.3, clearcoatRoughness: 0.4 })
      : new THREE.MeshStandardMaterial(base);
  if (o.relief) withRelief(m, o.relief);
  const edge = parseFloat(kit.color('--m3d-edge-shade'));
  return kit.own(withEdgeShade(m, { strength: Number.isFinite(edge) ? edge : 0.3, power: 2 }));
}

/**
 * A structure's colour: its token taken `amount` towards the stage and `chroma` of its strength.
 * Quieter than an organelle at full strength, fuller than the kit's see-through shells.
 */
export const tint = (kit: SceneKit, token: string, amount: number, chroma: number): string =>
  muted(kit.color(token), kit.color('--bg-stage'), amount, chroma);

/**
 * Marks a coated part as picked, or not (`strength` 0). Without the kit's bloom (`highlight`): these
 * pictures are light and full, and a bloom would lift every bright surface with it into a haze.
 */
export function mark(kit: SceneKit, m: THREE.MeshStandardMaterial, strength: number): void {
  if (strength > 0) m.emissive.set(kit.color('--m3d-highlight'));
  else m.emissive.set(0x000000);
  m.emissiveIntensity = strength;
}
