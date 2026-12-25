import Carrier3DView from '@/physics/view3d/Carrier3DView';
import { buildGoAndReturnScene } from './scene3d';

export default function View3D() {
  return <Carrier3DView sceneId="goAndReturn" buildScene={buildGoAndReturnScene} />;
}
