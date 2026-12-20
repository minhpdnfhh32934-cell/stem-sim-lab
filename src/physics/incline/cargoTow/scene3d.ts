import type { SceneKit } from '@/biology/view3d/kit';
import { buildDynamicsScene, type DynamicsBuildOptions } from '../../view3d/dynamicsScene';

export type CargoTow3DOptions = Omit<DynamicsBuildOptions, 'mode'>;

export function buildCargoTowScene(kit: SceneKit, options: CargoTow3DOptions) {
  return buildDynamicsScene(kit, { ...options, mode: 'cargoTow' });
}
