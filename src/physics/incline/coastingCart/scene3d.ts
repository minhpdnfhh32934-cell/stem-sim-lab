import type { SceneKit } from '@/biology/view3d/kit';
import { buildDynamicsScene, type DynamicsBuildOptions } from '../../view3d/dynamicsScene';

export type CoastingCart3DOptions = Omit<DynamicsBuildOptions, 'mode'>;

export function buildCoastingCartScene(kit: SceneKit, options: CoastingCart3DOptions) {
  return buildDynamicsScene(kit, { ...options, mode: 'coastingCart' });
}
