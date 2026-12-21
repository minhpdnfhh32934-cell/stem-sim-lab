import type { SceneKit } from '@/biology/view3d/kit';
import { buildDynamicsScene, type DynamicsBuildOptions } from '../../view3d/dynamicsScene';

export type BagSlide3DOptions = Omit<DynamicsBuildOptions, 'mode'>;

export function buildBagSlideScene(kit: SceneKit, options: BagSlide3DOptions) {
  return buildDynamicsScene(kit, { ...options, mode: 'bagSlide' });
}
