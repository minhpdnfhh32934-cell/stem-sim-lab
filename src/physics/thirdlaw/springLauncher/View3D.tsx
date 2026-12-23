import Dynamics3DView from '../../view3d/Dynamics3DView';
import { buildSpringLauncherScene } from './scene3d';

export default function View3D() {
  return <Dynamics3DView mode="springLauncher" buildScene={buildSpringLauncherScene} />;
}
