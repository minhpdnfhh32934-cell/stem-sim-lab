import Dynamics3DView from '../../view3d/Dynamics3DView';
import { buildBagSlideScene } from './scene3d';

export default function View3D() {
  return <Dynamics3DView mode="bagSlide" buildScene={buildBagSlideScene} />;
}
