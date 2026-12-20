import Dynamics3DView from '../../view3d/Dynamics3DView';
import { buildCoastingCartScene } from './scene3d';

export default function View3D() {
  return <Dynamics3DView mode="coastingCart" buildScene={buildCoastingCartScene} />;
}
