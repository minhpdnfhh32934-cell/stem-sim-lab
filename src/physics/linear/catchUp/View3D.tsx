import Carrier3DView from '@/physics/view3d/Carrier3DView';
import { buildCatchUpScene } from './scene3d';

export default function CatchUp3DView() {
  return <Carrier3DView sceneId="catchUp" buildScene={buildCatchUpScene} />;
}
