import type { SceneKit } from '@/biology/view3d/kit';
import { buildDynamicsScene, type DynamicsBuildOptions } from '../../view3d/dynamicsScene';

export type DumpBed3DOptions = Omit<DynamicsBuildOptions, 'mode'>;

export function buildDumpBedScene(kit: SceneKit, options: DumpBed3DOptions) {
  return buildDynamicsScene(kit, { ...options, mode: 'dumpBed' });
}
