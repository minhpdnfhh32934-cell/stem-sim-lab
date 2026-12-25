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

/** How far the other parts fade towards the stage while one is picked. */
const FADE = 0.6;

/**
 * Marks one part of a picture as picked (null: none): it keeps its own colours and the others fade.
 * No glow over it: a glow washed out the colours of a large part, and the kit's bloom (`highlight`)
 * lifts these light, full pictures into a haze.
 */
export function markPart(
  kit: SceneKit,
  parts: ReadonlyMap<string, readonly THREE.MeshStandardMaterial[]>,
  id: string | null,
): void {
  const stage = new THREE.Color(kit.color('--bg-stage'));
  for (const [part, mats] of parts)
    for (const m of mats) {
      const own = (m.userData.own ??= m.color.clone()) as THREE.Color;
      m.color.copy(own);
      if (id !== null && part !== id) m.color.lerp(stage, FADE);
    }
}
