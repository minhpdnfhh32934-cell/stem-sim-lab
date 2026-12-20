import type { SceneKit } from '@/biology/view3d/kit';
import { buildDynamicsScene, type DynamicsBuildOptions } from '../../view3d/dynamicsScene';

export type SpringLauncher3DOptions = Omit<DynamicsBuildOptions, 'mode'>;

export function buildSpringLauncherScene(kit: SceneKit, options: SpringLauncher3DOptions) {
  return buildDynamicsScene(kit, { ...options, mode: 'springLauncher' });
}
