import { useIsAndroid } from '@/app/android/platform';
import type { PhysicsScene } from '@/physics/types';

/**
 * Hand control by camera is offered on a 2D physics lesson with a body to drag, on Windows /
 * the browser only (never the Android APK: it asks for no camera permission).
 */
export function useHandOffered(scene: PhysicsScene | null): boolean {
  const android = useIsAndroid();
  return !android && scene !== null && scene.bodies.some((b) => b.draggable);
}
